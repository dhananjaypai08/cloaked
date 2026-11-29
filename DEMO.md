# Demo

Three minutes. Everything happens in Chrome, using two profiles: **A** is the
person who meets the phishing page first, **B** is everyone else.

```mermaid
sequenceDiagram
    participant A as Browser A
    participant P as Phishing page
    participant F as Firestore
    participant S as Adjudicator
    participant B as Browser B

    A->>P: opens the link
    P-->>A: fake sign-in form
    Note over A: fields lock, Gemini Nano judges it on device
    A->>F: report
    F->>S: new report
    S->>P: fetches the same address itself
    P-->>S: harmless page
    S->>F: confirmed
    B->>P: opens the same link
    B->>F: is this site confirmed?
    F-->>B: yes
    Note over B: blocked, with the server's reason
```

## Before you record

- Two Chrome profiles, **A** and **B**, both with the extension loaded and
  onboarding finished.
- In **A**, open the Cloaked popup and tick **Reporting**.
- The console open in a tab: https://cloaked-98efd.web.app
- No personal bookmarks, tabs or history on screen.
- Do one practice run first. It warms up the server, so the timings below
  hold.

The test page:

```text
https://cloaked-fixture.cloaked-hybridai.workers.dev/fixture/buildhybridai/?e=you@example.com
```

## 0:00 The problem (20s)

Show the console's diagram.

> "Some phishing pages show security scanners a harmless page and show real
> people a fake sign-in form. The scanner never sees the form, so the page
> never gets blocked."

## 0:20 Browser A meets the page (35s)

In profile **A**, open the test page. Click the password field and try to type.

> "The moment the page asks for a password, the fields lock. That happens
> before any scoring, because the damage is done when you submit."

Read two reasons from the warning, for example the site being on free
hosting that phishing often uses, and the email address pre-filled from the
link.

## 0:55 Judged on the device (30s)

Click the Cloaked icon.

> "Gemini Nano checked this page on my machine. This badge is the SDK telling
> us where the model ran. The screenshot never left the computer."

Point at the reasons and at **Reporting: reported**.

> "Rule checks set a minimum score. The model can raise it but never lower
> it, so text written to fool the model cannot talk its way out."

## 1:25 The server confirms it (35s)

Switch to the console and scroll to **Confirmed sites**. The site appears
within about 30 seconds, without refreshing.

> "My browser reported what it saw. The server then fetched the same address
> itself, with no help from my browser. It was shown a page that asks for
> nothing. That mismatch is the proof, and the attacker cannot remove it
> without giving up the trick that hides them."

Read the evidence line on the board aloud.

## 2:00 Browser B is protected (30s)

Switch to profile **B** and open the same link.

> "A different person, who has never seen this page. It is blocked
> immediately, and the reason says the server confirmed it."

Point at **Confirmed by the server: scanners are shown a different page at
this address.**

## 2:30 It does not cry wolf (20s)

In profile **B**, open a real sign-in page such as github.com/login.

> "Nothing happens here. Trusted sites are never checked, never locked and
> never reported."

End on the console's **What leaves your device** section.

## Features shown

| Feature | When |
|---|---|
| Page that hides from scanners | 0:20 |
| Field lock before scoring | 0:20 |
| Rule checks with plain reasons | 0:20 |
| Gemini Nano on device through Firebase AI Logic | 0:55 |
| Proof of where the model ran | 0:55 |
| Model can raise but never lower the score | 0:55 |
| Report to Firestore, anonymous sign-in | 0:55 |
| Independent server check in a Cloud Function | 1:25 |
| Live list in the console | 1:25 |
| Protection reaching another browser | 2:00 |
| No warnings on trusted sites | 2:30 |
| Privacy | 2:30 |

## If something goes wrong on camera

| Problem | Fix |
|---|---|
| Popup says "not reported" | Tick Reporting in profile A, reload the test page |
| Site does not appear on the board | Wait 30 seconds; the first report after a quiet period is slower |
| Browser B is not blocked | Reload the page in B once the site is on the board |
| Fields never lock | Site access not granted in that profile; rerun onboarding |

## Rules

- Under 3 minutes. Only the first three minutes are judged.
- No real brand, logo or domain on screen apart from the sign-in page at the
  end, which is only there to show nothing happens.
- English, or English subtitles.
- Say only what is visibly happening.
