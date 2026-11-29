// Service worker: routing, reputation, screenshot, verdict.
//
// Chrome suspends this when idle, so there are no long-lived listeners here.
// Everything is request-scoped or alarm-driven.

import { TIER } from "../shared/constants.js";
import { fuse } from "../shared/fuse.js";
import { isPrivateHost } from "../shared/hosts.js";
import { getPolicy, policyForFusion, setPolicy, trustHost } from "../shared/policy.js";
import { compareVantages } from "../shared/vantage.js";
import { SYNC_ALARM, scheduleSync, sync } from "./sync.js";

const OFFSCREEN_PATH = "offscreen.html";
const PERCEPTION_TIMEOUT_MS = 2600; // inside the content script's 3 s fail-open

// Per-tab verdicts, for the popup.
//
// chrome.storage.session, not a Map: MV3 tears the worker down after ~30s
// idle, which is almost always true by the time someone clicks the toolbar
// icon. An in-memory Map made the popup say "Not analysed" for a page that
// was analysed and might still be showing the interlock.
const VERDICT_KEY = (tabId) => `verdict.${tabId}`;

async function rememberVerdict(tabId, verdict) {
  try { await chrome.storage.session.set({ [VERDICT_KEY(tabId)]: verdict }); } catch { /* quota */ }
}

async function recallVerdict(tabId) {
  try {
    const got = await chrome.storage.session.get(VERDICT_KEY(tabId));
    return got[VERDICT_KEY(tabId)] || null;
  } catch {
    return null;
  }
}

// One second-vantage run per host per session. The cloud call is the expensive
// part and the answer does not change between tabs.
const vantageRuns = new Map();
const reportedHosts = new Map();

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

  // A host the user explicitly trusted is left alone, even if it is on the
  // denylist: otherwise "proceed anyway" is recorded and then ignored.
  if (policy.userTrusted.includes(host)) {
    return { tier: TIER.ALLOW, score: 0, reasons: [], fired: [], host, vetoed: true };
  }

  // A denylist hit needs no model.
  if (fusionPolicy.denylistHit) {
    const verdict = fuse({
      host, solicitations: payload.solicitations,
      deterministic: payload.signalIds, policy: fusionPolicy,
    });
    return { ...verdict, host };
  }

  // Has the server already confirmed this site? Checked on demand so a
  // confirmation reaches this browser in seconds, not at the next sync.
  if (payload.solicitations.length) {
    const known = await askOffscreen("THREAT_FOR_HOST", { host }, 1500).catch(() => null);
    const threat = known?.ok ? known.threat : null;
    if (threat) {
      const id = threat.tier >= 3 ? "F_DENYLIST_HIT" : "G_CLOAKED";
      if (!payload.signalIds.includes(id)) payload.signalIds = [...payload.signalIds, id];
      if (threat.tier >= 3) fusionPolicy.denylistHit = true;
    }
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
  // page asks for something sensitive: the deterministic signals go in as
  // evidence rather than running as a parallel heuristic path.
  let perception = null;
  let inferenceSource = null;
  let inputMode = null;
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
      inputMode = res.inputMode;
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
    inputMode,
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
            await rememberVerdict(sender.tab.id, { ...verdict, url: msg.payload.url, at: Date.now() });
            updateBadge(sender.tab.id, verdict.tier);
          }
          sendResponse(verdict);
        })
        .catch((err) => {
          console.debug("[cloaked] analyse failed, failing open:", err?.message);
          sendResponse({ tier: TIER.ALLOW, score: 0, reasons: [], fired: [], error: true });
        });
      return true;

    // Requested by the content script AFTER it has applied the local verdict.
    // Driving it from there rather than firing it off here is deliberate: an
    // open message channel from a content script keeps the service worker
    // alive, and the cloud call takes far longer than the worker's idle
    // timeout. Fired off in the background it was routinely killed mid-flight,
    // losing both the escalation and the sighting.
    case "SECOND_VANTAGE":
      secondVantage(msg.payload, sender)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;

    case "TRUST_HOST":
      trustHost(msg.host)
        .then(() => dropRuleFor(msg.host))
        .then(() => sendResponse({ ok: true }))
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;

    case "REPORT_NOW":
      (async () => {
        await setPolicy({ telemetryEnabled: true });
        const v = await recallVerdict(sender?.tab?.id);
        const verdict = v || { host: msg.host, fired: [], score: 0, tier: 2, solicitations: ["credential"] };
        reportedHosts.delete(msg.host);
        await secondVantage({ url: msg.url || v?.url, host: msg.host, verdict }, sender);
      })().then(() => sendResponse({ ok: true })).catch((e) => sendResponse({ ok: false, error: e?.message }));
      return true;

    case "SYNC_NOW":
      denylistCache = null;
      sync(askOffscreen)
        .then((r) => sendResponse({ ok: true, ...r }))
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;

    case "GET_TAB_VERDICT":
      recallVerdict(msg.tabId)
        .then(sendResponse)
        .catch(() => sendResponse(null));
      return true;

    case "DEVICE_STATUS":
      // Every path here must answer. Returning true without responding holds
      // the channel open forever, and the caller hangs rather than failing.
      askOffscreen("DEVICE_AVAILABILITY", {}, 4000)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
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

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(VERDICT_KEY(tabId)).catch(() => {});
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
  }
  scheduleSync();
  sync(askOffscreen).catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  scheduleSync();
  sync(askOffscreen).catch(() => {});
});

