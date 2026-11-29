// The T3 interstitial. Reached by a declarativeNetRequest redirect, so the
// blocked page never loaded at all.

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const blockedHost = params.get("h") || "";
const blockedUrl = params.get("u") || (blockedHost ? `https://${blockedHost}/` : "");
const reasons = (params.get("r") || "").split("|").filter(Boolean);
if (blockedHost && !reasons.length) reasons.push("Listed on the shared threat list");

let host = "";
try { host = new URL(blockedUrl).hostname; } catch { host = blockedUrl; }

// With no host there is nothing to name, and an empty chip reads as a bug.
if (host) $("host").textContent = host;
else $("host").remove();

if (reasons.length) {
  $("lede").textContent = "Cloaked stopped it before it loaded. Here is what it matched:";
  for (const r of reasons.slice(0, 5)) {
    const li = document.createElement("li");
    li.textContent = r;
    $("reasons").append(li);
  }
}

$("back").addEventListener("click", () => {
  if (history.length > 1) history.back();
  else chrome.tabs.getCurrent().then((t) => t && chrome.tabs.remove(t.id));
});

$("proceed").addEventListener("click", async () => {
  if (!host) return;
  await chrome.runtime.sendMessage({ type: "TRUST_HOST", host }).catch(() => {});
  if (blockedUrl) location.replace(blockedUrl);
});
