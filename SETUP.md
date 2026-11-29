# Setup

Everything you must do by hand before the code can run. Roughly 45 minutes.
Order matters: Part A can run while Part B downloads.

---

## Part A — Gemini Nano on this Mac

Your machine passes every requirement: Apple M5, 24 GB RAM, 390 GB free, macOS 26.5,
Chrome 158. Chrome needs 22 GB free on the Chrome profile volume, and deletes the
model again if free space ever drops below 10 GB.

The model is **not** bundled with Chrome. It downloads once, per browser profile, and
is then shared by every page and extension. It is not installed from
`chrome://on-device-internals` — that page is only for inspection. The download is
triggered from JavaScript.

### A1. Enable the multimodal flag

1. Open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`.
2. Set the highlighted entry to **Enabled**.
3. Click **Relaunch**.

This is the flag Firebase's guide requires for image input. Chrome's own Prompt API
page no longer mentions it, so it may already be the default in 158 — set it anyway,
it is harmless.

### A2. Trigger the download

The API needs a real user gesture while the model is still missing, and a DevTools
console command does not reliably count as one. So: click the page first, then run
the command.

1. Open any ordinary https page — `https://example.com` is fine.
2. **Click once on the page body.** This is the user gesture.
3. Open DevTools (`Cmd+Option+I`) → **Console**.
4. Check the current state:

```
await LanguageModel.availability()
```

   You will get one of four answers:

   | Answer | Meaning | What to do |
   |---|---|---|
   | `"available"` | Model is downloaded and ready | Skip to A3 |
   | `"downloadable"` | Not downloaded yet | Continue to step 5 |
   | `"downloading"` | Already downloading | Continue to step 5 to watch it |
   | `"unavailable"` | Device or options unsupported | See A4 |

5. Click the page body again, then start the download and watch progress:

```
const s = await LanguageModel.create({ monitor(m){ m.addEventListener('downloadprogress', e => console.log(`${(e.loaded*100).toFixed(1)}%`)); } });
```

6. Wait. Firebase's guide says "several minutes". After it reaches 100% Chrome still
   has to extract and load the model, so it is not instantly ready.

### A3. Confirm it is ready

Run this in the console. It must print `available`:

```
await LanguageModel.availability({ expectedInputs: [{type:'text',languages:['en']},{type:'image'}], expectedOutputs: [{type:'text',languages:['en']}] })
```

Pass the **same** options you will use at prompt time — that is Chrome's explicit
instruction, and plain `availability()` can say `available` while the image-input
variant does not.

Then prove it actually answers:

```
const s = await LanguageModel.create(); await s.prompt('Reply with the single word: ready');
```

### A4. If something is wrong

Chrome's documented troubleshooting, in order:

1. Restart Chrome.
2. Open `chrome://on-device-internals`.
3. Open the **Broker State** tab and check there are no errors.
4. Back in DevTools, run `await LanguageModel.availability()` again — it should say
   `available`.
5. If not, wait a while and repeat.

The **Event Logs** tab on that page shows each prompt the model actually ran,
starting `Executing model with input context of N tokens:`, and its **Dump** button
saves the whole log as JSON. That is the only place you can see what Nano really
received, so it is worth knowing during phase 2.

Known causes of `unavailable`: fewer than 22 GB free, a metered connection (the
initial download needs an unmetered one), or requesting an input type the model
cannot do. Audio input requires a GPU; image input does not.

To test the "no model" path later, launch Chrome with an empty profile:
`open -na "Google Chrome" --args --user-data-dir=/tmp/clean-profile`

---

## Part B — Firebase

Console labels below are current as of the docs read on 29 Nov 2026. Firebase has
renamed several sections recently (it is **Security > App Check**, not Build).

### B1. Create the project and turn on AI Logic

1. Go to https://console.firebase.google.com/ and click **Add project**.
2. Enter a project name. Click the **Edit** icon if you want to fix the project ID —
   **it cannot be changed later**.
3. Accept the terms, click **Continue**.
4. Google Analytics: **skip it**. Nothing we use needs it.
5. Click **Create project**.
6. In the left nav, go to **AI Services > AI Logic**, click **Get started**.
7. When asked for a Gemini API provider, choose **Gemini Developer API**.
8. Let the guided workflow finish. It enables `generativelanguage.googleapis.com` and
   `firebasevertexai.googleapis.com`, provisions a service account, and **turns on
   App Check enforcement for AI Logic automatically**.

Do not create or copy a Gemini API key anywhere. The SDK does not use one, and a key
in the repo would breach the hackathon's no-secrets rule.

### B2. Register the web app

1. Project overview → click the **Web** icon (`</>`), or **Add app** if one exists.
2. Nickname: `cloaked-console`. Click **Register app**.
3. Copy the `firebaseConfig` object from the on-screen instructions and paste it into
   a scratch file. I need it for both the console and the extension.

