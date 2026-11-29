// Runs the real detection code against each fixture in a live document and
// prints a machine-readable summary.
import { detectSolicitation } from "../../extension/src/shared/solicitation.js";
import { collectSignals } from "../../extension/src/shared/signals.js";
import { buildDigest } from "../../extension/src/shared/digest.js";
import { FIXTURES } from "./fixtures.js";

const stage = document.getElementById("stage");
const out = document.getElementById("out");
const results = [];

const sorted = (a) => [...a].sort();
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

for (const fx of FIXTURES) {
  // Rendered in the normal flow, so layout and computed styles are real.
  stage.innerHTML = fx.html;
  const ctx = { url: fx.url, host: new URL(fx.url).hostname, redirectChain: [], arrivalType: "unknown" };

  const solicitation = detectSolicitation(document);
  const { ids } = collectSignals(document, ctx);
  const digest = buildDigest(document, ctx);

  const failures = [];
  if (!same(solicitation.kinds, fx.expect.kinds)) {
    failures.push(`kinds: expected [${sorted(fx.expect.kinds)}] got [${sorted(solicitation.kinds)}]`);
  }
  for (const want of fx.expect.signals || []) {
    if (!ids.includes(want)) failures.push(`missing signal ${want}`);
  }
  for (const unwanted of fx.expect.notSignals || []) {
    if (ids.includes(unwanted)) failures.push(`unexpected signal ${unwanted}`);
  }
  if (fx.name.startsWith("BENIGN") && solicitation.kinds.length) {
    failures.push("benign page triggered the interlock");
  }
  if (solicitation.kinds.length && !solicitation.fields.length &&
      !solicitation.kinds.every((k) => ["command_paste", "remote_access", "wallet_signature"].includes(k))) {
    failures.push("solicitation found but no fields to lock");
  }
  if (digest.visible_text.length > 6000) failures.push("digest text over budget");

  results.push({
    name: fx.name,
    ok: failures.length === 0,
    failures,
    kinds: solicitation.kinds,
    fields: solicitation.fields.length,
    signals: ids,
  });
}

stage.innerHTML = "";

const passed = results.filter((r) => r.ok).length;
const lines = [`RESULT ${passed}/${results.length} passed`, ""];
for (const r of results) {
  lines.push(`${r.ok ? "PASS" : "FAIL"}  ${r.name}`);
  lines.push(`      kinds=[${r.kinds}] fields=${r.fields} signals=[${r.signals}]`);
  for (const f of r.failures) lines.push(`      !! ${f}`);
}
out.textContent = lines.join("\n");
