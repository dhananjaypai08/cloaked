<div align="center">

<img src="extension/public/icons/icon-128.png" width="64" alt="">

# Cloaked

**Evasive phishing defence that observes from the one vantage the kit cannot deceive — the session it is trying to harvest.**

<sub>On-device Gemini Nano · cloud Gemini with URL context · Firebase AI Logic</sub>

</div>

---

## The dependency nobody states

Every URL blocklist rests on an unstated assumption: that a scanner can
reproduce the artifact the victim receives. Reputation systems, crawler fleets,
sandbox detonation and feed aggregation all inherit it.

Evasive delivery severs it. The kit decides what to return per request — ASN
and geo filtering, user-agent and automation fingerprinting, referrer and
single-use token gating, a traffic distribution system in front of the lure, a
challenge interstitial that automation cannot clear. The scanner is served a
benign artifact and reports nothing. The target is served the harvester.

```mermaid
flowchart LR
    S["Scanner<br/><small>crawler ASN · headless UA</small>"] -->|"GET /signin"| K["Kit<br/><small>per-request decision</small>"]
    V["Target<br/><small>residential IP · real browser · valid token</small>"] -->|"GET /signin"| K
    K -->|"benign artifact"| S
    K -->|"credential harvester"| V
    S -.->|"no detection"| B["Blocklist<br/><small>never populated</small>"]

    style K fill:#2b1b1b,stroke:#f87171,color:#fff
    style B fill:#1b2330,stroke:#8b9aaf,color:#8b9aaf,stroke-dasharray: 4 4
    style V fill:#132218,stroke:#4ade80,color:#fff
    style S fill:#1b2330,stroke:#8b9aaf,color:#fff
```

This is not a niche technique. Microsoft recorded over 100 million
CAPTCHA-gated phishing attacks between July 2025 and June 2026 — a single
gating pattern, and one that defeats fetch-and-classify by construction.

The consequence is structural rather than incremental: when the artifact is
withheld from every automated vantage, **the compromised session is the only
observation point with guaranteed fidelity.** Whatever else the kit lies to, it
cannot lie to the browser it is trying to harvest.

## Relocating the detection surface

Cloaked instruments that vantage, and then adds a second one deliberately
chosen to be the vantage the kit is evading.

```mermaid
flowchart TB
    U["Same URL"] --> N["Gemini Nano<br/>in the victim session"]
    U --> C["Gemini + URL context<br/>from outside"]
    N -->|"credential solicitation"| X{"Field-by-field<br/>comparison"}
    C -->|"no solicitation"| X
    X -->|"divergence"| R["Evasion confirmed"]

    style N fill:#132218,stroke:#4ade80,color:#fff
    style C fill:#0e1f2b,stroke:#7dd3fc,color:#fff
    style R fill:#2b1b1b,stroke:#f87171,color:#fff
    style X fill:#1b2330,stroke:#8b9aaf,color:#fff
```

Both observers fill the **same schema**, so the comparison is structural rather
than textual. Detection stops being a property of the artifact and becomes a
property of the *discrepancy* — which is precisely the thing the kit's evasion
produces, and cannot suppress without abandoning the evasion.

| | observes | blind to |
|---|---|---|
| **In-session** (Gemini Nano, on-device) | the artifact as rendered for this target | what other vantages receive |
| **Out-of-band** (Gemini, URL context) | what an automated client receives | the rendered victim artifact |

Running in-session inference on-device is not a latency optimisation. Judging
the artifact means capturing whatever the user is looking at; that capture must
not leave the host. On-device is what makes the vantage usable at all.

A second test runs alongside, independent of evasion: if the artifact asserts a
brand identity, does the serving host belong to that brand? That catches
harvesters that never cloak.

## Architecture

Two inference sites, chosen by what the data is rather than by what is
convenient.

