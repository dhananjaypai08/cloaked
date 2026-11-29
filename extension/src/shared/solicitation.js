// Family A — what is this page actually asking for?
// Detection is intent-centric: a page qualifies by what it tries to extract,
// whether or not it impersonates anyone.

import { SOLICITATION } from "./constants.js";

const RE = {
  otp: /\b(one[-\s]?time\s*(code|password|pin)|otp|verification\s*code|security\s*code|2fa|mfa|authenticator\s*code|passcode)\b/i,
  seed: /\b(seed|recovery|secret|mnemonic|backup)\s*(phrase|words?)\b|\bprivate\s*key\b|\bkeystore\b|\b(12|24)\s*words?\b/i,
  card: /\b(card\s*number|credit\s*card|debit\s*card|cvv|cvc|security\s*code|expiry|expiration\s*date)\b/i,
  idDoc: /\b(passport|driver'?s?\s*licen[cs]e|national\s*id|identity\s*card|aadhaar|ssn|social\s*security)\b/i,
  remote: /\b(anydesk|teamviewer|ultraviewer|ammyy|supremo|quick\s*assist|logmein|splashtop)\b/i,
  // ClickFix / paste-and-run. MITRE ATT&CK T1204.004.
  cmdPaste: /(win\s*\+\s*r|windows\s*key\s*\+\s*r|⌘\s*\+\s*space|cmd\s*\+\s*space|ctrl\s*\+\s*v|press\s+enter)\b/i,
  cmdShell: /\b(powershell|cmd\.exe|mshta|curl\s+-s|iwr\s|invoke-expression|iex\s*\(|bash\s*-c|osascript)\b/i,
  walletSig: /\b(sign\s*(this\s*)?(message|transaction)|connect\s*wallet|approve\s*(this\s*)?transaction|validate\s*(your\s*)?wallet|sync\s*wallet)\b/i,
};

function visibleText(doc, limit = 20000) {
  const body = doc.body;
  if (!body) return "";
  return (body.innerText || body.textContent || "").slice(0, limit);
}

function fieldDescriptor(el) {
  return [
    el.getAttribute("name"),
    el.getAttribute("id"),
    el.getAttribute("placeholder"),
    el.getAttribute("aria-label"),
    el.getAttribute("autocomplete"),
    el.labels && el.labels[0] ? el.labels[0].textContent : "",
  ].filter(Boolean).join(" ").toLowerCase();
}

function isVisible(el) {
  if (!el.isConnected) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return false;
  const cs = el.ownerDocument.defaultView.getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
}

/**
 * @returns {{kinds: string[], fields: HTMLElement[], text: string}}
 *   kinds  — solicitation types found, from SOLICITATION
 *   fields — the elements the interlock must lock
 */
export function detectSolicitation(doc = document) {
  const kinds = new Set();
  const fields = [];
  const text = visibleText(doc);

  const inputs = Array.from(doc.querySelectorAll("input, textarea"));
  const textLike = inputs.filter(
    (el) => !["hidden", "submit", "button", "checkbox", "radio", "range", "color"].includes((el.type || "").toLowerCase())
  );

  // Credential — a visible password field is the canonical case.
  const passwords = inputs.filter((el) => (el.type || "").toLowerCase() === "password");
  const visiblePasswords = passwords.filter(isVisible);
  if (visiblePasswords.length) {
    kinds.add(SOLICITATION.CREDENTIAL);
    fields.push(...visiblePasswords);
  }

  for (const el of textLike) {
    if (!isVisible(el)) continue;
    const d = fieldDescriptor(el);
    const ac = (el.getAttribute("autocomplete") || "").toLowerCase();

    if (ac === "one-time-code" || RE.otp.test(d)) {
      kinds.add(SOLICITATION.OTP);
      fields.push(el);
    }
    if (ac.startsWith("cc-") || RE.card.test(d)) {
      kinds.add(SOLICITATION.PAYMENT_CARD);
      fields.push(el);
    }
    if (RE.seed.test(d)) {
      kinds.add(SOLICITATION.SEED_PHRASE);
      fields.push(el);
    }
    if (RE.idDoc.test(d)) {
      kinds.add(SOLICITATION.IDENTITY_DOCUMENT);
      fields.push(el);
    }
  }

  // Seed phrase grids: many short text inputs with numeric labels, no password.
  if (!kinds.has(SOLICITATION.SEED_PHRASE)) {
    const shortInputs = textLike.filter(
      (el) => isVisible(el) && (el.type || "text").toLowerCase() === "text" && !el.value
    );
    if (shortInputs.length >= 12 && RE.seed.test(text)) {
      kinds.add(SOLICITATION.SEED_PHRASE);
      fields.push(...shortInputs);
    }
  }

  // Identity documents can be a file upload rather than a text field.
  if (!kinds.has(SOLICITATION.IDENTITY_DOCUMENT) && RE.idDoc.test(text)) {
    const files = inputs.filter((el) => (el.type || "").toLowerCase() === "file" && isVisible(el));
    if (files.length) {
      kinds.add(SOLICITATION.IDENTITY_DOCUMENT);
      fields.push(...files);
    }
  }

  // Paste-and-run: instructions to open a shell plus something that looks like a
  // command. Needs both halves, or ordinary help articles would match.
  if (RE.cmdPaste.test(text) && RE.cmdShell.test(text)) {
    kinds.add(SOLICITATION.COMMAND_PASTE);
  }

  if (RE.remote.test(text)) kinds.add(SOLICITATION.REMOTE_ACCESS);
  if (RE.walletSig.test(text)) kinds.add(SOLICITATION.WALLET_SIGNATURE);

  return { kinds: Array.from(kinds), fields: Array.from(new Set(fields)), text };
}

/** Does this page solicit anything worth interrupting the user for? */
export function isSensitive(result) {
  return result.kinds.length > 0;
}
