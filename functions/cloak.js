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

  // Real Chrome always sends these on a top-level navigation.
  if (!headers.secFetchMode && !headers.secFetchDest) {
    reasons.push("no Sec-Fetch-* metadata, so not a browser navigation");
  }
  if (accept && !accept.includes("text/html") && !accept.includes("*/*")) {
    reasons.push("Accept header does not ask for HTML");
  }
  return reasons;
}

export const looksAutomated = (headers) => automationReasons(headers).length > 0;
