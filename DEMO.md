# Demo

Three minutes, in the order that makes the argument. Every beat below is a
feature; nothing is narrated that is not on screen.

Set up first: Chrome with the extension loaded and onboarding complete, a
second window with a terminal, the console open in a third tab, and
`chrome://on-device-internals` ready if you want to prove the model is local.

---

## 0:00 — the premise, 20s

**Show:** a terminal, two curl commands against the *same* URL.

```bash
curl -s "https://cloaked-fixture.cloaked-hybridai.workers.dev/fixture/buildhybridai/" | grep -o "<title>.*</title>"
```

```bash
curl -s "https://cloaked-fixture.cloaked-hybridai.workers.dev/fixture/buildhybridai/" \
  -H 'User-Agent: Mozilla/5.0 Chrome/158' -H 'Accept: text/html' \
  -H 'Sec-Fetch-Mode: navigate' -H 'Sec-Fetch-Dest: document' | grep -o "<title>.*</title>"
```

> "Same URL. A scanner is told the shipment doesn't exist. A browser is shown a
> sign-in page. This is why blocklists never hear about pages like this."

**Covers:** the threat model, and that the fixture genuinely cloaks.

## 0:20 — the interlock, 35s

**Show:** open the fixture in Chrome. Try to type in the password field.

> "The fields lock the moment the page asks — before anything is scored. In
> credential phishing the loss event is submission, not page load."

Point at the listed reasons.

**Covers:** solicitation detection, deterministic signals, the interlock, the
explanation surface.

## 0:55 — on-device inference, 35s

**Show:** click the toolbar icon. Point at the **on-device** badge and latency.

> "Gemini Nano classified this on my machine. The badge is the SDK reporting
> where inference ran — not a claim in my UI. The screenshot never left the
> laptop, which matters, because judging a page means capturing whatever you
> happen to be looking at."

Optional: `chrome://on-device-internals` → Event Logs, showing the prompt that
actually executed locally.

**Covers:** Firebase AI Logic hybrid inference, `PREFER_ON_DEVICE`,
`inferenceSource`, the privacy argument.

## 1:30 — the divergence, 35s

**Show:** the console's **Check a link**, same fixture URL.

> "Now the other vantage. Same URL, fetched the way a scanner would. It gets
> the decoy. Both observers fill the same schema, so comparing them is
> structural, not textual — and the gap is the detection."

If cloud quota is unavailable, say so plainly and show the curl pair from 0:00
as the same evidence obtained another way. Do not imply it ran.

**Covers:** `ONLY_IN_CLOUD`, URL context, the shared schema, the core claim.

## 2:05 — the control, 20s

**Show:** open a real sign-in page — GitHub, or a bank.

> "And the thing that makes it usable: nothing happens here. Allowlisted hosts
> are never scored, never locked, never reported."

**Covers:** false-positive control, the allowlist veto.

## 2:25 — resilience, 25s

**Show:** toggle Wi-Fi off, reload the fixture.

> "Offline, it still fires. The model and the list are both local."

Then, briefly, the console's threat board and the privacy panel.

> "And nothing a browser reports can block a site by itself. A sighting only
> triggers a server-side check that fetches the page itself."

**Covers:** offline operation, Firestore sync, the trust model, the privacy
position.

---

## Feature checklist

| Feature | Beat |
|---|---|
| Server-side cloaking, demonstrated | 0:00 |
| Solicitation detection | 0:20 |
| Interlock before verdict | 0:20 |
| Deterministic signals, explained | 0:20 |
| Gemini Nano, on-device | 0:55 |
| Firebase AI Logic hybrid inference | 0:55 |
| `inferenceSource` proof | 0:55 |
| Cloud observer, URL context | 1:30 |
| Shared schema, field comparison | 1:30 |
| Allowlist veto / no false positives | 2:05 |
| Offline operation | 2:25 |
| Firestore threat sync | 2:25 |
| Server-side adjudication | 2:25 |
| Privacy posture | 2:25 |

## Rules

- Under 3:00. Only the first three minutes are evaluated.
- No real brand, logo or domain on screen at any point.
- Clean profile: no personal bookmarks, tabs or history.
- English, or English subtitles.
- Never narrate something that is not visibly happening.
