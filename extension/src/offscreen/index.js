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
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";

import { firebaseConfig, isConfigured } from "../shared/firebase-config.js";
import { PERCEPTION_JSON_SCHEMA, parsePerception, perceptionPrompt } from "../shared/schema.js";

// Injected at build time from .env.local; never committed.
const DEBUG_TOKEN = typeof __APPCHECK_DEBUG_TOKEN__ === "string" ? __APPCHECK_DEBUG_TOKEN__ : "";

const MAX_IMAGE_EDGE = 768; // keeps the screenshot well inside the 9,216-token budget

let state = { ready: false, error: null, model: null, deviceReady: false };

function init() {
  if (state.ready || state.error) return state;
  if (!isConfigured()) {
    state.error = "Firebase config not filled in — see SETUP.md step B2";
    return state;
  }
  try {
    if (DEBUG_TOKEN) self.FIREBASE_APPCHECK_DEBUG_TOKEN = DEBUG_TOKEN;

    const app = initializeApp(firebaseConfig);

    // With a debug token set, the SDK exchanges that token and never calls the
    // provider — but initializeAppCheck still requires one, so this is a stub.
    initializeAppCheck(app, {
      provider: new CustomProvider({
        getToken: () => Promise.resolve({ token: "", expireTimeMillis: Date.now() + 3_600_000 }),
      }),
      isTokenAutoRefreshEnabled: true,
    });

    const ai = getAI(app, { backend: new GoogleAIBackend() });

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

    state.ready = true;
  } catch (err) {
    state.error = err?.message || String(err);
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

async function perceive({ digest, screenshot }) {
  const s = init();
  if (!s.ready) return { ok: false, error: s.error || "engine not ready" };

  const parts = [perceptionPrompt(digest)];
  if (screenshot) {
    try { parts.push(await toImagePart(screenshot)); }
    catch (e) { console.debug("[cloaked] screenshot dropped:", e?.message); }
  }

  const started = performance.now();
  try {
    const result = await s.model.generateContent(parts);
    const response = result.response;
    const perception = parsePerception(response.text());
    return {
      ok: true,
      perception,
      // The SDK reports which side served the response. This is what the popup
      // shows, and what proves hybrid inference is really doing both.
      inferenceSource: response.inferenceSource || null,
      latencyMs: Math.round(performance.now() - started),
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), latencyMs: Math.round(performance.now() - started) };
  }
}

/**
 * Starts the Gemini Nano download. Must be called from a real user gesture
 * while the model is absent, which is why the onboarding PAGE drives this and
 * not the offscreen document — an offscreen document can never be focused, so
 * it can never have user activation.
 */
async function initializeDeviceModel(onProgress) {
  const s = init();
  if (!s.ready) return { ok: false, error: s.error };
  try {
    await s.model.initializeDeviceModel((v) => onProgress?.(v));
    s.deviceReady = true;
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

async function deviceAvailability() {
  try {
    if (typeof LanguageModel === "undefined") return "unsupported";
    return await LanguageModel.availability({
      expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
      expectedOutputs: [{ type: "text", languages: ["en"] }],
    });
  } catch {
    return "unsupported";
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== "offscreen") return;

  switch (msg.type) {
    case "PERCEIVE":
      perceive(msg.payload).then(sendResponse);
      return true;
    case "INIT_DEVICE_MODEL":
      initializeDeviceModel((progress) => {
        chrome.runtime.sendMessage({ type: "DEVICE_MODEL_PROGRESS", progress }).catch(() => {});
      }).then(sendResponse);
      return true;
    case "DEVICE_AVAILABILITY":
      deviceAvailability().then((availability) =>
        sendResponse({ availability, engine: init().error ? "error" : "ready", error: init().error })
      );
      return true;
    default:
      return false;
  }
});

chrome.runtime.sendMessage({ type: "OFFSCREEN_READY" }).catch(() => {});
