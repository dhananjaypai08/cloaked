// Builds the unpacked extension into dist/.
// esbuild only: no framework plugins, no remotely hosted code (MV3 forbids it).
import * as esbuild from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";

// App Check debug token comes from .env.local, which is gitignored. The rules
// forbid secrets in the repo, and Firebase says to treat a leaked debug token
// as compromised.
function envLocal(key) {
  try {
    const line = readFileSync(".env.local", "utf8")
      .split("\n")
      .find((l) => l.trim().startsWith(key + "="));
    return line ? line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "") : "";
  } catch {
    return "";
  }
}
const APPCHECK_DEBUG_TOKEN = envLocal("VITE_APPCHECK_DEBUG_TOKEN") || envLocal("APPCHECK_DEBUG_TOKEN");
if (!APPCHECK_DEBUG_TOKEN) {
  console.warn("no App Check debug token in .env.local — cloud calls will be rejected (see SETUP.md B7a)");
}

const watch = process.argv.includes("--watch");
const OUT = "dist";

const entries = [
  // Service worker: ESM, since manifest declares "type": "module".
  { in: "extension/src/background/index.js", out: "background", format: "esm" },
  // Content script: IIFE, because content scripts are not modules.
  { in: "extension/src/content/index.js", out: "content", format: "iife" },
  // Pages: ESM, loaded by <script type="module">.
  { in: "extension/src/offscreen/index.js", out: "offscreen", format: "esm" },
  { in: "extension/src/onboarding/index.js", out: "onboarding", format: "esm" },
  { in: "extension/src/popup/index.js", out: "popup", format: "esm" },
  { in: "extension/src/interstitial/index.js", out: "interstitial", format: "esm" },
];

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const contexts = [];
for (const e of entries) {
  if (!existsSync(e.in)) {
    console.warn(`skip (not written yet): ${e.in}`);
    continue;
  }
  const options = {
    entryPoints: [e.in],
    outfile: `${OUT}/${e.out}.js`,
    bundle: true,
    format: e.format,
    target: "chrome120",
    platform: "browser",
    sourcemap: watch ? "inline" : false,
    minify: !watch,
    logLevel: "info",
    define: {
      "process.env.NODE_ENV": watch ? '"development"' : '"production"',
      __APPCHECK_DEBUG_TOKEN__: JSON.stringify(APPCHECK_DEBUG_TOKEN),
    },
  };
  if (watch) {
    const ctx = await esbuild.context(options);
    await ctx.watch();
    contexts.push(ctx);
  } else {
    await esbuild.build(options);
  }
}

// Static assets: manifest, HTML, icons, rules.
await cp("extension/public", OUT, { recursive: true });

console.log(watch ? "watching…" : "built dist/");