```mermaid
flowchart TB
    subgraph host["Your machine — nothing here leaves it"]
        CS["Content script<br/><small>trigger · interlock · UI</small>"]
        SW["Service worker<br/><small>reputation · fusion · sync</small>"]
        OD["Offscreen document<br/><small>Firebase AI Logic</small>"]
        NANO["Gemini Nano<br/><small>screenshot + DOM digest</small>"]
        CS <-->|"signals"| SW
        SW <-->|"digest + capture"| OD
        OD <--> NANO
    end

    subgraph cloud["Out-of-band"]
        GEM["Gemini + URL context<br/><small>sees only a URL</small>"]
        SEARCH["Search grounding<br/><small>brand → real domains</small>"]
    end

    subgraph shared["Shared, server-authored"]
        ADJ["Adjudicator<br/><small>own fetch + RDAP</small>"]
        FS[("threats")]
        PACK["pack.json<br/><small>allow + deny + weights</small>"]
    end

    OD -.->|"URL only"| GEM
    OD -.->|"brand name only"| SEARCH
    SW -.->|"minimised sighting"| ADJ
    ADJ --> FS
    FS -->|"sync"| SW
    PACK -->|"sync"| SW

    style host fill:#0d160f,stroke:#2f6a45
    style cloud fill:#0b1620,stroke:#2b5a72
    style shared fill:#14181f,stroke:#37485e
    style NANO fill:#132218,stroke:#4ade80,color:#fff
    style GEM fill:#0e1f2b,stroke:#7dd3fc,color:#fff
```

The boundary is the point. The artifact — screenshot, DOM, anything typed —
never crosses it. What crosses is a URL the adversary already published and a
brand name the page itself asserted.

### Why the engine is in an offscreen document

A Manifest V3 service worker has no DOM, and Chrome's Prompt API is explicitly
unavailable in workers. The offscreen document is the only extension context
that can hold a warm model session. It cannot be focused, which is also why the
Nano download is triggered from the onboarding page instead — user activation
does not survive being forwarded through `chrome.runtime`.

### Degradation

| Condition | Behaviour |
|---|---|
| No on-device model | cloud fallback with a redacted digest, or deterministic signals alone |
| No network | local verdict stands; sighting queued; no out-of-band view |
| Cloud quota exhausted | in-session detection unaffected; divergence test unavailable |
| Search grounding refused | retries with URL context alone; retrieval status still reported |
| Any error or timeout | interlock releases — a missed detection, never a blocked page |

## Runtime path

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

Interlock engages on the **trigger**, not on the verdict. The loss event in
credential phishing is submission, not navigation, so the window that matters
is between the solicitation appearing and the user acting on it — and that
window has to be held before anything is scored.

## Enforcement tiers

| Tier | When | What you see |
|---|---|---|
| **T0 Allow** | allowlisted host, or no sensitive solicitation | nothing |
| **T1 Caution** | weak signals only | inline banner, dismissible |
| **T2 Interlock** | strong local evidence, uncorroborated | solicitation fields held, reasons enumerated |
| **T3 Block** | denylist hit, or score above threshold | navigation intercepted pre-render |

Fails open by construction. Any error, timeout or absent model releases the
interlock — the failure mode is a missed detection, never a blocked page.

## Adversarial properties

**Monotonic fusion.** Artifact content reaches the model, so the adversary has
a write primitive into the classifier's input — indirect prompt injection is
in scope by default. Deterministic signals set a floor and the
model's output can only raise the score — never lower it. The attempt is itself
a signal. Asserted against hostile model outputs in
[`test/fusion.test.mjs`](test/fusion.test.mjs).

**No client-supplied claim reaches another device's enforcement path.** A
shared blocklist is itself a denial-of-service surface; a sighting only
*triggers* adjudication. The adjudicator runs where no client can reach it, does its own
fetch and its own RDAP lookup, and ignores what the reporting device claimed.

| Attack | What stops it |
|---|---|
| Forged sighting | sightings only trigger; clients can't write to `threats` |
| Forged cloud verdict | adjudicator gathers its own evidence |
| Flagging a real site | allowlist veto, platform exclusion, domain-age guard, short TTL |
| Prompt injection | monotonic fusion, schema-constrained output |
| SSRF via adjudicator | private hosts refused before *and after* every redirect |

## Inference placement

Placement follows data sensitivity, not convenience.

| Step | Executes | Mode | Why there |
|---|---|---|---|
| Artifact perception | on-device | `PREFER_ON_DEVICE` | the capture must not leave the host |
| Out-of-band retrieval | cloud | `ONLY_IN_CLOUD` | needs a vantage that is not the victim's |
| Brand domain resolution | cloud, Search grounded | `ONLY_IN_CLOUD` | model memory of domains goes stale and mis-blocks |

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
