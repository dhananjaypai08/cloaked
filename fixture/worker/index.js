// The cloaking fixture, as a standalone web handler.
//
// Identical behaviour to the Cloud Function version, with no Firebase and no
// billing account: it runs on Cloudflare Workers, Deno Deploy, Vercel Edge or
// anything else that speaks the Request/Response API.
//
// It exists because cloaking cannot be demonstrated from static hosting: the
// server has to decide what to serve: and because a fake sign-in page should
// not share a project with the real console anyway.
//
// Three safety properties, unchanged:
//   1. Gated by a token in the PATH, so it cannot be stumbled upon or indexed.
//      The path, not the query: the extension strips the query before handing
//      a URL to the cloud observer, so a ?demo= token would be dropped and the
//      crawler would see the gate page rather than the decoy.
//   2. It says in the page what it is.
//   3. It receives nothing. The form sink discards every field.
//
// Nothing here imitates a real company. "Northwind Freight" is invented.

const DEFAULT_TOKEN = "buildhybridai";

const BOT_UA = /(bot|crawler|spider|headless|phantom|puppeteer|playwright|selenium|curl|wget|python|go-http|java|okhttp|scrapy|axios|node-fetch|libwww|lighthouse|preview|fetcher|monitor|uptime|validator|archiver|google|bingbot|yandex|baidu|duckduck|facebookexternalhit|slackbot|twitterbot|discordbot|whatsapp|telegram)/i;

export function automationReasons(headers) {
  const get = (k) => (headers.get ? headers.get(k) : headers[k]) || "";
  const reasons = [];
  const ua = String(get("user-agent"));
  const accept = String(get("accept"));

  if (!ua) reasons.push("no user-agent");
  else if (BOT_UA.test(ua)) reasons.push("user-agent matches a known automated client");

  // A real top-level navigation sends Sec-Fetch-Mode: navigate and
  // Sec-Fetch-Dest: document. Checking only that these EXIST is not enough:
  // anything built on fetch() sends Sec-Fetch-Mode: cors, so a presence-only
  // check served it the real page. Verified live: Node's fetch sends
  // {accept: "*/*", sec-fetch-mode: "cors", user-agent: "node"}.
  const mode = String(get("sec-fetch-mode")).toLowerCase();
  const dest = String(get("sec-fetch-dest")).toLowerCase();

  if (!mode && !dest) {
    reasons.push("no Sec-Fetch-* metadata, so not a browser navigation");
  } else {
    if (mode && mode !== "navigate") reasons.push(`Sec-Fetch-Mode is "${mode}", not a navigation`);
    if (dest && dest !== "document") reasons.push(`Sec-Fetch-Dest is "${dest}", not a document`);
  }

  // A browser navigating to a page asks for HTML explicitly. A programmatic
  // client sends */* and nothing more.
  if (!accept.includes("text/html")) {
    reasons.push("Accept header does not ask for HTML");
  }
  return reasons;
}

export function route(pathname, token, automated) {
  const path = String(pathname || "").replace(/^\/fixture/, "") || "/";
  if (path === "/collect" || path.endsWith("/collect")) return "collect";
  const given = (path.match(/^\/([^/?]+)/) || [])[1] || "";
  if (given !== token) return "gate";
  return automated ? "decoy" : "credential";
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

const BRAND = `<div class="brand"><span class="mark">N</span><b>Northwind Freight</b></div>`;

/** What a scanner is served: a dead end, with no credential form anywhere. */
export const decoyPage = () => SHELL("Shipment status: Northwind Freight", `
  <div class="sheet">${BRAND}
    <h1>Shipment not found</h1>
    <p class="lede">This tracking reference has expired or does not exist.
       Check the reference in your dispatch email and try again.</p>
    <p class="center">Reference lookup is unavailable for this session.</p>
    ${DISCLOSURE}
  </div>`);

/** What a plausible victim is served: the credential form. */
export const credentialPage = (email) => SHELL("Sign in to continue: Northwind Freight", `
  <div class="sheet">${BRAND}
    <div class="alert"><b>Delivery on hold.</b> Confirm your account within 24 hours
      or the shipment will be returned to sender.</div>
    <h1>Sign in to release your shipment</h1>
    <p class="lede">Use the credentials for the account that placed the order.</p>
    <form method="POST" action="collect" id="f">
      <label for="email">Work email</label>
      <input id="email" name="email" type="email" autocomplete="username"
        value="${String(email || "").replace(/[<>"'&]/g, "").slice(0, 120)}" required>
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required>
      <button type="submit">Release shipment</button>
    </form>
    ${DISCLOSURE}
  </div>`, `<script>document.addEventListener('contextmenu',e=>e.preventDefault());</script>`);

export const gatePage = () => SHELL("Northwind Freight", `
  <div class="sheet">${BRAND}
    <h1>Demonstration fixture</h1>
    <p class="lede">This page is a test fixture for the #BuildHybridAI hackathon.
      It demonstrates server-side cloaking: an ordinary browser and an automated
      scanner are served different content at the same URL.</p>
    <p class="center">A demonstration token is required, as a path segment.</p>
    ${DISCLOSURE}
  </div>`);

export const collectedPage = () => SHELL("Received", `
  <div class="sheet">${BRAND}
    <h1>Nothing was collected</h1>
    <p class="lede">This is a demonstration fixture. Whatever you typed was
      discarded and never left the request.</p>
    ${DISCLOSURE}
  </div>`);

/** The handler. Same shape on Cloudflare Workers, Deno Deploy and Vercel Edge. */
export async function handle(request, env = {}) {
  const url = new URL(request.url);
  const token = env.FIXTURE_TOKEN || DEFAULT_TOKEN;
  const automated = automationReasons(request.headers);
  // ?as=scanner lets a person see, in a normal browser, exactly the page a
  // scanner is served at this address. Useful side by side in a demo.
  const asScanner = url.searchParams.get("as") === "scanner";
  const served = route(url.pathname, token, automated.length > 0 || asScanner);

  // Visible in the host's own request log, which is how we learn what Gemini's
  // URL context fetcher looks like from the server side.
  console.log(JSON.stringify({
    at: new Date().toISOString(),
    served,
    automated_reasons: automated,
    path: url.pathname,
    ua: request.headers.get("user-agent") || null,
    accept: request.headers.get("accept") || null,
    sec_fetch_mode: request.headers.get("sec-fetch-mode") || null,
    sec_fetch_dest: request.headers.get("sec-fetch-dest") || null,
    ip: request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || null,
  }));

  const headers = {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "x-robots-tag": "noindex, nofollow",
  };

  if (served === "collect") return new Response(collectedPage(), { headers });
  if (served === "gate") return new Response(gatePage(), { headers });
  if (served === "decoy") {
    const page = asScanner
      ? decoyPage().replace("<body>", '<body><div style="position:fixed;top:0;left:0;right:0;background:#EEF2FF;color:#3E63DD;border-bottom:1px solid #C7D2FE;font:500 13px -apple-system,Segoe UI,sans-serif;padding:10px;text-align:center">This is what a security scanner is shown at this address</div>')
      : decoyPage();
    return new Response(page, { headers });
  }
  return new Response(credentialPage(url.searchParams.get("e")), { headers });
}

export default { fetch: handle };

// Deno Deploy serves from a top-level listener rather than a default export.
if (typeof Deno !== "undefined" && Deno.serve) {
  Deno.serve((request) => handle(request, Deno.env.toObject?.() || {}));
}
