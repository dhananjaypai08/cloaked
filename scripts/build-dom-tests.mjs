import * as esbuild from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";
const OUT = "test/dom/build";
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await esbuild.build({
  entryPoints: ["test/dom/harness.js"],
  outfile: `${OUT}/harness.js`,
  bundle: true, format: "esm", target: "chrome120", platform: "browser", logLevel: "error",
});
await cp("test/dom/index.html", `${OUT}/index.html`);
console.log("built test/dom/build/");
