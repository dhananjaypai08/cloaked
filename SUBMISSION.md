# Submission

Working drafts for the Devpost form and the demo video. Not part of the product.

---

## Text description

### Inspiration

Phishing blocklists all rest on one assumption: that a crawler can fetch the
page and see what the victim sees. Cloaking breaks that assumption on purpose.
The server shows a decoy to anything that looks like a scanner and the real
credential form only to a plausible victim — filtering on IP, user agent,
referrer, a single-use token, or a CAPTCHA gate.

Microsoft counted more than 100 million CAPTCHA-gated phishing attacks between
July 2025 and June 2026. Gating is exactly the pattern that hides a credential
page from a scanner.

If a page hides from every crawler, there is one observer left that it cannot
hide from: the browser that is about to type the password.

### What it does

Cloaked is a Chrome extension that treats the browser as that observer.

The moment a page asks for something sensitive — a password, a one-time code, a
seed phrase, a card number, or a paste-and-run command — the fields lock. Not
after a verdict: on the trigger, before any scoring. In phishing the loss event
is submission, not page load, so the interlock is what buys the time to think.

Gemini Nano then classifies the page from a screenshot and a structural digest,
on the device. Separately, cloud Gemini fetches the same URL with the URL context
tool and fills the same schema from outside, the way a scanner would. Where the
two disagree — your browser asked for a password, a crawler served a decoy — that
is cloaking, and it is the thing a blocklist structurally cannot observe.

A second test runs alongside it: if the page claims to be a company, is this
actually one of that company's domains? That catches pages which are not cloaked
at all.

Confirmed hosts go to a shared list, and every other device blocks them at
navigation time, before any content loads.

### How we built it

Firebase AI Logic hybrid inference, used as the architecture rather than as a
fallback. Both observers are `getGenerativeModel` instances on the same SDK
filling the same JSON schema; one is `PREFER_ON_DEVICE`, the other
`ONLY_IN_CLOUD` with the URL context tool and Search grounding. Because the
schema is shared, comparing the two vantages is a field-by-field comparison in
code rather than prose matching.

The engine runs in an offscreen document, because a Manifest V3 service worker
has no DOM and Chrome's Prompt API is explicitly unavailable in workers.

Supporting Firebase products: App Check (required by AI Logic), Firestore for
the shared threat list, Remote Config for the kill switch and thresholds, and
anonymous Authentication.

### Challenges

**Page content reaches the model, so the page can write to the model.** Evidence
fusion is therefore monotonic: deterministic signals set a floor and the model's
output can only raise the score. A page cannot talk its way to a benign verdict
through injected text, and the attempt is itself a signal. There is a test that
asserts this against hostile model outputs.

**A differing view is not proof.** Legitimate sites serve crawlers bot
challenges, login walls and regional variants all the time. The cloaking rule
fires only when the device saw a solicitation, the crawler was served one
without, and the fetch actually succeeded — a failed fetch is inconclusive, never
evidence. A page rendered entirely in JavaScript looks identical to a cloaked one
from a plain fetch, so that case is refused too.

**A shared blocklist is an attack surface.** Whoever can write to it can deny
service to a legitimate site. Clients can only create sightings; a sighting
triggers adjudication and never becomes a verdict. The adjudicator does its own
fetch and its own RDAP lookup, so the reporting client's claims are recorded but
never trusted.

**MV3 forbids remotely hosted code**, which rules out App Check's reCAPTCHA
providers inside the extension. The extension uses a debug token; the hosted
console, which may load remote script, uses the real provider.

### What we learned

That the interesting part of hybrid inference is not fallback. Two models in
different *positions* can see different things about the same object, and the
disagreement is information that neither one has alone.

### What's next

Kit fingerprinting from the normalised DOM skeleton, a labelled corpus with
tuned thresholds, multi-region crawler vantages, analysis of HTML attachments
opened from disk, and Chrome Web Store review.

---

## Demo video — 3 minutes

Target: 2:40, leaving room. Record at 1280×720. No real brand anywhere on
screen.

| Time | Shot | Say |
|---|---|---|
| 0:00–0:20 | The problem, on screen: a phishing URL in a scanner showing "nothing found" | "Every blocklist assumes a crawler can see what the victim sees. This is a live phishing page. The scanner is served a decoy, so it stays unlisted." |
| 0:20–0:50 | Open the fixture in Chrome. Fields lock immediately; the overlay lists reasons | "My browser is shown the real thing. Cloaked locks the fields the moment the page asks — before scoring, because the loss event is submission, not page load." |
| 0:50–1:20 | Popup: the on-device badge, the signals, the latency | "Gemini Nano judged this on my machine. The page never left the device. The badge is the SDK's own report of where inference ran, not a claim." |
| 1:20–1:50 | The cloud vantage returns; tier escalates; console threat board updates live | "Now cloud Gemini fetches the same URL the way a scanner would. It gets the decoy. That disagreement is the detection." |
| 1:50–2:20 | Second Chrome profile, same URL, blocked at the interstitial before load | "A second device syncs the entry and is stopped before any content loads." |
| 2:20–2:40 | Turn off the network, reload: still blocked. Close on the inference-mode table | "Offline, the block still fires — the model and the list are both local. On-device for what the victim sees, cloud for what the scanner sees. That is the whole idea." |

### Recording checklist

- [ ] Clean Chrome profile, no personal bookmarks or tabs
- [ ] No real brand, logo or domain visible at any point
- [ ] Nano already downloaded, so there is no wait on camera
- [ ] Console has a few entries so the board is not empty
- [ ] Captions or clear audio — English required
- [ ] Under 3:00. Only the first 3 minutes are evaluated

---

## Devpost form

- [ ] Platform: **Web (Chrome)**
- [ ] Repository: https://github.com/dhananjaypai08/cloaked (public, Apache-2.0 visible in About)
- [ ] Hosted console URL
- [ ] YouTube link, public, ≤ 3 min
- [ ] Text description, from above
- [ ] Summary of what was built during the submission period
- [ ] Confirm no secrets in the repository
- [ ] Employer policy on open-sourcing confirmed
