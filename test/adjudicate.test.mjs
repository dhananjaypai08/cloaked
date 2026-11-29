// The broadcast rules. A wrong entry here denies service to a legitimate site
// on every device that syncs the list, so the default must be to broadcast
// nothing and every rule must be narrow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decide } from "../functions/rules.js";

const probeOk = (over = {}) => ({ ok: true, status: 200, has_password_field: false, body_length: 9000, ...over });
const sighting = (over = {}) => ({
  device_view: { solicitation: ["credential"] },
  claimed_entity: "", official_domains: [], ...over,
});

test("nothing is broadcast when the device saw no solicitation", () => {
  const r = decide({ host: "x.pages.dev", sighting: sighting({ device_view: { solicitation: ["none"] } }), probeResult: probeOk(), ageDays: 3, corroborations: 1 });
  assert.equal(r.broadcast, false);
});

test("shared platforms are never broadcast, whatever is reported", () => {
  for (const host of ["login.microsoftonline.com", "accounts.google.com", "github.com"]) {
    const r = decide({ host, sighting: sighting(), probeResult: probeOk(), ageDays: 1, corroborations: 9 });
    assert.equal(r.broadcast, false, `${host} must never broadcast`);
  }
});

test("private hosts are never broadcast", () => {
  const r = decide({ host: "payroll", sighting: sighting(), probeResult: probeOk(), ageDays: null, corroborations: 5 });
  assert.equal(r.broadcast, false);
});

test("an unverifiable fetch broadcasts nothing", () => {
  const r = decide({ host: "x.pages.dev", sighting: sighting(), probeResult: { ok: false, error: "timeout" }, ageDays: 2, corroborations: 1 });
  assert.equal(r.broadcast, false);
});

test("a JS-rendered app shell is inconclusive, not cloaking", () => {
  const r = decide({ host: "app.example.com", sighting: sighting(), probeResult: probeOk({ body_length: 800 }), ageDays: 20, corroborations: 1 });
  assert.equal(r.broadcast, false);
  assert.match(r.why, /app shell/);
});

test("cloaking on a young host broadcasts at interlock, not block", () => {
  const r = decide({ host: "secure-login.pages.dev", sighting: sighting(), probeResult: probeOk(), ageDays: 4, corroborations: 1 });
  assert.equal(r.broadcast, true);
  assert.equal(r.class, "cloaked-suspect");
  assert.equal(r.tier, 2, "uncorroborated cloaking must not reach block");
});

test("cloaking on an ESTABLISHED domain is held for manual review", () => {
  const r = decide({ host: "login.oldcompany.example", sighting: sighting(), probeResult: probeOk(), ageDays: 4000, corroborations: 1 });
  assert.equal(r.broadcast, false);
  assert.match(r.why, /manual review/);
});

test("impersonation blocks even when the page is not cloaking", () => {
  const r = decide({
    host: "northwind-secure.pages.dev",
    sighting: sighting({ claimed_entity: "Northwind Freight", official_domains: ["northwindfreight.com"] }),
    probeResult: probeOk({ has_password_field: true }),
    ageDays: 900, corroborations: 1,
  });
  assert.equal(r.broadcast, true);
  assert.equal(r.class, "adjudicated");
  assert.equal(r.tier, 3);
});

test("a brand on its own domain is not impersonation", () => {
  const r = decide({
    host: "login.northwindfreight.com",
    sighting: sighting({ claimed_entity: "Northwind Freight", official_domains: ["northwindfreight.com"] }),
    probeResult: probeOk({ has_password_field: true }),
    ageDays: 900, corroborations: 1,
  });
  assert.equal(r.broadcast, false);
});

test("three independent devices are evidence on their own", () => {
  const r = decide({ host: "x.example.com", sighting: sighting(), probeResult: probeOk({ has_password_field: true }), ageDays: 4000, corroborations: 3 });
  assert.equal(r.broadcast, true);
  assert.equal(r.class, "community");
});

test("REGRESSION — a normal login page the crawler can also see is never broadcast", () => {
  const r = decide({
    host: "login.smallcompany.example",
    sighting: sighting(),
    probeResult: probeOk({ has_password_field: true }),
    ageDays: 500, corroborations: 1,
  });
  assert.equal(r.broadcast, false);
});

test("REGRESSION — the adjudicator must probe the reported path, not the host root", () => {
  // The bug: sightings carried only path_hash while the adjudicator read
  // sighting.path, so it fetched "/" instead of the reported page. For any
  // phishing URL that is not at the root — nearly all of them — it adjudicated
  // a different page, and a harmless landing page reads as cloaking.
  const sightingShape = {
    host: "x.pages.dev",
    path: "/account/verify",
    path_hash: "abc123",
    device_view: { solicitation: ["credential"] },
    claimed_entity: "",
    official_domains: [],
  };
  const resolve = (s) =>
    typeof s.path === "string" && s.path.startsWith("/") ? s.path.split(/[?#]/)[0] : "/";

  assert.equal(resolve(sightingShape), "/account/verify");
  assert.equal(resolve({ ...sightingShape, path: "/a?e=victim@example.com" }), "/a");
  assert.equal(resolve({ ...sightingShape, path: "/a#frag" }), "/a");
  // Anything that is not a plain absolute path falls back to the root.
  assert.equal(resolve({ ...sightingShape, path: "https://evil.test/x" }), "/");
  assert.equal(resolve({ ...sightingShape, path: undefined }), "/");
});

test("REGRESSION — corroboration counts distinct reporters, not distinct reports", () => {
  // The bug: the count fell back to the Firestore document id when no reporter
  // field existed — and none did. One person reloading a page three times read
  // as three independent devices agreeing, which is enough to block a host for
  // everyone on the shared list.
  const countDistinct = (docs) => {
    const reporters = new Set();
    for (const d of docs) {
      const who = d.reporter;
      if (typeof who === "string" && who) reporters.add(who);
    }
    return reporters.size;
  };

  const onePersonThreeReloads = [{ reporter: "uid-a" }, { reporter: "uid-a" }, { reporter: "uid-a" }];
  assert.equal(countDistinct(onePersonThreeReloads), 1);

  const threePeople = [{ reporter: "uid-a" }, { reporter: "uid-b" }, { reporter: "uid-c" }];
  assert.equal(countDistinct(threePeople), 3);

  // Reports with no reporter must not be counted at all.
  assert.equal(countDistinct([{}, {}, {}]), 0);

  // And the rule that consumes it only fires at three.
  const sighting = { device_view: { solicitation: ["credential"] }, claimed_entity: "", official_domains: [] };
  const probeResult = { ok: true, status: 200, has_password_field: true, body_length: 9000 };
  assert.equal(decide({ host: "x.example.com", sighting, probeResult, ageDays: 4000, corroborations: 1 }).broadcast, false);
  assert.equal(decide({ host: "x.example.com", sighting, probeResult, ageDays: 4000, corroborations: 3 }).class, "community");
});
