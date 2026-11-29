# Cloaked

**On-device Gemini Nano sees what a phishing page shows the victim. Cloud Gemini
sees what it shows the scanner. The difference is the detection.**

Built for [#BuildHybridAI 2026](https://firebasehybridaihackathon.devpost.com/)
with Firebase AI Logic hybrid inference. Platform: **Web (Chrome)**.

---

## The problem

Phishing blocklists depend on a crawler being able to reproduce the page.
Cloaking breaks that dependency: the server shows a decoy to anything that looks
like a scanner, and the real credential form only to a plausible victim. IP
filtering, user-agent checks, single-use tokens, CAPTCHA gates and HTML
attachments all do this.

Microsoft counted more than 100 million CAPTCHA-gated phishing attacks between
July 2025 and June 2026. Gating is precisely the pattern that hides a credential
page from a scanner.

When the page hides from every crawler, the victim's own browser is the only
honest observation point left.

## What Cloaked does

A Chrome extension that treats the browser as that observation point.

1. **Trigger.** A content script watches every page for a sensitive solicitation
   — password, one-time code, seed phrase, card number, identity document, or a
   paste-and-run command lure.
2. **Interlock.** The moment one appears on a host that is not trusted, the
   sensitive fields lock. This happens on the deterministic trigger, before any
   scoring. In phishing the loss event is submission, not page load.
3. **Perceive.** Gemini Nano classifies the solicitation and the deception cues
   from a screenshot and a DOM digest — **on the device**, so the page never
   leaves the machine.
4. **Fuse.** Deterministic signals set a floor; the model's output can only
   raise the score. Every verdict lists the signals that fired, verbatim.
5. **Second vantage.** Cloud Gemini fetches the same URL with the URL context
   tool and fills the *same schema* from the outside. A page that solicits
   credentials for you and serves a decoy to the crawler is cloaking.

## Why hybrid inference is the architecture, not a feature

Most hybrid apps use the cloud as a fallback for the same job. Here the two
sides are **different observers of the same URL**, and the gap between them is
the signal. Neither half detects cloaking alone:

| | sees | cannot see |
|---|---|---|
| Gemini Nano, on-device | the page as rendered for this victim | what anyone else is served |
| Cloud Gemini + URL context | what an automated client is served | the victim's rendered page |

On-device also carries the privacy requirement. Judging a page means looking at
a screenshot of whatever the user is on, which must not leave the machine.

## Where Firebase AI Logic is called

| What | File | Mode |
|---|---|---|
| On-device perception | [`extension/src/offscreen/index.js`](extension/src/offscreen/index.js) | `PREFER_ON_DEVICE` |
| Shared schema for both observers | [`extension/src/shared/schema.js`](extension/src/shared/schema.js) | — |

The engine runs in an offscreen document: a Manifest V3 service worker has no
DOM, and Chrome's Prompt API is explicitly unavailable in workers.

Other Firebase products: **App Check** (required by AI Logic), **Firestore**,
**Remote Config**, **Authentication**.

## Security properties

- **Fusion is monotonic for the model.** Page content reaches the model, so the
  page may contain text aimed at it. Deterministic signals set a floor and the
  model can only add. A page cannot talk its way to a benign verdict through
  injected text, and the attempt itself raises a signal. Asserted in
  [`test/fusion.test.mjs`](test/fusion.test.mjs) against hostile model outputs.
- **Schema-constrained output.** The model has no free-form channel to comply
  with injected instructions through.
- **Model output is rendered with `textContent` only.**
- **Private hosts are never scored, reported or broadcast.** An intranet portal
  or a router admin page is a non-allowlisted host with a password field; without
  that gate it would end up on a public threat list.
- **It fails open.** Any error, timeout or missing model releases the fields. No
  path leaves a page blocked because something broke.

## Trust and abuse resistance

A shared blocklist is itself an attack surface: whoever can write to it can deny
service to a legitimate site. The rule is that **no client-supplied claim reaches
another device's enforcement path without server-side corroboration.**

| Attack | What stops it |
|---|---|
| Forged sighting | A sighting only *triggers* adjudication. Clients cannot write to `threats`. |
| Forged cloud verdict | The adjudicator does its own fetch and RDAP lookup. The client's cloud view is recorded, never trusted. |
| Flagging a legitimate site | Allowlist veto, shared-platform exclusion, domain-age guard, interlock ceiling for uncorroborated cloaking, short TTL. |
| Prompt injection from the page | Monotonic fusion, schema-constrained output, injection flag as its own signal. |
| SSRF through the adjudicator | Private hosts refused before *and after* every redirect — the cloud metadata endpoint is one hop away. |

## Running without a billing account

The hackathon does not require a paid plan — its rules say "All required
tools, including Firebase AI Logic and Gemini Nano 4, can be used at no cost
through the free tier" and "no purchase is required". Cloud Functions are not
among the Firebase products it names, and they require Firebase's paid plan. Everything that makes this
project what it is does not: on-device inference, the cloud observer through
AI Logic, Firestore, Auth, Remote Config, App Check, Hosting and the threat
pack all run on the free tier.

So the two server-side pieces have a second home. The adjudicator runs as a
scheduled GitHub Actions job, and the demo fixture as a Cloudflare Worker.
The trust model is unchanged — the adjudicator still runs where no client can
reach it, still holds a credential that bypasses the security rules, and still
gathers its own evidence instead of believing what a device reported. It polls
rather than being triggered, so entries appear within minutes instead of
seconds. See [DEPLOY.md](DEPLOY.md).

## Run it

```bash
npm install && npm run build
```

Load `dist/` at `chrome://extensions` with Developer mode on. Onboarding opens
automatically.

```bash
npm test
```

The detectors also run against real page shapes in a real browser, because
the trigger depends on `getBoundingClientRect` and `getComputedStyle` and a
DOM shim returns zeros for both — every field would read as hidden and every
test would pass for the wrong reason:

```bash
npm run test:dom
```

Prerequisites, including the Gemini Nano download and Firebase setup, are in
[SETUP.md](SETUP.md). Deployment is in [DEPLOY.md](DEPLOY.md). The design and
its trade-offs are in [PLAN.md](PLAN.md).

The Firebase config is injected at build time from `.env.local`, so it is not in
this repository — see `firebase-config.example.json`.

## Layout

```
extension/src/shared/    detection core, shared by every context
            /content/    trigger, interlock, in-page UI
            /background/ reputation, screenshot, fusion, sync
            /offscreen/  Firebase AI Logic — both observers live here
functions/               adjudicator, broadcast rules, demo fixture
console/                 hosted threat board and link pre-check
test/                    53 unit tests, no deploy needed
test/dom/                14 page fixtures, run in a browser
```

## Status

Built during the #BuildHybridAI submission period (Nov 2026).

Working: the interlock, on-device perception, the vantage differential,
server-side adjudication, threat sync, navigation blocking, the console.

Deferred, and named as such rather than implied: kit fingerprinting, a labelled
corpus and tuned thresholds, multi-region crawler vantages, and Chrome Web Store
review. See PLAN.md.

## Licence

Apache-2.0.
