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

Project: **`cloaked-98efd`**. Web app **`cloaked-web`** already exists.

> **"Unregistered" is not an error.** On the AI Logic *All apps* page, that word is in
> the **App Check** column. It means the app has no App Check attestation provider
> yet, which is step B7. The app itself is registered and AI Logic is on.

Console labels below are current as of 29 Nov 2026. Firebase renamed several
sections recently — it is **Security > App Check**, not Build.

### B1. Project and AI Logic — DONE

Project created, AI Logic enabled with the Gemini Developer API, `cloaked-web`
registered. Nothing further here.

Do not create or copy a Gemini API key anywhere. The SDK does not use one, and a key
in the repo would breach the hackathon's no-secrets rule.

### B2. Get the firebaseConfig

https://console.firebase.google.com/project/cloaked-98efd/settings/general

Scroll to **Your apps**, select **cloaked-web**, choose the **Config** radio button.
Copy the whole `firebaseConfig` object and paste it into `src/shared/firebase-config.js`
(I create that file with a stub; replace the stub's contents).

This config is not a secret — it ships in every Firebase web app, and App Check is
what actually guards access — so it is committed to the repo deliberately.

### B3. Blaze, then spend caps

> **"Billing account ... is not open"** is not the same as "not linked". The
> account is attached to the project but closed, suspended, or still pending
> verification — and the Firebase console will happily show it as linked
> anyway. If you have more than one billing account, the project may be
> linked to the wrong one. Check which accounts are actually open:
>
> ```bash
> gcloud billing accounts list
> ```
>
> Look at the `OPEN` column, then link the project to one that says `True`:
>
> ```bash
> gcloud billing projects link cloaked-98efd --billing-account=ACCOUNT_ID
> ```
>
> ```bash
> gcloud billing projects describe cloaked-98efd
> ```
>
> `billingEnabled: true` is the only confirmation worth trusting.


https://console.firebase.google.com/project/cloaked-98efd/overview?purchaseBillingPlan=metered

1. Link a Cloud Billing account (needs a payment method).
2. Set a **budget alert**. Firebase's own wording: budget alerts "do *not* cap your
   usage or charges".
3. Because of that, also set a **spend cap** on **Firebase AI Logic** and **Cloud
   Functions**. Firebase strongly recommends it for exactly these two, and a spend
   cap does pause new usage.

Blaze is needed only for Cloud Functions. Everything else we use has a free tier.

### B4. Firestore

https://console.firebase.google.com/project/cloaked-98efd/firestore

1. **Create database**.
2. Location: **`asia-south1`** (Mumbai). **This cannot be changed afterwards.**
3. Starting mode: **Production mode**. Test mode leaves the database world-writable.
4. **Create**.

I write the security rules and deploy them with `firebase deploy --only firestore`.

### B5. Anonymous authentication

https://console.firebase.google.com/project/cloaked-98efd/authentication/providers

**Sign-in method** tab → enable the **Anonymous** provider → **Save**.

If the page shows a **Get started** button first, click that.

### B6. Remote Config

https://console.firebase.google.com/project/cloaked-98efd/config

Create one parameter so the section exists; I add the rest from code.

- Parameter name: `kill_switch`
- Data type: **Boolean**
- Default value: **false**

Then **Publish changes**.

### B7. App Check — this is the "Unregistered" you saw

https://console.firebase.google.com/project/cloaked-98efd/appcheck

**B7a. Debug token for the extension** (the hackathon rules explicitly accept this):

1. **Apps** tab → find `cloaked-web` → **⋮** overflow menu → **Manage debug tokens**.
2. **Add debug token**, name it `local-dev`, let Firebase generate the value.
3. Save the string into `.env.local` in the repo root as
   `VITE_APPCHECK_DEBUG_TOKEN=...`. That file is gitignored. Never commit it —
   Firebase says to delete a leaked token immediately, and the rules forbid secrets
   in the repo.

**B7b. reCAPTCHA Enterprise key for the hosted console:**

1. https://console.cloud.google.com/security/recaptcha?project=cloaked-98efd — this
   is the **Fraud Defense** page. Enable the reCAPTCHA Enterprise API if prompted.
2. **Create key**. Display name `cloaked-console`. Application type **Web**.
3. Leave **Disable domain verification** OFF.
4. Domains: add `cloaked-98efd.web.app` and `cloaked-98efd.firebaseapp.com`.
5. **Do not add `localhost`** — the docs call this out specifically; the debug token
   is the supported way to work locally.
6. Do **not** enable **Will you use challenges?** App Check needs a score-based key
   so users never see a puzzle.
7. **Create key**, copy the key ID.
8. Back on the App Check **Apps** tab → `cloaked-web` → **Register** with the
   **reCAPTCHA Enterprise** provider and that key ID. Leave TTL at 1 hour.

That last step is what clears the "Unregistered" label.

Free quota is 10,000 assessments a month and a token refresh costs one, so a demo
will not come close.

**B7c. Confirm enforcement:**

**APIs** tab → **Firebase AI Logic** row. If it says **Unenforced**: click the row →
**Set up** → **Baseline protection** = **Enforced** → **Continue** → **Replay
protection** = **Disabled** → **Continue** → **Continue**.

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
firebase use cloaked-98efd
```

### B9. gcloud, for the server function only

Cloud Functions' first deploy fails without this role. Firebase's docs call it "the
most common reason a first deploy of your function fails".

```bash
brew install --cask google-cloud-sdk
```

```bash
gcloud auth login
```

Point gcloud at the project:

```bash
gcloud config set project cloaked-98efd
```

**Enable the APIs first.** The default compute service account is created as a
side effect of enabling the Compute Engine API — it does not exist in a fresh
project, so granting it a role beforehand fails with "Service account ... does
not exist". Billing must already be linked for these to enable at all:

```bash
gcloud services enable compute.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com cloudfunctions.googleapis.com run.googleapis.com eventarc.googleapis.com
```

That takes a minute or two. Then grant the Cloud Build role, where the project
number is **739974386379**:

```bash
gcloud projects add-iam-policy-binding cloaked-98efd --member="serviceAccount:739974386379-compute@developer.gserviceaccount.com" --role="roles/cloudbuild.builds.builder"
```

Firebase's docs call a missing Cloud Build role "the most common reason a
first deploy of your function fails". When it bites, the error usually blames
an organization policy — read past that, the cause is almost always this.

---

## Checklist

- [ ] A1 flag enabled, Chrome relaunched
- [ ] A3 prints `available` with image input in the options
- [x] B1 project created, AI Logic on, Gemini Developer API chosen
- [ ] B2 `firebaseConfig` pasted into `src/shared/firebase-config.js`
- [ ] B3 Blaze, budget alert, spend caps on AI Logic and Cloud Functions
- [ ] B4 Firestore created in `asia-south1`, production mode
- [ ] B5 anonymous auth enabled
- [ ] B6 `kill_switch` parameter published
- [ ] B7 debug token in `.env.local`, reCAPTCHA key registered, AI Logic row Enforced
- [ ] B8 `firebase use cloaked-98efd` succeeds
- [ ] B9 IAM binding applied
- [ ] Employer policy on open-sourcing this confirmed
- [ ] Registered on Devpost

**Blocking for code:** B2 only. Everything else can land while I build.
