// Builds the offline copy: dist/geocalc-offline.html.
// `npm run build` already inlines all JavaScript, CSS and fonts into dist/index.html (vite-plugin-singlefile),
// so this script only checks that nothing is loaded from the network and then copies the file.
// Usage: npm run build && node scripts/bundle.mjs
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { stripManifestLink } from "./offline-copy.mjs";

const src = "dist/index.html";
if (!existsSync(src)) {
  console.error("dist/index.html not found. Run `npm run build` first.");
  process.exit(1);
}
const html = readFileSync(src, "utf8");
const MANIFEST_LINK = /rel=["']manifest["']/i;
const external = [
  ...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi),
  ...html.matchAll(/<link[^>]+href=["'](https?:[^"']+)["']/gi),
  ...html.matchAll(/url\((["']?)(https?:[^)"']+)\1\)/gi),
];
const bad = external.map((m) => m[2] ?? m[1]).filter(Boolean);
if (bad.length) {
  console.error("The build still loads files from elsewhere:", bad);
  process.exit(1);
}
const offline = stripManifestLink(html);
if (MANIFEST_LINK.test(offline)) {
  console.error("The offline copy still references the manifest.");
  process.exit(1);
}
writeFileSync("dist/geocalc-offline.html", offline);
console.log(`OK: dist/geocalc-offline.html (${(html.length / 1024).toFixed(0)} kB), self-contained. Double-click it to run offline.`);
