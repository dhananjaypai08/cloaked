// The fixture's cloaking decision, kept separate from the Cloud Function so it
// can be tested without a deploy. This mimics what a commodity kit checks —
// deliberately ordinary, because the point is to be representative rather than
// clever.

// Patterns a kit would match on the user agent.
export const BOT_UA = /(bot|crawler|spider|headless|phantom|puppeteer|playwright|selenium|curl|wget|python|go-http|java|okhttp|scrapy|axios|node-fetch|libwww|lighthouse|preview|fetcher|monitor|uptime|validator|archiver|google|bingbot|yandex|baidu|duckduck|facebookexternalhit|slackbot|twitterbot|discordbot|whatsapp|telegram)/i;

/**
 * @param {{userAgent?: string, accept?: string, secFetchMode?: string, secFetchDest?: string}} headers
 * @returns {string[]} reasons this looks automated; empty means it looks like a browser
 */
export function automationReasons(headers = {}) {
  const reasons = [];
  const ua = String(headers.userAgent || "");
  const accept = String(headers.accept || "");

  if (!ua) reasons.push("no user-agent");
  else if (BOT_UA.test(ua)) reasons.push("user-agent matches a known automated client");

  // A real top-level navigation sends Sec-Fetch-Mode: navigate and
  // Sec-Fetch-Dest: document. Checking only that these EXIST is not enough:
  // anything built on fetch() sends Sec-Fetch-Mode: cors, so a presence-only
  // check served it the real page.
  const mode = String(headers.secFetchMode || "").toLowerCase();
  const dest = String(headers.secFetchDest || "").toLowerCase();

  if (!mode && !dest) {
    reasons.push("no Sec-Fetch-* metadata, so not a browser navigation");
  } else {
    if (mode && mode !== "navigate") reasons.push(`Sec-Fetch-Mode is "${mode}", not a navigation`);
    if (dest && dest !== "document") reasons.push(`Sec-Fetch-Dest is "${dest}", not a document`);
  }

  if (!accept.includes("text/html")) {
    reasons.push("Accept header does not ask for HTML");
  }
  return reasons;
}

export const looksAutomated = (headers) => automationReasons(headers).length > 0;

/**
 * Which page should this request be served?
 *
 * Pulled out of the Cloud Function so the demo's correctness can be asserted
 * without a deploy. Getting this wrong does not fail loudly — it just makes
 * the demonstration prove something other than what it claims.
 *
 * @param {string} rawPath  req.path with the /fixture prefix still on it
 * @param {string} demoToken  the configured token
 * @param {boolean} automated  from automationReasons()
 * @returns {"collect"|"gate"|"decoy"|"credential"}
 */
export function route(rawPath, demoToken, automated) {
  const path = String(rawPath || "").replace(/^\/fixture/, "") || "/";

  if (path === "/collect" || path.endsWith("/collect")) return "collect";

  // The token is a PATH segment, not a query parameter: the extension strips
  // the query before handing a URL to the cloud observer, so a ?demo= token
  // would be dropped and the crawler would get the gate page rather than the
  // decoy — making the comparison show a missing token, not cloaking.
  const token = (path.match(/^\/([^/?]+)/) || [])[1] || "";
  if (token !== demoToken) return "gate";

  return automated ? "decoy" : "credential";
}
