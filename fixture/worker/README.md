# Demo fixture

A page that serves a credential form to an ordinary browser and a decoy to
anything that looks automated — the behaviour Cloaked exists to detect.

It is deliberately **not** on Firebase Hosting. Cloaking needs the server to
decide what to serve, which static hosting cannot do, and a fake sign-in page
should not share a project with the real console. It also means the demo does
not depend on a billing account.

## Safety

- Gated by a token in the **path**. The extension strips the query string
  before handing a URL to the cloud observer, so a `?demo=` token would be
  dropped and the crawler would see the gate page rather than the decoy —
  the comparison would then be showing a missing token, not cloaking.
- Says in the page what it is, and names no real company.
- Discards every submitted field. The sink stores nothing.
- `noindex, nofollow, noarchive` on every response.

## Deploy — Cloudflare Workers

```bash
cd fixture/worker && npx --yes wrangler@4 deploy
```

Gives `https://cloaked-fixture.<subdomain>.workers.dev`. The demo URL is
`https://<that host>/fixture/buildhybridai/?e=you@example.com`.

## Deploy — Deno Deploy

The same file runs unmodified; it installs a `Deno.serve` listener when the
Deno global is present. Point a Deno Deploy project at `fixture/worker/index.js`.

## Answering spike A

Every request is logged as one JSON line. Point the console's link checker at
the fixture, then read what Gemini's fetcher actually sent:

```bash
cd fixture/worker && npx --yes wrangler@4 tail --format json
```

The fields that matter are `ua` and `sec_fetch_mode`: they say whether the
URL context tool identifies itself, and whether it replays a browser's
navigation headers or is caught by the same check a commodity kit uses.
