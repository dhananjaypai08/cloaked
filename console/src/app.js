// The console. A hosted web app that shares the extension's schema and its
// cloud observer, so "what a scanner is served" means the same thing in both.

import { initializeApp } from "firebase/app";
import { CustomProvider, initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, AgentPlatformBackend, InferenceMode } from "firebase/ai";
import { getAuth, signInAnonymously } from "firebase/auth";
import { collection, getFirestore, limit, onSnapshot, orderBy, query } from "firebase/firestore";

import { firebaseConfig, isConfigured } from "../../extension/src/shared/firebase-config.js";
import { CLOUD_MODEL, crawlerPrompt, parsePerception } from "../../extension/src/shared/schema.js";
import { APPCHECK_DEBUG_TOKEN, RECAPTCHA_SITE_KEY } from "./config.js";

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text; // model output is untrusted: never innerHTML
  return n;
};

function setState(text, cls = "") {
  const p = $("board-state");
  p.textContent = text;
  p.className = `pill ${cls}`;
}

function emptyRow(message) {
  const tr = el("tr");
  const td = el("td", "empty", message);
  td.colSpan = 4;
  tr.append(td);
  return tr;
}

if (!isConfigured()) {
  setState("Not configured", "err");
  $("threat-rows").replaceChildren(
    emptyRow("Firebase config missing from this build: see SETUP.md step B2")
  );
  throw new Error("firebase config missing");
}

const app = initializeApp(firebaseConfig);

// Unlike the extension, a web page may load the reCAPTCHA script, so the
// console uses the real attestation provider when one is configured. MV3
// forbids remote code, which is why the extension always uses a debug token.
if (RECAPTCHA_SITE_KEY !== "REPLACE_ME") {
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  });
} else if (APPCHECK_DEBUG_TOKEN) {
  // No production key yet. App Check is enforced for AI Logic, so without a
  // token the link checker would simply fail: fall back to the debug token,
  // which the hackathon rules accept for submissions.
  //
  // This is a pre-production arrangement and is visible in the bundle. Set a
  // reCAPTCHA key (SETUP.md B7b) before this is anything but a demo.
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = APPCHECK_DEBUG_TOKEN;
  initializeAppCheck(app, {
    provider: new CustomProvider({
      getToken: () => Promise.resolve({ token: "", expireTimeMillis: Date.now() + 3_600_000 }),
    }),
    isTokenAutoRefreshEnabled: true,
  });
  console.warn("Using an App Check DEBUG token. Set a reCAPTCHA key before real use: SETUP.md B7b.");
} else {
  console.warn("No App Check provider configured: AI Logic requests will be rejected. See SETUP.md B7.");
}

const auth = getAuth(app);
const db = getFirestore(app);
const ai = getAI(app, { backend: new AgentPlatformBackend("global") });

// The same cloud observer the extension uses, with the same prompt and schema.
const crawlerModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_IN_CLOUD,
  inCloudParams: {
    model: CLOUD_MODEL,
    tools: [{ urlContext: {} }, { googleSearch: {} }],
    generationConfig: { temperature: 0 },
  },
});

await signInAnonymously(auth).catch((e) => {
  setState("Sign-in failed", "err");
  console.error(e);
});

// ---------------------------------------------------------------- the board

const CLASS_LABEL = {
  adjudicated: "Impersonation",
  "cloaked-suspect": "Cloaking",
  community: "Reported by many",
  feed: "Threat feed",
};

