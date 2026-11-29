// The engine. Runs Firebase AI Logic hybrid inference.
//
// It lives in an offscreen document because a Manifest V3 service worker has no
// DOM, and both the Firebase AI Logic SDK and Chrome's on-device model need a
// document context. The Prompt API is explicitly unavailable in workers.
//
// Everything here is bundled. MV3 forbids remotely hosted code, which is also
// why App Check uses a CustomProvider stub rather than reCAPTCHA: the
// reCAPTCHA providers inject a remote script and get extensions rejected.

import { initializeApp } from "firebase/app";
import { CustomProvider, initializeAppCheck } from "firebase/app-check";
import { getAI, getGenerativeModel, AgentPlatformBackend, InferenceMode } from "firebase/ai";
import { getAuth, signInAnonymously } from "firebase/auth/web-extension";
import { addDoc, collection, doc, getDoc, getDocs, getFirestore, limit, orderBy, query, serverTimestamp, where } from "firebase/firestore";
import { fetchAndActivate, getRemoteConfig, getValue } from "firebase/remote-config";

import { deviceAvailability } from "../shared/engine.js";
import { firebaseConfig, isConfigured } from "../shared/firebase-config.js";
import { CLOUD_MODEL, PERCEPTION_JSON_SCHEMA, crawlerPrompt, parsePerception, perceptionPrompt } from "../shared/schema.js";

// Injected at build time from .env.local; never committed.
const DEBUG_TOKEN = typeof __APPCHECK_DEBUG_TOKEN__ === "string" ? __APPCHECK_DEBUG_TOKEN__ : "";

const MAX_IMAGE_EDGE = 768; // keeps the screenshot well inside the 9,216-token budget

let state = {
  ready: false, error: null, fatal: false, model: null, crawlerModel: null,
  brandModel: null, crawlerFallback: null, deviceModel: null, db: null, auth: null, rc: null,
};

function init() {
  if (state.ready) return state;
  // Only a missing config is permanent. Anything else may be transient: no
  // network at startup, say: so a later call is allowed to try again rather
  // than leaving the engine dead for the life of the document.
  if (state.fatal) return state;
  state.error = null;
  if (!isConfigured()) {
    state.fatal = true;
    state.error = "This build has no Firebase config - see SETUP.md step B2";
    return state;
  }
  try {
    if (DEBUG_TOKEN) self.FIREBASE_APPCHECK_DEBUG_TOKEN = DEBUG_TOKEN;

    const app = initializeApp(firebaseConfig);

    // With a debug token set, the SDK exchanges that token and never calls the
    // provider: but initializeAppCheck still requires one, so this is a stub.
    initializeAppCheck(app, {
      provider: new CustomProvider({
        getToken: () => Promise.resolve({ token: "", expireTimeMillis: Date.now() + 3_600_000 }),
      }),
      isTokenAutoRefreshEnabled: true,
    });

    // firebase/auth/web-extension is the MV3 entry point. Anonymous sign-in
    // works directly in an extension; only the popup and redirect flows need
    // the offscreen-iframe workaround, and we use neither.
    state.auth = getAuth(app);
    state.db = getFirestore(app);

    // Remote Config carries the kill switch and the tuning. Thresholds and
    // weights can change without an extension release, and one flag downgrades
    // every tier to a banner if detection starts misfiring in the field.
    state.rc = getRemoteConfig(app);
    state.rc.settings.minimumFetchIntervalMillis = 30 * 60 * 1000;
    state.rc.defaultConfig = {
      kill_switch: false,
      thresholds: JSON.stringify({ caution: 2, interlock: 5, block: 9 }),
      weights: "{}",
    };

    const ai = getAI(app, { backend: new AgentPlatformBackend("global") });

    state.model = getGenerativeModel(ai, {
      // Prefer the device. The page never leaves the machine when Nano answers.
      mode: InferenceMode.PREFER_ON_DEVICE,
      onDeviceParams: {
        createOptions: {
          expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
          expectedOutputs: [{ type: "text", languages: ["en"] }],
        },
        promptOptions: { responseConstraint: PERCEPTION_JSON_SCHEMA },
      },
      inCloudParams: {
        model: "gemini-3.5-flash-lite",
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: PERCEPTION_JSON_SCHEMA,
          temperature: 0,
        },
      },
    });

    // Full page content goes ONLY to this one. It cannot fall back to the cloud.
    state.deviceModel = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_ON_DEVICE,
      onDeviceParams: {
        createOptions: {
          expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
          expectedOutputs: [{ type: "text", languages: ["en"] }],
        },
        promptOptions: { responseConstraint: PERCEPTION_JSON_SCHEMA },
      },
    });

    // The SECOND OBSERVER. Same SDK, same schema, opposite vantage: this one is
    // pinned to the cloud and looks at the URL from outside, the way a scanner
    // would. The gap between what it is served and what Nano saw on the device
    // is the cloaking signal.
    //
    // urlContext alone reads an internal index cache first, which would quietly
    // make the "crawler view" stale rather than live. Firebase documents that
    // pairing it with Search grounding forces a real fetch every time, so both
    // tools are enabled on purpose.
    //
    // No responseSchema here: combining the URL context tool with a response
    // schema is not documented as supported, and parsePerception is defensive
    // enough to handle a text answer.
    state.crawlerModel = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: CLOUD_MODEL,
        tools: [{ urlContext: {} }, { googleSearch: {} }],
        generationConfig: { temperature: 0 },
      },
    });

    // Used when Search grounding is refused, which it can be on the free tier.
    state.crawlerFallback = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: CLOUD_MODEL,
        tools: [{ urlContext: {} }],
        generationConfig: { temperature: 0 },
      },
    });

    state.brandModel = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: CLOUD_MODEL,
        tools: [{ googleSearch: {} }],
        generationConfig: { temperature: 0 },
      },
    });

    state.ready = true;
  } catch (err) {
    state.error = err?.message || String(err);
    if (/no Firebase config/i.test(state.error)) state.fatal = true;
  }
  return state;
}

