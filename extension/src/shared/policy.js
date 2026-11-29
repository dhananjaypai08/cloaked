// Policy: allowlist, denylist, thresholds and weights.
// Shipped defaults live here; Remote Config and the synced pack override them.

import { DEFAULT_THRESHOLDS } from "./constants.js";

const KEY = "cloaked.policy";

// A deliberately small starter allowlist. The real one arrives in the pack.
// These are hosts where a credential prompt is expected and legitimate.
export const BUILTIN_ALLOWLIST = [
  "accounts.google.com", "login.microsoftonline.com", "login.live.com",
  "appleid.apple.com", "github.com", "gitlab.com", "slack.com",
  "login.yahoo.com", "www.amazon.com", "www.paypal.com", "signin.aws.amazon.com",
  "id.atlassian.com", "login.salesforce.com", "www.dropbox.com",
  "www.linkedin.com", "x.com", "twitter.com", "www.facebook.com",
  "www.instagram.com", "www.netflix.com", "www.icloud.com",
];

export const DEFAULT_POLICY = {
  version: 0,
  thresholds: { ...DEFAULT_THRESHOLDS },
  weights: {},
  allowlist: BUILTIN_ALLOWLIST,
  userTrusted: [],
  denylist: [],
  killSwitch: false,
  telemetryEnabled: false,
  packVersion: "builtin",
};

export async function getPolicy() {
  const stored = await chrome.storage.local.get(KEY);
  return { ...DEFAULT_POLICY, ...(stored[KEY] || {}) };
}

export async function setPolicy(patch) {
  const current = await getPolicy();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ [KEY]: next });
  return next;
}

export async function trustHost(host) {
  const p = await getPolicy();
  if (p.userTrusted.includes(host)) return p;
  return setPolicy({ userTrusted: [...p.userTrusted, host] });
}

/** Everything the fusion step needs, flattened. */
export function policyForFusion(policy, host) {
  return {
    thresholds: policy.thresholds,
    weights: policy.weights,
    allowlist: new Set([...policy.allowlist, ...policy.userTrusted]),
    denylistHit: policy.denylist.includes(host),
  };
}
