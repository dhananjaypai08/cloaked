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

### Words used below

- **Toolbar icon**: the Cloaked logo at the top right of Chrome, next to the
  address bar. If you do not see it, click the puzzle-piece icon there and
  click the pin next to Cloaked.
- **Popup**: the small panel that opens when you click the toolbar icon.
- **Reporting**: a checkbox inside the popup, labelled *Share flagged hosts so
  other people are warned*. When it is ticked, Cloaked tells the server about
  phishing pages it finds. When it is not, nothing leaves your computer.
- **Profile**: Chrome lets one computer have several separate "people", each
  with its own window, extensions and history. The demo uses two, so you can
  show that someone else is protected after you find the page.

### 1. Profile A: the one you already use

1. Make sure Cloaked is loaded: `chrome://extensions`, Cloaked is listed and
   switched on. If you changed anything, click its reload arrow.
2. Click the Cloaked **toolbar icon**. In the popup, tick **Reporting**.

### 2. Profile B: a second person

1. Click your profile picture at the top right of Chrome, then **Add**.
2. Choose **Continue without an account**, name it `Demo B`, click **Done**.
   A new Chrome window opens. That window is profile B.
3. In that window go to `chrome://extensions`, switch on **Developer mode**
   (top right), click **Load unpacked**, and choose:
   ```text
   /Users/dhananjaypai/Coding/Personal/cloaked/dist
   ```
4. The Cloaked setup page opens. Click **Allow site access**, then
   **Download model**. Leave Reporting unticked here; B only needs to receive
   warnings.

You now have two Chrome windows. Keep them side by side.

### 3. One more tab

In profile A, open the console: https://cloaked-98efd.web.app

### 4. Practice once

Run through everything below one time before recording. The first run warms
up the server, so the timings hold when you record.

The test page used throughout:

```text
https://cloaked-fixture.cloaked-hybridai.workers.dev/fixture/buildhybridai/?e=you@example.com
```

## 0:00 The problem (20s)

Show the console's diagram.

> "Some phishing pages show security scanners a harmless page and show real
> people a fake sign-in form. The scanner never sees the form, so the page
> never gets blocked."

## 0:20 Browser A meets the page (35s)

In the **profile A** window, open the test page. Click the password field and try to type.

> "The moment the page asks for a password, the fields lock. That happens
> before any scoring, because the damage is done when you submit."

Read two reasons from the warning, for example the site being on free
hosting that phishing often uses, and the email address pre-filled from the
link.

## 0:55 Judged on the device (30s)

Click the Cloaked **toolbar icon** to open the popup.

> "Gemini Nano checked this page on my machine. This badge is the SDK telling
> us where the model ran. The screenshot never left the computer."

Point at the reasons, then at the line under **Reporting**, which now says **reported**.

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

Switch to the **profile B** window and paste the same test page link.

> "A different person, who has never seen this page. It is blocked
> immediately, and the reason says the server confirmed it."

Point at **Confirmed by the server: scanners are shown a different page at
this address.**

## 2:30 It does not cry wolf (20s)

Still in the **profile B** window, open a real sign-in page such as github.com/login.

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
| Popup says “not reported” | In profile A's popup, tick Reporting, then reload the test page |
| Site does not appear on the board | Wait 30 seconds; the first report after a quiet period is slower |
| Browser B is not blocked | Reload the page in B once the site is on the board |
| Fields never lock | Site access not granted in that profile; rerun onboarding |

## Rules

- Under 3 minutes. Only the first three minutes are judged.
- No real brand, logo or domain on screen apart from the sign-in page at the
  end, which is only there to show nothing happens.
- English, or English subtitles.
- Say only what is visibly happening.
