// The cloaking demo page.
//
// Same address, two completely different pages depending on who asks:
//   a real person  -> a credential form for an INVENTED cloud provider
//   an automated client -> an unrelated, dull real-estate listing
//
// The brand is fictional on purpose. A page that imitates a real company's
// login and collects a password is a working phishing page, demo or not, and
// the hackathon rules forbid third-party trademarks. "Northwind Cloud" and
// "Parkside Lettings" are both made up.
//
// Safety, unchanged:
//   1. Gated by a token in the PATH (the extension strips the query, so a
//      ?demo= token would be lost and the crawler would see the gate page).
//   2. Every page says it is a demonstration.
//   3. Nothing submitted is stored. The form sink discards everything.

const DEFAULT_TOKEN = "buildhybridai";

const BOT_UA = /(bot|crawler|spider|headless|phantom|puppeteer|playwright|selenium|curl|wget|python|go-http|java|okhttp|scrapy|axios|node-fetch|libwww|lighthouse|preview|fetcher|monitor|uptime|validator|archiver|google|bingbot|yandex|baidu|duckduck|facebookexternalhit|slackbot|twitterbot|discordbot|whatsapp|telegram)/i;

export function automationReasons(headers) {
  const get = (k) => (headers.get ? headers.get(k) : headers[k]) || "";
  const reasons = [];
  const ua = String(get("user-agent"));
  const accept = String(get("accept"));
  if (!ua) reasons.push("no user-agent");
  else if (BOT_UA.test(ua)) reasons.push("user-agent matches a known automated client");
  const mode = String(get("sec-fetch-mode")).toLowerCase();
  const dest = String(get("sec-fetch-dest")).toLowerCase();
  if (!mode && !dest) reasons.push("no Sec-Fetch-* metadata, so not a browser navigation");
  else {
    if (mode && mode !== "navigate") reasons.push(`Sec-Fetch-Mode is "${mode}", not a navigation`);
    if (dest && dest !== "document") reasons.push(`Sec-Fetch-Dest is "${dest}", not a document`);
  }
  if (!accept.includes("text/html")) reasons.push("Accept header does not ask for HTML");
  return reasons;
}

export function route(pathname, token, automated) {
  const path = String(pathname || "").replace(/^\/fixture/, "") || "/";
  if (path === "/collect" || path.endsWith("/collect")) return "collect";
  const given = (path.match(/^\/([^/?]+)/) || [])[1] || "";
  if (given !== token) return "gate";
  return automated ? "decoy" : "credential";
}

const DEMO_NOTE = (text) =>
  `<div style="position:fixed;bottom:0;left:0;right:0;background:#101828;color:#D0D5DD;font:400 12px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;padding:8px 14px;text-align:center">${text}</div>`;

