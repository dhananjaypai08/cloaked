// Tiers, signal weights and thresholds.
// Weights and thresholds are overridden by Remote Config at runtime, so tuning
// never needs a release. These are the defaults that ship in the bundle.

export const TIER = { ALLOW: 0, CAUTION: 1, INTERLOCK: 2, BLOCK: 3 };

export const TIER_NAME = {
  0: "Allow",
  1: "Caution",
  2: "Interlock",
  3: "Block",
};

export const DEFAULT_THRESHOLDS = {
  caution: 2,
  interlock: 5,
  block: 9,
};

// How long sensitive fields stay locked while on-device inference runs.
// After this the interlock fails open: no verdict is never a block.
export const INTERLOCK_TIMEOUT_MS = 3000;

// Deterministic scoring must finish well inside this.
export const DETERMINISTIC_BUDGET_MS = 50;

export const SOLICITATION = {
  CREDENTIAL: "credential",
  OTP: "otp",
  SEED_PHRASE: "seed_phrase",
  PAYMENT_CARD: "payment_card",
  IDENTITY_DOCUMENT: "identity_document",
  COMMAND_PASTE: "command_paste",
  REMOTE_ACCESS: "remote_access",
  WALLET_SIGNATURE: "wallet_signature",
};

/**
 * Signal catalogue. `family` follows the taxonomy in PLAN.md:
 *   A solicitation · B host/URL lexical · C form/exfiltration
 *   D anti-analysis · E deception (model) · F reputation · G vantage differential
 *
 * `weight` is additive. Families A-D and F are deterministic and set a floor the
 * model cannot argue below; family E can only raise the score.
 */
export const SIGNALS = {
  // B: host and URL lexical
  B_RAW_IP_HOST:        { family: "B", weight: 3,   label: "Credential form served from a bare IP address" },
  B_PUNYCODE_HOST:      { family: "B", weight: 3,   label: "Hostname uses punycode, which can imitate another name" },
  B_DEEP_SUBDOMAIN:     { family: "B", weight: 2,   label: "Unusually deep subdomain nesting" },
  B_COMBOSQUAT:         { family: "B", weight: 1.5, label: "Hostname padded with trust words" },
  B_ABUSED_INFRA:       { family: "B", weight: 2,   label: "Hosted on free infrastructure commonly abused for phishing" },
  B_SHORTENER_CHAIN:    { family: "B", weight: 1.5, label: "Reached through a link shortener" },
  B_INSECURE_ORIGIN:    { family: "B", weight: 3,   label: "Password field on an unencrypted connection" },
  B_OPAQUE_ORIGIN:      { family: "B", weight: 3,   label: "Page served from a local file or inline data, not a website" },

  // C: form and exfiltration
  C_CROSS_ORIGIN_FORM:  { family: "C", weight: 3,   label: "Form submits to a different site than the one you are on" },
  C_BOT_API_EXFIL:      { family: "C", weight: 5,   label: "Page sends data to a messaging-bot API" },
  C_WEBHOOK_EXFIL:      { family: "C", weight: 4,   label: "Page sends data to a throwaway webhook collector" },
  C_NO_FORM_ACTION:     { family: "C", weight: 0.5, label: "Credentials handled by script rather than a normal form" },

  // D: anti-analysis
  D_DEBUGGER_TRAP:      { family: "D", weight: 2,   label: "Page tries to block developer tools" },
  D_CONTEXTMENU_BLOCK:  { family: "D", weight: 1,   label: "Right-click menu disabled" },
  D_OBFUSCATED_SCRIPT:  { family: "D", weight: 1.5, label: "Heavily obfuscated script on the page" },
  D_CHALLENGE_GATE:     { family: "D", weight: 2,   label: "A challenge gate sits in front of the credential form" },
  D_EMAIL_PREFILLED:    { family: "D", weight: 3,   label: "Your email address was pre-filled from the link you followed" },

  // E: deception, from the on-device model only. Raises, never lowers.
  E_ENTITY_HOST_MISMATCH: { family: "E", weight: 4, label: "Page claims to be one company but is hosted somewhere unrelated" },
  E_FAKE_BROWSER_CHROME:  { family: "E", weight: 4, label: "Fake browser window drawn inside the page" },
  E_FAKE_CAPTCHA:         { family: "E", weight: 4, label: "Fake verification step instructing you to run a command" },
  E_URGENCY:              { family: "E", weight: 1, label: "Urgency or threat used to rush you" },
  E_AUTHORITY:            { family: "E", weight: 1, label: "Claims authority to justify the request" },
  E_INJECTION_SUSPECTED:  { family: "E", weight: 2, label: "Page contains text aimed at manipulating the analyser" },
  E_MODEL_MALICIOUS:      { family: "E", weight: 3, label: "On-device model judged this page malicious" },
  E_MODEL_SUSPICIOUS:     { family: "E", weight: 1, label: "On-device model judged this page suspicious" },

  // F: reputation, from the synced pack
  F_DENYLIST_HIT:       { family: "F", weight: 100, label: "Host is on the shared threat list" },
  F_KIT_FINGERPRINT:    { family: "F", weight: 6,   label: "Page matches a known phishing kit" },
  F_IOC_ENDPOINT:       { family: "F", weight: 5,   label: "Sends data to an endpoint seen in other phishing pages" },

  // G: vantage differential, written by the server after corroboration
  G_CLOAKED:            { family: "G", weight: 6,   label: "Confirmed by the server: scanners are shown a different page at this address" },
  G_IMPERSONATION:      { family: "G", weight: 6,   label: "Claimed brand's real domain is not this one" },
};

