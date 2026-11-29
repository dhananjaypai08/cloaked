<div align="center">

<img src="console/public/mark.svg" width="64" alt="">

# Cloaked

**Catches phishing pages that show scanners a harmless page and show you the real one.**

[Download the extension](https://github.com/dhananjaypai08/cloaked/releases/latest) · [Live console](https://cloaked-98efd.web.app)

</div>

---

## The problem

Blocklists work by having a scanner visit a suspicious address and look at what
comes back. Modern phishing pages exploit that. The server checks who is
asking, using the IP address, the browser fingerprint, a one-time link token or
a CAPTCHA, and decides what to send.

```mermaid
flowchart LR
    V["You<br/>(real browser)"] -->|"GET the link"| P["Phishing server<br/>checks who is asking"]
    S["Security scanner"] -->|"GET the same link"| P
    P -->|"fake sign-in form"| V
    P -->|"unrelated harmless page"| S
    S -.->|"looks safe,<br/>nothing reported"| B["Blocklist<br/>stays empty"]

    style P fill:#FEF3F2,stroke:#B42318,color:#101828
    style V fill:#EEF2FF,stroke:#3E63DD,color:#101828
    style S fill:#F2F4F7,stroke:#98A2B3,color:#101828
    style B fill:#FFFFFF,stroke:#D0D5DD,color:#667085,stroke-dasharray: 4 4
```

The same web address answers differently depending on who asks. In our own
test page, a person is shown a sign-in form for an invented cloud provider,
while a scanner is shown a dull, unrelated property listing:

```
                  https://.../fixture/...
                           |
          +----------------+----------------+
          |                                 |
   a real person                      a scanner
          |                                 |
  +----------------+               +------------------+
  |  Sign in       |               |  Parkside        |
  |  Northwind     |               |  Lettings        |
  |  Cloud         |               |  2 bed flat      |
  |  [email____]   |               |  GBP 1,250/mo    |
  |  [pass_____]   |               |  (nothing of     |
  |  ( Sign in )   |               |   interest)      |
  +----------------+               +------------------+
    credentials stolen               scanner moves on
```

You can see both, live and side by side, on the
[console](https://cloaked-98efd.web.app/#see). Both panels load the exact same
address.

The scanner never sees the fake form, so the page is never listed. Microsoft
counted over 100 million CAPTCHA-gated phishing attacks between July 2025 and
June 2026, and that is only one way of hiding.

## The approach

The one place a phishing page cannot hide is the browser it is trying to fool.
Cloaked looks from there, and then compares that view with an independent
check of the same address. If the two disagree, the site is hiding something.

```mermaid
flowchart TB
    A["The same address"] --> D["Your browser<br/>Gemini Nano, on device"]
    A --> S["Independent server check"]
    D -->|"sign-in form"| C{"Compare"}
    S -->|"harmless page"| C
    C -->|"mismatch"| X["Site flagged and blocked for everyone"]

    style D fill:#EEF2FF,stroke:#3E63DD,color:#101828
    style S fill:#F2F4F7,stroke:#98A2B3,color:#101828
    style C fill:#FFFFFF,stroke:#D0D5DD,color:#101828
    style X fill:#FEF3F2,stroke:#B42318,color:#101828
```

Neither view is enough alone. The scanner cannot see what you are shown, and
your browser cannot see what anyone else is shown.

## What happens on a phishing page

```mermaid
sequenceDiagram
    participant P as Phishing page
    participant E as Extension
    participant N as Gemini Nano
    participant F as Firestore
    participant A as Adjudicator
    participant O as Other browsers

    P->>E: asks for a password
    E->>E: lock the fields
    E->>N: screenshot and page summary
    N-->>E: what it asks for, how it pressures you
    E->>E: combine with rule checks, show the verdict
    E->>F: report: site, path, which checks fired
    F->>A: new report
    A->>P: fetch the same address itself
    P-->>A: harmless page
    A->>F: confirmed, add to the list
    F-->>O: list syncs
    O->>O: blocked before the page loads
```

1. **The fields lock first.** As soon as a page asks for a password, a one-time
   code, a recovery phrase or a card number, those fields lock. This happens
   before anything is scored, because the damage is done when you submit, not
   when the page loads.
2. **Gemini Nano judges the page on your device.** It reads a screenshot and a
   summary of the page and reports what is being asked for and how. The page
   never leaves your machine.
3. **Rule checks set a floor.** Signals such as a form posting to another site,
   credentials sent to a chat-bot API, or your email pre-filled from the link
   are scored without any model. The model can raise the score but never lower
   it, so text written to fool the model cannot talk its way out.
4. **A server confirms it.** If you turn reporting on, the site and path are
   sent. A Cloud Function fetches the same address itself and checks the
   domain's age. A report is never trusted on its own.
5. **Everyone else is protected.** Confirmed sites sync to every browser and are
   blocked before the page loads, even offline.

## Architecture

```mermaid
flowchart TB
    subgraph device["Your computer: page content never leaves"]
        CS["Content script<br/>detects forms, locks fields"]
        SW["Service worker<br/>scoring, blocking, sync"]
        OD["Offscreen document<br/>Firebase AI Logic"]
        NANO["Gemini Nano"]
        CS <--> SW
        SW <--> OD
        OD <--> NANO
    end

    subgraph firebase["Firebase"]
        AIL["AI Logic<br/>Gemini in the cloud"]
        FS[("Firestore<br/>reports, confirmed sites")]
        FN["Cloud Function<br/>adjudicator"]
        RC["Remote Config<br/>kill switch, thresholds"]
        HOST["Hosting<br/>console, site lists"]
    end

    OD -.->|"address only"| AIL
    SW -.->|"report"| FS
    FS --> FN
    FN -->|"confirmed site"| FS
    FS -->|"sync"| SW
    RC --> SW
    HOST -->|"site lists"| SW

    style device fill:#F8F9FC,stroke:#C7D2FE
    style firebase fill:#FFFFFF,stroke:#D0D5DD
    style NANO fill:#EEF2FF,stroke:#3E63DD,color:#101828
    style FN fill:#FEF3F2,stroke:#B42318,color:#101828
```

## Hybrid inference

Every model call goes through Firebase AI Logic. Where it runs is decided by
what the model has to see, not by what is convenient.

```mermaid
flowchart TB
    P["A page asks for a password"] --> Q{"Is Gemini Nano<br/>available?"}
    Q -->|"yes"| D["On device<br/>ONLY_ON_DEVICE<br/>screenshot and page text"]
    Q -->|"no, or it failed"| C["Cloud fallback<br/>PREFER_ON_DEVICE<br/>summary of the form only"]
    D --> V["Verdict, with the SDK's own<br/>report of where it ran"]
    C --> V
    U["An address to check"] --> X["Cloud only<br/>ONLY_IN_CLOUD<br/>URL context, Search grounding"]

    style D fill:#ECFDF3,stroke:#067647,color:#101828
    style C fill:#EEF2FF,stroke:#3E63DD,color:#101828
    style X fill:#EEF2FF,stroke:#3E63DD,color:#101828
    style Q fill:#FFFFFF,stroke:#D0D5DD,color:#101828
```

| Task | Runs on | Mode | What the model sees |
|---|---|---|---|
| Judge the page you are on | your device | `ONLY_ON_DEVICE` | screenshot and page text, which never leave the computer |
| Fallback when Nano is missing | cloud | `PREFER_ON_DEVICE` | field types, form targets and redirects only; no page text, no screenshot |
| Describe what an address serves | cloud | `ONLY_IN_CLOUD`, URL context | the address only |
| Find a brand's real websites | cloud | `ONLY_IN_CLOUD`, Search grounding | the brand name the page claims |

The full page goes only to an `ONLY_ON_DEVICE` model, so the SDK can never
quietly fall back and send the screenshot to the cloud. When Nano is missing,
a separate `PREFER_ON_DEVICE` call receives a redacted summary instead. The
popup shows which path ran, using the SDK's `inferenceSource`.

All of it lives in [`extension/src/offscreen/index.js`](extension/src/offscreen/index.js).
The engine runs in an offscreen document because a Manifest V3 service worker
has no DOM and Chrome's Prompt API does not run in workers. The cloud side
uses the Agent Platform provider, which bills through Cloud Billing.

## Threat list

Every browser syncs a list of sites to block before they load:

- **15,000 known phishing sites** from public feeds (Phishing.Database and
  OpenPhish), rebuilt daily into `pack.json` on Firebase Hosting.
- **Sites Cloaked confirmed itself**, written to Firestore by the adjudicator.
  When a page asks for credentials, the extension also looks up that one site
  directly, so a fresh confirmation reaches other browsers in seconds.

**What we found about the cloud check.** Gemini's URL context tool does not
always fetch a page live. Against our test page it answered from its index and
never made a request, which we confirmed from the server's request log. So the
check that decides whether a site is blocked is the adjudicator's own fetch,
and a failed cloud read is treated as no evidence rather than as safe.

**Firebase products used:** AI Logic, App Check, Firestore, Authentication,
Remote Config, Cloud Functions and Hosting.

## Safety properties

| Risk | How it is handled |
|---|---|
| A page tries to talk the model out of a verdict | the model can only raise the score, and its output is restricted to a fixed schema |
| Someone submits fake reports to block a real site | reports only trigger a check; only the server writes to the list, and it does its own fetch |
| One person reports the same site repeatedly | the server counts distinct people, not reports |
| A real site gets flagged | trusted sites are never checked, platform domains are never listed, older domains need more evidence, entries expire |
| The adjudicator is used to reach internal servers | private addresses are refused before and after every redirect |
| Something breaks | the fields unlock; a failure means a missed warning, never a blocked page |

## Install

1. Download the zip from the [latest release](https://github.com/dhananjaypai08/cloaked/releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**
   and choose the folder.
3. Follow onboarding: grant site access, download the on-device model, and turn
   on reporting if you want to warn other people.

Requires desktop Chrome 138 or later.

## Build from source

```bash
npm install && npm run build
```

```bash
npm test
```

62 unit tests. The detectors also run against real page layouts in a browser,
because they depend on whether a field is actually visible:

```bash
npm run test:dom
```

Full setup, including Firebase and deployment: [SETUP.md](SETUP.md).

## Project layout

```text
extension/src/shared/      detection rules, scoring, shared schema
extension/src/content/     form detection, field lock, on-page warning
extension/src/background/  scoring, blocking, list sync
extension/src/offscreen/   Firebase AI Logic, on device and in the cloud
functions/                 adjudicator and the rules for listing a site
fixture/worker/            the test page that hides from scanners
console/                   website: confirmed sites and link check
test/                      unit tests and browser tests
```

## Not done yet

Recognising known phishing kits from page structure, a labelled test set for
tuning thresholds, server checks from several regions, analysing HTML
attachments opened from disk, and a Chrome Web Store listing.

## Licence

Apache-2.0
