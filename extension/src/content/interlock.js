// Field locking.
//
// The loss event in phishing is submission, not page load. This holds the
// sensitive fields for the few milliseconds the deterministic pass needs and
// the few hundred the on-device model needs, then either keeps them locked
// (T2) or releases them.
//
// It ALWAYS fails open: every path out of here releases the fields.

// "click" is here for file inputs: readOnly does nothing to them, so the file
// picker would still open for the identity-document case.
const BLOCKED_EVENTS = ["keydown", "keypress", "beforeinput", "paste", "drop", "cut", "click"];

export class Interlock {
  constructor() {
    this.locked = new Map(); // element -> { readOnly, ariaDisabled }
    this.engaged = false;
    this.onBlocked = null;
    this._handler = this._handler.bind(this);
    this._submitHandler = this._submitHandler.bind(this);
    this._observer = null;
  }

  _handler(e) {
    if (!this.engaged) return;
    const t = e.target;
    if (!t || !this.locked.has(t)) return;
    // A click on anything but a file input is harmless and blocking it would
    // stop the user focusing the field to read the warning.
    if (e.type === "click" && (t.type || "").toLowerCase() !== "file") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.onBlocked?.();
  }

  _submitHandler(e) {
    if (!this.engaged) return;
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    for (const el of this.locked.keys()) {
      if (form.contains(el)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.onBlocked?.();
        return;
      }
    }
  }

  engage(fields) {
    const added = [];
    for (const el of fields) {
      if (this.locked.has(el)) continue;
      this.locked.set(el, {
        readOnly: el.readOnly,
        ariaDisabled: el.getAttribute("aria-disabled"),
      });
      added.push(el);
      try {
        el.readOnly = true;
        el.setAttribute("aria-disabled", "true");
        el.dataset.cloakedLocked = "1";
      } catch { /* exotic element */ }
    }

    if (this.engaged) {
      // Already engaged, but these fields are new — a single-page app can swap
      // in a second credential form while the first lock is still up. Without
      // this they were set readOnly once and the page could strip it back off
      // unopposed.
      for (const el of added) {
        this._observer?.observe(el, { attributes: true, attributeFilter: ["readonly", "disabled"] });
      }
      return;
    }
    this.engaged = true;

    for (const type of BLOCKED_EVENTS) {
      document.addEventListener(type, this._handler, { capture: true });
    }
    document.addEventListener("submit", this._submitHandler, { capture: true });

    // The page may strip readOnly back off. Put it back.
    this._observer = new MutationObserver((records) => {
      if (!this.engaged) return;
      for (const r of records) {
        const el = r.target;
        if (this.locked.has(el) && !el.readOnly) {
          try { el.readOnly = true; } catch { /* ignore */ }
        }
      }
    });
    for (const el of this.locked.keys()) {
      this._observer.observe(el, { attributes: true, attributeFilter: ["readonly", "disabled"] });
    }
  }

  /** Release everything. Called on allow, on timeout, and on any error. */
  release() {
    if (!this.engaged && this.locked.size === 0) return;
    this.engaged = false;

    for (const type of BLOCKED_EVENTS) {
      document.removeEventListener(type, this._handler, { capture: true });
    }
    document.removeEventListener("submit", this._submitHandler, { capture: true });
    this._observer?.disconnect();
    this._observer = null;

    for (const [el, prev] of this.locked) {
      try {
        el.readOnly = prev.readOnly;
        if (prev.ariaDisabled == null) el.removeAttribute("aria-disabled");
        else el.setAttribute("aria-disabled", prev.ariaDisabled);
        delete el.dataset.cloakedLocked;
      } catch { /* element gone */ }
    }
    this.locked.clear();
  }

  get size() {
    return this.locked.size;
  }
}
