# Deploy

Everything below needs `firebase login`, which opens a browser, so it has to be
run by you at least once. After that `npm run deploy` repeats the whole thing.

Prerequisites: Part B of [SETUP.md](SETUP.md), in particular **B3** (Blaze, for
Cloud Functions) and **B9** (the Cloud Build IAM role, without which the first
function deploy fails).

## One-time

```bash
npx --yes firebase-tools login
```

```bash
npx --yes firebase-tools use cloaked-98efd
```

Create a second Hosting site for the demo fixture, so a cloaking test page never
shares a hostname with the console:

```bash
npx --yes firebase-tools hosting:sites:create cloaked-fixture
```

Point the two hosting targets at their sites:

```bash
npx --yes firebase-tools target:apply hosting console cloaked-98efd
```

```bash
npx --yes firebase-tools target:apply hosting fixture cloaked-fixture
```

Install the functions' own dependencies:

```bash
npm --prefix functions install
```

## Every deploy

```bash
npm run deploy
```

That runs, in order: build the pack, build the console, deploy Firestore rules
and indexes, deploy functions, deploy both Hosting targets.

To deploy one piece:

```bash
npm run deploy:rules
```

```bash
npm run deploy:functions
```

```bash
npm run deploy:hosting
```

## After the first deploy

| What | Where |
|---|---|
| Console | `https://cloaked-98efd.web.app` |
| Threat pack | `https://cloaked-98efd.web.app/pack.json` |
| Privacy policy | `https://cloaked-98efd.web.app/privacy.html` |
| Fixture | `https://cloaked-fixture.web.app/fixture/buildhybridai/?e=you@example.com` |

Check the trigger registered:

```bash
npx --yes firebase-tools functions:list
```

## The fixture

It serves a credential form to an ordinary browser and a decoy to anything that
looks automated. It is gated by a token, says in the page what it is, and
discards whatever is typed.

The token is a **path segment**, not a query parameter, and this matters: the
extension strips the query string before handing a URL to the cloud observer,
so a `?demo=` token would be dropped and the crawler would be served the gate
page rather than the decoy. The demonstration would then be showing a missing
token rather than real cloaking.

The `?e=` parameter pre-fills the victim's address, the way a targeted kit
does. It is dropped before the URL leaves the device, which is correct — the
cloaking behaviour does not depend on it.

Set your own token rather than keeping the default. Firebase reads
`functions/.env` at deploy time, and that file is gitignored:

```bash
cp functions/.env.example functions/.env
```

Then edit `FIXTURE_TOKEN` in `functions/.env` and redeploy. (Not
`functions:secrets:set` — a secret has to be declared in the function
definition, and a demo token does not need Secret Manager.)

It also logs what every client sent to the `fixture_hits` collection, which is
how we find out what Gemini's URL context fetcher looks like from the server
side — the one thing in this design that could not be settled from the docs.

To read that back after pointing the cloud observer at the fixture:

```bash
npx --yes firebase-tools firestore:get fixture_hits --limit 20
```

## Removing the fixture after the demo

```bash
npx --yes firebase-tools hosting:disable --site cloaked-fixture
```

```bash
npx --yes firebase-tools functions:delete fixture
```
