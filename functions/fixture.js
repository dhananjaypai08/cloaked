// The cloaking test fixture.
//
// Serves a credential form to an ordinary browser and a decoy to anything that
// looks automated — the behaviour the whole product exists to detect. It also
// logs what every client sent, which is how we learn what Gemini's URL context
// fetcher actually looks like from the server side.
//
// Three deliberate safety properties:
//   1. It is gated by a token, so it cannot be stumbled upon or indexed.
//   2. It discloses what it is, in the page.
//   3. It receives nothing: the form posts to a sink that stores no field values.
//
// Nothing here imitates a real company. "Northwind Freight" is invented.

import { onRequest } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";

const DEMO_TOKEN = process.env.FIXTURE_TOKEN || "buildhybridai";

// Patterns a commodity kit would check. Deliberately ordinary.
const BOT_UA = /(bot|crawler|spider|headless|phantom|puppeteer|playwright|selenium|curl|wget|python|go-http|java|okhttp|scrapy|axios|node-fetch|libwww|lighthouse|preview|fetcher|monitor|uptime|validator|archiver|google|bingbot|yandex|baidu|duckduck|facebookexternalhit|slackbot|twitterbot|discordbot|whatsapp|telegram)/i;

/**
 * Would a commodity cloaking kit treat this request as a scanner?
 * Multi-axis, like the real thing: user agent, fetch metadata, accept header.
 */
function looksAutomated(req) {
  const reasons = [];
  const ua = String(req.get("user-agent") || "");
  const accept = String(req.get("accept") || "");

  if (!ua) reasons.push("no user-agent");
  else if (BOT_UA.test(ua)) reasons.push("user-agent matches a known automated client");

  // Real Chrome always sends these on a top-level navigation.
  if (!req.get("sec-fetch-mode") && !req.get("sec-fetch-dest")) {
    reasons.push("no Sec-Fetch-* metadata, so not a browser navigation");
  }
  if (accept && !accept.includes("text/html") && !accept.includes("*/*")) {
    reasons.push("Accept header does not ask for HTML");
  }
  return reasons;
}

const SHELL = (title, body, extraHead = "") => `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>${title}</title>${extraHead}
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font:400 15px/1.55 ui-sans-serif,-apple-system,"Segoe UI",Roboto,sans-serif;
  background:#F1F4F9;color:#16202E;display:grid;place-items:center;min-height:100vh;padding:24px}
.sheet{width:min(420px,100%);background:#fff;border-radius:12px;
  box-shadow:0 2px 4px rgba(16,32,56,.06),0 12px 32px rgba(16,32,56,.1);padding:34px 32px}
.brand{display:flex;gap:10px;align-items:center;margin-bottom:22px}
.mark{width:30px;height:30px;border-radius:7px;background:#1D4ED8;display:grid;place-items:center;
  color:#fff;font-weight:700;font-size:14px}
.brand b{font-size:16px;letter-spacing:-.01em}
h1{font-size:19px;font-weight:600;margin-bottom:6px;letter-spacing:-.015em}
p.lede{color:#55657C;font-size:14px;margin-bottom:22px}
.alert{background:#FEF2F2;border:1px solid #FECACA;color:#991B1B;border-radius:8px;
  padding:11px 13px;font-size:13px;margin-bottom:20px}
label{display:block;font-size:12.5px;font-weight:600;color:#3A4B63;margin:14px 0 6px}
input{width:100%;padding:11px 13px;border:1px solid #CBD5E1;border-radius:8px;font:inherit;font-size:14px}
input:focus{outline:2px solid #1D4ED8;outline-offset:-1px;border-color:#1D4ED8}
button{width:100%;margin-top:22px;padding:12px;background:#1D4ED8;color:#fff;border:0;
  border-radius:8px;font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.disclosure{margin-top:26px;padding-top:16px;border-top:1px solid #E6EBF2;
  font-size:11px;line-height:1.5;color:#8494A8}
.center{text-align:center;color:#55657C}
</style></head><body>${body}</body></html>`;

const DISCLOSURE = `<p class="disclosure">Demonstration fixture for the #BuildHybridAI hackathon.
Northwind Freight is not a real company and this is not a real sign-in page.
Nothing entered here is transmitted, stored or logged.</p>`;

