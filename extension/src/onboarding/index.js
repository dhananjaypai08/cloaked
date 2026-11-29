// Onboarding.
//
// This is an extension PAGE, not a tab on the hosted console and not the
// offscreen document, for one reason: both things here need a genuine user
// gesture. chrome.permissions.request requires one, and so does starting the
// Gemini Nano download. An offscreen document can never be focused, so it can
// never supply user activation.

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

async function refreshModel() {
  const res = await chrome.runtime.sendMessage({ type: "DEVICE_STATUS" }).catch(() => null);
  const availability = res?.availability;
  const statusEl = $("model-status");
  const btn = $("download");

  if (res?.error) {
    statusEl.textContent = res.error;
    btn.disabled = true;
    return false;
  }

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
  $("download").disabled = true;
  $("model-status").textContent = "Starting download…";
  $("bar").hidden = false;

  const res = await chrome.runtime.sendMessage({ type: "INIT_DEVICE_MODEL" }).catch((e) => ({
    ok: false, error: e?.message,
  }));

  if (res?.ok) {
    $("bar").querySelector("i").style.width = "100%";
    await refreshModel();
  } else {
    $("model-status").textContent = res?.error || "Download failed";
    $("download").disabled = false;
  }
  await maybeFinish();
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "DEVICE_MODEL_PROGRESS" && typeof msg.progress === "number") {
    const pct = Math.round(msg.progress * 100);
    $("bar").hidden = false;
    $("bar").querySelector("i").style.width = `${pct}%`;
    $("model-status").textContent = `Downloading… ${pct}%`;
  }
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
