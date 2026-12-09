// Builds IO1B_HANDOFF.md: the complete text of every new or changed file for
// this prompt. Node only, no dependencies. Run from anywhere:
//   node scripts/bundle-io1b.mjs
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mergePath = path.join(root, "docs", "MERGE_IO1B.md");
const files = [];
const changed = new Set();
const seen = new Set();
const add = (rel) => {
  const p = path.normalize(rel).replace(/\\/g, "/").replace(/^\.\//, "");
  if (!seen.has(p)) {
    seen.add(p);
    files.push(p);
  }
};

if (existsSync(mergePath)) {
  const text = readFileSync(mergePath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^(NEW|CHANGED):\s*(.+?)\s*$/);
    if (!m) continue;
    if (m[1] === "CHANGED") changed.add(m[2].replace(/\\/g, "/"));
    add(m[2]);
  }
}

for (const rel of ["docs/DECISIONS_IO1B.md", "docs/IMPORT_EXPORT.md"]) {
  if (existsSync(path.join(root, rel))) add(rel);
}

const dataioDir = path.join(root, "src", "lib", "dataio");
if (existsSync(dataioDir)) {
  const entries = readdirSync(dataioDir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) add(`src/lib/dataio/${entry.name}`);
}

if (existsSync(path.join(root, "tests", "dataio-interpret.test.ts"))) add("tests/dataio-interpret.test.ts");
add("scripts/bundle-io1b.mjs");

let out = "";
let written = 0;
for (const rel of files) {
  const abs = path.join(root, rel);
  if (!existsSync(abs)) continue;
  const content = readFileSync(abs, "utf8");
  const suffix = changed.has(rel) ? " (CHANGED)" : "";
  out += `=== FILE: ${rel}${suffix} ===\n`;
  out += content.endsWith("\n") ? content : content + "\n";
  out += `=== END FILE ===\n\n`;
  written++;
}

writeFileSync(path.join(root, "IO1B_HANDOFF.md"), out);
console.log(`IO1B_HANDOFF.md written with ${written} file(s).`);
