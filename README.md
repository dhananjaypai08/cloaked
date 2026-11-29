<div align="center">

<img src="console/public/mark.svg" width="64" alt="">

# Cloaked

**Evasive phishing defence for Chrome.**

Stops cloaking attacks: the phishing pages that show a security scanner a harmless page and show you the real attack, so they never get blocklisted.

[Download the extension](https://github.com/dhananjaypai08/cloaked/releases/latest) · [Live console](https://cloaked-98efd.web.app)

</div>

---

## The problem

Blocklists work by having a scanner visit a suspicious address and look at what
comes back. Modern phishing pages exploit that. The server checks who is
asking, using the IP address, the browser fingerprint, a one-time link token or
a CAPTCHA, and decides what to send.

The same web address answers differently depending on who asks. These two
screenshots are the **same URL** on our own test page: a real person is shown a
sign-in form for an invented cloud provider, while a scanner is shown a dull,
unrelated property listing and moves on.

| What a real person is shown | What a scanner is shown |
|:---:|:---:|
| ![A fake cloud-console sign-in form](docs/images/person-view.jpg) | ![An unrelated property listing](docs/images/scanner-view.jpg) |
| Credentials get stolen | Looks harmless, never blocked |

Both brands are invented. You can see both pages live, side by side, on the
[console](https://cloaked-98efd.web.app/#see), each loading the exact same
address.

The scanner never sees the fake form, so the page is never listed. Microsoft
counted over 100 million CAPTCHA-gated phishing attacks between July 2025 and
June 2026, and that is only one way of hiding.

## How it works

The one place a phishing page cannot hide is the browser it is trying to fool.
Cloaked judges the page from there, on your device, then has a server check the
same address on its own. If the two disagree, the site is hiding something, and
every other browser is protected.

These are the parts and how they stay in sync.

```mermaid
flowchart LR
    subgraph browser["Your browser — the extension"]
        direction TB
        CS["Content script<br/>locks login fields,<br/>shows the verdict"]
        SW["Service worker<br/>scores, blocks,<br/>syncs the lists"]
        OFF["Offscreen page<br/>Firebase AI Logic"]
        CS <--> SW
        SW <--> OFF
    end

    NANO["Gemini Nano<br/>on-device model"]

    subgraph cloud["Cloud — Firebase"]
        direction TB
        AIL["AI Logic<br/>cloud Gemini + URL context"]
        FN["Cloud Function<br/>server-side check"]
        FS[("Firestore<br/>reports + threat list")]
        CFG["Remote Config + Hosting<br/>rules pack, settings"]
    end

    FEEDS["Public phishing feeds<br/>Phishing.Database, OpenPhish"]

    OFF <==>|"runs inference on device"| NANO
    OFF -->|"check the address"| AIL
    SW -->|"report the address only"| FS
    FS --> FN
    FN -->|"fetches the site itself,<br/>compares, confirms"| FS
    FEEDS -->|"pulled daily"| CFG
    FS ==>|"sync confirmed threats"| SW
    CFG ==>|"sync rules for offline use"| SW

    style browser fill:#F2F7F2,stroke:#067647
    style cloud fill:#EEF2FF,stroke:#3E63DD
    style NANO fill:#ECFDF3,stroke:#067647,color:#101828
    style FEEDS fill:#FFFFFF,stroke:#98A2B3,color:#101828
```

- The **extension** has three parts: a content script that locks the login
  fields, a service worker that scores and blocks and syncs the lists, and an
  offscreen page that runs the AI through Firebase AI Logic.
- That offscreen page runs **Gemini Nano on your device** for the page in front
  of you, and calls **cloud Gemini** (with the URL context tool) to check what
  an address serves from the outside.
- The service worker **reports only the address** to Firestore. A **Cloud
  Function** then fetches the site itself, compares, and writes a confirmed
  threat back.
- Confirmed threats and the daily **rules pack** (built from public phishing
  feeds) **sync down to every browser**, so each one blocks known sites
  instantly, even offline.

1. **The fields lock first,** the moment a page asks for a password, a code, a
   recovery phrase or a card number, before anything is scored. The damage is
   done when you submit, not when the page loads.
2. **Gemini Nano judges the page on your device,** through Firebase AI Logic,
   from a screenshot and a summary. The page never leaves your machine. If your
   device cannot run the model, the same call falls back to the cloud with a
   summary only, never the page itself.
3. **Rule checks set a floor** the model cannot argue below, so text written to
   fool the model cannot talk its way out.
4. **A server confirms it.** If you turn reporting on, only the address is sent.
   A Cloud Function fetches it itself and checks the domain's age. A report from
   a browser is never trusted on its own.
5. **Everyone else is protected.** Confirmed sites sync to every browser and are
   blocked before the page loads, even offline.

Every model call goes through Firebase AI Logic, and where it runs depends on
what the model has to see:

| Task | Runs on | What the model sees |
|---|---|---|
| Judge the page you are on | your device (`ONLY_ON_DEVICE`) | screenshot and page text, which never leave the computer |
| Fallback when Nano is missing | cloud (`PREFER_ON_DEVICE`) | a summary of the form only, no page text or screenshot |
| Check what an address serves | cloud (`ONLY_IN_CLOUD`) | the address only |

**Firebase products used:** AI Logic, App Check, Firestore, Authentication,
Remote Config, Cloud Functions and Hosting.

## Threat list

Every browser syncs a list of sites and blocks them before they load. It
combines **15,000 known phishing sites** from public feeds (Phishing.Database
and OpenPhish, rebuilt daily) with **sites Cloaked confirmed itself**.

This is how the system learns. When one person's browser reports a page, the
server checks it independently and, if it is really cloaking, adds it to the
shared list. The next person's browser blocks it without having to work it out
again, while each page is still judged privately on each device. A browser's
report only ever triggers the check; it never writes to the list itself.

One honest finding: Gemini's URL context tool does not always fetch a page
live, so the check that decides a block is the server's own fetch, and a failed
read counts as no evidence rather than as safe.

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
