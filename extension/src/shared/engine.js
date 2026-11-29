// Firebase app + model construction, shared by the offscreen engine and the
// onboarding page.
//
// Onboarding needs its own model instance for one reason: starting the Gemini
// Nano download requires user activation, and activation does NOT survive
// being forwarded through chrome.runtime. A click in the onboarding page, sent
// to the service worker, forwarded to the offscreen document and acted on
// there, arrives with no activation at all: and an offscreen document can
// never be focused, so it can never supply its own. The download has to be
// started from inside the click handler, in a focusable page.

import { initializeApp, getApp, getApps } from "firebase/app";
import { CustomProvider, initializeAppCheck } from "firebase/app-check";
import { getAI, getGenerativeModel, AgentPlatformBackend, InferenceMode } from "firebase/ai";

import { firebaseConfig, isConfigured } from "./firebase-config.js";
import { PERCEPTION_JSON_SCHEMA } from "./schema.js";

const DEBUG_TOKEN = typeof __APPCHECK_DEBUG_TOKEN__ === "string" ? __APPCHECK_DEBUG_TOKEN__ : "";

/**
 * @returns {{app: import("firebase/app").FirebaseApp}}
 * @throws when the build carries no Firebase config
 */
export function initFirebase() {
  if (!isConfigured()) {
    throw new Error("This build has no Firebase config: see SETUP.md step B2");
  }
  if (getApps().length) return { app: getApp() };

  if (DEBUG_TOKEN) self.FIREBASE_APPCHECK_DEBUG_TOKEN = DEBUG_TOKEN;

  const app = initializeApp(firebaseConfig);

  // MV3 forbids remotely hosted code, which rules out the reCAPTCHA providers.
  // With a debug token set the SDK exchanges that and never calls the provider,
  // but initializeAppCheck still requires one, so this is a stub.
  initializeAppCheck(app, {
    provider: new CustomProvider({
      getToken: () => Promise.resolve({ token: "", expireTimeMillis: Date.now() + 3_600_000 }),
    }),
    isTokenAutoRefreshEnabled: true,
  });

  return { app };
}

export function onDeviceModel(app) {
  const ai = getAI(app, { backend: new AgentPlatformBackend("global") });
  return getGenerativeModel(ai, {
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
}

/**
 * Is the on-device model present? Deliberately does NOT touch Firebase: the
 * answer is a property of the browser, and a missing Firebase config must not
 * make it look as though the device cannot run the model.
 */
export async function deviceAvailability() {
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