/** Downscale the tab capture: fewer tokens, lower latency, same verdict. */
async function toImagePart(dataUrl) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob);

  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  // JPEG: the on-device path accepts JPEG and PNG only.
  const out = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 });
  const base64 = await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(",")[1]);
    fr.onerror = reject;
    fr.readAsDataURL(out);
  });

  return { type: "inlineData", inlineData: { data: base64, mimeType: "image/jpeg" } };
}

/**
 * What the cloud fallback is allowed to see: the shape of the page, never its
 * content. Field types, where forms post, redirects and script counts stay;
 * the visible text and the title go.
 */
function redactDigest(digest) {
  const { visible_text, title, ...rest } = digest || {};
  return { ...rest, redacted: true };
}

/**
 * Hybrid inference, routed explicitly.
 *
 *   Gemini Nano available  -> ONLY_ON_DEVICE with the screenshot and full text.
 *                             ONLY, so the SDK can never quietly fall back and
 *                             ship the screenshot to the cloud.
 *   Nano missing or failed -> PREFER_ON_DEVICE with a redacted summary and no
 *                             image, which the SDK serves from the cloud.
 *
 * Leaving this to PREFER_ON_DEVICE alone would have sent the screenshot and
 * the page text to the cloud on every machine without Nano.
 */
async function perceive({ digest, screenshot }) {
  const s = init();
  if (!s.ready) return { ok: false, error: s.error || "engine not ready" };

  const started = performance.now();
  const finish = (result, inputMode) => {
    const response = result.response;
    return {
      ok: true,
      perception: parsePerception(response.text()),
      // Reported by the SDK itself, not inferred by us.
      inferenceSource: response.inferenceSource || null,
      inputMode,
      latencyMs: Math.round(performance.now() - started),
    };
  };

  if ((await deviceAvailability()) === "available") {
    const parts = [perceptionPrompt(digest)];
    if (screenshot) {
      try { parts.push(await toImagePart(screenshot)); }
      catch (e) { console.debug("[cloaked] screenshot dropped:", e?.message); }
    }
    try {
      return finish(await s.deviceModel.generateContent(parts), "full");
    } catch (err) {
      console.debug("[cloaked] on-device inference failed, using a redacted summary:", err?.message);
    }
  }

  try {
    return finish(await s.model.generateContent(perceptionPrompt(redactDigest(digest))), "redacted");
  } catch (err) {
    return { ok: false, error: err?.message || String(err), latencyMs: Math.round(performance.now() - started) };
  }
}

/**
 * Which domains does this brand actually use? Grounded in Search, because a
 * model's memory of a brand's domains is exactly the kind of thing that goes
 * stale and gets a legitimate site blocked.
 */
async function brandDomains({ entity }) {
  const s = init();
  if (!s.ready || !entity) return { ok: false, domains: [] };
  try {
    const result = await s.brandModel.generateContent(
      `What are the official web domains of the organisation "${entity}"?\n\n` +
      `Answer with a JSON array of bare hostnames, most canonical first, at most 6. ` +
      `Example: ["example.com","example.co.uk"]. ` +
      `If you cannot establish this with confidence, answer exactly [].`
    );
    const text = result.response.text() || "";
    const m = text.match(/\[[\s\S]*?\]/);
    if (!m) return { ok: true, domains: [] };
    const parsed = JSON.parse(m[0]);
    const domains = (Array.isArray(parsed) ? parsed : [])
      .filter((d) => typeof d === "string")
      .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
      .filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d))
      .slice(0, 6);
    return { ok: true, domains };
  } catch (err) {
    return { ok: false, domains: [], error: err?.message || String(err) };
  }
}

