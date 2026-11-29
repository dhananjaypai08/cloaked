// Builds the versioned threat pack served from Hosting.
//
// Feeds are matched on the FULL host, never the registrable domain: a phishing
// page on a shared platform must not blocklist the platform. Entries that
// resolve to a shared platform's own domain are dropped outright.
//
// Usage: node scripts/build-pack.mjs [--limit N] [--offline]

import { mkdir, writeFile } from "node:fs/promises";
import { BUILTIN_ALLOWLIST } from "../extension/src/shared/policy.js";
import { ABUSED_INFRA, SHORTENERS } from "../extension/src/shared/constants.js";
import { isPrivateHost, registrableDomain } from "../extension/src/shared/hosts.js";

const args = process.argv.slice(2);
const LIMIT = Number(args[args.indexOf("--limit") + 1]) || 15000;
const OFFLINE = args.includes("--offline");

const FEEDS = [
  {
    name: "Phishing.Database (active)",
    url: "https://raw.githubusercontent.com/mitchellkrogza/Phishing.Database/master/phishing-domains-ACTIVE.txt",
  },
  {
    name: "OpenPhish (community)",
    url: "https://openphish.com/feed.txt",
    extractHost: true,
  },
];

// Never blocklist a host on one of these, however many reports arrive. A kit
// hosted on a platform is a page problem, not a platform problem.
const SHARED_PLATFORMS = [
  "google.com", "googleusercontent.com", "microsoft.com", "microsoftonline.com",
  "live.com", "apple.com", "icloud.com", "github.com", "githubusercontent.com",
  "gitlab.com", "amazon.com", "amazonaws.com", "cloudfront.net", "cloudflare.com",
  "akamai.net", "fastly.net", "okta.com", "auth0.com", "salesforce.com",
  "atlassian.com", "slack.com", "dropbox.com", "box.com", "paypal.com",
  "facebook.com", "instagram.com", "linkedin.com", "x.com", "twitter.com",
  "youtube.com", "wikipedia.org", "mozilla.org", "office.com", "sharepoint.com",
];

const isSharedPlatform = (host) =>
  SHARED_PLATFORMS.some((d) => registrableDomain(host) === d);

// An entry that is only the bare registrable domain of abused infrastructure
// would take out every site on that platform.
const isBarePlatform = (host) =>
  ABUSED_INFRA.includes(host) || SHORTENERS.includes(host);

function normaliseHost(line) {
  let s = line.trim().toLowerCase();
  if (!s || s.startsWith("#")) return null;
  if (s.includes("://")) {
    try { s = new URL(s).hostname; } catch { return null; }
  }
  s = s.replace(/^\*\./, "").replace(/[/:].*$/, "").replace(/\.$/, "");
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(s)) return null;
  if (s.length > 253) return null;
  return s;
}

async function fetchFeed(feed) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch(feed.url, {
      signal: controller.signal,
      headers: { "user-agent": "cloaked-pack-builder/0.1" },
    });
    clearTimeout(timer);
    if (!res.ok) {
      console.warn(`  ${feed.name}: HTTP ${res.status} — skipped`);
      return [];
    }
    const text = await res.text();
    const hosts = text.split("\n").map(normaliseHost).filter(Boolean);
    console.log(`  ${feed.name}: ${hosts.length.toLocaleString()} entries`);
    return hosts;
  } catch (err) {
    clearTimeout(timer);
    console.warn(`  ${feed.name}: ${err?.message || err} — skipped`);
    return [];
  }
}

const allowlist = Array.from(new Set(BUILTIN_ALLOWLIST)).sort();
const allowSet = new Set(allowlist);

let raw = [];
if (!OFFLINE) {
  console.log("fetching feeds:");
  const results = await Promise.all(FEEDS.map(fetchFeed));
  raw = results.flat();
} else {
  console.log("offline: building a pack with no feed entries");
}

const dropped = { allowlisted: 0, shared: 0, platform: 0, private: 0, duplicate: 0 };
const seen = new Set();
const denylist = [];

for (const host of raw) {
  if (seen.has(host)) { dropped.duplicate++; continue; }
  seen.add(host);
  if (allowSet.has(host)) { dropped.allowlisted++; continue; }
  if (isSharedPlatform(host)) { dropped.shared++; continue; }
  if (isBarePlatform(host)) { dropped.platform++; continue; }
  if (isPrivateHost(host)) { dropped.private++; continue; }
  denylist.push(host);
  if (denylist.length >= LIMIT) break;
}

const pack = {
  version: new Date().toISOString().replace(/[-:]/g, "").slice(0, 13) + "Z",
  built_at: new Date().toISOString(),
  sources: OFFLINE ? [] : FEEDS.map((f) => f.name),
  thresholds: { caution: 2, interlock: 5, block: 9 },
  weights: {},
  allowlist,
  abused_infrastructure: ABUSED_INFRA,
  denylist,
};

await mkdir("console/public", { recursive: true });
await writeFile("console/public/pack.json", JSON.stringify(pack));

const bytes = JSON.stringify(pack).length;
console.log(`\npack ${pack.version}`);
console.log(`  denylist  ${denylist.length.toLocaleString()}`);
console.log(`  allowlist ${allowlist.length}`);
console.log(`  dropped   ${JSON.stringify(dropped)}`);
console.log(`  size      ${(bytes / 1024).toFixed(0)} KB`);
console.log(`  -> console/public/pack.json`);
