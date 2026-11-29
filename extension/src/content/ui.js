// All in-page UI, rendered inside a closed shadow root so page CSS cannot
// restyle it and page script cannot easily read it.
//
// Honest limitation: a content script shares the renderer with a page the
// adversary controls. The host element is re-appended if removed, but the real
// guarantee is the field lock in interlock.js, not this overlay.

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; margin: 0; padding: 0; }
.wrap {
  font: 400 14px/1.55 -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
  color: #101828;
  --surface:#FFFFFF; --subtle:#F2F4F7; --border:#E4E7EC; --border-strong:#D0D5DD;
  --text-2:#475467; --text-3:#667085; --accent:#3E63DD; --accent-hover:#3358D4;
  --warn:#B54708; --warn-soft:#FFFAEB; --warn-border:#FEDF89;
  --danger:#B42318; --danger-soft:#FEF3F2; --danger-border:#FECDCA;
  --ok:#067647; --ok-soft:#ECFDF3; --ok-border:#ABEFC6; --cloud-soft:#EEF2FF; --cloud-border:#C7D2FE;
}
.scrim {
  position: fixed; inset: 0; z-index: 2147483647;
  background: rgba(16, 24, 40, .45); backdrop-filter: blur(3px);
  display: grid; place-items: center; padding: 24px;
  animation: fade .15s ease-out;
}
@keyframes fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes rise { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
.card {
  width: min(460px, 100%); background: var(--surface);
  border: 1px solid var(--border); border-radius: 12px;
  box-shadow: 0 20px 48px rgba(16,24,40,.18); overflow: hidden;
  animation: rise .2s cubic-bezier(.2,.8,.3,1);
}
.head { display: flex; gap: 14px; align-items: flex-start; padding: 22px 22px 14px; }
.icon { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; flex: none; }
.icon.t2 { background: var(--warn-soft); color: var(--warn); border: 1px solid var(--warn-border); }
.icon.t3 { background: var(--danger-soft); color: var(--danger); border: 1px solid var(--danger-border); }
.icon.pending { background: var(--subtle); color: var(--text-3); border: 1px solid var(--border); animation: pulse 1.1s ease-in-out infinite; }
.icon svg { width: 18px; height: 18px; }
@keyframes pulse { 0%,100% { opacity: .5 } 50% { opacity: 1 } }
h1 { font-size: 16px; font-weight: 600; letter-spacing: -.01em; color: #101828; }
.sub { color: var(--text-2); font-size: 13.5px; margin-top: 4px; }
.host { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; color: #101828;
  background: var(--subtle); border: 1px solid var(--border);
  border-radius: 6px; padding: 3px 8px; display: inline-block; margin-top: 10px;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
ul { list-style: none; padding: 0 22px 6px 72px; display: grid; gap: 8px; }
li { display: flex; gap: 10px; font-size: 13px; color: var(--text-2); align-items: flex-start; }
li::before { content: ""; width: 5px; height: 5px; border-radius: 50%; background: var(--warn); margin-top: 7px; flex: none; }
.report { display: flex; gap: 8px; align-items: center; padding: 12px 22px 0; font-size: 12.5px; color: var(--text-2); flex-wrap: wrap; }
.report.done { color: var(--ok); }
.report svg { flex: none; }
.report .link { background: none; border: none; color: var(--accent); font-weight: 600; cursor: pointer; padding: 0; font-size: 12.5px; text-decoration: underline; }
.foot { display: flex; gap: 8px; padding: 16px 22px; border-top: 1px solid var(--border);
  margin-top: 14px; flex-wrap: wrap; background: #FCFCFD; }
button { font: 500 13px -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; border-radius: 8px;
  padding: 9px 16px; cursor: pointer; border: 1px solid transparent; transition: background .12s; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.primary { background: var(--accent); color: #fff; flex: 1; min-width: 140px; }
.primary:hover { background: var(--accent-hover); }
.ghost { background: var(--surface); color: #101828; border-color: var(--border-strong); }
.ghost:hover { background: var(--subtle); }
.meta { padding: 0 22px 0 72px; font-size: 12px; color: var(--text-3); display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.badge { border: 1px solid var(--border); border-radius: 6px; padding: 2px 8px; font-size: 11.5px; font-weight: 500; }
.badge.device { color: var(--ok); border-color: var(--ok-border); background: var(--ok-soft); }
.badge.cloud { color: var(--accent); border-color: var(--cloud-border); background: var(--cloud-soft); }
.banner {
  position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 2147483646;
  width: min(640px, calc(100% - 24px));
  background: var(--warn-soft); border: 1px solid var(--warn-border); border-radius: 10px;
  box-shadow: 0 8px 24px rgba(16,24,40,.12);
  padding: 10px 12px 10px 16px; display: flex; gap: 12px; align-items: center;
  font-size: 13px; animation: rise .2s ease-out; color: var(--warn);
}
.banner .grow { flex: 1; color: #7A2E0E; }
.x { background: none; border: none; color: var(--warn); font-size: 18px; line-height: 1; padding: 2px 6px; cursor: pointer; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--warn); flex: none; }
`;

const ID = "__cloaked_ui__";

function mount() {
  let host = document.getElementById(ID);
  if (host && host.__shadow) return host;
  host = document.createElement("div");
  host.id = ID;
  host.setAttribute("aria-live", "assertive");
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = CSS;
  const wrap = document.createElement("div");
  wrap.className = "wrap";
  shadow.append(style, wrap);
  host.__shadow = shadow;
  host.__wrap = wrap;
  (document.documentElement || document.body).appendChild(host);

  // The page can remove our element; put it back.
  new MutationObserver(() => {
    if (!host.isConnected) (document.documentElement || document.body).appendChild(host);
  }).observe(document.documentElement, { childList: true });

  return host;
}

export function clearUI() {
  const host = document.getElementById(ID);
  if (host && host.__wrap) host.__wrap.replaceChildren();
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text; // textContent only: model output is untrusted
  return n;
}

function reportIcon(ok) {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("width", "15"); svg.setAttribute("height", "15");
  svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8"); svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
  const p = document.createElementNS(svgNS, "path");
  p.setAttribute("d", "M3.5 8.5l3 3 6-7"); svg.append(p);
  return svg;
}

function inferenceBadge(source) {
  if (!source) return null;
  const onDevice = source === "ON_DEVICE";
  const b = el("span", `badge ${onDevice ? "device" : "cloud"}`, onDevice ? "on-device" : "cloud");
  b.title = onDevice
    ? "Analysed by Gemini Nano on this machine. The page never left your device."
    : "Analysed by Gemini in the cloud.";
  return b;
}

/**
 * The interlock overlay. Fields are already locked before this renders.
 * @param {Object} v verdict
 * @param {{onUnlock: Function, onBack: Function}} handlers
 */
export function showInterlock(v, handlers) {
  const host = mount();
  const wrap = host.__wrap;
  wrap.replaceChildren();

  const scrim = el("div", "scrim");
  const card = el("div", "card");

  const head = el("div", "head");
  const tierClass = v.pending ? "pending" : (v.tier >= 3 ? "t3" : "t2");
  const icon = el("div", `icon ${tierClass}`);
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const path = document.createElementNS(svgNS, "path");
  path.setAttribute("d", v.pending
    ? "M10 4v6l3.5 2M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16z"
    : "M4 9V6.5a6 6 0 0 1 12 0V9M3.5 9h13v8h-13z");
  svg.append(path);
  icon.append(svg);
  head.append(icon);
  const headText = el("div");
  headText.append(
    el("h1", null, v.pending ? "Checking this page…" : "This page is asking for sensitive information"),
    el("p", "sub", v.pending
      ? "Fields are locked for a moment while this is checked on your device."
      : "It is not on your list of trusted sites, and these things stand out:"),
    el("code", "host", v.host || "")
  );
  head.append(headText);
  card.append(head);

  if (!v.pending && v.reasons?.length) {
    const ul = el("ul");
    for (const r of v.reasons.slice(0, 5)) ul.append(el("li", null, r));
    card.append(ul);
  }

  const meta = el("div", "meta");
  const badge = inferenceBadge(v.inferenceSource);
  if (badge) meta.append(badge);
  if (v.cloudPending) meta.append(el("span", null, "second opinion in progress…"));
  if (meta.childNodes.length) card.append(meta);

  if (!v.pending) {
    // What is happening with reporting, and a way to do it if it is off. The
    // report is otherwise automatic, so people could not tell it had happened.
    const report = el("div", "report");
    if (v.reportState === "sent") {
      report.className = "report done";
      report.append(reportIcon(true), el("span", null, "Reported to Cloaked, so other people are warned about this site."));
    } else if (v.reportState === "off") {
      report.append(el("span", null, "Reporting is off. Other people will not be warned about this site."));
      const btn = el("button", "link", "Report it");
      btn.addEventListener("click", () => { handlers.onReport?.(); report.replaceChildren(reportIcon(true), el("span", null, "Thanks. Reported to warn other people.")); report.className = "report done"; });
      report.append(btn);
    }
    if (v.reportState) card.append(report);

    const foot = el("div", "foot");
    const back = el("button", "primary", "Take me back");
    back.addEventListener("click", handlers.onBack);
    const unlock = el("button", "ghost", "I trust this site, unlock it");
    unlock.addEventListener("click", handlers.onUnlock);
    foot.append(back, unlock);
    card.append(foot);
    queueMicrotask(() => back.focus());
  }

  scrim.append(card);
  wrap.append(scrim);
}

/** T1: a banner, dismissible, nothing locked. */
export function showBanner(v, handlers) {
  const host = mount();
  const wrap = host.__wrap;
  wrap.replaceChildren();

  const bar = el("div", "banner");
  bar.append(el("div", "dot"));
  const grow = el("div", "grow", v.reasons?.[0] || "Something about this page is unusual.");
  bar.append(grow);
  const badge = inferenceBadge(v.inferenceSource);
  if (badge) bar.append(badge);
  const x = el("button", "x", "×");
  x.setAttribute("aria-label", "Dismiss");
  x.addEventListener("click", () => { clearUI(); handlers?.onDismiss?.(); });
  bar.append(x);
  wrap.append(bar);
}
