// Popup: what Cloaked concluded about this tab, and which model concluded it.

import { TIER, TIER_NAME } from "../shared/constants.js";
import { getPolicy, setPolicy } from "../shared/policy.js";

const $ = (id) => document.getElementById(id);

const DOT = { [TIER.ALLOW]: "ok", [TIER.CAUTION]: "warn", [TIER.INTERLOCK]: "warn", [TIER.BLOCK]: "bad" };
const HEADLINE = {
  [TIER.ALLOW]: "Nothing to flag",
  [TIER.CAUTION]: "Worth a look",
  [TIER.INTERLOCK]: "Sensitive fields locked",
  [TIER.BLOCK]: "Blocked",
};

function chip(cls, text, title) {
  const s = document.createElement("span");
  s.className = `badge ${cls}`;
  s.textContent = text;
  if (title) s.title = title;
  return s;
}

function plain(text) {
  const s = document.createElement("span");
  s.textContent = text;
  return s;
}

// Everything below runs at the top level of a module. If any of it throws the
// popup would sit on "Checking…" forever with no clue why, so failures are
// shown rather than swallowed.
function fail(message) {
  $("tier").textContent = "Cloaked could not read this tab";
  $("dot").className = "dot idle";
  const meta = $("meta");
  meta.replaceChildren();
  meta.append(plain(message));
}

let tab, policy;
try {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  policy = await getPolicy();
} catch (err) {
  fail(String(err?.message || err));
  throw err;
}

let host = "";
try { host = new URL(tab.url).hostname; } catch { /* chrome:// page */ }
$("host").textContent = host || tab?.url || "";

const verdict = tab?.id != null
  ? await chrome.runtime.sendMessage({ type: "GET_TAB_VERDICT", tabId: tab.id }).catch(() => null)
  : null;

if (!verdict) {
  $("tier").textContent = "Not analysed";
  $("dot").className = "dot idle";
} else {
  $("tier").textContent = HEADLINE[verdict.tier] ?? TIER_NAME[verdict.tier];
  $("dot").className = `dot ${DOT[verdict.tier] || "idle"}`;

  if (verdict.reasons?.length) {
    $("reasons-wrap").hidden = false;
    for (const r of verdict.reasons.slice(0, 6)) {
      const li = document.createElement("li");
      li.textContent = r; // textContent only: model output is untrusted
      $("reasons").append(li);
    }
  }

  // What the on-device model concluded, and in its own words. This is the
  // "model decided X because Y" the rule list alone does not show.
  const p = verdict.perception;
  if (p && (p.risk || p.rationale)) {
    $("model-wrap").hidden = false;
    const box = $("model");
    if (p.risk) {
      const risk = document.createElement("div");
      risk.className = `risk ${p.risk}`;
      const pip = document.createElement("span"); pip.className = "pip";
      const label = { malicious: "Looks malicious", suspicious: "Looks suspicious", benign: "Looks ordinary" }[p.risk] || p.risk;
      risk.append(pip, document.createTextNode(label));
      box.append(risk);
    }
    if (p.claimed_entity) {
      const who = document.createElement("div");
      who.style.fontSize = "12.5px"; who.style.color = "var(--text-2)";
      who.textContent = `Claims to be: ${p.claimed_entity}`;
      box.append(who);
    }
    if (p.rationale) {
      const r = document.createElement("div");
      r.className = "rationale";
      r.textContent = `"${p.rationale}"`;
      box.append(r);
    }
    if (Array.isArray(p.deception_cues) && p.deception_cues.length) {
      const cues = document.createElement("div"); cues.className = "cues";
      const nice = { urgency:"urgency", authority_claim:"authority", entity_host_mismatch:"brand/host mismatch", fake_browser_chrome:"fake browser frame", fake_captcha_instructions:"fake captcha" };
      for (const c of p.deception_cues) { const s=document.createElement("span"); s.className="cue"; s.textContent=nice[c]||c; cues.append(s); }
      box.append(cues);
    }
  }
}

// Where the inference ran. This is the SDK's own report, not a guess.
const meta = $("meta");
if (verdict?.inferenceSource === "ON_DEVICE") {
  meta.append(chip("device", "On device", "Gemini Nano ran on this computer. The page never left it."));
} else if (verdict?.inferenceSource === "IN_CLOUD") {
  meta.append(chip("cloud", "Cloud, summary only", "Gemini Nano was not available, so Gemini in the cloud saw a summary with no page text and no screenshot."));
} else if (verdict) {
  meta.append(chip("off", "Rules only", "The model did not answer, so the rule checks decided on their own."));
}

if (verdict?.latencyMs != null) meta.append(plain(`${verdict.latencyMs} ms`));
if (verdict?.score != null) meta.append(plain(`score ${verdict.score}`));
if (verdict?.vantage?.signals?.length) meta.append(chip("cloud", "second vantage"));

