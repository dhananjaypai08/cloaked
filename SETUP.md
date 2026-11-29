# Setup

Everything needed to run Cloaked from source, deploy it, and publish it.

## 1. Requirements

- Desktop Chrome 138 or later
- Node.js 22 or later
- A Firebase project on the Blaze plan (Cloud Functions requires it)
- For on-device analysis: 22 GB free disk, and either more than 4 GB of GPU
  memory or 16 GB of RAM with 4 CPU cores

## 2. Gemini Nano in Chrome

1. Open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, set it
   to **Enabled**, and relaunch Chrome.
2. The model downloads when you click **Download model** during the
   extension's onboarding. It takes a few minutes, once.
3. To check it, open DevTools on any page and run:

```js
await LanguageModel.availability()
```

`available` means it is ready. If it is not, open
`chrome://on-device-internals`, choose **Broker State**, and look for errors.

## 3. Firebase

In the [Firebase console](https://console.firebase.google.com):

1. **Create a project**, then upgrade it to **Blaze**. If billing reports the
   account as closed, link an open billing account:

```bash
gcloud billing accounts list
```

```bash
gcloud billing projects link PROJECT_ID --billing-account=ACCOUNT_ID
```

2. **AI Services, AI Logic, Get started.** Choose the **Agent Platform**
   provider. It bills through your Cloud billing account; the Gemini
   Developer API provider uses separate prepaid credits.
3. **Add a web app** and copy its config.
4. **Firestore:** create the database in production mode.
5. **Authentication:** enable the **Anonymous** provider.
6. **Remote Config:** add `kill_switch` as a Boolean set to `false`, then
   publish.
7. **App Check, Apps, your app, Manage debug tokens:** create a token.

Create `.env.local` in the repository root. It is gitignored.

```text
FIREBASE_CONFIG={"apiKey":"...","authDomain":"...","projectId":"...","storageBucket":"...","messagingSenderId":"...","appId":"..."}
VITE_APPCHECK_DEBUG_TOKEN=your-debug-token
```

## 4. Build and load the extension

```bash
npm install && npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**
and choose `dist/`. Onboarding opens on its own.

## 5. Deploy

Point the CLIs at your project:

```bash
npx --yes firebase-tools login
```

```bash
gcloud config set project PROJECT_ID
```

Enable the APIs and grant Cloud Build its role. The compute service account
only exists once billing is on, so do this after step 3.

```bash
gcloud services enable compute.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com cloudfunctions.googleapis.com run.googleapis.com eventarc.googleapis.com aiplatform.googleapis.com
```

```bash
gcloud projects add-iam-policy-binding PROJECT_ID --member="serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com" --role="roles/cloudbuild.builds.builder"
```

Install the function's dependencies, then deploy the rules, the adjudicator
and the console:

```bash
npm --prefix functions install
```

```bash
npm run pack && npm run console:build && npx --yes firebase-tools deploy --only firestore,functions:adjudicate,hosting:console
```

The first function deploy on a project can fail while Google sets up
permissions. Wait a few minutes and run it again.

Deploy the test page to Cloudflare Workers (free, no card needed):

```bash
cd fixture/worker && npx --yes wrangler@4 deploy
```

## 6. Check it works

```bash
npm run smoke -- --fixture cloaked-fixture.YOUR-SUBDOMAIN.workers.dev
```

All checks should pass. The important one says a browser and a scanner are
served different pages at the same address.

```bash
npm test
```

## 7. Publish

**GitHub release**, which anyone can install with **Load unpacked**:

```bash
npm run build && (cd dist && zip -qr ../cloaked-extension.zip .)
```

```bash
gh release create v0.1.0 cloaked-extension.zip --title "Cloaked v0.1.0"
```

**Chrome Web Store:** register at the
[developer dashboard](https://chrome.google.com/webstore/devconsole) (one-time
US$5 fee), upload the zip, and use `https://YOUR-PROJECT.web.app/privacy.html`
as the privacy policy. Before a public listing, replace the App Check debug
token with a production provider, because anyone who unpacks the extension can
read it.

## Troubleshooting

| What you see | Cause |
|---|---|
| Nothing locks on any page | Site access not granted. Rerun onboarding, then reload the tab |
| Popup says "heuristics only" | Gemini Nano is not downloaded; rule checks still apply |
| Popup says "not reported" | Reporting is off, or anonymous auth is not enabled |
| Check a link says 429 | Billing or the AI Logic provider. See step 3 |
| Function deploy fails on permissions | Wait a few minutes and deploy again |
