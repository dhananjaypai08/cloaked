// Content script: trigger, interlock, verdict display.
//
// Order matters. The interlock engages on the DETERMINISTIC trigger, before any
// scoring and long before the model answers. Everything after it either keeps
// the fields locked or releases them: there is no path that leaves a page
// blocked because something failed.

import { INTERLOCK_TIMEOUT_MS, TIER } from "../shared/constants.js";
import { buildDigest } from "../shared/digest.js";
import { isPrivateHost } from "../shared/hosts.js";
import { getPolicy, isTrusted } from "../shared/policy.js";
import { collectSignals } from "../shared/signals.js";
import { detectSolicitation } from "../shared/solicitation.js";
import { Interlock } from "./interlock.js";
import { clearUI, showBanner, showInterlock } from "./ui.js";

const interlock = new Interlock();
let analysing = false;
let settled = false;
let lastSignature = "";

// Resolved once, before anything can trigger.
//
// Without this the interlock engaged on EVERY non-private host and only then
// asked the service worker, which consults the allowlist: so signing in to
// Google, or to a bank, locked the password field for a full round trip every
// single time. The allowlist has to be checked before the lock, not after it,
// and locally, or the veto is worthless.
let enforcementEnabled = false;

const HOST = location.hostname.toLowerCase();
const SCHEME = location.protocol.replace(":", "");

function irrelevantPage() {
  if (!["http:", "https:", "file:"].includes(location.protocol)) return true;
  if (window.top !== window.self) return true; // top-level frames only
  return false;
}

/** A cheap fingerprint of what is on the page, so SPA churn does not re-trigger. */
function signatureOf(result) {
  return result.kinds.sort().join(",") + "|" + result.fields.length;
}

/** Lock whatever is sensitive on the page right now. Safe to call repeatedly. */
function relock() {
  const current = detectSolicitation(document);
  if (current.fields.length) interlock.engage(current.fields);
}

function releaseAndClear() {
  interlock.release();
  clearUI();
}

async function analyse(solicitation) {
  analysing = true;
  settled = false;

  // 1. Lock first. This is the safety net that covers model latency.
  interlock.engage(solicitation.fields);
  interlock.onBlocked = () => {
    // The user tried to type: make sure they can see why.
    if (!settled) showInterlock({ pending: true, host: HOST }, {});
  };
  showInterlock({ pending: true, host: HOST }, {});

  // 2. Fail-open timer. Nothing below may leave the page locked forever.
  const failOpen = setTimeout(() => {
    if (!settled) {
      settled = true;
      releaseAndClear();
      analysing = false;
    }
  }, INTERLOCK_TIMEOUT_MS);

  try {
    const ctx = { url: location.href, host: HOST, redirectChain: [], arrivalType: "unknown" };
    const { ids, detail } = collectSignals(document, ctx);
    const digest = buildDigest(document, ctx);

    const verdict = await chrome.runtime.sendMessage({
      type: "ANALYSE",
      payload: {
        url: location.href,
        host: HOST,
        scheme: SCHEME,
        solicitations: solicitation.kinds,
        signalIds: ids,
        signalDetail: detail,
        digest,
      },
    });

    if (settled) return;             // the fail-open timer won
    settled = true;
    clearTimeout(failOpen);
    apply(verdict);

    // The deep step runs the on-device model (slow) and the cloud view, keeps
    // the service worker alive through this open channel, and pushes a richer
    // verdict back when the model answers. It runs whenever the page asks for
    // something sensitive, because the model can raise a mild floor to a block.
    if (verdict.needsDeep) {
      requestDeep({ url: location.href, host: HOST, digest, signalIds: ids, solicitations: solicitation.kinds });
    }
  } catch (err) {
    // Any error at all: release. A broken analyser must never block a page.
    console.debug("[cloaked] analysis failed, failing open:", err?.message);
    if (!settled) {
      settled = true;
      clearTimeout(failOpen);
      releaseAndClear();
    }
  } finally {
    analysing = false;
  }
}