// The empty-state check has to come BEFORE the pack chip, which always
// appends and so made this branch unreachable.
if (!meta.childNodes.length) meta.append(plain("This page does not ask for anything sensitive, so it was not checked."));
if (policy.killSwitch) meta.append(chip("off", "kill switch on"));

$("setup").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
});

$("report").addEventListener("click", async () => {
  if (host) await chrome.runtime.sendMessage({ type: "TRUST_HOST", host }).catch(() => {});
  $("report").textContent = "Thanks: unblocked here";
  $("report").disabled = true;
});

// Reporting is opt-in, so it has to be visible and changeable where people
// actually look. It used to live only in onboarding, and when it was off the
// one symptom was an empty threat board with no explanation.
$("telemetry").checked = Boolean(policy.telemetryEnabled);
$("telemetry").addEventListener("change", async (e) => {
  await setPolicy({ telemetryEnabled: e.target.checked });
  renderReport();
});

async function renderReport() {
  const el = $("report-status");
  el.replaceChildren();
  const got = await chrome.storage.session.get("report.last").catch(() => ({}));
  const last = got["report.last"];
  if (!last) {
    el.append(plain($("telemetry").checked ? "No page has been reported yet." : "Off. Nothing leaves this device."));
    return;
  }
  el.append(chip(last.ok ? "device" : "off", last.ok ? "reported" : "not reported"));
  el.append(plain(`${last.host}: ${last.why}`));
}
renderReport();

// A site the user trusted is skipped entirely, which is easy to forget during
// testing. Say so, and allow undoing it.
if (host && policy.userTrusted.includes(host)) {
  $("tier").textContent = "Trusted by you";
  $("dot").className = "dot ok";
  const undo = document.createElement("button");
  undo.className = "ghost";
  undo.textContent = "Stop trusting this site";
  undo.style.marginTop = "8px";
  undo.addEventListener("click", async () => {
    await setPolicy({ userTrusted: policy.userTrusted.filter((h) => h !== host) });
    undo.textContent = "Done. Reload the page.";
    undo.disabled = true;
  });
  $("meta").append(undo);
}

// The threat list: how many sites, when it last synced, and a way to sync now
// rather than waiting up to 30 minutes for the next scheduled run.
function agoText(ms) {
  if (!ms) return "never";
  const mins = Math.round((Date.now() - ms) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  return `${Math.round(mins / 60)} h ago`;
}

async function renderList() {
  const p = await getPolicy();
  $("list-status").textContent = `${p.denylist.length.toLocaleString()} sites, synced ${agoText(p.lastSyncAt)}`;
}
renderList();

$("sync").addEventListener("click", async () => {
  $("sync").disabled = true;
  $("sync").textContent = "Syncing";
  const r = await chrome.runtime.sendMessage({ type: "SYNC_NOW" }).catch((e) => ({ ok: false, error: e?.message }));
  $("sync").textContent = r?.ok ? "Synced" : "Failed";
  await renderList();
  if (!r?.ok) $("list-status").textContent = `Sync failed: ${r?.error || "no response"}`;
  setTimeout(() => { $("sync").disabled = false; $("sync").textContent = "Sync now"; }, 1500);
});

// A clear, screen-recordable proof of where the analysis ran. inferenceSource
// is the SDK's own report, not a label we chose.
if (verdict && verdict.inferenceSource) {
  $("proof-wrap").hidden = false;
  const box = $("proof");
  const onDevice = verdict.inferenceSource === "ON_DEVICE";
  box.className = `proof ${onDevice ? "device" : "cloud"}`;
  const dot = document.createElement("span"); dot.className = "dot"; box.append(dot);
  const text = document.createElement("div");
  const b = document.createElement("b");
  b.textContent = onDevice ? "On your device - Gemini Nano" : "In the cloud - summary only";
  const s = document.createElement("span");
  const bits = [];
  if (onDevice) bits.push("the page never left this computer");
  if (verdict.latencyMs != null) bits.push(`${verdict.latencyMs} ms`);
  s.textContent = bits.join(" · ");
  text.append(b, s);
  box.append(text);

  $("verify").addEventListener("click", () => {
    const v = $("verify-steps");
    v.hidden = !v.hidden;
  });
  // Clicking the on-device-internals code opens it, since you cannot type a
  // chrome:// URL from inside a page.
  $("verify-steps").querySelector("code").style.cursor = "pointer";
  $("verify-steps").querySelector("code").addEventListener("click", () => {
    chrome.tabs.create({ url: "chrome://on-device-internals" }).catch(() => {});
  });
} else {
  $("verify")?.remove();
}
