// Firebase client configuration, injected at build time from .env.local.
//
// Firebase documents the web config (apiKey included) as safe to expose: it
// identifies the project rather than authorising anything, and access is
// controlled by App Check and Security Rules. It is still kept OUT of the
// repository, for two reasons:
//
//   1. The hackathon rules say a submission must not include production API
//      keys in its repository.
//   2. The AI Logic setup adds the Firebase AI Logic API to this key's
//      allowlist, so on a Blaze project an unrestricted key is a billing
//      surface until App Check enforcement is confirmed.
//
// Copy firebase-config.example.json to .env.local as a single line:
//   FIREBASE_CONFIG={"apiKey":"…","authDomain":"…",…}

const injected = typeof __FIREBASE_CONFIG__ !== "undefined" ? __FIREBASE_CONFIG__ : null;

export const firebaseConfig = injected || {
  apiKey: "REPLACE_ME",
  authDomain: "REPLACE_ME",
  projectId: "REPLACE_ME",
  storageBucket: "REPLACE_ME",
  messagingSenderId: "REPLACE_ME",
  appId: "REPLACE_ME",
};

export const isConfigured = () =>
  Boolean(injected) && !Object.values(firebaseConfig).includes("REPLACE_ME");
