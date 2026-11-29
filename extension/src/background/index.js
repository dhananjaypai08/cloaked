// Service worker: routing, reputation, screenshot, verdict.
//
// Chrome suspends this when idle, so there are no long-lived listeners here.
// Everything is request-scoped or alarm-driven.

import { TIER } from "../shared/constants.js";
import { fuse } from "../shared/fuse.js";
import { isPrivateHost } from "../shared/hosts.js";
import { getPolicy, policyForFusion, trustHost } from "../shared/policy.js";
import { compareVantages } from "../shared/vantage.js";
import { SYNC_ALARM, scheduleSync, sync } from "./sync.js";

const OFFSCREEN_PATH = "offscreen.html";
const PERCEPTION_TIMEOUT_MS = 2600; // inside the content script's 3 s fail-open

// Per-tab verdicts, for the popup. Session-scoped; lost on suspend, which is fine.
const verdicts = new Map();

// One second-vantage run per host per session. The cloud call is the expensive
// part and the answer does not change between tabs.
const vantageRuns = new Map();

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
        .then(async (verdict) => {
          if (sender?.tab?.id != null) {
            verdicts.set(sender.tab.id, { ...verdict, url: msg.payload.url, at: Date.now() });
            updateBadge(sender.tab.id, verdict.tier);

            // Enforcement already happened locally. The cloud view runs after,
            // off the enforcement path, and can only raise the tier.
            if (verdict.tier >= TIER.INTERLOCK && !verdict.vetoed) {
              const policy = await getPolicy();
              if (!policy.killSwitch) {
                runSecondVantage({
                  tabId: sender.tab.id, url: msg.payload.url,
                  host: verdict.host, verdict, policy,
                });
              }
            }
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
  scheduleSync();
});

chrome.runtime.onStartup.addListener(scheduleSync);

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== SYNC_ALARM) return;
  sync(askOffscreen)
    .then((r) => console.debug("[cloaked] synced", r))
    .catch((e) => console.debug("[cloaked] sync failed:", e?.message));
});

// Second layer of navigation blocking. The hottest hosts are handled by
// declarativeNetRequest before any content loads; this catches everything past
// the 4,500-rule ceiling.
chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.frameId !== 0) return;
  let host;
  try { host = new URL(details.url).hostname.toLowerCase(); } catch { return; }
  if (isPrivateHost(host)) return;

  const policy = await getPolicy();
  if (policy.killSwitch) return;
  if (policy.userTrusted.includes(host)) return;
  if (!policy.denylist.includes(host)) return;

  const reason = policy.denylistDetail?.[host] || "";
  const target = chrome.runtime.getURL(
    `interstitial.html?h=${encodeURIComponent(host)}` + (reason ? `&r=${encodeURIComponent(reason)}` : "")
  );
  chrome.tabs.update(details.tabId, { url: target }).catch(() => {});
});


// ------------------------------------------------------------ second vantage

/**
 * Ask the cloud what a scanner is served at the same URL, and whether the brand
 * the page claims actually owns this domain. Runs AFTER the local verdict and
 * never blocks it: enforcement already happened on-device.
 */
async function runSecondVantage({ tabId, url, host, verdict, policy }) {
  if (vantageRuns.has(host)) return;
  vantageRuns.set(host, true);

  try {
    // Strip the query string before it leaves the device. It carries the
    // victim's address in targeted kits, and the path alone is enough for the
    // crawler to be served the same content.
    let probeUrl = url;
    try {
      const u = new URL(url);
      u.search = "";
      u.hash = "";
      probeUrl = u.toString();
    } catch { /* keep as-is */ }

    const [cloud, brand] = await Promise.all([
      askOffscreen("CRAWLER_VIEW", { url: probeUrl }, 25000),
      verdict.perception?.claimed_entity
        ? askOffscreen("BRAND_DOMAINS", { entity: verdict.perception.claimed_entity }, 20000)
        : Promise.resolve({ ok: true, domains: [] }),
    ]);

    const comparison = compareVantages({
      host,
      deviceView: verdict.perception,
      cloudView: cloud?.ok ? cloud.perception : null,
      retrieved: cloud?.retrieved,
      officialDomains: brand?.domains || [],
    });

    let updated = verdict;
    if (comparison.signals.length) {
      const fusionPolicy = policyForFusion(policy, host);
      updated = {
        ...fuse({
          host,
          solicitations: verdict.fired?.length ? ["credential"] : [],
          deterministic: [...(verdict.fired || []).map((f) => f.id), ...comparison.signals],
          perception: verdict.perception,
          policy: fusionPolicy,
        }),
        host,
        perception: verdict.perception,
        inferenceSource: verdict.inferenceSource,
        latencyMs: verdict.latencyMs,
        vantage: comparison,
      };

      verdicts.set(tabId, { ...updated, url, at: Date.now() });
      updateBadge(tabId, updated.tier);
      chrome.tabs.sendMessage(tabId, { type: "VERDICT_UPDATE", host, verdict: updated }).catch(() => {});
    }

    if (policy.telemetryEnabled) {
      await askOffscreen("REPORT_SIGHTING", {
        sighting: {
          host,
          // The PATH is sent, the query string and fragment are not.
          //
          // The adjudicator has to fetch the page it is adjudicating. A hash
          // cannot be fetched, and probing the host root would adjudicate a
          // different page — for most phishing URLs, a page that does not
          // exist or a harmless landing page, which would read as cloaking.
          //
          // The trade-off is deliberate and bounded: a sighting is only ever
          // emitted for a page that already reached interlock, so this is the
          // path of a suspected credential-harvesting page, not of ordinary
          // browsing. The query string is where a targeted kit carries the
          // victim's address, and it never leaves the device.
          path: safePath(url),
          path_hash: await hashPath(url),
          signals: (verdict.fired || []).map((f) => f.id),
          local_score: verdict.score,
          tier: updated.tier,
          device_view: verdict.perception || null,
          cloud_view: cloud?.ok ? cloud.perception : null,
          cloud_retrieval: cloud?.retrieved || null,
          claimed_entity: verdict.perception?.claimed_entity || null,
          official_domains: brand?.domains || [],
          vantage_signals: comparison.signals,
          inference_source: verdict.inferenceSource || null,
          pack_version: policy.packVersion,
          vantage: {
            country: null,
            device_class: "desktop",
            arrival_type: "unknown",
          },
        },
      }, 15000);
    }
  } catch (err) {
    console.debug("[cloaked] second vantage failed:", err?.message);
  } finally {
    // Allow a retry later in the session, but not immediately.
    setTimeout(() => vantageRuns.delete(host), 10 * 60 * 1000);
  }
}

/** The pathname alone: no query string, no fragment, length-capped. */
function safePath(url) {
  try {
    const u = new URL(url);
    return u.pathname.slice(0, 512);
  } catch {
    return "/";
  }
}

/** SHA-256 of the path, kept for de-duplication across reports. */
async function hashPath(url) {
  try {
    const u = new URL(url);
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(u.pathname));
    return Array.from(new Uint8Array(buf)).slice(0, 16)
      .map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}