/** A minimised sighting. Never page content, a screenshot, or the query string. */
async function reportSighting({ sighting }) {
  const s = init();
  if (!s.ready) return { ok: false, error: s.error };
  try {
    if (!s.auth.currentUser) await signInAnonymously(s.auth);
    // The anonymous uid is attached so the adjudicator can count DISTINCT
    // reporters. Without it, three reloads by one person read as three
    // independent devices agreeing, which is enough to block a host for
    // everyone. The security rules bind this to the caller, so it cannot be
    // forged from a client.
    await addDoc(collection(s.db, "sightings"), {
      ...sighting,
      reporter: s.auth.currentUser.uid,
      at: serverTimestamp(),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

/** Kill switch and tuning. Falls back to the shipped defaults on any failure. */
async function fetchConfig() {
  const s = init();
  if (!s.ready) return { ok: false, error: s.error };
  try {
    await fetchAndActivate(s.rc);
    const json = (key, fallback) => {
      try { return JSON.parse(getValue(s.rc, key).asString()) ?? fallback; }
      catch { return fallback; }
    };
    return {
      ok: true,
      killSwitch: getValue(s.rc, "kill_switch").asBoolean(),
      thresholds: json("thresholds", null),
      weights: json("weights", null),
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

/**
 * The server's verdict on one site, read on demand.
 *
 * The periodic sync runs every 30 minutes, so without this a site confirmed a
 * minute ago would reach other browsers half an hour later. One document read
 * by id, only when a page is already asking for credentials.
 */
async function threatForHost({ host }) {
  const s = init();
  if (!s.ready) return { ok: false, error: s.error };
  try {
    if (!s.auth.currentUser) await signInAnonymously(s.auth);
    const snap = await getDoc(doc(s.db, "threats", host));
    if (!snap.exists()) return { ok: true, threat: null };
    const v = snap.data();
    const expires = v.expires_at?.toDate?.()?.getTime?.() ?? null;
    if (expires && expires < Date.now()) return { ok: true, threat: null };
    return { ok: true, threat: { class: v.class, tier: v.tier, evidence: v.evidence || "" } };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

/** Pull threats the adjudicator has written since the last sync. */
async function syncThreats({ since }) {
  const s = init();
  if (!s.ready) return { ok: false, error: s.error, threats: [] };
  try {
    if (!s.auth.currentUser) await signInAnonymously(s.auth);
    const constraints = [orderBy("updated_at", "desc"), limit(500)];
    if (since) constraints.unshift(where("updated_at", ">", new Date(since)));
    const snap = await getDocs(query(collection(s.db, "threats"), ...constraints));
    const threats = snap.docs.map((d) => {
      const v = d.data();
      return {
        host: v.host || d.id,
        tier: typeof v.tier === "number" ? v.tier : 3,
        class: v.class || "adjudicated",
        evidence: v.evidence || "",
        expires_at: v.expires_at?.toDate?.()?.toISOString?.() || v.expires_at || null,
      };
    });
    return { ok: true, threats };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), threats: [] };
  }
}

/**
 * Ask the cloud what an automated client is served at this URL.
 * Returns the same schema the on-device observer fills.
 */
async function crawlerView({ url }) {
  const s = init();
  if (!s.ready) return { ok: false, error: s.error || "engine not ready" };

  const started = performance.now();
  try {
    let result;
    try {
      result = await s.crawlerModel.generateContent(crawlerPrompt(url));
    } catch (err) {
      // Search grounding has its own quota, and on the free tier it can be
      // refused while the URL context tool itself still works. Falling back to
      // urlContext alone keeps the second vantage alive; the cost is that the
      // fetch may be served from an index cache rather than live, which the
      // retrieval status below still reports honestly.
      if (!s.crawlerFallback) throw err;
      console.debug("[cloaked] search grounding unavailable, retrying with urlContext alone");
      result = await s.crawlerFallback.generateContent(crawlerPrompt(url));
    }
    const response = result.response;
    const perception = parsePerception(response.text());

    // What the tool actually managed to retrieve. A failed or blocked fetch is
    // INCONCLUSIVE, never evidence that the page is benign.
    const meta = response.candidates?.[0]?.urlContextMetadata
      || response.candidates?.[0]?.url_context_metadata
      || null;
    const retrieved = (meta?.urlMetadata || meta?.url_metadata || []).map((m) => ({
      url: m.retrievedUrl || m.retrieved_url || null,
      status: m.urlRetrievalStatus || m.url_retrieval_status || null,
    }));

    return {
      ok: true,
      perception,
      retrieved,
      inferenceSource: response.inferenceSource || "IN_CLOUD",
      latencyMs: Math.round(performance.now() - started),
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), latencyMs: Math.round(performance.now() - started) };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== "offscreen") return;

  switch (msg.type) {
    case "PERCEIVE":
      perceive(msg.payload)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    case "CRAWLER_VIEW":
      crawlerView(msg.payload)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    case "BRAND_DOMAINS":
      brandDomains(msg.payload)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    case "REPORT_SIGHTING":
      reportSighting(msg.payload)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    case "SYNC_THREATS":
      syncThreats(msg.payload)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    case "THREAT_FOR_HOST":
      threatForHost(msg.payload)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    case "FETCH_CONFIG":
      fetchConfig()
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    case "DEVICE_AVAILABILITY":
      // Availability is a property of the browser, so it is answered even when
      // the Firebase engine failed to start.
      deviceAvailability()
        .then((availability) => {
          const s = init();
          sendResponse({ ok: true, availability, engine: s.ready ? "ready" : "error", error: s.error });
        })
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    default:
      return false;
  }
});