This config is not a secret — it ships in every Firebase web app — but note it does
identify your project, so it goes in the repo as-is only because App Check is what
actually guards access.

### B3. Upgrade to Blaze, then cap the spend

1. Open https://console.firebase.google.com/project/_/overview?purchaseBillingPlan=metered
2. Link a Cloud Billing account (it needs a payment method).
3. Set a **budget alert** — but note Firebase's own wording: budget alerts "do *not*
   cap your usage or charges".
4. Because of that, also set a **spend cap** for **Firebase AI Logic** and **Cloud
   Functions**. Firebase strongly recommends it for exactly these two, and a spend
   cap does pause new usage.

Blaze is needed only for Cloud Functions. Everything else we use has a free tier.

### B4. Firestore

1. **Databases & Storage > Firestore > Create database**.
2. Location: pick one near you and **make it permanent in your mind** — it cannot be
   changed afterwards. `asia-south1` (Mumbai) is the obvious choice.
3. Starting mode: **Production mode**. Test mode would leave the database world-
   writable, which is both a judging risk and an actual one.
4. Click **Create**.

I will write the security rules and deploy them with `firebase deploy --only firestore`.

### B5. Anonymous authentication

1. **Security > Authentication**.
2. **Sign-in method** tab → enable the **Anonymous** provider.

### B6. Remote Config

1. **DevOps & Engagement > Remote Config**.
2. Create one parameter so the console section exists; I will add the rest from code.
   Name it `kill_switch`, default value `false`.

### B7. App Check — the part with the most steps

**Debug token for the extension** (the hackathon rules explicitly accept this):

1. **Security > App Check > Apps** tab.
2. Find your app, click the **⋮** overflow menu, select **Manage debug tokens**.
3. Create a token. Save the string somewhere outside the repo.

I will wire it in via an untracked local file. It must never be committed — Firebase's
docs say to delete a leaked token immediately, and the rules forbid secrets in the repo.

**reCAPTCHA Enterprise key for the hosted console:**

1. Google Cloud console → **Fraud Defense** page
   (https://console.cloud.google.com/security/recaptcha), check you are in the same
   project. Enable the reCAPTCHA Enterprise API if prompted.
2. Click **Create key**. Display name: `cloaked-console`. Application type: **Web**.
3. Leave **Disable domain verification** off.
4. Add your Firebase Hosting domains: `YOUR-PROJECT.web.app` and
   `YOUR-PROJECT.firebaseapp.com`.
5. **Do not add `localhost`** — the docs call this out specifically; the debug token
   is the supported way to work locally.
6. Do **not** turn on **Will you use challenges?** App Check needs a score-based key,
   so users never see a puzzle.
7. Click **Create key** and copy the key ID.
8. Back in **Security > App Check > Apps**, register the web app with the
   **reCAPTCHA Enterprise** provider and that key. Leave the TTL at the 1-hour default.

Free quota is 10,000 assessments a month, and a token refresh costs one assessment,
so a demo will not come close.

**Check enforcement:**

1. **Security > App Check > APIs** tab, find the **Firebase AI Logic** row.
2. If it says **Unenforced**: click the row → **Set up** → **Baseline protection** =
   **Enforced** → **Continue** → **Replay protection** = **Disabled** → **Continue**
   → **Continue**.

Leave replay protection off. It would force limited-use tokens on every call, adding
latency for no benefit here.

### B8. Command line

```bash
npm install -g firebase-tools
```

```bash
firebase login
```

```bash
firebase projects:list
```

The last command should list your new project — that confirms the login worked.

### B9. gcloud, for the server function only

Cloud Functions' first deploy fails without this role. Firebase's docs call it "the
most common reason a first deploy of your function fails".

```bash
brew install --cask google-cloud-sdk
```

```bash
gcloud auth login
```

Then substitute your project ID and project number (both are on the Firebase
**Project settings** page) and run:

```bash
gcloud projects add-iam-policy-binding PROJECT_ID --member="serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com" --role="roles/cloudbuild.builds.builder"
```

---

## Checklist

- [ ] A1 flag enabled, Chrome relaunched
- [ ] A3 prints `available` with image input in the options
- [ ] B1 project created, AI Logic on, Gemini Developer API chosen
- [ ] B2 `firebaseConfig` saved to a scratch file
- [ ] B3 Blaze, budget alert, spend caps on AI Logic and Cloud Functions
- [ ] B4 Firestore created in production mode
- [ ] B5 anonymous auth enabled
- [ ] B6 `kill_switch` parameter exists
- [ ] B7 debug token saved, reCAPTCHA key registered, AI Logic row says Enforced
- [ ] B8 `firebase projects:list` shows the project
- [ ] B9 IAM binding applied
- [ ] Employer policy on open-sourcing this confirmed
- [ ] Registered on Devpost
