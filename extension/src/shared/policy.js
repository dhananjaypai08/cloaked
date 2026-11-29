// Policy: allowlist, denylist, thresholds and weights.
// Shipped defaults live here; Remote Config and the synced pack override them.

import { DEFAULT_THRESHOLDS } from "./constants.js";
import { registrableDomain } from "./hosts.js";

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

  // Banking and payments: a wrong block here is especially costly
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

  // Crypto: heavily impersonated, so the real hosts matter
  "www.coinbase.com", "accounts.binance.com", "www.binance.com",
  "www.kraken.com", "wallet.coinbase.com", "metamask.io",

  // Telecom and utilities
  "www.verizon.com", "www.att.com", "www.t-mobile.com",
  "www.airtel.in", "www.jio.com", "www.vi.com",
];

// Whole domains we trust, matched by registrable domain, so every subdomain is
// covered (console.cloud.google.com, accounts.google.com, cloud.google.com, ...).
// This is the main defence against false positives on big, legitimate sign-ins.
export const TRUSTED_DOMAINS = new Set([
  "google.com", "googleusercontent.com", "gstatic.com", "withgoogle.com",
  "microsoft.com", "microsoftonline.com", "live.com", "office.com", "azure.com",
  "apple.com", "icloud.com", "amazon.com", "amazonaws.com", "aws.amazon.com",
  "github.com", "githubusercontent.com", "gitlab.com", "bitbucket.org",
  "cloudflare.com", "okta.com", "auth0.com", "onelogin.com", "pingidentity.com",
  "salesforce.com", "atlassian.com", "slack.com", "dropbox.com", "box.com",
  "paypal.com", "stripe.com", "razorpay.com", "meta.com", "facebook.com",
  "instagram.com", "whatsapp.com", "linkedin.com", "x.com", "twitter.com",
  "reddit.com", "netflix.com", "spotify.com", "adobe.com", "notion.so",
  "figma.com", "zoom.us", "shopify.com", "heroku.com", "vercel.com",
  "firebase.google.com", "devpost.com", "openai.com", "anthropic.com",
  // Indian banks and payments, where a false block is most costly
  "hdfcbank.com", "icicibank.com", "sbi.co.in", "onlinesbi.sbi", "axisbank.com",
  "kotak.com", "yesbank.in", "paytm.com", "phonepe.com", "gov.in",
]);

/** True if the host is one we never analyse: allowlisted, user-trusted, or a
 *  subdomain of a trusted provider. */
export function isTrusted(host, policy) {
  if (!host) return false;
  const h = host.toLowerCase();
  if (policy.allowlist?.includes(h)) return true;
  if (policy.userTrusted?.includes(h)) return true;
  return TRUSTED_DOMAINS.has(registrableDomain(h));
}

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
    trusted: isTrusted(host, policy),
    denylistHit: policy.denylist.includes(host),
  };
}
