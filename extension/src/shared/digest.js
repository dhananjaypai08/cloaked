// The DOM digest handed to the model.
//
// Raw HTML will not fit: on-device inference caps at 9,216 tokens for the whole
// request, and that budget also carries the screenshot and the instructions.
// So code decides what matters and the model only judges it.

import { exfiltrationHosts } from "./signals.js";

const TEXT_BUDGET = 6000; // characters, roughly 1,500 tokens

function squash(s) {
  return (s || "").replace(/\s+/g, " ").trim();
}

export function buildDigest(doc, ctx) {
  const inputs = Array.from(doc.querySelectorAll("input, textarea, select"))
    .filter((el) => !["hidden", "submit", "button"].includes((el.type || "").toLowerCase()))
    .slice(0, 25)
    .map((el) => ({
      type: (el.type || el.tagName).toLowerCase(),
      name: squash(el.getAttribute("name") || "").slice(0, 40) || undefined,
      autocomplete: el.getAttribute("autocomplete") || undefined,
      placeholder: squash(el.getAttribute("placeholder") || "").slice(0, 60) || undefined,
      prefilled: el.value ? true : undefined,
    }));

  const formActions = Array.from(doc.querySelectorAll("form[action]"))
    .slice(0, 8)
    .map((f) => {
      try { return new URL(f.getAttribute("action"), ctx.url).hostname; } catch { return null; }
    })
    .filter(Boolean);

  const scripts = Array.from(doc.querySelectorAll("script"));
  const inlineScripts = scripts.filter((s) => !s.src);

  return {
    url_host: ctx.host,
    title: squash(doc.title).slice(0, 200),
    visible_text: squash(doc.body?.innerText || "").slice(0, TEXT_BUDGET),
    inputs,
    form_action_hosts: Array.from(new Set(formActions)),
    third_party_post_hosts: exfiltrationHosts(doc, ctx.url).slice(0, 10),
    redirect_chain: (ctx.redirectChain || []).slice(-5),
    arrival_type: ctx.arrivalType || "unknown",
    script_count: scripts.length,
    inline_script_count: inlineScripts.length,
    has_challenge_widget: !!doc.querySelector(
      "iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='challenges.cloudflare.com'], .g-recaptcha, .h-captcha, .cf-turnstile"
    ),
  };
}
