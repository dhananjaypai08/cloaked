// The fixture must cloak the way a real kit does, or the demo proves nothing:
// a real browser has to get the credential form and an automated client has to
// get the decoy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { automationReasons, looksAutomated } from "../functions/cloak.js";

const CHROME = {
  userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  secFetchMode: "navigate",
  secFetchDest: "document",
};

test("a real Chrome navigation is served the credential form", () => {
  assert.deepEqual(automationReasons(CHROME), []);
  assert.equal(looksAutomated(CHROME), false);
});

test("Safari and Firefox navigations are also treated as real browsers", () => {
  const safari = { ...CHROME, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15" };
  const firefox = { ...CHROME, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0" };
  assert.deepEqual(automationReasons(safari), []);
  assert.deepEqual(automationReasons(firefox), []);
});

test("a bare fetch with no headers is cloaked", () => {
  assert.ok(looksAutomated({}));
});

test("known automated clients are cloaked", () => {
  const agents = [
    "curl/8.7.1",
    "Wget/1.21.4",
    "python-requests/2.32.3",
    "Go-http-client/2.0",
    "node-fetch/1.0",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
    "facebookexternalhit/1.1",
    "Slackbot-LinkExpanding 1.0",
  ];
  for (const userAgent of agents) {
    assert.ok(looksAutomated({ ...CHROME, userAgent }), `${userAgent} should be cloaked`);
  }
});

test("a browser-looking user agent with no Sec-Fetch metadata is still cloaked", () => {
  // This is the case that matters most: a fetcher that spoofs Chrome's UA but
  // does not replay a browser's full navigation headers.
  const spoofed = { userAgent: CHROME.userAgent, accept: CHROME.accept };
  const reasons = automationReasons(spoofed);
  assert.ok(reasons.length > 0);
  assert.match(reasons[0], /Sec-Fetch/);
});

test("a client that does not ask for HTML is cloaked", () => {
  assert.ok(looksAutomated({ ...CHROME, accept: "application/json" }));
});

test("only one Sec-Fetch header is enough to look like a browser", () => {
  assert.deepEqual(automationReasons({ ...CHROME, secFetchMode: undefined }), []);
  assert.deepEqual(automationReasons({ ...CHROME, secFetchDest: undefined }), []);
});
