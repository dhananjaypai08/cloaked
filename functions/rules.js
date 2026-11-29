// Broadcast rules. Pure logic, no Firebase imports, so it can be unit-tested
// without a deploy: see test/adjudicate.test.mjs.

import { isPrivateHost, sameSite } from "./hosts.js";

const DAY = 86400000;

// Hosts that must never be broadcast, whatever the sightings say.
const SHARED_PLATFORMS = [
  "google.com", "microsoft.com", "microsoftonline.com", "apple.com", "github.com",
  "gitlab.com", "amazon.com", "amazonaws.com", "cloudflare.com", "okta.com",
  "auth0.com", "salesforce.com", "atlassian.com", "slack.com", "dropbox.com",
  "paypal.com", "facebook.com", "linkedin.com", "x.com", "twitter.com",
];

const ABUSED_INFRA = [
  "pages.dev", "workers.dev", "web.app", "firebaseapp.com", "vercel.app",
  "netlify.app", "glitch.me", "repl.co", "github.io", "r2.dev", "surge.sh",
  "onrender.com", "herokuapp.com", "000webhostapp.com", "ngrok-free.app",
];

const onAbusedInfra = (host) => ABUSED_INFRA.some((d) => host === d || host.endsWith("." + d));
const isSharedPlatform = (host) => SHARED_PLATFORMS.some((d) => sameSite(host, d));

const asks = (view) => (view?.solicitation || []).filter((s) => s && s !== "none");

// Plain words for the evidence sentence shown on the console.
const ASKED_FOR = {
  credential: "a password",
  otp: "a one-time code",
  seed_phrase: "a recovery phrase",
  payment_card: "card details",
  identity_document: "identity documents",
  command_paste: "to paste a command",
  remote_access: "to install remote-access software",
  wallet_signature: "a wallet signature",
};
const describeAsks = (list) => {
  const words = list.map((k) => ASKED_FOR[k] || k);
  return words.length <= 1 ? (words[0] || "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
};

/**
 * Decide what, if anything, to broadcast.
 *
 * The bar is deliberately high and the default is to broadcast nothing. A
 * wrong entry here denies service to a legitimate site on every device that
 * syncs the list, which is worse than a miss.
 */
export function decide({ host, sighting, probeResult, ageDays, corroborations }) {
  const reject = (why) => ({ broadcast: false, why });

  if (isPrivateHost(host)) return reject("private host");
  if (isSharedPlatform(host)) return reject("shared platform: manual review only");

  const deviceAsks = asks(sighting.device_view);
  if (deviceAsks.length === 0) return reject("device observed no solicitation");

  // Three or more distinct users agreeing is its own evidence.
  if (corroborations >= 3) {
    return {
      broadcast: true, class: "community", tier: 3, ttlDays: 7,
      why: `${corroborations} different people reported this site within 24 hours.`,
    };
  }

  // Our own fetch is the ground truth for what a scanner is served.
  if (!probeResult?.ok) return reject(`could not verify independently: ${probeResult?.error || "unknown"}`);

  // A page rendered entirely in script looks identical to a cloaked one from a
  // plain fetch. Refuse to call that cloaking.
  const looksLikeAppShell = !probeResult.has_password_field && probeResult.body_length < 2000;
  if (looksLikeAppShell) return reject("server-side fetch returned an app shell: inconclusive");

  const claimed = (sighting.claimed_entity || "").trim();
  const official = Array.isArray(sighting.official_domains) ? sighting.official_domains : [];
  const impersonates =
    claimed.length > 0 &&
    official.length > 0 &&
    !official.some((d) => sameSite(host, d));

  // Impersonation: the page claims a brand whose real domains we established,
  // and this is not one of them. Catches pages that are not cloaked at all.
  if (impersonates) {
    return {
      broadcast: true, class: "adjudicated", tier: 3, ttlDays: 7,
      why: `The page claims to be ${claimed}, whose real sites are ${official.join(", ")}.`,
    };
  }

  // Cloaking: the device was asked for credentials and our own fetch of the
  // same URL was not. Capped at interlock, not block, while uncorroborated.
  const cloaking = !probeResult.has_password_field;
  if (cloaking) {
    const young = ageDays != null && ageDays < 180;
    if (!young && !onAbusedInfra(host)) {
      return reject("established domain with an uncorroborated cloaking report: manual review");
    }
    return {
      broadcast: true, class: "cloaked-suspect", tier: 2, ttlDays: 3,
      why: `A browser was asked for ${describeAsks(deviceAsks)}. The server fetched the same address and got a page that asks for nothing.`,
    };
  }

  return reject("independent fetch was served the same kind of page");
}
