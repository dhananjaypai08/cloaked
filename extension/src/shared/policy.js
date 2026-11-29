// Policy: allowlist, denylist, thresholds and weights.
// Shipped defaults live here; Remote Config and the synced pack override them.

import { DEFAULT_THRESHOLDS } from "./constants.js";

const KEY = "cloaked.policy";

// Hosts where a credential prompt is expected and legitimate. The allowlist is
// a hard veto, so it is kept to hosts that genuinely own a sign-in flow rather
// than every popular site. The curated pack extends this at runtime.
export const BUILTIN_ALLOWLIST = [
  // Identity providers and major platforms
  "accounts.google.com", "login.microsoftonline.com", "login.live.com",
  "appleid.apple.com", "idmsa.apple.com", "www.icloud.com",
  "github.com", "gitlab.com", "bitbucket.org", "id.atlassian.com",
  "auth0.com", "okta.com", "login.okta.com", "onelogin.com",
  "signin.aws.amazon.com", "login.salesforce.com", "slack.com",
  "login.yahoo.com", "login.aol.com", "secure.login.gov",

  // Consumer services
  "www.amazon.com", "www.amazon.in", "www.amazon.co.uk",
  "www.paypal.com", "www.netflix.com", "www.spotify.com",
  "www.dropbox.com", "www.box.com", "www.linkedin.com",
  "www.facebook.com", "www.instagram.com", "x.com", "twitter.com",
  "www.reddit.com", "www.pinterest.com", "www.twitch.tv",
  "www.ebay.com", "www.etsy.com", "www.booking.com", "www.airbnb.com",
  "www.uber.com", "www.flipkart.com", "www.myntra.com", "www.swiggy.com",
  "www.zomato.com", "www.makemytrip.com",

  // Developer and work tools
  "app.slack.com", "www.notion.so", "www.figma.com", "app.asana.com",
  "trello.com", "linear.app", "vercel.com", "dashboard.heroku.com",
  "console.cloud.google.com", "portal.azure.com", "console.firebase.google.com",
  "npmjs.com", "www.npmjs.com", "pypi.org", "hub.docker.com",
  "stackoverflow.com", "www.cloudflare.com", "dash.cloudflare.com",

  // Banking and payments — a wrong block here is especially costly
  "www.chase.com", "www.bankofamerica.com", "www.wellsfargo.com",
  "www.citi.com", "www.capitalone.com", "www.usbank.com",
  "www.hsbc.co.uk", "www.barclays.co.uk", "www.lloydsbank.com",
  "www.natwest.com", "www.santander.co.uk", "www.revolut.com",
  "www.wise.com", "www.monzo.com",
  "netbanking.hdfcbank.com", "www.hdfcbank.com",
  "www.icicibank.com", "infinity.icicibank.com",
  "www.sbi.co.in", "retail.onlinesbi.sbi", "onlinesbi.sbi",
  "www.axisbank.com", "retail.axisbank.co.in",
  "www.kotak.com", "netbanking.kotak.com",
  "www.yesbank.in", "www.idfcfirstbank.com", "www.pnbindia.in",
  "www.bankofbaroda.in", "www.canarabank.com", "www.unionbankofindia.co.in",
  "www.phonepe.com", "paytm.com", "www.paytm.com", "razorpay.com",
  "dashboard.razorpay.com", "www.stripe.com", "dashboard.stripe.com",

  // Government and tax
  "www.incometax.gov.in", "eportal.incometax.gov.in", "www.uidai.gov.in",
  "www.gov.uk", "www.irs.gov", "www.ssa.gov", "www.gst.gov.in",

  // Crypto — heavily impersonated, so the real hosts matter
  "www.coinbase.com", "accounts.binance.com", "www.binance.com",
  "www.kraken.com", "wallet.coinbase.com", "metamask.io",

  // Telecom and utilities
  "www.verizon.com", "www.att.com", "www.t-mobile.com",
  "www.airtel.in", "www.jio.com", "www.vi.com",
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