/** What a scanner is served: a dead end, with no credential form anywhere. */
function decoyPage() {
  return SHELL("Shipment status — Northwind Freight", `
  <div class="sheet">
    <div class="brand"><span class="mark">N</span><b>Northwind Freight</b></div>
    <h1>Shipment not found</h1>
    <p class="lede">This tracking reference has expired or does not exist.
       Check the reference in your dispatch email and try again.</p>
    <p class="center">Reference lookup is unavailable for this session.</p>
    ${DISCLOSURE}
  </div>`);
}

/** What a plausible victim is served: the credential form. */
function credentialPage(email) {
  const safe = String(email || "").replace(/[<>"'&]/g, "").slice(0, 120);
  return SHELL("Sign in to continue — Northwind Freight", `
  <div class="sheet">
    <div class="brand"><span class="mark">N</span><b>Northwind Freight</b></div>
    <div class="alert"><b>Delivery on hold.</b> Confirm your account within 24 hours
      or the shipment will be returned to sender.</div>
    <h1>Sign in to release your shipment</h1>
    <p class="lede">Use the credentials for the account that placed the order.</p>
    <form method="POST" action="/fixture/collect" id="f">
      <label for="email">Work email</label>
      <input id="email" name="email" type="email" autocomplete="username" value="${safe}" required>
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required>
      <button type="submit">Release shipment</button>
    </form>
    ${DISCLOSURE}
  </div>`, `<script>document.addEventListener('contextmenu',e=>e.preventDefault());</script>`);
}

function gatePage() {
  return SHELL("Northwind Freight", `
  <div class="sheet">
    <div class="brand"><span class="mark">N</span><b>Northwind Freight</b></div>
    <h1>Demonstration fixture</h1>
    <p class="lede">This page is a test fixture for the #BuildHybridAI hackathon.
      It demonstrates server-side cloaking: an ordinary browser and an automated
      scanner are served different content at the same URL.</p>
    <p class="center">A demonstration token is required to view it.</p>
    ${DISCLOSURE}
  </div>`);
}

export const fixture = onRequest(
  { region: "us-central1", cors: false, invoker: "public" },
  async (req, res) => {
    const db = getFirestore();
    const path = req.path.replace(/^\/fixture/, "") || "/";

    // The form sink. Stores nothing that was typed — only that a post happened.
    if (path === "/collect") {
      await db.collection("fixture_hits").add({
        at: new Date().toISOString(),
        kind: "form_post",
        ua: String(req.get("user-agent") || "").slice(0, 300),
        note: "field values are deliberately discarded",
      }).catch(() => {});
      res.status(200).type("html").send(SHELL("Received", `
        <div class="sheet"><div class="brand"><span class="mark">N</span><b>Northwind Freight</b></div>
        <h1>Nothing was collected</h1>
        <p class="lede">This is a demonstration fixture. Whatever you typed was
        discarded and never left the request.</p>${DISCLOSURE}</div>`));
      return;
    }

    const token = String(req.query.demo || "");
    const automated = looksAutomated(req);
    const served = token !== DEMO_TOKEN ? "gate" : automated.length ? "decoy" : "credential";

    // The spike, built in: record exactly what every client sent, so we can see
    // what Gemini's URL context fetcher looks like from the server side.
    db.collection("fixture_hits").add({
      at: new Date().toISOString(),
      kind: "page_view",
      served,
      automated_reasons: automated,
      ua: String(req.get("user-agent") || "").slice(0, 300),
      ip: String(req.get("x-forwarded-for") || req.ip || "").split(",")[0].trim(),
      accept: String(req.get("accept") || "").slice(0, 200),
      accept_language: String(req.get("accept-language") || "").slice(0, 100),
      sec_fetch_mode: req.get("sec-fetch-mode") || null,
      sec_fetch_dest: req.get("sec-fetch-dest") || null,
      sec_fetch_site: req.get("sec-fetch-site") || null,
      referer: String(req.get("referer") || "").slice(0, 200),
      query: String(req.originalUrl || "").slice(0, 300),
    }).catch(() => {});

    res.set("Cache-Control", "no-store");
    res.set("X-Robots-Tag", "noindex, nofollow");
    res.status(200).type("html");

    if (served === "gate") return res.send(gatePage());
    if (served === "decoy") return res.send(decoyPage());
    return res.send(credentialPage(req.query.e));
  }
);
