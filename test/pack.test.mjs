// Pack invariants. An entry that blocklists a platform or an allowlisted host
// denies service to everything on it, so these are checked on every build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { BUILTIN_ALLOWLIST } from "../extension/src/shared/policy.js";
import { ABUSED_INFRA, SHORTENERS } from "../extension/src/shared/constants.js";
import { isPrivateHost, registrableDomain } from "../extension/src/shared/hosts.js";

const PACK = "console/public/pack.json";
const pack = existsSync(PACK) ? JSON.parse(readFileSync(PACK, "utf8")) : null;
const skip = pack ? false : "no pack built — run: node scripts/build-pack.mjs";

test("the allowlist is well formed and free of duplicates", () => {
  const seen = new Set();
  for (const host of BUILTIN_ALLOWLIST) {
    assert.match(host, /^[a-z0-9.-]+\.[a-z]{2,}$/, `malformed: ${host}`);
    assert.ok(!seen.has(host), `duplicate: ${host}`);
    seen.add(host);
  }
});

test("no allowlisted host ever appears in the denylist", { skip }, () => {
  const deny = new Set(pack.denylist);
  for (const host of pack.allowlist) {
    assert.ok(!deny.has(host), `${host} is on both lists`);
  }
});

test("a bare platform domain is never blocked", { skip }, () => {
  const deny = new Set(pack.denylist);
  for (const platform of [...ABUSED_INFRA, ...SHORTENERS]) {
    assert.ok(!deny.has(platform), `${platform} would block every site on it`);
  }
});

test("no private or malformed host reaches the denylist", { skip }, () => {
  for (const host of pack.denylist) {
    assert.ok(!isPrivateHost(host), `private host in pack: ${host}`);
    assert.match(host, /^[a-z0-9.-]+\.[a-z]{2,}$/, `malformed host in pack: ${host}`);
  }
});

test("well-known services are not blocked", { skip }, () => {
  const deny = new Set(pack.denylist);
  const mustBeSafe = [
    "google.com", "www.google.com", "accounts.google.com", "github.com",
    "login.microsoftonline.com", "paypal.com", "www.paypal.com", "amazon.com",
    "apple.com", "icloud.com", "cloudflare.com", "wikipedia.org",
    "netbanking.hdfcbank.com", "onlinesbi.sbi", "www.icicibank.com",
  ];
  for (const host of mustBeSafe) {
    assert.ok(!deny.has(host), `${host} must never be blocked`);
    assert.ok(!deny.has(registrableDomain(host)), `${registrableDomain(host)} must never be blocked`);
  }
});

test("the pack declares a version and sources", { skip }, () => {
  assert.match(pack.version, /^\d{8}T\d{4}Z$/);
  assert.ok(Array.isArray(pack.sources));
  assert.ok(pack.thresholds.block > pack.thresholds.interlock);
  assert.ok(pack.thresholds.interlock > pack.thresholds.caution);
});
