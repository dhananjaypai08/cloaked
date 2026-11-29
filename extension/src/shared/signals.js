// Families B, C and D — deterministic signals. No model, no network.
// Must complete inside DETERMINISTIC_BUDGET_MS.

import {
  ABUSED_INFRA, BOT_API_HOSTS, COMBOSQUAT_WORDS, SHORTENERS, WEBHOOK_COLLECTORS,
} from "./constants.js";
import { hostOf, isIpHost, isPunycode, registrableDomain, sameSite, subdomainDepth } from "./hosts.js";

const endsWithHost = (host, list) => list.some((d) => host === d || host.endsWith("." + d));

function entropy(s) {
  if (!s) return 0;
  const freq = new Map();
  for (const ch of s) freq.set(ch, (freq.get(ch) || 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/**
 * @param {Document} doc
 * @param {{url: string, redirectChain?: string[], arrivalType?: string}} ctx
 * @returns {{ids: string[], detail: Object}}
 */
export function collectSignals(doc, ctx) {
  const ids = [];
  const detail = {};
  const add = (id, info) => { ids.push(id); if (info !== undefined) detail[id] = info; };

  let url;
  try { url = new URL(ctx.url); } catch { return { ids, detail }; }
  const host = url.hostname.toLowerCase();
  const scheme = url.protocol.replace(":", "");

  // ---- B: host and URL lexical -------------------------------------------
  if (isIpHost(host)) add("B_RAW_IP_HOST", host);
  if (isPunycode(host)) add("B_PUNYCODE_HOST", host);
  if (subdomainDepth(host) >= 3) add("B_DEEP_SUBDOMAIN", subdomainDepth(host));

  const hostWords = host.split(/[.\-_]/);
  const squat = COMBOSQUAT_WORDS.filter((w) => hostWords.includes(w));
  // Only interesting when padded onto a subdomain, not when it IS the brand
  // (bank.example.com's "login.bank.example.com" is normal; so is login.corp).
  if (squat.length >= 2 || (squat.length === 1 && subdomainDepth(host) >= 2)) {
    add("B_COMBOSQUAT", squat);
  }

  const infra = ABUSED_INFRA.find((d) => host === d || host.endsWith("." + d));
  if (infra) add("B_ABUSED_INFRA", infra);

  const chain = ctx.redirectChain || [];
  const viaShortener = chain.map(hostOf).find((h) => endsWithHost(h, SHORTENERS));
  if (viaShortener) add("B_SHORTENER_CHAIN", viaShortener);

  const hasPassword = !!doc.querySelector('input[type="password"]');
  if (hasPassword && scheme === "http") add("B_INSECURE_ORIGIN", url.origin);
  if (["data", "blob", "file"].includes(scheme)) add("B_OPAQUE_ORIGIN", scheme);

  // ---- C: form and exfiltration ------------------------------------------
  const forms = Array.from(doc.querySelectorAll("form"));
  const sensitiveForms = forms.filter(
    (f) => f.querySelector('input[type="password"], input[autocomplete="one-time-code"], input[autocomplete^="cc-"]')
  );

  for (const f of sensitiveForms) {
    const action = f.getAttribute("action");
    if (!action || action.trim() === "" || action.trim() === "#") {
      if (!ids.includes("C_NO_FORM_ACTION")) add("C_NO_FORM_ACTION", true);
      continue;
    }
    let actionHost = "";
    try { actionHost = new URL(action, ctx.url).hostname.toLowerCase(); } catch { continue; }
    if (actionHost && !sameSite(actionHost, host)) {
      if (!ids.includes("C_CROSS_ORIGIN_FORM")) add("C_CROSS_ORIGIN_FORM", actionHost);
    }
    if (endsWithHost(actionHost, BOT_API_HOSTS)) add("C_BOT_API_EXFIL", actionHost);
    if (endsWithHost(actionHost, WEBHOOK_COLLECTORS)) add("C_WEBHOOK_EXFIL", actionHost);
  }

  // Exfiltration targets hidden in script text rather than a form action.
  const scripts = Array.from(doc.querySelectorAll("script:not([src])"));
  const inlineSource = scripts.map((s) => s.textContent || "").join("\n").slice(0, 400000);

  for (const h of BOT_API_HOSTS) {
    if (inlineSource.includes(h) && !ids.includes("C_BOT_API_EXFIL")) add("C_BOT_API_EXFIL", h);
  }
  for (const h of WEBHOOK_COLLECTORS) {
    if (inlineSource.includes(h) && !ids.includes("C_WEBHOOK_EXFIL")) add("C_WEBHOOK_EXFIL", h);
  }

  // ---- D: anti-analysis ---------------------------------------------------
  if (/\bdebugger\b/.test(inlineSource) && /setInterval|setTimeout/.test(inlineSource)) {
    add("D_DEBUGGER_TRAP", true);
  }
  if (
    doc.body?.getAttribute("oncontextmenu") ||
    /addEventListener\s*\(\s*["']contextmenu["'][\s\S]{0,120}?preventDefault/.test(inlineSource)
  ) {
    add("D_CONTEXTMENU_BLOCK", true);
  }

  const longest = scripts.reduce((m, s) => Math.max(m, (s.textContent || "").length), 0);
  if (longest > 1500) {
    const biggest = scripts.find((s) => (s.textContent || "").length === longest).textContent;
    const sample = biggest.slice(0, 8000);
    const noWhitespace = sample.replace(/\s/g, "");
    const hexish = /(\\x[0-9a-f]{2}){12,}|_0x[0-9a-f]{4,}/i.test(sample);
    if (hexish || (entropy(noWhitespace) > 5.0 && noWhitespace.length / Math.max(1, (sample.match(/\n/g) || []).length + 1) > 400)) {
      add("D_OBFUSCATED_SCRIPT", Math.round(entropy(noWhitespace) * 100) / 100);
    }
  }

  // A challenge gate in front of a credential form is the pattern that hides
  // the form from scanners. Harmless on its own; meaningful here.
  const challengeSelectors = [
    "iframe[src*='recaptcha']", "iframe[src*='hcaptcha']", "iframe[src*='challenges.cloudflare.com']",
    ".g-recaptcha", ".h-captcha", ".cf-turnstile", "[data-sitekey]",
  ];
  if (hasPassword && challengeSelectors.some((s) => doc.querySelector(s))) {
    add("D_CHALLENGE_GATE", true);
  }

  // Victim's address pre-filled from the link: a hallmark of targeted kits.
  const haystack = decodeURIComponent(url.search + url.hash + url.pathname).toLowerCase();
  const emailInUrl = haystack.match(/[\w.+-]+@[\w-]+\.[\w.]{2,}/);
  if (emailInUrl) {
    const prefilled = Array.from(doc.querySelectorAll("input")).some(
      (el) => el.value && el.value.toLowerCase().includes(emailInUrl[0])
    );
    if (prefilled || hasPassword) add("D_EMAIL_PREFILLED", emailInUrl[0].replace(/^[^@]+/, "***"));
  }

  return { ids, detail };
}

/** Hosts that receive fetch/XHR posts, for the DOM digest and IOC extraction. */
export function exfiltrationHosts(doc, pageUrl) {
  const hosts = new Set();
  for (const f of doc.querySelectorAll("form[action]")) {
    try {
      const h = new URL(f.getAttribute("action"), pageUrl).hostname.toLowerCase();
      if (h) hosts.add(h);
    } catch { /* relative or malformed */ }
  }
  const inline = Array.from(doc.querySelectorAll("script:not([src])"))
    .map((s) => s.textContent || "").join("\n").slice(0, 400000);
  for (const m of inline.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    hosts.add(m[1].toLowerCase());
  }
  return Array.from(hosts).filter((h) => registrableDomain(h) !== registrableDomain(hostOf(pageUrl)));
}