// Infrastructure that is legitimate but disproportionately abused. A match is a
// weak signal on its own: never enough to block by itself.
export const ABUSED_INFRA = [
  "pages.dev", "workers.dev", "web.app", "firebaseapp.com", "vercel.app",
  "netlify.app", "glitch.me", "repl.co", "replit.dev", "github.io", "gitlab.io",
  "weebly.com", "blogspot.com", "wixsite.com", "000webhostapp.com",
  "infinityfreeapp.com", "epizy.com", "r2.dev", "b-cdn.net", "surge.sh",
  "pythonanywhere.com", "herokuapp.com", "onrender.com", "fleek.co",
  "ngrok.io", "ngrok-free.app", "trycloudflare.com", "loca.lt", "serveo.net",
  "localtunnel.me", "pinggy.link", "tunnelto.dev",
];

export const SHORTENERS = [
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rb.gy",
  "shorturl.at", "ow.ly", "buff.ly", "rebrand.ly", "s.id", "tiny.cc", "lnkd.in",
];

// Endpoints that exfiltrate harvested credentials in essentially every kit.
export const BOT_API_HOSTS = [
  "api.telegram.org", "discord.com", "discordapp.com", "hooks.slack.com",
  "api.whatsapp.com", "graph.facebook.com",
];

export const WEBHOOK_COLLECTORS = [
  "webhook.site", "pipedream.net", "requestbin.com", "requestbin.net",
  "formspree.io", "formsubmit.co", "getform.io", "usebasin.com",
  "web3forms.com", "formcarry.com", "staticforms.xyz", "enformed.io",
  "ntfy.sh", "beeceptor.com",
];

export const COMBOSQUAT_WORDS = [
  "secure", "login", "signin", "verify", "verification", "account", "update",
  "confirm", "support", "helpdesk", "recovery", "unlock", "wallet", "auth",
  "billing", "payment", "invoice", "alert", "notice", "service",
];

// Hosts that legitimately present another company's branding. The impersonation
// test must not fire on these.
export const IDENTITY_PROVIDERS = [
  "accounts.google.com", "login.microsoftonline.com", "login.live.com",
  "appleid.apple.com", "github.com", "gitlab.com", "auth0.com", "okta.com",
  "onelogin.com", "pingidentity.com", "duosecurity.com", "login.yahoo.com",
  "id.atlassian.com", "slack.com", "login.salesforce.com", "signin.aws.amazon.com",
];
