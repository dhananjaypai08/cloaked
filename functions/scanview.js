// "What does a scanner get at this address?"
//
// A real server-side fetch, not Gemini's URL context tool (which reads an
// index rather than visiting the page). This fetches the address the way an
// automated scanner would and returns exactly what came back: the title,
// whether it contains a sign-in form, and the HTML, which the console renders
// so you see the page the scanner was served. Fast and reliable, no headless
// browser to cold-start.

import { onRequest } from "firebase-functions/v2/https";
import { isPrivateHost } from "./hosts.js";

const TIMEOUT_MS = 10000;
const MAX_HTML = 200000;

function withBase(html, baseUrl) {
  const tag = `<base href="${baseUrl.replace(/"/g, "&quot;")}">`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + tag);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => m + "<head>" + tag + "</head>");
  return tag + html;
}

function sanitize(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son\w+\s*=\s*'[^']*'/gi, "")
    .replace(/javascript:/gi, "")
    .slice(0, MAX_HTML);
}

async function fetchAsScanner(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": "CloakedScanner/1.0 (+https://github.com/dhananjaypai08/cloaked)",
        accept: "text/html,application/xhtml+xml",
      },
    });
    const html = await res.text();
    return {
      ok: true,
      status: res.status,
      final_url: res.url,
      title: (html.match(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i)?.[1] || "").trim(),
      has_sign_in: /<input[^>]+type\s*=\s*["']?password/i.test(html),
      // A <base> so the page's own relative stylesheets and images resolve
      // against the real site, which is what makes an arbitrary URL render
      // rather than appearing as unstyled text.
      html: withBase(sanitize(html), res.url),
    };
  } catch (err) {
    return { ok: false, error: err?.name === "AbortError" ? "timeout" : String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

export const scanview = onRequest(
  { region: "us-central1", cors: true, invoker: "public", timeoutSeconds: 20, memory: "256MiB" },
  async (req, res) => {
    const raw = String(req.query.url || "");
    let url;
    try { url = new URL(raw); } catch { res.status(400).json({ ok: false, error: "That is not a valid web address." }); return; }
    if (!["http:", "https:"].includes(url.protocol)) { res.status(400).json({ ok: false, error: "Only http and https addresses." }); return; }
    if (isPrivateHost(url.hostname)) { res.status(400).json({ ok: false, error: "Private and internal addresses cannot be checked." }); return; }

    const scanner = await fetchAsScanner(url.toString());
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, host: url.hostname, scanner });
  }
);