// Granting site access is what makes redirect rules able to match, so the
// rules have to be written again the moment it happens.
chrome.permissions.onAdded.addListener(() => {
  denylistCache = null;
  sync(askOffscreen)
    .then((r) => console.debug("[cloaked] synced after permission grant", r))
    .catch((e) => console.debug("[cloaked] post-grant sync failed:", e?.message));
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== SYNC_ALARM) return;
  sync(askOffscreen)
    .then((r) => console.debug("[cloaked] synced", r))
    .catch((e) => console.debug("[cloaked] sync failed:", e?.message));
});

// Second layer of navigation blocking. The hottest hosts are handled by
// declarativeNetRequest before any content loads; this catches everything past
// the 4,500-rule ceiling.
// The denylist is 15,000 entries. Deserialising it and rebuilding a Set on
// every top-level navigation is wasted work on the critical path, so it is
// cached in worker scope and invalidated by pack version.
let denylistCache = null;

async function denylistSet(policy) {
  if (denylistCache?.version === policy.packVersion) return denylistCache.set;
  denylistCache = { version: policy.packVersion, set: new Set(policy.denylist) };
  return denylistCache.set;
}

chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.frameId !== 0) return;
  let host;
  try { host = new URL(details.url).hostname.toLowerCase(); } catch { return; }
  if (isPrivateHost(host)) return;

  const policy = await getPolicy();
  if (policy.killSwitch) return;
  if (policy.userTrusted.includes(host)) return;
  if (!(await denylistSet(policy)).has(host)) return;

  const reason = policy.denylistDetail?.[host] || "";
  const target = chrome.runtime.getURL(
    `interstitial.html?h=${encodeURIComponent(host)}` + (reason ? `&r=${encodeURIComponent(reason)}` : "")
  );
  chrome.tabs.update(details.tabId, { url: target }).catch(() => {});
});


// ------------------------------------------------------------ second vantage

/**
 * Ask the cloud what a scanner is served at the same URL, and whether the brand
 * the page claims actually owns this domain.
 *
 * Returns the updated verdict to the CALLER (the content script), which is what
 * keeps the service worker alive for the duration and what lets the caller
 * re-engage the interlock if the tier went up.
 */
