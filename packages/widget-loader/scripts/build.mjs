// Builds widget.js (IIFE, minified, no dependencies) and enforces the 15 KB gzip budget (rule 6).
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const here = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const out = resolve(here, "../dist/widget.js");
const publicCopy = resolve(here, "../../../apps/web/public/v1/widget.js");
const BUDGET = 15 * 1024;

await build({
  entryPoints: [resolve(here, "../src/index.ts")],
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2019", "safari13"],
  outfile: out,
  legalComments: "none",
  define: {
    __YB_API__: JSON.stringify(process.env.YB_API_URL ?? ""),
    __YB_APP__: JSON.stringify(process.env.YB_APP_URL ?? ""),
  },
});

const code = readFileSync(out);
const gz = gzipSync(code, { level: 9 }).length;
mkdirSync(dirname(publicCopy), { recursive: true });
writeFileSync(publicCopy, code);
console.log(`widget.js: ${(code.length / 1024).toFixed(1)} KB, ${(gz / 1024).toFixed(1)} KB gzipped (budget 15 KB)`);
if (gz > BUDGET) {
  console.error("widget.js is over its 15 KB gzip budget");
  process.exit(1);
}
