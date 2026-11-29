<div align="center">

<img src="extension/public/icons/icon-128.png" width="64" alt="">

# Cloaked

**Phishing pages hide from scanners. They can't hide from the browser that's about to type the password.**

</div>

---

## The problem in one picture

A phishing kit decides what to serve based on who is asking. A scanner gets a
decoy, so the page never gets blocklisted. You get the real thing.

```mermaid
flowchart LR
    S["🤖 Scanner"] -->|"GET /signin"| K["Phishing server"]
    V["👤 You"] -->|"GET /signin"| K
    K -->|"decoy"| S
    K -->|"credential form"| V
    S -.->|"nothing to report"| B["Blocklist<br/>(stays empty)"]

    style K fill:#2b1b1b,stroke:#f87171,color:#fff
    style B fill:#1b2330,stroke:#8b9aaf,color:#8b9aaf,stroke-dasharray: 4 4
    style V fill:#132218,stroke:#4ade80,color:#fff
    style S fill:#1b2330,stroke:#8b9aaf,color:#fff
```

Microsoft counted **over 100 million** CAPTCHA-gated phishing attacks between
July 2025 and June 2026. Gating is exactly this pattern.

## The idea

Ask the page twice, from two different places, and compare.

```mermaid
flowchart TB
    U["Same URL"] --> N["Gemini Nano<br/>on your device"]
    U --> C["Gemini<br/>in the cloud"]
    N -->|"sees: password form"| X{"Compare"}
    C -->|"sees: decoy"| X
    X -->|"they disagree"| R["⚠ Cloaking"]

    style N fill:#132218,stroke:#4ade80,color:#fff
    style C fill:#0e1f2b,stroke:#7dd3fc,color:#fff
    style R fill:#2b1b1b,stroke:#f87171,color:#fff
    style X fill:#1b2330,stroke:#8b9aaf,color:#fff
```

Neither half can detect cloaking alone.

| | sees | can't see |
|---|---|---|
| **On-device** (Gemini Nano) | the page as rendered for you | what anyone else is served |
| **Cloud** (Gemini + URL context) | what an automated client is served | your rendered page |

On-device isn't only for speed. Judging a page means looking at a screenshot of
whatever you happen to be on — that must not leave your machine.

## What happens when you hit a phishing page

```mermaid
sequenceDiagram
    participant P as Page
    participant C as Content script
    participant N as Gemini Nano
    participant G as Cloud Gemini
    participant A as Adjudicator

    P->>C: password field appears
    C->>C: 🔒 fields lock (before any scoring)
    C->>N: screenshot + DOM digest
    N-->>C: {solicitation, pretext, deception cues}
    C->>C: fuse with deterministic signals → tier
    Note over C: you see the verdict and why
    C->>G: same URL, from outside
    G-->>C: what a scanner is served
    C->>A: minimised sighting
    A->>A: own fetch + RDAP, then decide
    A-->>P: host added to the shared list
```

The fields lock on the **trigger**, not on the verdict. In phishing the loss
event is submission, not page load.

## Four tiers

| Tier | When | What you see |
|---|---|---|
| **Allow** | trusted host, or nothing sensitive asked | nothing |
| **Caution** | weak signals | a banner |
| **Interlock** | strong evidence, uncorroborated | fields stay locked, with reasons |
| **Block** | on the shared list, or score over threshold | stopped before the page loads |

It fails open. Any error, timeout or missing model releases the fields.

## Two things that make it safe to ship

**The model can't argue its way to "benign".** Page content reaches the model,
so the page can write *to* the model. Deterministic signals set a floor and the
model's output can only raise the score — never lower it. The attempt is itself
a signal. Asserted against hostile model outputs in
[`test/fusion.test.mjs`](test/fusion.test.mjs).

**A device can't put a site on the shared list.** A sighting only *triggers*
adjudication. The adjudicator runs where no client can reach it, does its own
fetch and its own RDAP lookup, and ignores what the reporting device claimed.

| Attack | What stops it |
|---|---|
| Forged sighting | sightings only trigger; clients can't write to `threats` |
| Forged cloud verdict | adjudicator gathers its own evidence |
| Flagging a real site | allowlist veto, platform exclusion, domain-age guard, short TTL |
| Prompt injection | monotonic fusion, schema-constrained output |
| SSRF via adjudicator | private hosts refused before *and after* every redirect |

## Where the AI runs

| Step | Where | Mode |
|---|---|---|
| Page perception | on-device | `PREFER_ON_DEVICE` |
| Crawler view | cloud, URL context + Search | `ONLY_IN_CLOUD` |
| Brand's real domains | cloud, Search grounded | `ONLY_IN_CLOUD` |

All through Firebase AI Logic, in
[`extension/src/offscreen/index.js`](extension/src/offscreen/index.js). The
engine lives in an offscreen document because a Manifest V3 service worker has
no DOM and Chrome's Prompt API is unavailable in workers.

Also used: **App Check**, **Firestore**, **Remote Config**, **Authentication**.

## Run it

```bash
npm install && npm run build
```

Load `dist/` at `chrome://extensions` with Developer mode on.

```bash
npm test
```

62 unit tests. The detectors also run against real page shapes in a real
browser, because the trigger depends on layout and a DOM shim returns zeros:

```bash
npm run test:dom
```

Setup and deployment: [SETUP.md](SETUP.md) · [DEPLOY.md](DEPLOY.md) ·
[TESTING.md](TESTING.md). Design and trade-offs: [PLAN.md](PLAN.md).

## Layout

```
extension/src/shared/     detection core
            /content/     trigger, interlock, in-page UI
            /background/  reputation, screenshot, fusion, sync
            /offscreen/   Firebase AI Logic — both observers
functions/                adjudicator and broadcast rules
fixture/worker/           the cloaking test page
console/                  threat board and link check
```

## Status

Working: interlock, on-device perception, the vantage differential,
server-side adjudication, threat sync, navigation blocking, console, fixture.

Deferred: kit fingerprinting, a labelled corpus with tuned thresholds,
multi-region crawler vantages, HTML-attachment analysis, Web Store review.

## Licence

Apache-2.0.