async function secondVantage({ url, host, verdict }, sender) {
  const tabId = sender?.tab?.id;
  const policy = await getPolicy();

  // Every path out of here records what happened, so the popup can say why a
  // page was or was not reported instead of leaving an empty board unexplained.
  const note = (ok, why) =>
    chrome.storage.session.set({ "report.last": { ok, host, at: Date.now(), why } }).catch(() => {});

  if (policy.killSwitch) { await note(false, "the kill switch is on"); return { ok: false, error: "kill switch" }; }
  if (policy.userTrusted.includes(host)) { await note(false, "you marked this site as trusted"); return { ok: false, error: "trusted" }; }
  if (isPrivateHost(host)) { await note(false, "private address, never reported"); return { ok: false, error: "private" }; }

  // REPORT FIRST. The server never trusts the browser's cloud view, so there
  // is no reason to make the report wait for it, and waiting cost up to 25
  // seconds before anything reached the server.
  if (!policy.telemetryEnabled) {
    await note(false, "reporting is off");
  } else if (!reportedHosts.has(host)) {
    reportedHosts.set(host, Date.now());
    setTimeout(() => reportedHosts.delete(host), 10 * 60 * 1000);
    const report = await askOffscreen("REPORT_SIGHTING", {
      sighting: {
        host,
        // The PATH is sent, the query string and fragment are not. The server
        // has to fetch the page it is checking, and the query is where a
        // targeted link carries the victim's email address.
        path: safePath(url),
        path_hash: await hashPath(url),
        signals: (verdict.fired || []).map((f) => f.id),
        local_score: verdict.score,
        tier: verdict.tier,
        device_view: verdict.perception || null,
        claimed_entity: verdict.perception?.claimed_entity || null,
        official_domains: [],
        inference_source: verdict.inferenceSource || null,
        pack_version: policy.packVersion,
        vantage: { country: null, device_class: "desktop", arrival_type: "unknown" },
      },
    }, 15000).catch((e) => ({ ok: false, error: e?.message }));
    await note(Boolean(report?.ok), report?.ok ? "sent to the server for checking" : (report?.error || "no response"));
  } else {
    await note(true, "already sent in the last 10 minutes");
  }

  // Then the browser's own cloud view, for the comparison shown on this page.
  const cached = vantageRuns.get(host);
  if (cached) return cached;

  let probeUrl = url;
  try { const u = new URL(url); u.search = ""; u.hash = ""; probeUrl = u.toString(); } catch { /* keep */ }

  const [cloud, brand] = await Promise.all([
    askOffscreen("CRAWLER_VIEW", { url: probeUrl }, 25000).catch((e) => ({ ok: false, error: e?.message })),
    verdict?.perception?.claimed_entity
      ? askOffscreen("BRAND_DOMAINS", { entity: verdict.perception.claimed_entity }, 20000).catch(() => ({ ok: false, domains: [] }))
      : Promise.resolve({ ok: true, domains: [] }),
  ]);

  const comparison = compareVantages({
    host,
    deviceView: verdict?.perception,
    cloudView: cloud?.ok ? cloud.perception : null,
    retrieved: cloud?.retrieved,
    officialDomains: brand?.domains || [],
  });

  let updated = null;
  if (comparison.signals.length) {
    const fusionPolicy = policyForFusion(policy, host);
    updated = {
      ...fuse({
        host,
        solicitations: verdict.solicitations?.length ? verdict.solicitations : ["credential"],
        deterministic: [...(verdict.fired || []).map((f) => f.id), ...comparison.signals],
        perception: verdict.perception,
        policy: fusionPolicy,
      }),
      host,
      perception: verdict.perception,
      inferenceSource: verdict.inferenceSource,
      inputMode: verdict.inputMode,
      latencyMs: verdict.latencyMs,
      vantage: comparison,
    };
    if (tabId != null) {
      await rememberVerdict(tabId, { ...updated, url, at: Date.now() });
      updateBadge(tabId, updated.tier);
    }
  }

  const result = { ok: true, verdict: updated, comparison };
  vantageRuns.set(host, result);
  setTimeout(() => vantageRuns.delete(host), 10 * 60 * 1000);
  return result;
}

/**
 * Remove the redirect rule for a host the user has chosen to trust.
 * Without this, "proceed anyway" writes the choice to storage and the still
 * installed rule bounces the navigation straight back to the interstitial.
 */
async function dropRuleFor(host) {
  try {
    const rules = await chrome.declarativeNetRequest.getDynamicRules();
    const ids = rules
      .filter((r) => r.condition?.urlFilter === `||${host}^`)
      .map((r) => r.id);
    if (ids.length) {
      await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: ids });
    }
  } catch (err) {
    console.debug("[cloaked] could not drop rule for", host, err?.message);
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
