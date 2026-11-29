// Onboarding.
//
// This is an extension PAGE, not a tab on the hosted console and not the
// offscreen document, for one reason: both things here need a genuine user
// gesture. chrome.permissions.request requires one, and so does starting the
// Gemini Nano download. An offscreen document can never be focused, so it can
// never supply user activation.

import { deviceAvailability, initFirebase, onDeviceModel } from "../shared/engine.js";
import { getPolicy, setPolicy } from "../shared/policy.js";

const $ = (id) => document.getElementById(id);

const HOST_PERMISSION = { origins: ["<all_urls>"] };

async function refreshPermission() {
  const granted = await chrome.permissions.contains(HOST_PERMISSION);
  $("perm-status").textContent = granted ? "Granted" : "Not granted yet";
  $("step-perm").classList.toggle("done", granted);
  $("grant").disabled = granted;
  if (granted) $("grant").textContent = "Site access granted";
  return granted;
}

// Asked directly, in this page. It is a property of the browser, so it does
// not go through the service worker and does not depend on Firebase.
async function refreshModel() {
  const availability = await deviceAvailability();
  const statusEl = $("model-status");
  const btn = $("download");

  switch (availability) {
    case "available":
      statusEl.textContent = "Ready — running on this device";
      btn.disabled = true;
      btn.textContent = "Model ready";
      $("step-model").classList.add("done");
      return true;
    case "downloading":
      statusEl.textContent = "Downloading…";
      btn.disabled = true;
      return false;
    case "downloadable":
      statusEl.textContent = "Not downloaded yet";
      btn.disabled = false;
      return false;
    default:
      statusEl.textContent =
        "This device cannot run the on-device model. Cloaked will use the cloud instead.";
      btn.disabled = true;
      return false;
  }
}

async function maybeFinish() {
  const granted = await chrome.permissions.contains(HOST_PERMISSION);
  if (granted) $("step-done").hidden = false;
}

$("grant").addEventListener("click", async () => {
  // Must be called directly from the click, with no await before it.
  const granted = await chrome.permissions.request(HOST_PERMISSION);
  if (!granted) {
    $("perm-status").textContent = "Declined — Cloaked cannot protect pages without this";
    return;
  }
  await refreshPermission();
  await maybeFinish();
});

$("download").addEventListener("click", async () => {
  // Started HERE, synchronously inside the click, against a model instance
  // created in this page. Forwarding the request to the offscreen document
  // loses the user activation the download requires, and an offscreen
  // document can never be focused to supply its own.
  $("download").disabled = true;
  $("model-status").textContent = "Starting download…";
  $("bar").hidden = false;

  const onProgress = (value) => {
    const pct = Math.round((Number(value) || 0) * 100);
    $("bar").querySelector("i").style.width = `${pct}%`;
    $("model-status").textContent = `Downloading… ${pct}%`;
  };

  try {
    const { app } = initFirebase();
    const model = onDeviceModel(app);
    await model.initializeDeviceModel(onProgress);
    $("bar").querySelector("i").style.width = "100%";
    await refreshModel();
  } catch (err) {
    $("model-status").textContent = err?.message || "Download failed";
    $("download").disabled = false;
  }
  await maybeFinish();
});

// Telemetry is opt-IN. The privacy policy says declining keeps full local
// protection, so the default must genuinely be off.
const policy = await getPolicy();
$("telemetry").checked = Boolean(policy.telemetryEnabled);
$("telemetry").addEventListener("change", async (e) => {
  await setPolicy({ telemetryEnabled: e.target.checked });
});

$("close").addEventListener("click", () => window.close());

await refreshPermission();
await refreshModel();
await maybeFinish();