/** Runs the on-device model and the cloud view. Slow; verdicts also arrive via
 *  VERDICT_UPDATE as each stage finishes, so this keeps the worker alive. */
async function requestDeep(payload) {
  try {
    const res = await chrome.runtime.sendMessage({ type: "SECOND_VANTAGE", payload });
    if (res?.ok && res.verdict) apply(res.verdict);
  } catch (err) {
    console.debug("[cloaked] deep analysis unavailable:", err?.message);
  }
}

async function apply(verdict) {
  if (!verdict || typeof verdict.tier !== "number") {
    releaseAndClear();
    return;
  }
  // Tell the overlay whether this site will be reported.
  try {
    const policy = await getPolicy();
    verdict.reportState = policy.telemetryEnabled ? "sent" : "off";
  } catch { /* leave undefined */ }

  const handlers = {
    onReport: () => {
      chrome.runtime.sendMessage({ type: "REPORT_NOW", host: HOST, url: location.href }).catch(() => {});
    },
    onBack: () => {
      if (history.length > 1) history.back();
      else location.replace("about:blank");
    },
    onUnlock: () => {
      chrome.runtime.sendMessage({ type: "TRUST_HOST", host: HOST }).catch(() => {});
      releaseAndClear();
    },
    onDismiss: () => {},
  };

  switch (verdict.tier) {
    case TIER.BLOCK:
    case TIER.INTERLOCK:
      // Re-engage before showing anything.
      //
      // An escalated verdict: the cloud view confirming cloaking: arrives
      // long after the 3s fail-open has released the fields. Without this the
      // overlay was drawn over fields the user could still type into and
      // submit, which is the one outcome the interlock exists to prevent.
      relock();
      showInterlock({ ...verdict, host: verdict.host || HOST }, handlers);
      break;
    case TIER.CAUTION:
      interlock.release();
      showBanner(verdict, handlers);
      break;
    default:
      releaseAndClear();
  }
}

function tick() {
  if (!enforcementEnabled) return;
  if (analysing || irrelevantPage()) return;
  if (isPrivateHost(HOST)) return; // intranet and loopback are never analysed

  const result = detectSolicitation(document);
  const sig = signatureOf(result);
  if (!result.kinds.length) {
    if (lastSignature) { lastSignature = ""; releaseAndClear(); }
    return;
  }
  if (sig === lastSignature) return;
  lastSignature = sig;
  analyse(result);
}

// The service worker can push a later verdict: the cloud second opinion, or a
// threat-list entry that arrived after the page loaded.
// A later verdict pushed from the service worker, such as a threat-list entry
// that arrived after this page loaded.
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "VERDICT_UPDATE" && msg.host === HOST) {
    settled = true;
    apply(msg.verdict);
  }
});

/**
 * Decide, once, whether this host is in scope at all. A trusted host is left
 * completely alone: nothing is locked, nothing is scored, nothing is sent.
 */
async function shouldEnforce() {
  if (irrelevantPage() || isPrivateHost(HOST)) return false;
  try {
    const policy = await getPolicy();
    if (policy.killSwitch) return false;
    // Trusted sites (big providers by domain, the allowlist, and sites you
    // marked yourself) are never touched: no lock, no analysis, no report.
    if (isTrusted(HOST, policy)) return false;
    return true;
  } catch {
    // Storage unreadable: stay out of the user's way rather than lock a page
    // we know nothing about.
    return false;
  }
}

shouldEnforce().then((enabled) => {
  enforcementEnabled = enabled;
  if (!enabled) return;

  tick();
  // Forms are often rendered after load, or revealed only after a challenge.
  let debounce;
  new MutationObserver(() => {
    clearTimeout(debounce);
    debounce = setTimeout(tick, 250);
  }).observe(document.documentElement, { childList: true, subtree: true });
});
