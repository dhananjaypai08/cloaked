import * as esbuild from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";
import { envLocal, firebaseConfigDefine } from "./env.mjs";

const OUT = "console/dist";
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

await esbuild.build({
  entryPoints: ["console/src/app.js"],
  outfile: `${OUT}/app.js`,
  bundle: true,
  format: "esm",
  target: "chrome120",
  platform: "browser",
  minify: true,
  logLevel: "info",
  define: {
    "process.env.NODE_ENV": '"production"',
    __FIREBASE_CONFIG__: firebaseConfigDefine(),
    __RECAPTCHA_SITE_KEY__: JSON.stringify(envLocal("RECAPTCHA_SITE_KEY")),
    __APPCHECK_DEBUG_TOKEN__: JSON.stringify(envLocal("VITE_APPCHECK_DEBUG_TOKEN") || envLocal("APPCHECK_DEBUG_TOKEN")),
  },
});

await cp("console/public", OUT, { recursive: true });
await cp("extension/public/icons", `${OUT}/icons`, { recursive: true });
console.log("built console/dist/");
