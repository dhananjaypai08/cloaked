// "What does a scanner get at this address?"
//
// A real server-side fetch, not Gemini's URL context tool. The URL context
// tool reads Google's existing index rather than visiting the page, so for a
// fresh or cloaked address it returns nothing. This fetches the address the
// way an automated scanner would and returns exactly what came back: the
// title, whether it contains a sign-in form, and a safe copy of the HTML the
// console can render.
//
// This is the server's half of the product. Your browser sees one thing; a
// scanner, including this function, sees another. The gap is the detection.

import { onRequest } from "firebase-functions/v2/https";
import { isPrivateHost } from "./hosts.js";

const TIMEOUT_MS = 10000;
const MAX_HTML = 120000;

// Scripts, event handlers and external frames are removed before the HTML is
// sent back, so the console can render it in a sandboxed iframe safely.
function sanitize(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son\w+\s*=\s*'[^']*'/gi, "")
    .replace(/javascript:/gi, "")
    .slice(0, MAX_HTML);
}

async function fetchAs(url, headers) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { redirect: "follow", signal: controller.signal, headers });
    const html = await res.text();
    return {
      ok: true,
      status: res.status,
      final_url: res.url,
      title: (html.match(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i)?.[1] || "").trim(),
      has_sign_in: /<input[^>]+type\s*=\s*["']?password/i.test(html),
      html: sanitize(html),
    };
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, error: err?.name === "AbortError" ? "timeout" : String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

export const scanview = onRequest(
  { region: "us-central1", cors: true, invoker: "public", timeoutSeconds: 30 },
  async (req, res) => {
    const raw = String(req.query.url || "");
    let url;
    try { url = new URL(raw); } catch { res.status(400).json({ ok: false, error: "That is not a valid web address." }); return; }
    if (!["http:", "https:"].includes(url.protocol)) { res.status(400).json({ ok: false, error: "Only http and https addresses." }); return; }
    if (isPrivateHost(url.hostname)) { res.status(400).json({ ok: false, error: "Private and internal addresses cannot be checked." }); return; }

    // An automated scanner: a generic client that does not look like a browser
    // navigation. This is what a phishing kit filters on.
    const scanner = await fetchAs(url.toString(), {
      "user-agent": "CloakedScanner/1.0 (+https://github.com/dhananjaypai08/cloaked)",
      accept: "text/html,application/xhtml+xml",
    });

    res.set("Cache-Control", "no-store");
    res.json({ ok: true, host: url.hostname, scanner });
  }
);
