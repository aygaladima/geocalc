// Builds IO1C_HANDOFF.md: the complete text of every new or changed file for
// this prompt. Node only, no dependencies. Run from anywhere:
//   node scripts/bundle-io1c.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mergePath = path.join(root, "docs", "MERGE_IO1C.md");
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

for (const rel of [
  "docs/DECISIONS_IO1C.md",
  "docs/IMPORT_EXPORT.md",
  "src/ui/ImportWizard.tsx",
  "src/ui/importWizardLogic.ts",
  "src/ui/Dialogs.tsx",
  "src/ui/CalculatorView.tsx",
  "src/index.css",
  "tests/importWizardLogic.test.ts",
  "tests/importWizard.test.tsx",
  "tests/fixtures/dataio/european.csv",
]) {
  if (existsSync(path.join(root, rel))) add(rel);
}
add("scripts/bundle-io1c.mjs");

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

writeFileSync(path.join(root, "IO1C_HANDOFF.md"), out);
console.log(`IO1C_HANDOFF.md written with ${written} file(s).`);
