// Independent evidence, gathered server-side.
//
// This is the part a client cannot forge. The extension's own cloud view is
// recorded for the record, but the broadcast decision below uses only what
// this function observed for itself.

import { isPrivateHost, registrableDomain } from "./hosts.js";

const FETCH_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 8;

/**
 * Follow the redirect chain by hand so we can see every hop, the final host and
 * the real status code — none of which the URL context tool exposes.
 *
 * Refuses to fetch anything private: an adjudicator that will fetch arbitrary
 * client-supplied URLs is a server-side request forgery primitive.
 */
export async function probe(url) {
  let current;
  try { current = new URL(url); } catch { return { ok: false, error: "unparseable url" }; }
  if (!["http:", "https:"].includes(current.protocol)) return { ok: false, error: "unsupported scheme" };
  if (isPrivateHost(current.hostname)) return { ok: false, error: "private host refused" };

  const chain = [];
  let status = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (isPrivateHost(current.hostname)) {
      return { ok: false, error: "redirected to a private host", chain, status };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(current.toString(), {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          // A generic client name. Never the user's details.
          "user-agent": "CloakedAdjudicator/0.1 (+https://github.com/dhananjaypai08/cloaked)",
          accept: "text/html,application/xhtml+xml",
        },
      });
    } catch (err) {
      clearTimeout(timer);
      return { ok: false, error: err?.name === "AbortError" ? "timeout" : String(err?.message || err), chain, status };
    }
    clearTimeout(timer);

    status = res.status;
    chain.push({ url: current.toString(), status: res.status });

    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      try { current = new URL(location, current); } catch { break; }
      continue;
    }

    const body = await res.text().catch(() => "");
    return {
      ok: true,
      status,
      chain,
      final_host: current.hostname.toLowerCase(),
      final_url: current.toString(),
      content_type: res.headers.get("content-type") || null,
      body_length: body.length,
      // Did the server-side fetch get a credential form? If it did, this page
      // is not cloaking against us, whatever the device saw.
      has_password_field: /<input[^>]+type\s*=\s*["']?password/i.test(body),
      title: (body.match(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i)?.[1] || "").trim(),
    };
  }
  return { ok: false, error: "too many redirects", chain, status };
}

/**
 * Domain age via RDAP, the free JSON successor to WHOIS.
 * A young domain is not suspicious on its own; it is what stops an established
 * site being broadcast on one uncorroborated cloaking report.
 */
export async function domainAgeDays(host) {
  const domain = registrableDomain(host);
  if (!domain || !domain.includes(".")) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      signal: controller.signal,
      headers: { accept: "application/rdap+json", "user-agent": "CloakedAdjudicator/0.1" },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const reg = (data.events || []).find((e) => e.eventAction === "registration");
    if (!reg?.eventDate) return null;
    const days = (Date.now() - new Date(reg.eventDate).getTime()) / 86400000;
    return Number.isFinite(days) ? Math.round(days) : null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}
