// Prints the size of every file in dist/, raw and gzipped. No dependencies.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const dir = process.argv[2] ?? "dist";

function walk(folder) {
  return readdirSync(folder).flatMap((name) => {
    const full = join(folder, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

let total = 0;
let totalGz = 0;
for (const file of walk(dir).sort()) {
  const raw = readFileSync(file);
  const gz = gzipSync(raw).length;
  total += raw.length;
  totalGz += gz;
  console.log(`${file}  ${(raw.length / 1024).toFixed(2)} kB  gzip ${(gz / 1024).toFixed(2)} kB`);
}
console.log(`total  ${(total / 1024).toFixed(2)} kB  gzip ${(totalGz / 1024).toFixed(2)} kB`);
