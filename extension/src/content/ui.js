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
  font: 400 14px/1.5 ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: #E6EDF7;
  --ink: #0B0E14; --surface: #141A24; --border: #243040;
  --muted: #8B9AAF; --accent: #4ADE80; --warn: #FBBF24; --danger: #F87171;
}
.scrim {
  position: fixed; inset: 0; z-index: 2147483647;
  background: rgba(5, 8, 13, .72); backdrop-filter: blur(6px);
  display: grid; place-items: center; padding: 24px;
  animation: fade .18s ease-out;
}
@keyframes fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes rise { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: none } }
.card {
  width: min(480px, 100%); background: var(--surface);
  border: 1px solid var(--border); border-radius: 14px;
  box-shadow: 0 24px 64px rgba(0,0,0,.5); overflow: hidden;
  animation: rise .22s cubic-bezier(.2,.8,.3,1);
}
.head { display: flex; gap: 12px; align-items: flex-start; padding: 20px 20px 14px; }
.dot { width: 10px; height: 10px; border-radius: 50%; margin-top: 6px; flex: none; }
.dot.t2 { background: var(--warn); box-shadow: 0 0 0 4px rgba(251,191,36,.15); }
.dot.t3 { background: var(--danger); box-shadow: 0 0 0 4px rgba(248,113,113,.15); }
.dot.pending { background: var(--muted); animation: pulse 1.1s ease-in-out infinite; }
@keyframes pulse { 0%,100% { opacity: .35 } 50% { opacity: 1 } }
h1 { font-size: 16px; font-weight: 600; letter-spacing: -.01em; }
.sub { color: var(--muted); font-size: 13px; margin-top: 3px; }
.host { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
  color: #CBD5E1; background: rgba(255,255,255,.04); border: 1px solid var(--border);
  border-radius: 6px; padding: 2px 6px; display: inline-block; margin-top: 8px;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
ul { list-style: none; padding: 0 20px 4px; display: grid; gap: 7px; }
li { display: flex; gap: 9px; font-size: 13px; color: #CBD5E1; align-items: flex-start; }
li::before { content: ""; width: 4px; height: 4px; border-radius: 50%; background: var(--warn);
  margin-top: 8px; flex: none; }
.foot { display: flex; gap: 8px; padding: 16px 20px 18px; border-top: 1px solid var(--border);
  margin-top: 12px; flex-wrap: wrap; }
button { font: inherit; font-size: 13px; font-weight: 500; border-radius: 8px;
  padding: 9px 14px; cursor: pointer; border: 1px solid transparent; transition: .12s; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.primary { background: var(--accent); color: #06240F; flex: 1; min-width: 140px; }
.primary:hover { filter: brightness(1.08); }
.ghost { background: transparent; color: var(--muted); border-color: var(--border); }
.ghost:hover { color: #E6EDF7; border-color: #37485E; }
.meta { padding: 0 20px; font-size: 11px; color: var(--muted); display: flex;
  gap: 6px; align-items: center; flex-wrap: wrap; }
.badge { border: 1px solid var(--border); border-radius: 999px; padding: 2px 8px;
  font-size: 10.5px; letter-spacing: .02em; text-transform: uppercase; }
.badge.device { color: var(--accent); border-color: rgba(74,222,128,.3); background: rgba(74,222,128,.07); }
.badge.cloud  { color: #7DD3FC; border-color: rgba(125,211,252,.3); background: rgba(125,211,252,.07); }
.banner {
  position: fixed; top: 0; left: 0; right: 0; z-index: 2147483646;
  background: var(--surface); border-bottom: 1px solid var(--border);
  padding: 10px 16px; display: flex; gap: 12px; align-items: center;
  font-size: 13px; animation: rise .2s ease-out;
}
.banner .grow { flex: 1; color: #CBD5E1; }
.x { background: none; border: none; color: var(--muted); font-size: 18px; line-height: 1;
  padding: 2px 6px; cursor: pointer; }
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
  head.append(el("div", `dot ${v.pending ? "pending" : "t2"}`));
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
  bar.append(el("div", "dot t2"));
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
