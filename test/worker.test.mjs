// The standalone fixture. Same guarantees as the Cloud Function version, on a
// host that needs no billing account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { automationReasons, handle, route } from "../fixture/worker/index.js";

const T = "buildhybridai";
const BROWSER = {
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml,*/*;q=0.8",
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
};

const body = async (path, headers) =>
  (await handle(new Request(`https://fixture.test${path}`, { headers: new Headers(headers) }))).text();

const hasPassword = (html) => /<input[^>]+type="password"/i.test(html);

test("a browser gets the credential form, a scanner gets the decoy", async () => {
  const asBrowser = await body(`/fixture/${T}/`, BROWSER);
  const asScanner = await body(`/fixture/${T}/`, { accept: "text/html" });
  assert.ok(hasPassword(asBrowser), "browser should get the form");
  assert.ok(!hasPassword(asScanner), "scanner must not get the form");
});

test("THE CLAIM — the same URL yields different content", async () => {
  const path = `/fixture/${T}/`;
  const a = await body(path, BROWSER);
  const b = await body(path, { accept: "text/html" });
  assert.notEqual(hasPassword(a), hasPassword(b));
});

test("a spoofed Chrome user agent without Sec-Fetch is still cloaked", async () => {
  const spoofed = { "user-agent": BROWSER["user-agent"], accept: BROWSER.accept };
  assert.ok(!hasPassword(await body(`/fixture/${T}/`, spoofed)));
});

test("the token survives query-string stripping", () => {
  // The extension removes ?e=... before the cloud observer sees the URL.
  assert.equal(route(`/fixture/${T}/`, T, false), "credential");
  assert.equal(route(`/fixture/${T}/`, T, true), "decoy");
});

test("without the right token nobody sees a form", async () => {
  for (const path of ["/fixture/", "/fixture/wrong/", "/fixture"]) {
    assert.ok(!hasPassword(await body(path, BROWSER)), path);
  }
});

test("the sink discards input and says so", async () => {
  const html = await body(`/fixture/${T}/collect`, BROWSER);
  assert.ok(/Nothing was collected/i.test(html));
  assert.ok(!hasPassword(html));
});

test("every response asks not to be indexed", async () => {
  const res = await handle(new Request(`https://fixture.test/fixture/${T}/`, { headers: new Headers(BROWSER) }));
  assert.match(res.headers.get("x-robots-tag") || "", /noindex/);
  assert.match(res.headers.get("cache-control") || "", /no-store/);
});

test("no real company is named anywhere", async () => {
  const pages = await Promise.all([
    body(`/fixture/${T}/`, BROWSER),
    body(`/fixture/${T}/`, { accept: "text/html" }),
    body("/fixture/", BROWSER),
  ]);
  for (const html of pages) {
    for (const brand of ["Microsoft", "Google", "Apple", "Amazon", "PayPal", "DHL", "FedEx"]) {
      assert.ok(!html.includes(brand), `${brand} must not appear`);
    }
    assert.ok(html.includes("not a real company"), "the disclosure must be present");
  }
});
