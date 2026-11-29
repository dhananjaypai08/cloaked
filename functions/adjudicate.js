// The adjudicator.
//
// A sighting from a device only ever TRIGGERS this. It never writes to
// threats itself. Everything that decides what other devices enforce is
// gathered here, server-side, from sources the reporting client cannot touch.

import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

import { domainAgeDays, probe } from "./evidence.js";
import { decide } from "./rules.js";

const DAY = 86400000;

export const adjudicate = onDocumentCreated(
  { document: "sightings/{id}", region: "us-central1", timeoutSeconds: 60, memory: "256MiB" },
  async (event) => {
    const sighting = event.data?.data();
    if (!sighting?.host) return;

    const host = String(sighting.host).toLowerCase();
    const db = getFirestore();

    // The client's own cloud view is recorded, never trusted. Written here, by
    // the server, so it cannot be forged from a device.
    // Fetch the page that was actually reported, not the host root: most
    // phishing pages are not at "/", and probing the root would adjudicate a
    // different page entirely.
    const path = typeof sighting.path === "string" && sighting.path.startsWith("/")
      ? sighting.path.split(/[?#]/)[0]
      : "/";
    const probeResult = await probe(`https://${host}${path}`);
    const ageDays = await domainAgeDays(host);

    await db.collection("cloud_views").add({
      host,
      at: FieldValue.serverTimestamp(),
      probe: probeResult,
      age_days: ageDays,
      client_cloud_view: sighting.cloud_view || null,
      client_retrieval: sighting.cloud_retrieval || null,
    }).catch((e) => logger.warn("cloud_view write failed", e));

    // Distinct reporters in the last 24 hours.
    const since = new Date(Date.now() - DAY);
    const recent = await db.collection("sightings")
      .where("host", "==", host).where("at", ">=", since).limit(50).get()
      .catch(() => null);
    // DISTINCT reporters, not distinct documents. Falling back to the document
    // id counted one person reloading three times as three devices agreeing.
    // A sighting with no reporter is not counted at all.
    const reporters = new Set();
    if (recent) {
      for (const doc of recent.docs) {
        const who = doc.get("reporter");
        if (typeof who === "string" && who) reporters.add(who);
      }
    }
    const corroborations = reporters.size;

    const verdict = decide({ host, sighting, probeResult, ageDays, corroborations });
    await event.data.ref.update({ adjudicated_at: FieldValue.serverTimestamp() }).catch(() => {});

    if (!verdict.broadcast) {
      logger.info("no broadcast", { host, why: verdict.why });
      await db.collection("review_queue").doc(host).set({
        host, why: verdict.why, age_days: ageDays,
        last_seen: FieldValue.serverTimestamp(),
        sightings: FieldValue.increment(1),
      }, { merge: true }).catch(() => {});
      return;
    }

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

    logger.info("broadcast", { host, class: verdict.class, tier: verdict.tier });
  }
);
