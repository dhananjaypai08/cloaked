// Threat sync and navigation-time blocking.
//
// Two layers, because Chrome caps redirect rules:
//   1. The hottest hosts become declarativeNetRequest redirect rules, so the
//      page is stopped before any content loads.
//   2. The rest live in a set in storage, checked on each top-level navigation.
//
// No long-lived listeners: Chrome suspends the service worker when idle, so
// this is alarm-driven.

import { getPolicy, setPolicy } from "../shared/policy.js";

export const SYNC_ALARM = "cloaked.sync";
const SYNC_PERIOD_MINUTES = 30;

// Chrome allows 5,000 "unsafe" dynamic rules, and redirect is unsafe. Leave
// headroom rather than sitting exactly on the cap.
const MAX_RULES = 4500;
const RULE_ID_BASE = 1000;

const PACK_URL = "https://cloaked-98efd.web.app/pack.json";

/** The curated pack: allowlist, abused infrastructure, feed-listed hosts. */
async function fetchPack(currentVersion) {
  try {
    const res = await fetch(PACK_URL, { cache: "no-cache" });
    if (!res.ok) return null;
    const pack = await res.json();
    if (!pack?.version || pack.version === currentVersion) return null;
    return pack;
  } catch {
    return null; // offline: the cached pack stands
  }
}

/** Threats written by the adjudicator. Read through the offscreen document,
 *  which is where the Firestore SDK lives. */
async function fetchThreats(askOffscreen, since) {
  const res = await askOffscreen("SYNC_THREATS", { since }, 15000);
  return res?.ok ? res.threats : null;
}

/**
 * Turn the hottest hosts into redirect rules. The blocked host and the reason
 * go in the extension URL, so the interstitial can explain itself without
 * needing the original request: declarativeNetRequest cannot carry that.
 */
export async function applyRules(denylist) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);

  // A redirect rule needs host access for the host it matches, and host
  // permissions here are optional and granted during onboarding. Before that
  // grant the rules install without error and match nothing, so there is no
  // point writing them yet: and every grant must re-run this.
  const granted = await chrome.permissions.contains({ origins: ["<all_urls>"] }).catch(() => false);
  if (!granted) {
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds });
    console.debug("[cloaked] navigation rules deferred until site access is granted");
    return 0;
  }

  const addRules = denylist.slice(0, MAX_RULES).map((entry, i) => {
    const host = typeof entry === "string" ? entry : entry.host;
    const reason = typeof entry === "string" ? "" : entry.evidence || "";
    const target =
      `/interstitial.html?h=${encodeURIComponent(host)}` +
      (reason ? `&r=${encodeURIComponent(reason.slice(0, 180))}` : "");
    return {
      id: RULE_ID_BASE + i,
      priority: 1,
      action: { type: "redirect", redirect: { extensionPath: target } },
      condition: {
        urlFilter: `||${host}^`,
        resourceTypes: ["main_frame"],
      },
    };
  });

  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
  return addRules.length;
}

export async function sync(askOffscreen) {
  const policy = await getPolicy();
  const patch = {};

  // Remote Config first: if the kill switch is on, enforcement is downgraded
  // before anything else in this cycle takes effect.
  const config = await askOffscreen("FETCH_CONFIG", {}, 10000).catch(() => null);
  if (config?.ok) {
    patch.killSwitch = Boolean(config.killSwitch);
    if (config.thresholds) patch.thresholds = { ...policy.thresholds, ...config.thresholds };
    if (config.weights && Object.keys(config.weights).length) patch.weights = config.weights;
  }

  const pack = await fetchPack(policy.packVersion);
  if (pack) {
    patch.packVersion = pack.version;
    if (Array.isArray(pack.allowlist)) patch.allowlist = pack.allowlist;
    // An object, not an array: weightOf() indexes this by signal id. The
    // array check here silently no-opped every pack-supplied weight.
    if (pack.weights && typeof pack.weights === "object" && !Array.isArray(pack.weights)) {
      patch.weights = pack.weights;
    }
    if (pack.thresholds) patch.thresholds = { ...policy.thresholds, ...pack.thresholds };
  }

  let denylist = (pack?.denylist || []).map((h) => ({ host: h, evidence: "Listed by a curated threat feed" }));

  const threats = await fetchThreats(askOffscreen, policy.lastThreatSync || null).catch(() => null);
  if (Array.isArray(threats)) {
    const now = Date.now();
    const live = threats.filter((t) => !t.expires_at || new Date(t.expires_at).getTime() > now);
    // Only tier-3 entries block at navigation. Interlock-tier entries are
    // advisory and are applied when the page is actually visited.
    denylist = denylist.concat(live.filter((t) => t.tier >= 3).map((t) => ({ host: t.host, evidence: t.evidence })));
    patch.interlockList = live.filter((t) => t.tier === 2).map((t) => t.host);
    patch.lastThreatSync = new Date().toISOString();
  }

  const seen = new Set();
  const deduped = denylist.filter((e) => !seen.has(e.host) && seen.add(e.host));

  patch.denylist = deduped.map((e) => e.host);
  patch.denylistDetail = Object.fromEntries(deduped.map((e) => [e.host, e.evidence]));

  patch.lastSyncAt = Date.now();
  await setPolicy(patch);

  // updateDynamicRules is atomic: one malformed host in 15,000 rejects the
  // whole batch and leaves ZERO rules installed. Swallowing that made the
  // first blocking layer fail silently, so the error is surfaced.
  let ruleCount = 0;
  let ruleError = null;
  try {
    ruleCount = await applyRules(deduped);
  } catch (err) {
    ruleError = err?.message || String(err);
    console.warn("[cloaked] navigation rules not applied:", ruleError);
  }

  return {
    packVersion: patch.packVersion || policy.packVersion,
    blocked: deduped.length,
    rules: ruleCount,
    ruleError,
  };
}

export function scheduleSync() {
  // No `when` in the next 30 seconds: Chrome clamps anything below its minimum
  // and warns. The first sync is run directly by the caller instead.
  chrome.alarms.create(SYNC_ALARM, { periodInMinutes: SYNC_PERIOD_MINUTES });
}