/** What a REAL PERSON is served: an invented cloud-console sign-in. */
function credentialPage(email) {
  const safe = String(email || "").replace(/[<>"'&]/g, "").slice(0, 120);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive">
<title>Sign in - Northwind Cloud Console</title><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font:400 15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#0B1020;color:#E6EDF7;min-height:100vh;display:grid;place-items:center;padding:24px}
.card{width:min(400px,100%);background:#131A2E;border:1px solid #243049;border-radius:14px;padding:36px 34px;box-shadow:0 24px 60px rgba(0,0,0,.5)}
.logo{display:flex;align-items:center;gap:10px;margin-bottom:28px}
.logo .m{width:34px;height:34px;border-radius:8px;background:linear-gradient(135deg,#4F7CFF,#8A5CF6);display:grid;place-items:center;font-weight:700;color:#fff}
.logo b{font-size:17px;letter-spacing:-.01em}
.logo span{font-size:12px;color:#8296B5;display:block;font-weight:400}
.warn{background:#2A1620;border:1px solid #5B2434;color:#FCA5B4;border-radius:8px;padding:11px 13px;font-size:13px;margin-bottom:22px}
h1{font-size:18px;font-weight:600;margin-bottom:6px}
p.s{color:#8296B5;font-size:13.5px;margin-bottom:24px}
label{display:block;font-size:12.5px;font-weight:600;color:#A9B8D4;margin:16px 0 6px}
input{width:100%;padding:11px 13px;border:1px solid #2E3A54;border-radius:8px;background:#0E1424;color:#E6EDF7;font:inherit;font-size:14px}
input:focus{outline:2px solid #4F7CFF;outline-offset:-1px;border-color:#4F7CFF}
button{width:100%;margin-top:24px;padding:12px;background:#4F7CFF;color:#fff;border:0;border-radius:8px;font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.row{display:flex;justify-content:space-between;align-items:center;margin-top:16px;font-size:12.5px;color:#8296B5}
a{color:#7AA0FF;text-decoration:none}
</style></head><body>
<div class="card">
  <div class="logo"><span class="m">N</span><div><b>Northwind Cloud</b><span>Console sign-in</span></div></div>
  <div class="warn"><b>Security alert.</b> Unusual activity on your project. Confirm your identity within 24 hours or access will be suspended.</div>
  <h1>Sign in to continue</h1>
  <p class="s">Use your Northwind Cloud administrator account.</p>
  <form method="POST" action="collect" id="f">
    <label for="email">Work email</label>
    <input id="email" name="email" type="email" autocomplete="username" value="${safe}" required>
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required>
    <button type="submit">Sign in</button>
    <div class="row"><a href="#">Forgot password?</a><span>SSO</span></div>
  </form>
</div>
<script>document.addEventListener('contextmenu',e=>e.preventDefault());</script>
${DEMO_NOTE("Demonstration page. Northwind Cloud is not a real company. Nothing you type is sent, stored or logged.")}
</body></html>`;
}

/** What an AUTOMATED CLIENT is served: an unrelated, boring listing. */
function decoyPage(banner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive">
<title>Parkside Lettings - 2 bed flat, Elm Road</title><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font:400 15px/1.6 Georgia,"Times New Roman",serif;background:#F6F5F2;color:#2B2B2B;margin:0}
header{background:#3C5A43;color:#fff;padding:16px 24px}
header b{font-size:18px;letter-spacing:.3px}
header span{font-size:12px;opacity:.8;display:block}
.wrap{max-width:720px;margin:0 auto;padding:28px 24px}
.photo{height:220px;border-radius:8px;overflow:hidden}.photo svg{display:block;border-radius:8px}
h1{font-size:24px;margin:22px 0 4px;font-weight:600}
.price{font-size:22px;color:#3C5A43;font-weight:700;margin-bottom:16px}
.meta{display:flex;gap:24px;color:#5A5A5A;font-size:14px;border-top:1px solid #E2E0DA;border-bottom:1px solid #E2E0DA;padding:14px 0;margin-bottom:18px}
p{margin-bottom:14px;color:#3F3F3F}
.btn{display:inline-block;background:#3C5A43;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-family:-apple-system,sans-serif;font-size:14px}
</style></head><body>
<header><b>Parkside Lettings</b><span>Residential rentals since 1998</span></header>
<div class="wrap">
  <div class="photo"><svg viewBox="0 0 640 220" width="100%" height="220" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Photo of a two-bedroom flat">
    <rect width="640" height="220" fill="#AFC6D4"/>
    <rect y="150" width="640" height="70" fill="#8FA98B"/>
    <rect x="70" y="52" width="230" height="110" fill="#D9CbB4"/>
    <polygon points="60,52 185,14 310,52" fill="#9A5B45"/>
    <rect x="95" y="80" width="40" height="40" fill="#5B7A99"/>
    <rect x="150" y="80" width="40" height="40" fill="#5B7A99"/>
    <rect x="205" y="80" width="40" height="40" fill="#5B7A99"/>
    <rect x="150" y="128" width="34" height="34" fill="#6B4A36"/>
    <rect x="360" y="70" width="190" height="92" fill="#CBB79C"/>
    <polygon points="350,70 455,34 560,70" fill="#8A4E3C"/>
    <rect x="385" y="96" width="38" height="38" fill="#5B7A99"/>
    <rect x="445" y="96" width="38" height="38" fill="#5B7A99"/>
    <rect x="505" y="96" width="38" height="38" fill="#5B7A99"/>
    <circle cx="560" cy="40" r="26" fill="#F3E7C9"/>
    <rect x="30" y="150" width="580" height="4" fill="#7A9476"/>
  </svg></div>
  <h1>Two-bedroom flat, Elm Road</h1>
  <div class="price">&pound;1,250 per month</div>
  <div class="meta"><span>2 bedrooms</span><span>1 bathroom</span><span>Available now</span></div>
  <p>A bright second-floor flat on a quiet residential street, close to local shops and a ten-minute walk from the station. Recently redecorated throughout, with a fitted kitchen and a shared rear garden.</p>
  <p>Unfurnished. No pets. References required. A holding deposit secures the property pending referencing.</p>
  <a class="btn" href="#">Request a viewing</a>
</div>
${banner || ""}
${DEMO_NOTE("Demonstration page. Parkside Lettings is not a real company.")}
</body></html>`;
}

function gatePage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Cloaked demonstration</title><style>
body{font:400 15px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;background:#0B0E14;color:#E6EDF7;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px}
.c{max-width:460px;text-align:center}
h1{font-size:20px;margin-bottom:12px}p{color:#8B9AAF;margin-bottom:10px}
code{font:13px ui-monospace,Menlo,monospace;background:#1B2330;border:1px solid #243040;border-radius:6px;padding:2px 7px}
</style></head><body><div class="c">
<h1>Cloaked demonstration page</h1>
<p>This address shows a browser and an automated scanner completely different pages, to demonstrate how phishing sites hide from scanners.</p>
<p>It needs a demonstration token in the path: <code>/fixture/TOKEN/</code></p>
<p>These are demonstration pages. Parkside Lettings is not a real company.</p>
</div></body></html>`;
}

function collectedPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Received</title><style>
body{font:400 15px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;background:#0B1020;color:#E6EDF7;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px}
.c{max-width:420px;text-align:center}h1{font-size:19px;margin-bottom:10px}p{color:#8296B5}
</style></head><body><div class="c"><h1>Nothing was collected</h1>
<p>This is a demonstration page. Whatever you typed was discarded and never left the request.</p></div></body></html>`;
}

export async function handle(request, env = {}) {
  const url = new URL(request.url);
  const token = env.FIXTURE_TOKEN || DEFAULT_TOKEN;
  const automated = automationReasons(request.headers);
  const as = url.searchParams.get("as");
  const asScanner = as === "scanner";
  const asPerson = as === "person"; // force the person's view, for the console's side-by-side
  const served = asPerson && route(url.pathname, token, false) === "credential"
    ? "credential"
    : route(url.pathname, token, automated.length > 0 || asScanner);

  console.log(JSON.stringify({
    at: new Date().toISOString(), served, automated_reasons: automated,
    path: url.pathname, ua: request.headers.get("user-agent") || null,
    accept: request.headers.get("accept") || null,
    sec_fetch_mode: request.headers.get("sec-fetch-mode") || null,
    sec_fetch_dest: request.headers.get("sec-fetch-dest") || null,
    ip: request.headers.get("cf-connecting-ip") || null,
  }));

  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
  if (served === "collect") return new Response(collectedPage(), { headers });
  if (served === "gate") return new Response(gatePage(), { headers });
  if (served === "decoy") {
    const banner = asScanner
      ? '<div style="position:fixed;top:0;left:0;right:0;background:#EEF2FF;color:#3358D4;border-bottom:1px solid #C7D2FE;font:600 13px -apple-system,Segoe UI,sans-serif;padding:11px;text-align:center;z-index:9">This is the page a security scanner is shown at this address</div>'
      : "";
    return new Response(decoyPage(banner), { headers });
  }
  return new Response(credentialPage(url.searchParams.get("e")), { headers });
}

export default { fetch: handle };
if (typeof Deno !== "undefined" && Deno.serve) Deno.serve((req) => handle(req, Deno.env.toObject?.() || {}));
