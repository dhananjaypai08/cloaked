// reCAPTCHA Enterprise site key, injected at build time from .env.local
// (RECAPTCHA_SITE_KEY=...). Created on the Google Cloud "Fraud Defense" page -
// see SETUP.md step B7b.
//
// A site key is public by design, but it is kept out of the repository for the
// same reason as the Firebase config: the hackathon rules forbid production
// keys in the repo.
export const RECAPTCHA_SITE_KEY =
  typeof __RECAPTCHA_SITE_KEY__ !== "undefined" && __RECAPTCHA_SITE_KEY__
    ? __RECAPTCHA_SITE_KEY__
    : "REPLACE_ME";

// Pre-production fallback when no reCAPTCHA key is set. Injected from
// .env.local at build time, never committed.
export const APPCHECK_DEBUG_TOKEN =
  typeof __APPCHECK_DEBUG_TOKEN__ !== "undefined" && __APPCHECK_DEBUG_TOKEN__
    ? __APPCHECK_DEBUG_TOKEN__
    : "";
