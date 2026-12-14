// Phase 5: a package carries the original observation files with their checksums.
// The bytes are stored with the data set, and a package whose bytes do not match
// the stored SHA-256 is refused instead of imported silently.
import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION } from "../src/domain/models";
import { createMemoryEngine, type StorageEngine } from "../src/storage/engine";
import { buildPackage, importPackage, parsePackageText, serialisePackage } from "../src/storage/package";
import { bytesToBase64, base64ToBytes } from "../src/lib/dataio/base64";
import { sha256Hex } from "../src/lib/dataio/sha256";

const fileText = "Point,BS,IFS,FSS,RL\nBM1,1.524,,,\nA,2.101,1.310,,\n";
const bytes = new TextEncoder().encode(fileText);
const checksum = sha256Hex(bytes);

async function seedWithFile(engine: StorageEngine) {
  const ws = { schemaVersion: SCHEMA_VERSION, kind: "workspace", id: "ws1", name: "Yola Survey Office", archived: false, createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" };
  const pr = { schemaVersion: SCHEMA_VERSION, kind: "project", id: "pr1", workspaceId: "ws1", name: "Yola Industrial Layout", description: "", status: "active", settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 }, createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" };
  const ds = {
    schemaVersion: SCHEMA_VERSION,
    kind: "dataset",
    id: "ds1",
    projectId: "pr1",
    name: "level-book.csv",
    fileName: "level-book.csv",
    sha256: checksum,
    mediaType: "text/csv",
    sourceBytes: bytesToBase64(bytes),
    header: ["Point", "BS", "IFS", "FSS", "RL"],
    rows: [["BM1", "1.524", "", "", ""], ["A", "2.101", "1.310", "", ""]],
    createdAt: "2026-12-13T08:00:00.000Z",
    updatedAt: "2026-12-13T08:00:00.000Z",
  };
  await engine.put("workspaces", ws);
  await engine.put("projects", pr);
  await engine.put("datasets", ds);
  return { ws, pr, ds };
}

describe("original observation files in a package", () => {
  it("round-trips the original file bytes and their checksum", async () => {
    const source = createMemoryEngine();
    await seedWithFile(source);
    const text = serialisePackage(await buildPackage(source, "2.0.0"));
    const parsed = parsePackageText(text);
    if (!parsed.ok) throw new Error(parsed.error);
    const ds = parsed.pkg.datasets.find((d) => d.id === "ds1");
    if (!ds) throw new Error("the data set is missing from the package");
    expect(ds.mediaType).toBe("text/csv");
    expect(ds.sourceBytes).toBe(bytesToBase64(bytes));
    // The bytes that come back are the bytes that went in, and they still hash
    // to the checksum stored beside them.
    expect(new TextDecoder().decode(base64ToBytes(ds.sourceBytes!))).toBe(fileText);
    expect(sha256Hex(base64ToBytes(ds.sourceBytes!))).toBe(checksum);
    expect(ds.sha256).toBe(checksum);
  });

  it("imports the original file bytes into an empty store", async () => {
    const source = createMemoryEngine();
    await seedWithFile(source);
    const text = serialisePackage(await buildPackage(source, "2.0.0"));
    const target = createMemoryEngine();
    const parsed = parsePackageText(text);
    if (!parsed.ok) throw new Error(parsed.error);
    const report = await importPackage(target, parsed.pkg);
    expect(report.ok).toBe(true);
    const stored = (await target.getAll("datasets"))[0];
    expect(stored.sourceBytes).toBe(bytesToBase64(bytes));
    expect(stored.sha256).toBe(checksum);
  });

  it("refuses a package whose file bytes do not match the stored checksum", async () => {
    const source = createMemoryEngine();
    await seedWithFile(source);
    const text = serialisePackage(await buildPackage(source, "2.0.0"));
    const pkg = JSON.parse(text) as { datasets: { sourceBytes: string }[] };
    // Flip one byte of the stored file: the checksum no longer describes it.
    const damaged = base64ToBytes(pkg.datasets[0].sourceBytes);
    damaged[damaged.length - 1] = damaged[damaged.length - 1] ^ 0x01;
    pkg.datasets[0].sourceBytes = bytesToBase64(damaged);
    const parsed = parsePackageText(JSON.stringify(pkg));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(/checksum/i);
  });

  it("refuses a package that carries file bytes without a usable checksum", async () => {
    const source = createMemoryEngine();
    await seedWithFile(source);
    const text = serialisePackage(await buildPackage(source, "2.0.0"));
    for (const sha256 of [undefined, "abc", "0".repeat(63)]) {
      const pkg = JSON.parse(text) as { datasets: { sha256?: string }[] };
      if (sha256 === undefined) delete pkg.datasets[0].sha256;
      else pkg.datasets[0].sha256 = sha256;
      const parsed = parsePackageText(JSON.stringify(pkg));
      expect(parsed.ok, `sha256 ${String(sha256)}`).toBe(false);
    }
  });
});
