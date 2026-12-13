// Project package: export, validation and import.
// The expected behaviour is stated in D-009 and in the module: nothing is
// overwritten, nothing is written before validation, and an untrusted file is
// refused rather than repaired silently.
import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION, newId, type CalculationRunRecord } from "../src/domain/models";
import { createMemoryEngine, type StorageEngine } from "../src/storage/engine";
import {
  PACKAGE_VERSION,
  buildPackage,
  buildProjectPackage,
  importPackage,
  parsePackage,
  parsePackageText,
  serialisePackage,
  type GeoCalcPackage,
} from "../src/storage/package";

async function seed(engine: StorageEngine) {
  const ws = { schemaVersion: SCHEMA_VERSION, kind: "workspace", id: "ws1", name: "Yola Survey Office", archived: false, createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" };
  const pr = { schemaVersion: SCHEMA_VERSION, kind: "project", id: "pr1", workspaceId: "ws1", name: "Yola Industrial Layout", description: "", status: "active", settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 }, createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" };
  const wp = { schemaVersion: SCHEMA_VERSION, kind: "workPackage", id: "wp1", projectId: "pr1", name: "Levelling", discipline: "Levelling", notes: "", createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" };
  const ds = { schemaVersion: SCHEMA_VERSION, kind: "dataset", id: "ds1", projectId: "pr1", workPackageId: "wp1", name: "level-book.csv", fileName: "level-book.csv", header: ["Point", "BS"], rows: [["BM1", "1.524"]], createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" };
  const run: CalculationRunRecord = {
    schemaVersion: SCHEMA_VERSION,
    kind: "calculationRun",
    id: "run1",
    projectId: "pr1",
    workPackageId: "wp1",
    calculatorId: "level-book",
    calculatorVersion: 1,
    inputs: { rows: "BM1, 1.524", adjust: "distance" },
    resultSummary: "Closing error 5.0 mm",
    warnings: [],
    method: "rise and fall",
    parameters: { c: 12 },
    units: { length: "m" },
    crs: "EPSG:4326",
    assumptions: ["The book is complete"],
    overrides: [],
    sourceDatasetIds: ["ds1"],
    sourceDatasetHashes: { ds1: "abc" },
    evidence: "none",
    appVersion: "2.0.0",
    createdAt: "2026-12-13T08:00:00.000Z",
    updatedAt: "2026-12-13T08:00:00.000Z",
  };
  await engine.put("workspaces", ws);
  await engine.put("projects", pr);
  await engine.put("workPackages", wp);
  await engine.put("datasets", ds);
  await engine.put("calculationRuns", run);
  return { ws, pr, wp, ds, run };
}

async function counts(engine: StorageEngine) {
  const out: Record<string, number> = {};
  for (const store of ["workspaces", "projects", "workPackages", "datasets", "calculationRuns"] as const) {
    out[store] = (await engine.getAll(store)).length;
  }
  return out;
}

describe("package export and import", () => {
  it("round-trips every record into a fresh store", async () => {
    const source = createMemoryEngine();
    await seed(source);
    const pkg = await buildPackage(source, "2.0.0");
    expect(pkg.format).toBe("geocalc-package");
    expect(pkg.version).toBe(PACKAGE_VERSION);
    expect(pkg.workspaces).toHaveLength(1);
    expect(pkg.calculationRuns).toHaveLength(1);

    const parsed = parsePackageText(serialisePackage(pkg));
    if (!parsed.ok) throw new Error(parsed.error);
    const target = createMemoryEngine();
    const report = await importPackage(target, parsed.pkg);
    expect(report.ok).toBe(true);
    expect(await counts(target)).toEqual(await counts(source));
    expect(await target.get("projects", "pr1")).toEqual(await source.get("projects", "pr1"));
    expect(await target.get("calculationRuns", "run1")).toEqual(await source.get("calculationRuns", "run1"));
    expect(await target.getAll("meta")).toEqual([]);
  });

  it("skips a record that is already present with the same content", async () => {
    const engine = createMemoryEngine();
    await seed(engine);
    const pkg = await buildPackage(engine, "2.0.0");
    const report = await importPackage(engine, pkg);
    expect(report.skippedIdentical).toBe(5);
    expect(report.remapped).toBe(0);
    expect(report.imported).toEqual({});
    expect(await counts(engine)).toEqual({ workspaces: 1, projects: 1, workPackages: 1, datasets: 1, calculationRuns: 1 });
  });

  it("keeps both copies when an id is already taken, and re-points the children", async () => {
    const engine = createMemoryEngine();
    const { pr, wp } = await seed(engine);
    // A different project with the same id, as an import from another device.
    const foreign = { ...pr, name: "Kano Camp" };
    const pkg: GeoCalcPackage = {
      format: "geocalc-package",
      version: PACKAGE_VERSION,
      exportedAt: "2026-12-13T09:00:00.000Z",
      appVersion: "2.0.0",
      workspaces: [],
      projects: [foreign],
      workPackages: [{ ...wp, name: "Traverse" }],
      datasets: [],
      calculationRuns: [],
    };
    const report = await importPackage(engine, pkg);
    expect(report.remapped).toBe(2); // the project and its work package
    expect(report.imported.projects).toBe(1);
    expect(report.imported.workPackages).toBe(1);

    // The original is untouched.
    expect((await engine.get<{ name: string }>("projects", "pr1"))!.name).toBe("Yola Industrial Layout");
    // The imported copy exists under a new id.
    const all = await engine.getAll<{ id: string; name: string; projectId: string }>("projects");
    expect(all).toHaveLength(2);
    const copy = all.find((p) => p.name === "Kano Camp")!;
    expect(copy.id).not.toBe("pr1");
    // Its work package points at the copy, not at the original.
    const packages = await engine.getAll<{ id: string; name: string; projectId: string }>("workPackages");
    expect(packages).toHaveLength(2);
    const importedPackage = packages.find((p) => p.name === "Traverse")!;
    expect(importedPackage.projectId).toBe(copy.id);
  });

  it("refuses a project whose workspace is not in the package", async () => {
    const engine = createMemoryEngine();
    const { pr } = await seed(engine);
    const pkg: GeoCalcPackage = {
      format: "geocalc-package",
      version: PACKAGE_VERSION,
      exportedAt: "2026-12-13T09:00:00.000Z",
      appVersion: "2.0.0",
      workspaces: [],
      projects: [pr],
      workPackages: [],
      datasets: [],
      calculationRuns: [],
    };
    const parsed = parsePackage(pkg);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(/refers to a workspace that is not in this package/);
    expect(await counts(engine)).toEqual({ workspaces: 1, projects: 1, workPackages: 1, datasets: 1, calculationRuns: 1 });
  });

  it("refuses files that are not packages, without writing anything", async () => {
    const engine = createMemoryEngine();
    const before = await counts(engine);
    expect(parsePackageText("not json at all")).toMatchObject({ ok: false });
    expect(parsePackageText("[]")).toMatchObject({ ok: false });
    expect(parsePackageText("{}")).toMatchObject({ ok: false });
    expect(parsePackageText(JSON.stringify({ format: "something-else", version: 1 }))).toMatchObject({ ok: false });
    // A package from a newer GeoCalc.
    const newer = parsePackageText(JSON.stringify({ format: "geocalc-package", version: PACKAGE_VERSION + 1, exportedAt: "2026-12-13T09:00:00.000Z", appVersion: "3.0.0" }));
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.error).toMatch(/newer GeoCalc/);
    expect(await counts(engine)).toEqual(before);
  });

  it("refuses an untrusted record instead of repairing it", async () => {
    const engine = createMemoryEngine();
    const { ws, pr } = await seed(engine);
    const base = {
      format: "geocalc-package",
      version: PACKAGE_VERSION,
      exportedAt: "2026-12-13T09:00:00.000Z",
      appVersion: "2.0.0",
      workspaces: [ws],
      projects: [pr],
      workPackages: [],
      datasets: [],
      calculationRuns: [],
    };
    const run = (inputs: Record<string, unknown>) => ({
      ...base,
      calculationRuns: [
        {
          schemaVersion: SCHEMA_VERSION,
          kind: "calculationRun",
          id: "run-x",
          projectId: "pr1",
          calculatorId: "traverse",
          calculatorVersion: 1,
          inputs,
          resultSummary: "x",
          warnings: [],
          appVersion: "2.0.0",
          createdAt: "2026-12-13T09:00:00.000Z",
          updatedAt: "2026-12-13T09:00:00.000Z",
        },
      ],
    });
    // An input named __proto__ must not be accepted.
    const proto = JSON.parse(JSON.stringify(run({ ["__proto__"]: "x" })));
    expect(parsePackage(proto).ok).toBe(false);
    // An input value that is neither text nor a boolean must not be accepted.
    expect(parsePackage(run({ rows: { nested: true } })).ok).toBe(false);
    // A cell that is not text must not be accepted.
    const badDataset = { ...base, datasets: [{ schemaVersion: SCHEMA_VERSION, kind: "dataset", id: "ds-x", projectId: "pr1", name: "bad", rows: [[1, 2]], createdAt: "2026-12-13T09:00:00.000Z", updatedAt: "2026-12-13T09:00:00.000Z" }] };
    expect(parsePackage(badDataset).ok).toBe(false);
    // A duplicate id inside one package must not be accepted.
    const duplicate = { ...base, workspaces: [ws, { ...ws, name: "copy" }] };
    expect(parsePackage(duplicate).ok).toBe(false);
    expect(await counts(engine)).toEqual({ workspaces: 1, projects: 1, workPackages: 1, datasets: 1, calculationRuns: 1 });
  });

  it("refuses a package with more than 5,000 entries", async () => {
    const engine = createMemoryEngine();
    await seed(engine);
    const pkg = await buildPackage(engine, "2.0.0");
    const many = { ...pkg, datasets: Array.from({ length: 5001 }, (_, i) => ({ schemaVersion: SCHEMA_VERSION, kind: "dataset", id: `d${i}`, projectId: "pr1", name: "d", rows: [], createdAt: "2026-12-13T09:00:00.000Z", updatedAt: "2026-12-13T09:00:00.000Z" })) };
    const parsed = parsePackage(many);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(/more than 5000 entries/);
  });

  it("exports one project with its workspace, work packages, data sets and runs", async () => {
    const engine = createMemoryEngine();
    await seed(engine);
    // A second project that must not travel with the first one.
    await engine.put("projects", { schemaVersion: SCHEMA_VERSION, kind: "project", id: "pr2", workspaceId: "ws1", name: "Other job", description: "", status: "active", settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 }, createdAt: "2026-12-13T08:30:00.000Z", updatedAt: "2026-12-13T08:30:00.000Z" });
    await engine.put("datasets", { schemaVersion: SCHEMA_VERSION, kind: "dataset", id: "ds2", projectId: "pr2", name: "other.csv", rows: [], createdAt: "2026-12-13T08:30:00.000Z", updatedAt: "2026-12-13T08:30:00.000Z" });

    const pkg = await buildProjectPackage(engine, "pr1", "2.0.0");
    expect(pkg).toBeTruthy();
    expect(pkg!.projects.map((p) => p.id)).toEqual(["pr1"]);
    expect(pkg!.workspaces.map((w) => w.id)).toEqual(["ws1"]);
    expect(pkg!.workPackages.map((w) => w.id)).toEqual(["wp1"]);
    expect(pkg!.datasets.map((d) => d.id)).toEqual(["ds1"]);
    expect(pkg!.calculationRuns.map((r) => r.id)).toEqual(["run1"]);

    // It imports on its own into an empty store.
    const target = createMemoryEngine();
    const report = await importPackage(target, pkg!);
    expect(report.ok).toBe(true);
    expect(await counts(target)).toEqual({ workspaces: 1, projects: 1, workPackages: 1, datasets: 1, calculationRuns: 1 });

    // A project that is not there gives no package.
    expect(await buildProjectPackage(engine, "missing", "2.0.0")).toBeUndefined();
  });

  it("exports every store and never the internal meta records", async () => {
    const engine = createMemoryEngine();
    await seed(engine);
    await engine.put("meta", { id: "legacyProjectsSignature", value: "abc" });
    const pkg = await buildPackage(engine, "2.0.0");
    expect(Object.keys(pkg).sort()).toEqual(["appVersion", "calculationRuns", "datasets", "exportedAt", "format", "projects", "version", "workPackages", "workspaces"]);
    expect(serialisePackage(pkg)).not.toContain("legacyProjectsSignature");
  });

  it("gives every imported record a fresh id when it must be renamed, without collisions", async () => {
    const engine = createMemoryEngine();
    const { pr } = await seed(engine);
    // Occupy the name the rename would use.
    await engine.put("projects", { ...pr, id: `imported-${pr.id}`, name: "already here" });
    const pkg: GeoCalcPackage = {
      format: "geocalc-package",
      version: PACKAGE_VERSION,
      exportedAt: "2026-12-13T09:00:00.000Z",
      appVersion: "2.0.0",
      workspaces: [],
      projects: [{ ...pr, name: "another copy" }],
      workPackages: [],
      datasets: [],
      calculationRuns: [],
    };
    const report = await importPackage(engine, pkg);
    expect(report.remapped).toBe(1);
    const all = await engine.getAll<{ id: string; name: string }>("projects");
    expect(all).toHaveLength(3);
    expect(new Set(all.map((p) => p.id)).size).toBe(3);
  });
});