function ago(ts) {
  if (!ts) return "-";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

// The synced pack: public phishing feeds the extension blocks at navigation.
let pack = null;
fetch("/pack.json", { cache: "no-cache" })
  .then((r) => (r.ok ? r.json() : null))
  .then((p) => { pack = p; renderStats(lastRows); })
  .catch(() => {});
let lastRows = [];

function renderStats(rows) {
  lastRows = rows;
  const cloaking = rows.filter((r) => r.class === "cloaked-suspect").length;
  const built = pack?.built_at ? ago(pack.built_at) : "loading";
  const stats = [
    [pack ? pack.denylist.length.toLocaleString() : "loading", "Known phishing sites, from public feeds"],
    [rows.length, "Confirmed by Cloaked"],
    [cloaking, "Caught hiding from scanners"],
    [built, "List last updated"],
  ];
  $("stats").replaceChildren(
    ...stats.map(([n, label]) => {
      const d = el("div", "stat");
      d.append(el("b", null, String(n)), el("span", null, label));
      return d;
    })
  );
}

function renderRows(rows) {
  const tbody = $("threat-rows");
  if (!rows.length) {
    tbody.replaceChildren(emptyRow("None yet. A site appears here a few seconds after the server confirms a report."));
    return;
  }
  tbody.replaceChildren(
    ...rows.map((r) => {
      const tr = el("tr");
      tr.append(el("td", "mono", r.host));
      const tagCell = el("td");
      tagCell.append(el("span", `tag ${r.class}`, CLASS_LABEL[r.class] || r.class));
      tr.append(tagCell, el("td", null, r.evidence || "-"), el("td", null, ago(r.updated_at)));
      return tr;
    })
  );
}

onSnapshot(
  query(collection(db, "threats"), orderBy("updated_at", "desc"), limit(50)),
  (snap) => {
    const rows = snap.docs.map((d) => ({ host: d.id, ...d.data() }));
    setState("Live", "live");
    renderStats(rows);
    renderRows(rows);
  },
  (err) => {
    setState("Unavailable", "err");
    console.error(err);
  }
);

// ------------------------------------------------------------ link pre-check

const SCANVIEW = "https://us-central1-cloaked-98efd.cloudfunctions.net/scanview";

$("check-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = $("check-url").value.trim();
  if (!url) return;

  $("check-btn").disabled = true;
  $("check-btn").textContent = "Checking";
  $("check-result").replaceChildren(el("p", "fine", "Fetching the address as a scanner and taking a screenshot… this can take a few seconds."));

  try {
    const res = await fetch(`${SCANVIEW}?url=${encodeURIComponent(url)}`);
    const data = await res.json();
    if (!data.ok) {
      const card = el("div", "card result");
      card.append(el("h3", null, "Could not check that address"), el("p", "fine", data.error || "Unknown error."));
      $("check-result").replaceChildren(card);
      return;
    }

    const s = data.scanner || {};
    const card = el("div", "card result");

    const verdict = el("div", "verdict");
    if (s.has_sign_in) {
      verdict.className = "verdict warn";
      verdict.append(el("b", null, "A scanner is shown a sign-in form here."),
        el("span", null, "That is normal for a real login page. Cloaking is when a scanner is shown something harmless but you are shown the form."));
    } else {
      verdict.className = "verdict ok";
      verdict.append(el("b", null, "A scanner is shown a page with no sign-in form."),
        el("span", null, "If your own browser is shown a sign-in form at this same address, the site is cloaking. The extension checks your side on your device."));
    }
    card.append(verdict);

    const dl = el("dl", "kv");
    const add = (k, v) => { dl.append(el("dt", null, k), el("dd", null, v || "-")); };
    add("Address", data.host);
    add("Page title", s.title);
    add("Status", s.status ? `HTTP ${s.status}` : "-");
    add("Sign-in form", s.has_sign_in ? "yes" : "no");
    card.append(dl);

    // A real screenshot of the page the scanner received. If the server could
    // not render one, fall back to rendering the returned HTML in a frame.
    if (s.image) {
      card.append(el("div", "k", "What the scanner was served"));
      const img = document.createElement("img");
      img.className = "scanshot";
      img.src = s.image;
      img.alt = "Screenshot of what the scanner was served";
      card.append(img);
    } else if (s.html) {
      card.append(el("div", "k", "What the scanner was served"));
      const frame = document.createElement("iframe");
      frame.className = "scanframe";
      frame.setAttribute("sandbox", "");
      frame.setAttribute("title", "What the scanner was served");
      frame.srcdoc = s.html;
      card.append(frame);
    }
    $("check-result").replaceChildren(card);
  } catch (err) {
    const card = el("div", "card result");
    card.append(el("h3", null, "Check failed"), el("p", "fine", String(err?.message || err)));
    $("check-result").replaceChildren(card);
  } finally {
    $("check-btn").disabled = false;
    $("check-btn").textContent = "Check";
  }
});
