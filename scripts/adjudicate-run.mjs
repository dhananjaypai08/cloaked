// The adjudicator, as a scheduled job.
//
// Same role as the Cloud Function: a sighting from a device only TRIGGERS
// adjudication, and everything that decides what other devices enforce is
// gathered here from sources the reporting client cannot touch. The only
// difference is that this polls instead of being triggered, so entries appear
// within the schedule interval rather than within seconds.
//
// It runs in GitHub Actions rather than Cloud Functions because Functions
// requires a Blaze billing account. The trust property is unchanged: this runs
// on infrastructure no client can reach, with an Admin SDK credential that
// bypasses the security rules, and it does its own fetch and its own RDAP
// lookup rather than believing anything a device reported.
//
// Usage: GOOGLE_APPLICATION_CREDENTIALS=sa.json node scripts/adjudicate-run.mjs

import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { readFileSync } from "node:fs";

import { domainAgeDays, probe } from "../functions/evidence.js";
import { decide } from "../functions/rules.js";

const DAY = 86400000;
const BATCH = Number(process.env.ADJUDICATE_BATCH || 25);
const DRY_RUN = process.argv.includes("--dry-run");

function credentials() {
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (inline) return cert(JSON.parse(inline));
  const path = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (path) return cert(JSON.parse(readFileSync(path, "utf8")));
  throw new Error("No credentials: set FIREBASE_SERVICE_ACCOUNT or GOOGLE_APPLICATION_CREDENTIALS");
}

initializeApp({ credential: credentials() });
const db = getFirestore();

// Sightings that have not been adjudicated yet.
//
// NOT where("adjudicated_at", "==", null). In Firestore that matches only
// documents where the field EXISTS and is null, and a browser never writes the
// field at all, so that query returned nothing however many sightings there
// were. Read the most recent and filter in code instead.
const recent = await db.collection("sightings").orderBy("at", "desc").limit(200).get();
const pending = { docs: recent.docs.filter((d) => !d.get("adjudicated_at")).slice(0, BATCH) };

console.log(`sightings: ${recent.size} recent, ${pending.docs.length} pending`);

if (!pending.docs.length) {
  console.log(recent.size
    ? "nothing pending: every recent sighting is already adjudicated"
    : "no sightings at all: is telemetry on in the extension, and anonymous auth on in Firebase?");
  process.exit(0);
}

console.log(`adjudicating ${pending.docs.length} sighting(s)${DRY_RUN ? " (dry run)" : ""}\n`);

let broadcast = 0;
for (const doc of pending.docs) {
  const sighting = doc.data();
  const host = String(sighting.host || "").toLowerCase();
  if (!host) continue;

  // Fetch the page that was actually reported, not the host root: most
  // phishing pages are not at "/", and probing the root adjudicates a
  // different page entirely.
  const path = typeof sighting.path === "string" && sighting.path.startsWith("/")
    ? sighting.path.split(/[?#]/)[0]
    : "/";

  const probeResult = await probe(`https://${host}${path}`);
  const ageDays = await domainAgeDays(host);

  // DISTINCT reporters, not distinct reports: one person reloading three times
  // is not three devices agreeing.
  const since = new Date(Date.now() - DAY);
  const recent = await db.collection("sightings")
    .where("host", "==", host).where("at", ">=", since).limit(50).get()
    .catch(() => null);
  const reporters = new Set();
  if (recent) {
    for (const d of recent.docs) {
      const who = d.get("reporter");
      if (typeof who === "string" && who) reporters.add(who);
    }
  }

  const verdict = decide({ host, sighting, probeResult, ageDays, corroborations: reporters.size });
  console.log(`${host}${path}`);
  console.log(`  probe ${probeResult.ok ? `HTTP ${probeResult.status}, password field: ${probeResult.has_password_field}` : `failed: ${probeResult.error}`}`);
  console.log(`  age ${ageDays ?? "unknown"} days, ${reporters.size} distinct reporter(s)`);
  console.log(`  -> ${verdict.broadcast ? `BROADCAST ${verdict.class} tier ${verdict.tier}` : "no broadcast"}: ${verdict.why}\n`);

  if (DRY_RUN) continue;

  await db.collection("cloud_views").add({
    host, at: FieldValue.serverTimestamp(), probe: probeResult, age_days: ageDays,
    client_cloud_view: sighting.cloud_view || null,
    client_retrieval: sighting.cloud_retrieval || null,
  }).catch((e) => console.warn("  cloud_view write failed:", e.message));

  if (verdict.broadcast) {
    await db.collection("threats").doc(host).set({
      host,
      class: verdict.class,
      tier: verdict.tier,
      evidence: verdict.why,
      claimed_entity: sighting.claimed_entity || null,
      age_days: ageDays,
      probe_status: probeResult.status ?? null,
      probe_title: probeResult.title ?? null,
      first_seen: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
      expires_at: new Date(Date.now() + verdict.ttlDays * DAY),
      sightings: FieldValue.increment(1),
    }, { merge: true });
    broadcast++;
  } else {
    await db.collection("review_queue").doc(host).set({
      host, why: verdict.why, age_days: ageDays,
      last_seen: FieldValue.serverTimestamp(),
      sightings: FieldValue.increment(1),
    }, { merge: true }).catch(() => {});
  }

  await doc.ref.update({ adjudicated_at: FieldValue.serverTimestamp() }).catch(() => {});
}

console.log(`done: ${broadcast} host(s) broadcast`);
