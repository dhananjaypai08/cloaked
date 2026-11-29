# Demo

The product is the extension. Everything below happens in Chrome.

The loop that matters, and it runs today with no Gemini quota: **the browser
detects, reports what it saw, a server independently fetches the same URL,
gets something different, and every other browser is blocked before the page
loads.**

```mermaid
sequenceDiagram
    participant B1 as Chrome, profile A
    participant F as Fixture
    participant FS as Firestore
    participant A as Adjudicator
    participant B2 as Chrome, profile B

    B1->>F: navigate
    F-->>B1: credential form
    Note over B1: fields lock, Nano scores it
    B1->>FS: sighting (host, path, signals)
    A->>FS: read pending
    A->>F: its own fetch
    F-->>A: decoy, no credential form
    Note over A: divergence confirmed
    A->>FS: write threat
    FS-->>B2: sync
    B2->>F: navigate
    Note over B2: blocked before any content loads
```

The adjudicator is the second vantage here. It fetches the page itself, so
nothing a browser claims is taken on trust, and it needs no model to do it.

---

## Before recording

- Two Chrome profiles. Extension loaded in both, onboarding complete in both.
- Telemetry **on** in profile A (onboarding step 3). Nothing is reported otherwise.
- Anonymous auth enabled in Firebase, or the sighting cannot be written.
- Console open in a tab: `https://cloaked-98efd.web.app`
- Clean profiles: no personal bookmarks, tabs or history.

---

## 0:00 to 0:40 - it locks

Open in profile A:

```text
https://cloaked-fixture.cloaked-hybridai.workers.dev/fixture/buildhybridai/?e=you@example.com
```

Try to type the password. You cannot.

> "This page asks for credentials. The fields lock the moment it asks, before
> anything is scored, because in credential phishing the loss event is
> submission, not page load."

Read two of the listed reasons aloud. They are the rule engine's own output:
host on abused infrastructure, address pre-filled from the link.

## 0:40 to 1:15 - it was judged on the device

Open the popup. Point at the **on-device** badge and the latency.

> "Gemini Nano classified this locally. That badge is the SDK reporting where
> inference ran, not a label I wrote. The screenshot never left the machine,
> which matters, because judging a page means capturing whatever you happen to
> be looking at."

Point at the signals and the score.

> "The model can raise this score. It can never lower it. The page can write
> text aimed at the model, so the deterministic signals set a floor it cannot
> argue below."

## 1:15 to 2:00 - the divergence, confirmed by a server

Switch to the terminal:

```bash
gh workflow run adjudicate.yml && gh run watch
```

> "My browser just reported what it saw. The adjudicator now fetches the same
> URL itself. Nothing my browser claimed is trusted."

When it finishes, show the run log: the probe result and the decision.

> "It was served a page with no credential form. My browser was served one.
> That divergence is the detection, and the attacker cannot remove it without
> abandoning the evasion that produces it."

Switch to the console. The host is on the board, with the evidence sentence.

## 2:00 to 2:30 - another browser is stopped

Profile B. Open the same URL.

> "Different profile, never visited this page. It is stopped before any content
> loads."

Then turn off Wi-Fi and reload.

> "Offline too. The list and the model are both local."

## 2:30 to 2:50 - it does not cry wolf

Open a real sign-in page, GitHub or a bank.

> "And nothing happens here. Allowlisted hosts are never scored, never locked,
> never reported. One hundred and twenty one of them ship with it."

Close on the console's privacy panel.

---

## Features covered

| Feature | When |
|---|---|
| Solicitation detection | 0:00 |
| Interlock before verdict | 0:00 |
| Deterministic rule engine, shown | 0:00 |
| Gemini Nano on-device, Firebase AI Logic | 0:40 |
| `inferenceSource` as proof | 0:40 |
| Monotonic fusion, stated | 0:40 |
| Sighting, minimised | 1:15 |
| Server-side adjudication, own fetch | 1:15 |
| The divergence, end to end | 1:15 |
| Firestore threat sync | 2:00 |
| Navigation blocking, pre-render | 2:00 |
| Offline operation | 2:00 |
| Allowlist veto | 2:30 |
| Privacy posture | 2:30 |

## If the cloud observer is available

If Gemini quota is working, add the console's **Check a link** at 1:15 and show
it receiving the decoy. It makes the same point with a model instead of a
plain fetch. Do not claim it ran if it did not.

## Rules

- Under 3:00. Only the first three minutes are evaluated.
- No real brand, logo or domain on screen.
- English, or English subtitles.
- Never narrate anything that is not visibly happening.
