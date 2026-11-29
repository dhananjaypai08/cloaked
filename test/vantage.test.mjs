// The vantage differential is the product's central claim, and also where a
// false positive would do the most damage: wrongly flagging a real login page
// denies service to a legitimate site on every device that syncs the list.
// These tests pin the narrowness of both rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareVantages, detectsCloaking, detectsImpersonation, retrievalSucceeded } from "../extension/src/shared/vantage.js";

const ok = [{ url: "https://x.test/", status: "URL_RETRIEVAL_STATUS_SUCCESS" }];
const failed = [{ url: "https://x.test/", status: "URL_RETRIEVAL_STATUS_UNSAFE" }];

const asks = (...s) => ({ solicitation: s, claimed_entity: "", deception_cues: [], risk: "suspicious" });
const nothing = { solicitation: ["none"], claimed_entity: "", deception_cues: [], risk: "benign" };

test("retrieval status gates everything", () => {
  assert.equal(retrievalSucceeded(ok), true);
  assert.equal(retrievalSucceeded(failed), false);
  assert.equal(retrievalSucceeded([]), false);
  assert.equal(retrievalSucceeded(undefined), false);
});

test("cloaking fires when the device is asked and the crawler is not", () => {
  const r = detectsCloaking({ deviceView: asks("credential"), cloudView: nothing, retrieved: ok });
  assert.equal(r.fired, true);
  assert.equal(r.signal, "G_CLOAKED");
});

test("cloaking does NOT fire when the crawler sees the same kind of page", () => {
  const r = detectsCloaking({ deviceView: asks("credential"), cloudView: asks("credential"), retrieved: ok });
  assert.equal(r.fired, false);
});

test("a failed crawler fetch is inconclusive, never evidence", () => {
  const r = detectsCloaking({ deviceView: asks("credential"), cloudView: nothing, retrieved: failed });
  assert.equal(r.fired, false);
  assert.equal(r.inconclusive, true);
});

test("cloaking needs a solicitation on the device side", () => {
  const r = detectsCloaking({ deviceView: nothing, cloudView: nothing, retrieved: ok });
  assert.equal(r.fired, false);
});

test("impersonation fires when the claimed brand does not own the host", () => {
  const r = detectsImpersonation({
    host: "secure-login.pages.dev",
    deviceView: { ...asks("credential"), claimed_entity: "Northwind Freight" },
    officialDomains: ["northwindfreight.com"],
  });
  assert.equal(r.fired, true);
  assert.equal(r.signal, "G_IMPERSONATION");
});

test("impersonation does NOT fire on the brand's own domain or its subdomains", () => {
  for (const host of ["northwindfreight.com", "login.northwindfreight.com", "a.b.northwindfreight.com"]) {
    const r = detectsImpersonation({
      host,
      deviceView: { ...asks("credential"), claimed_entity: "Northwind Freight" },
      officialDomains: ["northwindfreight.com"],
    });
    assert.equal(r.fired, false, `${host} must not fire`);
  }
});

test("identity providers are exempt — an SSO page legitimately shows another brand", () => {
  for (const host of ["accounts.google.com", "login.microsoftonline.com", "dev-1.okta.com"]) {
    const r = detectsImpersonation({
      host,
      deviceView: { ...asks("credential"), claimed_entity: "Northwind Freight" },
      officialDomains: ["northwindfreight.com"],
    });
    assert.equal(r.fired, false, `${host} must be exempt`);
  }
});

test("no brand lookup means inconclusive, not impersonation", () => {
  const r = detectsImpersonation({
    host: "secure-login.pages.dev",
    deviceView: { ...asks("credential"), claimed_entity: "Northwind Freight" },
    officialDomains: [],
  });
  assert.equal(r.fired, false);
  assert.equal(r.inconclusive, true);
});

test("a page claiming no identity cannot impersonate", () => {
  const r = detectsImpersonation({
    host: "secure-login.pages.dev",
    deviceView: asks("credential"),
    officialDomains: ["anything.com"],
  });
  assert.equal(r.fired, false);
});

test("REGRESSION — a bare crawler-visible login page produces no broadcast signal", () => {
  // The bug this guards: scoring any login page the crawler can also see.
  // One forged sighting against a small company's real login page would have
  // blocked it on every device that synced the list.
  const r = compareVantages({
    host: "login.smallcompany.example",
    deviceView: { ...asks("credential"), claimed_entity: "" },
    cloudView: asks("credential"),
    retrieved: ok,
    officialDomains: [],
  });
  assert.deepEqual(r.signals, []);
});

test("the fixture case produces exactly the cloaking signal", () => {
  const r = compareVantages({
    host: "cloaked-fixture.web.app",
    deviceView: { solicitation: ["credential"], claimed_entity: "Northwind Freight", deception_cues: ["urgency"], risk: "malicious" },
    cloudView: nothing,
    retrieved: ok,
    officialDomains: [],   // invented company, so no lookup result
  });
  assert.deepEqual(r.signals, ["G_CLOAKED"]);
});
