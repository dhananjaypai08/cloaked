// The vantage differential.
//
// A differing view is NOT proof on its own. Legitimate sites serve crawlers bot
// challenges, login walls, consent pages and regional variants all the time.
// So each test is deliberately narrow, and a fetch that failed is inconclusive
// rather than evidence of anything.

import { IDENTITY_PROVIDERS } from "./constants.js";
import { registrableDomain, sameSite } from "./hosts.js";

const RETRIEVAL_OK = /SUCCESS/i;

/**
 * Did the crawler actually get the page? Anything else means we learned nothing.
 */
export function retrievalSucceeded(retrieved) {
  if (!Array.isArray(retrieved) || retrieved.length === 0) return false;
  return retrieved.some((r) => r.status && RETRIEVAL_OK.test(r.status));
}

/**
 * CLOAKING.
 * Fires only when both halves hold: the device observed a sensitive
 * solicitation, and the crawler was served content without one.
 */
export function detectsCloaking({ deviceView, cloudView, retrieved }) {
  if (!deviceView || !cloudView) return null;
  if (!retrievalSucceeded(retrieved)) {
    return { fired: false, inconclusive: true, why: "the crawler could not retrieve the page" };
  }

  const deviceAsks = (deviceView.solicitation || []).filter((s) => s !== "none");
  const cloudAsks = (cloudView.solicitation || []).filter((s) => s !== "none");

  if (deviceAsks.length === 0) return { fired: false, why: "the device saw no solicitation" };
  if (cloudAsks.length > 0) return { fired: false, why: "the crawler was served the same kind of page" };

  return {
    fired: true,
    signal: "G_CLOAKED",
    why: `your browser was asked for ${deviceAsks.join(", ")}; an automated client was served a page that asks for nothing`,
  };
}

/**
 * IMPERSONATION.
 * The page claims to be an organisation, and the host is not one of that
 * organisation's domains. Stronger than cloaking in one respect: it catches
 * pages that are not cloaked at all.
 *
 * @param {string[]} officialDomains  from the cloud lookup, may be empty
 */
export function detectsImpersonation({ host, deviceView, officialDomains }) {
  if (!deviceView) return null;

  const claimed = (deviceView.claimed_entity || "").trim();
  if (!claimed) return { fired: false, why: "the page claims no identity" };

  const asks = (deviceView.solicitation || []).filter((s) => s !== "none");
  if (asks.length === 0) return { fired: false, why: "nothing sensitive is being asked for" };

  // An SSO page legitimately shows another company's name. Never fire on these.
  if (IDENTITY_PROVIDERS.some((p) => host === p || host.endsWith("." + p))) {
    return { fired: false, why: "host is a known identity provider" };
  }

  if (!Array.isArray(officialDomains) || officialDomains.length === 0) {
    return { fired: false, inconclusive: true, why: "could not establish the brand's real domain" };
  }

  const matches = officialDomains.some((d) => sameSite(host, d) || registrableDomain(host) === registrableDomain(d));
  if (matches) return { fired: false, why: "host belongs to the brand it claims" };

  return {
    fired: true,
    signal: "G_IMPERSONATION",
    why: `the page presents itself as ${claimed}, which does not use this domain`,
  };
}

/** Both tests, plus the signal ids they produce. */
export function compareVantages(input) {
  const cloaking = detectsCloaking(input);
  const impersonation = detectsImpersonation(input);
  const signals = [];
  const why = [];

  if (cloaking?.fired) { signals.push(cloaking.signal); why.push(cloaking.why); }
  if (impersonation?.fired) { signals.push(impersonation.signal); why.push(impersonation.why); }

  return {
    signals,
    why,
    cloaking,
    impersonation,
    inconclusive: Boolean(cloaking?.inconclusive || impersonation?.inconclusive),
  };
}
