// Service worker: routing, reputation, screenshot, verdict.
//
// Chrome suspends this when idle, so there are no long-lived listeners here.
// Everything is request-scoped or alarm-driven.

import { TIER } from "../shared/constants.js";
import { fuse } from "../shared/fuse.js";
import { isPrivateHost } from "../shared/hosts.js";
import { getPolicy, policyForFusion, trustHost } from "../shared/policy.js";

const OFFSCREEN_PATH = "offscreen.html";
const PERCEPTION_TIMEOUT_MS = 2600; // inside the content script's 3 s fail-open

// Per-tab verdicts, for the popup. Session-scoped; lost on suspend, which is fine.
const verdicts = new Map();

// ---------------------------------------------------------------- offscreen

let creating = null;

async function ensureOffscreen() {
  const existing = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)],
  });
  if (existing.length) return;

  if (creating) return creating;
  creating = chrome.offscreen
    .createDocument({
      url: OFFSCREEN_PATH,
      // The Prompt API is not available in workers, and the Firebase AI Logic
      // SDK needs a document. We also decode and downscale screenshot blobs.
      reasons: ["BLOBS"],
      justification:
        "Runs Firebase AI Logic hybrid inference and decodes screenshot blobs; neither works in a service worker.",
    })
    .finally(() => { creating = null; });
  return creating;
}

async function askOffscreen(type, payload, timeoutMs) {
  await ensureOffscreen();
  const call = chrome.runtime.sendMessage({ target: "offscreen", type, payload });
  if (!timeoutMs) return call;
  return Promise.race([
    call,
    new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: "timeout" }), timeoutMs)),
  ]);
}

// ---------------------------------------------------------------- capture

let lastCapture = 0;

async function captureTab(tabId) {
  // captureVisibleTab is rate-limited to 2/second and is expensive.
  const since = Date.now() - lastCapture;
  if (since < 600) return null;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab || tab.status !== "complete") return null;
    lastCapture = Date.now();
    return await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 70 });
  } catch {
    return null; // no host permission yet, or a protected page
  }
}

// ---------------------------------------------------------------- analysis

async function analyse(payload, sender) {
  const host = payload.host;
  const policy = await getPolicy();

  // Never analyse, score or report a private host.
  if (isPrivateHost(host)) {
    return { tier: TIER.ALLOW, score: 0, reasons: [], fired: [], host };
  }

  const fusionPolicy = policyForFusion(policy, host);

  // A denylist hit needs no model.
  if (fusionPolicy.denylistHit) {
    const verdict = fuse({
      host, solicitations: payload.solicitations,
      deterministic: payload.signalIds, policy: fusionPolicy,
    });
    return { ...verdict, host };
  }

  // Score deterministically first. This is the floor, and it is what the
  // interlock decision can rely on even if the model never answers.
  const floorVerdict = fuse({
    host, solicitations: payload.solicitations,
    deterministic: payload.signalIds, policy: fusionPolicy,
  });

  if (policy.killSwitch) {
    return { ...floorVerdict, tier: Math.min(floorVerdict.tier, TIER.CAUTION), host, killSwitch: true };
  }
  if (floorVerdict.vetoed) return { ...floorVerdict, host };

  // Ask the model. Per the design, Nano always renders the verdict when the
  // page asks for something sensitive — the deterministic signals go in as
  // evidence rather than running as a parallel heuristic path.
  let perception = null;
  let inferenceSource = null;
  let latencyMs = null;

  if (payload.solicitations.length) {
    const screenshot = sender?.tab?.id ? await captureTab(sender.tab.id) : null;
    const res = await askOffscreen(
      "PERCEIVE",
      { digest: payload.digest, screenshot },
      PERCEPTION_TIMEOUT_MS
    );
    if (res?.ok) {
      perception = res.perception;
      inferenceSource = res.inferenceSource;
      latencyMs = res.latencyMs;
    } else if (res?.error) {
      console.debug("[cloaked] perception unavailable:", res.error);
    }
  }

  const verdict = fuse({
    host, solicitations: payload.solicitations,
    deterministic: payload.signalIds, perception, policy: fusionPolicy,
  });

  return {
    ...verdict,
    host,
    perception,
    inferenceSource,
    latencyMs,
    packVersion: policy.packVersion,
  };
}

// ---------------------------------------------------------------- messaging

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target === "offscreen") return false; // not ours

  switch (msg?.type) {
    case "ANALYSE":
      analyse(msg.payload, sender)
        .then((verdict) => {
          if (sender?.tab?.id != null) {
            verdicts.set(sender.tab.id, { ...verdict, url: msg.payload.url, at: Date.now() });
            updateBadge(sender.tab.id, verdict.tier);
          }
          sendResponse(verdict);
        })
        .catch((err) => {
          console.debug("[cloaked] analyse failed, failing open:", err?.message);
          sendResponse({ tier: TIER.ALLOW, score: 0, reasons: [], fired: [], error: true });
        });
      return true;

    case "TRUST_HOST":
      trustHost(msg.host).then(() => sendResponse({ ok: true }));
      return true;

    case "GET_TAB_VERDICT":
      sendResponse(verdicts.get(msg.tabId) || null);
      return false;

    case "DEVICE_STATUS":
      askOffscreen("DEVICE_AVAILABILITY", {}, 4000).then(sendResponse);
      return true;

    case "INIT_DEVICE_MODEL":
      askOffscreen("INIT_DEVICE_MODEL", {}, 600000).then(sendResponse);
      return true;

    default:
      return false;
  }
});

function updateBadge(tabId, tier) {
  const map = {
    [TIER.ALLOW]: { text: "", color: "#4ADE80" },
    [TIER.CAUTION]: { text: "!", color: "#FBBF24" },
    [TIER.INTERLOCK]: { text: "!", color: "#FBBF24" },
    [TIER.BLOCK]: { text: "×", color: "#F87171" },
  };
  const b = map[tier] || map[TIER.ALLOW];
  chrome.action.setBadgeText({ tabId, text: b.text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: b.color }).catch(() => {});
}

chrome.tabs.onRemoved.addListener((tabId) => verdicts.delete(tabId));

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
  }
});
