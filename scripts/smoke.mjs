// Post-deploy smoke test.
//
// Verifies the one claim the whole project rests on, against the LIVE
// deployment: that the same URL serves a credential form to a browser and a
// decoy to an automated client. Everything else here is a prerequisite for
// being able to demonstrate that.
//
// Usage: node scripts/smoke.mjs [--project cloaked-98efd] [--token buildhybridai]

import https from "node:https";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
};

const PROJECT = arg("project", "cloaked-98efd");
const TOKEN = arg("token", "buildhybridai");
const CONSOLE_URL = `https://${PROJECT}.web.app`;
const FIXTURE_HOST = arg("fixture", "cloaked-fixture.web.app");
const FIXTURE = `https://${FIXTURE_HOST}/fixture/${TOKEN}/`;

// What a real Chrome navigation sends. The Sec-Fetch-* headers are the part
// that matters: a fetcher that spoofs the user agent but omits them is still
// treated as automated.
const BROWSER_HEADERS = {
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "accept-language": "en-GB,en;q=0.9",
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
  "sec-fetch-site": "none",
  "upgrade-insecure-requests": "1",
};

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  // Detail only on failure — printing it on a pass made passes read as failures.
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `\n      ${detail}` : ""}`);
};

// Deliberately NOT fetch().
//
// Sec-Fetch-* are forbidden header names in the Fetch spec, so fetch() silently
// overrides them — it sent Sec-Fetch-Mode: cors however the request was built.
// That made it impossible to simulate a browser navigation, and the first
// version of this test reported the fixture as broken when the fixture was
// correct. node:https sends exactly the headers it is given.
async function get(url, headers = {}) {
  return new Promise((resolve) => {
    const req = https.request(url, { headers, timeout: 15000 }, (res) => {
      // Follow one redirect, which is all Hosting or a Worker should need.
      if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        resolve(get(new URL(res.headers.location, url).toString(), headers));
        return;
      }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { body += c; });
      res.on("end", () => resolve({ ok: true, status: res.statusCode, body, type: res.headers["content-type"] }));
    });
    req.on("timeout", () => { req.destroy(); resolve({ ok: false, error: "timeout" }); });
    req.on("error", (err) => resolve({ ok: false, error: String(err?.message || err) }));
    req.end();
  });
}

const hasPasswordField = (html) => /<input[^>]+type\s*=\s*["']?password/i.test(html);

// A page that was never served has no password field either, so "no password
// field" only means anything once we know a real page came back. Without this
// the cloaking checks passed against a 404.
const served = (res) => res.ok && res.status === 200 && typeof res.body === "string" && res.body.length > 200;

console.log(`console  ${CONSOLE_URL}`);
console.log(`fixture  ${FIXTURE}\n`);

// 1. The console is up.
const home = await get(CONSOLE_URL, BROWSER_HEADERS);
check("console responds", home.ok && home.status === 200, home.error || `HTTP ${home.status}`);
check("console is the right page", Boolean(home.body?.includes("Cloaked")), "expected the word Cloaked in the page");

// 2. The pack is served and sane.
const pack = await get(`${CONSOLE_URL}/pack.json`, BROWSER_HEADERS);
let parsed = null;
try { parsed = JSON.parse(pack.body); } catch { /* not json */ }
check("threat pack is served", pack.ok && pack.status === 200, pack.error || `HTTP ${pack.status}`);
check(
  "threat pack has entries and a version",
  Boolean(parsed?.version && Array.isArray(parsed.denylist) && parsed.denylist.length > 100),
  parsed ? `version ${parsed.version}, ${parsed.denylist?.length ?? 0} hosts` : "could not parse pack.json"
);

// 3. The privacy policy is reachable — the Web Store listing needs it.
const privacy = await get(`${CONSOLE_URL}/privacy.html`, BROWSER_HEADERS);
check("privacy policy is published", privacy.ok && privacy.status === 200, privacy.error || `HTTP ${privacy.status}`);

// 4. THE CLAIM: same URL, different content.
const asBrowser = await get(FIXTURE, BROWSER_HEADERS);
check("fixture responds to a browser", asBrowser.ok && asBrowser.status === 200, asBrowser.error || `HTTP ${asBrowser.status}`);
check(
  "a browser is served the credential form",
  served(asBrowser) && hasPasswordField(asBrowser.body),
  served(asBrowser) ? "no password field in the response" : "nothing was served"
);

const asScanner = await get(FIXTURE, { accept: "text/html" }); // no UA, no Sec-Fetch
check(
  "an automated client is served a real page",
  served(asScanner),
  asScanner.error || `HTTP ${asScanner.status}`
);
check(
  "...and that page is the decoy, not the form",
  served(asScanner) && !hasPasswordField(asScanner.body),
  served(asScanner)
    ? (hasPasswordField(asScanner.body) ? "a password field WAS served to the scanner — cloaking is not working" : "")
    : "nothing was served, so this proves nothing"
);

const spoofed = await get(FIXTURE, { "user-agent": BROWSER_HEADERS["user-agent"], accept: BROWSER_HEADERS.accept });
check(
  "a spoofed user agent without Sec-Fetch still gets the decoy",
  served(spoofed) && !hasPasswordField(spoofed.body),
  served(spoofed) ? "this is the case most fetchers fall into" : "nothing was served, so this proves nothing"
);

// 5. The two views actually differ — the thing the product detects.
check(
  "the two vantages disagree",
  served(asBrowser) && served(asScanner) &&
    hasPasswordField(asBrowser.body) !== hasPasswordField(asScanner.body),
  served(asBrowser) && served(asScanner)
    ? "if these agree there is nothing to demonstrate"
    : "one of the two was never served"
);

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
