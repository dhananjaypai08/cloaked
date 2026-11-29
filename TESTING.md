# Where everything lives, and how to test it

## The deployed pieces

```mermaid
flowchart TB
    subgraph browser["Your Chrome"]
        EXT["Extension<br/><code>dist/</code>, loaded unpacked"]
        NANO["Gemini Nano<br/>on-device"]
        EXT <--> NANO
    end

    subgraph cf["Cloudflare Workers"]
        FIX["Fixture<br/>cloaked-fixture.cloaked-hybridai.workers.dev"]
    end

    subgraph fb["Firebase · cloaked-98efd"]
        HOST["Hosting<br/>cloaked-98efd.web.app"]
        FS[("Firestore<br/>sightings · threats")]
        AIL["AI Logic<br/>cloud Gemini"]
        RC["Remote Config"]
    end

    subgraph gh["GitHub Actions"]
        ADJ["Adjudicator<br/>every 15 min"]
    end

    EXT -->|"visits"| FIX
    EXT -->|"crawler view"| AIL
    AIL -->|"fetches"| FIX
    EXT -->|"sighting"| FS
    EXT -->|"pack + threats"| HOST
    EXT --> RC
    ADJ -->|"reads sightings"| FS
    ADJ -->|"own fetch"| FIX
    ADJ -->|"writes threats"| FS
    HOST -->|"threat board"| FS

    style EXT fill:#132218,stroke:#4ade80,color:#fff
    style NANO fill:#132218,stroke:#4ade80,color:#fff
    style FIX fill:#2b1b1b,stroke:#f87171,color:#fff
    style AIL fill:#0e1f2b,stroke:#7dd3fc,color:#fff
    style ADJ fill:#1b2330,stroke:#8b9aaf,color:#fff
```

| Piece | Where | URL |
|---|---|---|
| Console + pack | Firebase Hosting | `https://cloaked-98efd.web.app` |
| Fixture | Cloudflare Workers | `https://cloaked-fixture.cloaked-hybridai.workers.dev` |
| Adjudicator | GitHub Actions | `.github/workflows/adjudicate.yml` |
| Extension | your Chrome | `dist/`, loaded unpacked |
| Firestore, AI Logic, Remote Config, Auth | Firebase | project `cloaked-98efd` |

Nothing needs a billing account.

---

## Test 1 — the infrastructure (30 seconds)

```bash
npm run smoke -- --fixture cloaked-fixture.cloaked-hybridai.workers.dev
```

11/11 means the console, the pack, the privacy policy and the fixture are all
live, and the fixture really does serve different content to a browser and to
a scanner.

## Test 2 — the extension (5 minutes)

**Load it.** `chrome://extensions` → Developer mode on → **Load unpacked** →
pick the `dist/` folder. Onboarding opens by itself.

**Step 1: grant site access.** Without it nothing can be watched.

**Step 2: download the model.** Several minutes, once. If it says the device
cannot run it, check `chrome://on-device-internals` → Broker State.

**Step 3: turn telemetry on.** Off by default. The adjudicator has nothing to
work with unless this is on.

**Then visit the fixture:**

```text
https://cloaked-fixture.cloaked-hybridai.workers.dev/fixture/buildhybridai/?e=you@example.com
```

You should see, in order:

1. The password field **locks** before you can type, with reasons listed.
2. The toolbar icon shows a warning badge.
3. The popup names the signals and shows an **on-device** badge.
4. A few seconds later the cloud view returns and the verdict may rise.

**A control, to check it isn't just flagging everything:** open any normal
sign-in page — Google, GitHub, your bank. Nothing should lock, and nothing
should be sent. Those hosts are on the allowlist and are skipped entirely.

## Test 3 — the shared list (20 minutes, or on demand)

The adjudicator polls every 15 minutes. To run it immediately:

```bash
gh workflow run adjudicate.yml
```

```bash
gh run watch
```

Then reload the console's threat board — the fixture's host should appear.

To see what it decided without writing anything:

```bash
GOOGLE_APPLICATION_CREDENTIALS=~/Downloads/<your-key>.json npm run adjudicate:dry
```

## Test 4 — offline

Turn off Wi-Fi, reload the fixture. It should still be blocked: the model and
the threat list are both local.

---

## What the cloud fetcher actually sees

Every request to the fixture is logged. This is how to find out what Gemini's
URL context tool sends — whether it identifies itself, and whether it fetches
live at all:

```bash
cd fixture/worker && npx --yes wrangler@4 tail --format pretty
```

Leave that running, then put the fixture URL through the console's **Check a
link** box. The line that appears tells you the user agent, the `Sec-Fetch`
headers, and which page it was served.

---

## If something does not work

| Symptom | Cause |
|---|---|
| Nothing locks anywhere | Site access not granted — rerun onboarding |
| Locks but no on-device badge | Model not downloaded; it fell back to the cloud |
| "could not read this tab" in the popup | Extension reloaded; reload the page too |
| Threat board empty | Nothing adjudicated yet, or telemetry is off |
| Link check fails | App Check — see SETUP.md B7 |
| Nothing is ever reported | Anonymous auth not enabled in Firebase |
