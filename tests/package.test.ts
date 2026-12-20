// Project package: export, validation and import.
// The expected behaviour is stated in D-009 and in the module: nothing is
// overwritten, nothing is written before validation, and an untrusted file is
// refused rather than repaired silently.
import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION, newId, type CalculationRunRecord } from "../src/domain/models";
import "fake-indexeddb/auto";
import { createMemoryEngine, openIndexedDb, type StorageEngine } from "../src/storage/engine";
import {
  PACKAGE_VERSION,
  buildPackage,
  buildProjectPackage,
  buildWorkspacePackage,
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
    if (!parsed.ok) expect(parsed.error).toMatch(/belongs to a project that is not in this package/);
    expect(await counts(engine)).toEqual({ workspaces: 1, projects: 1, workPackages: 1, datasets: 1, calculationRuns: 1 });
  });

  it("refuses a saved calculation or data file whose hidden level is not in the package, in plain words", async () => {
    const engine = createMemoryEngine();
    await seed(engine);
    const pkg = await buildPackage(engine, "2.0.0");
    const base: GeoCalcPackage = { ...pkg, exportedAt: "2026-12-13T09:00:00.000Z" };
    const noLevel: GeoCalcPackage = { ...base, workPackages: [] };
    const parsed = parsePackage(noLevel);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error).toMatch(/is linked to a record inside its contract that is not in this package/);
      expect(parsed.error).not.toMatch(/hidden|work package|workspace/i);
    }
    // The same wording is used when the data file is the one let go.
    const withLevel: GeoCalcPackage = {
      ...base,
      datasets: [{ ...(base.datasets[0] as object), workPackageId: "wp-missing" } as GeoCalcPackage["datasets"][number]],
    };
    const parsedData = parsePackage(withLevel);
    expect(parsedData.ok).toBe(false);
    if (!parsedData.ok) {
      expect(parsedData.error).toMatch(/datasets\[0\].*is linked to a record inside its contract that is not in this package/);
      expect(parsedData.error).not.toMatch(/hidden|work package|workspace/i);
    }
    // Nothing was written by either refusal.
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

  it("exports one workspace with all of its projects, work packages, data sets and runs", async () => {
    const engine = createMemoryEngine();
    const { ws, pr } = await seed(engine);
    // A second workspace whose records must not travel with the first.
    await engine.put("workspaces", { ...ws, id: "ws2", name: "Kano Office", createdAt: "2026-12-13T08:30:00.000Z", updatedAt: "2026-12-13T08:30:00.000Z" });
    await engine.put("projects", { ...pr, id: "pr2", workspaceId: "ws2", name: "Other job", createdAt: "2026-12-13T08:30:00.000Z", updatedAt: "2026-12-13T08:30:00.000Z" });
    await engine.put("datasets", { schemaVersion: SCHEMA_VERSION, kind: "dataset", id: "ds2", projectId: "pr2", name: "other.csv", rows: [], createdAt: "2026-12-13T08:30:00.000Z", updatedAt: "2026-12-13T08:30:00.000Z" });

    const pkg = await buildWorkspacePackage(engine, "ws1", "2.0.0");
    expect(pkg).toBeTruthy();
    expect(pkg!.workspaces.map((w) => w.id)).toEqual(["ws1"]);
    expect(pkg!.projects.map((p) => p.id)).toEqual(["pr1"]);
    expect(pkg!.workPackages.map((w) => w.id)).toEqual(["wp1"]);
    expect(pkg!.datasets.map((d) => d.id)).toEqual(["ds1"]);
    expect(pkg!.calculationRuns.map((r) => r.id)).toEqual(["run1"]);

    // It imports on its own into an empty store.
    const target = createMemoryEngine();
    const report = await importPackage(target, pkg!);
    expect(report.ok).toBe(true);
    expect(await counts(target)).toEqual({ workspaces: 1, projects: 1, workPackages: 1, datasets: 1, calculationRuns: 1 });

    // A workspace that is not there gives no package.
    expect(await buildWorkspacePackage(engine, "missing", "2.0.0")).toBeUndefined();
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

async function deleteDatabase() {
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase("geocalc");
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

describe("importing a package again after something changed here", () => {
  // The same package imported twice must not leave a copy with no children.
  // If a parent is renamed here, the imported copy of that parent needs the
  // whole of its subtree, under its own ids.
  const record = (store: string, id: string) => ({ store, id });

  async function seedTree(engine: StorageEngine) {
    const ws = { schemaVersion: SCHEMA_VERSION, kind: "workspace", id: "ws1", name: "Yola Survey Office", archived: false, createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" };
    const pr = { schemaVersion: SCHEMA_VERSION, kind: "project", id: "pr1", workspaceId: "ws1", name: "Yola Industrial Layout", description: "", status: "active", settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 }, createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" };
    const wp = { schemaVersion: SCHEMA_VERSION, kind: "workPackage", id: "wp1", projectId: "pr1", name: "Levelling", discipline: "Levelling", notes: "", createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" };
    const ds = { schemaVersion: SCHEMA_VERSION, kind: "dataset", id: "ds1", projectId: "pr1", workPackageId: "wp1", name: "level-book.csv", rows: [["BM1", "1.524"]], createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" };
    const run: CalculationRunRecord = {
      schemaVersion: SCHEMA_VERSION, kind: "calculationRun", id: "run1", projectId: "pr1", workPackageId: "wp1",
      calculatorId: "level-book", calculatorVersion: 1, inputs: { rows: "BM1, 1.524" }, resultSummary: "Closing error 5.0 mm",
      warnings: [], sourceDatasetIds: ["ds1"], sourceDatasetHashes: { ds1: "abc" }, appVersion: "2.0.0",
      createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z",
    };
    for (const [store, value] of [["workspaces", ws], ["projects", pr], ["workPackages", wp], ["datasets", ds], ["calculationRuns", run]] as const) {
      await engine.put(store, value as never);
    }
    return { ws, pr, wp, ds, run };
  }

  async function packageOf(engine: StorageEngine) {
    const pkg = await buildPackage(engine, "2.0.0");
    const parsed = parsePackage(pkg);
    if (!parsed.ok) throw new Error(parsed.error);
    return parsed.pkg;
  }

  /** The copy of a record, found by following the id map the import reports. */
  async function byName(eng: StorageEngine, store: "workspaces" | "projects" | "workPackages", name: string) {
    const rows = await eng.getAll<{ id: string; name: string } & Record<string, unknown>>(store);
    return rows.find((r) => r.name === name);
  }

  it("gives a copied workspace the whole of its subtree", async () => {
    const engine = createMemoryEngine();
    await seedTree(engine);
    const pkg = await packageOf(engine);
    // Rename the workspace here, then import the same package again.
    await engine.put("workspaces", { ...(await engine.get("workspaces", "ws1"))!, name: "Renamed office" });

    const report = await importPackage(engine, pkg);
    expect(report.remapped).toBe(5); // workspace, project, work package, data set and run

    const copy = await byName(engine, "workspaces", "Yola Survey Office");
    expect(copy!.id).not.toBe("ws1");
    // The original project still points at the renamed workspace; the copy
    // points at the copied one.
    const projects = await engine.getAll<{ id: string; workspaceId: string }>("projects");
    expect(projects).toHaveLength(2);
    const original = projects.find((p) => p.workspaceId === "ws1")!;
    expect(original.id).toBe("pr1");
    const project = projects.find((p) => p.workspaceId === copy!.id)!;
    expect(project.id).not.toBe("pr1");

    const packages = await engine.getAll<{ id: string; projectId: string; name: string }>("workPackages");
    expect(packages).toHaveLength(2);
    const wp = packages.find((p) => p.projectId === project!.id)!;
    expect(wp.id).not.toBe("wp1");

    const datasets = await engine.getAll<{ id: string; projectId: string; workPackageId?: string }>("datasets");
    expect(datasets).toHaveLength(2);
    const ds = datasets.find((d) => d.projectId === project!.id)!;
    expect(ds.id).not.toBe("ds1");
    expect(ds.workPackageId).toBe(wp.id);

    const runs = await engine.getAll<{ id: string; projectId: string; workPackageId?: string; sourceDatasetIds?: string[] }>("calculationRuns");
    expect(runs).toHaveLength(2);
    const run = runs.find((r) => r.projectId === project!.id)!;
    expect(run.id).not.toBe("run1");
    expect(run.workPackageId).toBe(wp.id);
    expect(run.sourceDatasetIds).toEqual([ds.id]);
  });

  it("gives a copied project the whole of its subtree", async () => {
    const engine = createMemoryEngine();
    await seedTree(engine);
    const pkg = await packageOf(engine);
    await engine.put("projects", { ...(await engine.get("projects", "pr1"))!, name: "Renamed project" });

    const report = await importPackage(engine, pkg);
    expect(report.remapped).toBe(4); // project, work package, data set and run
    // The workspace is unchanged, so it is not copied.
    expect(await engine.getAll("workspaces")).toHaveLength(1);

    const project = await byName(engine, "projects", "Yola Industrial Layout");
    expect(project!.id).not.toBe("pr1");
    expect(project!.workspaceId).toBe("ws1");

    const packages = await engine.getAll<{ id: string; projectId: string }>("workPackages");
    expect(packages).toHaveLength(2);
    const wp = packages.find((p) => p.projectId === project!.id)!;
    expect(wp.id).not.toBe("wp1");

    const datasets = await engine.getAll<{ id: string; projectId: string; workPackageId?: string }>("datasets");
    expect(datasets).toHaveLength(2);
    const ds = datasets.find((d) => d.projectId === project!.id)!;
    expect(ds.workPackageId).toBe(wp.id);

    const runs = await engine.getAll<{ id: string; projectId: string; sourceDatasetIds?: string[] }>("calculationRuns");
    expect(runs).toHaveLength(2);
    const run = runs.find((r) => r.projectId === project!.id)!;
    expect(run.sourceDatasetIds).toEqual([ds.id]);
  });

  it("gives a copied work package the data sets and runs under it", async () => {
    const engine = createMemoryEngine();
    await seedTree(engine);
    const pkg = await packageOf(engine);
    await engine.put("workPackages", { ...(await engine.get("workPackages", "wp1"))!, name: "Renamed package" });

    const report = await importPackage(engine, pkg);
    expect(report.remapped).toBe(3); // work package, data set and run
    expect(await engine.getAll("workspaces")).toHaveLength(1);
    expect(await engine.getAll("projects")).toHaveLength(1);

    const wp = await byName(engine, "workPackages", "Levelling");
    expect(wp!.id).not.toBe("wp1");
    expect(wp!.projectId).toBe("pr1");

    const datasets = await engine.getAll<{ id: string; workPackageId?: string }>("datasets");
    expect(datasets).toHaveLength(2);
    const ds = datasets.find((d) => d.workPackageId === wp!.id)!;
    expect(ds.id).not.toBe("ds1");

    const runs = await engine.getAll<{ id: string; workPackageId?: string; sourceDatasetIds?: string[] }>("calculationRuns");
    expect(runs).toHaveLength(2);
    const run = runs.find((r) => r.workPackageId === wp!.id)!;
    expect(run.id).not.toBe("run1");
    expect(run.sourceDatasetIds).toEqual([ds.id]);
  });

  it("does not let a copy collide with a record that already has that id", async () => {
    const engine = createMemoryEngine();
    await seedTree(engine);
    const pkg = await packageOf(engine);
    // Rename the project so its copy would be called "imported-pr1", and put a
    // second project in the package that already owns that id.
    await engine.put("projects", { ...(await engine.get("projects", "pr1"))!, name: "Renamed project" });
    const extra = { ...(pkg.projects[0] as unknown as Record<string, unknown>), id: "imported-pr1", name: "Second job" };
    const report = await importPackage(engine, { ...pkg, projects: [...pkg.projects, extra as never] });
    expect(report.remapped).toBeGreaterThanOrEqual(2);
    const ids = (await engine.getAll<{ id: string }>("projects")).map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("imported-pr1");
  });

  it("recognises its own copy of a renamed workspace on later imports", async () => {
    const engine = createMemoryEngine();
    await seedTree(engine);
    const pkg = await packageOf(engine);
    await engine.put("workspaces", { ...(await engine.get("workspaces", "ws1"))!, name: "Renamed office" });

    const first = await importPackage(engine, pkg);
    expect(first.remapped).toBe(5);
    expect(Object.values(first.imported).reduce((a, b) => a + b, 0)).toBe(5);
    const afterFirst = await counts(engine);
    expect(afterFirst.workspaces).toBe(2);

    for (let i = 0; i < 2; i++) {
      const again = await importPackage(engine, pkg);
      expect(again.imported).toEqual({});
      expect(again.remapped).toBe(0);
      expect(again.recognised).toBe(5);
    }
    expect(await counts(engine)).toEqual(afterFirst);
    expect(await engine.getAll("workspaces")).toHaveLength(2);
    expect(await engine.getAll("projects")).toHaveLength(2);
  });

  it("recognises its own copy of a renamed project on later imports", async () => {
    const engine = createMemoryEngine();
    await seedTree(engine);
    const pkg = await packageOf(engine);
    await engine.put("projects", { ...(await engine.get("projects", "pr1"))!, name: "Renamed project" });

    const first = await importPackage(engine, pkg);
    expect(first.remapped).toBe(4);
    const afterFirst = await counts(engine);

    for (let i = 0; i < 2; i++) {
      const again = await importPackage(engine, pkg);
      expect(again.imported).toEqual({});
      expect(again.remapped).toBe(0);
      expect(again.recognised).toBe(4);
      expect(again.skippedIdentical).toBe(1); // the unchanged workspace
    }
    expect(await counts(engine)).toEqual(afterFirst);
    expect(await engine.getAll("projects")).toHaveLength(2);
    expect(await engine.getAll("workspaces")).toHaveLength(1);
  });

  it("recognises its own copy of a renamed work package on later imports", async () => {
    const engine = createMemoryEngine();
    await seedTree(engine);
    const pkg = await packageOf(engine);
    await engine.put("workPackages", { ...(await engine.get("workPackages", "wp1"))!, name: "Renamed package" });

    const first = await importPackage(engine, pkg);
    expect(first.remapped).toBe(3);
    const afterFirst = await counts(engine);

    for (let i = 0; i < 2; i++) {
      const again = await importPackage(engine, pkg);
      expect(again.imported).toEqual({});
      expect(again.remapped).toBe(0);
      expect(again.recognised).toBe(3);
      expect(again.skippedIdentical).toBe(2); // the unchanged workspace and project
    }
    expect(await counts(engine)).toEqual(afterFirst);
    expect(await engine.getAll("workPackages")).toHaveLength(2);
    expect(await engine.getAll("datasets")).toHaveLength(2);
    expect(await engine.getAll("calculationRuns")).toHaveLength(2);
  });

  it("does not pile up copies when the same file is imported again and again", async () => {
    const engine = createMemoryEngine();
    await seedTree(engine);
    const pkg = await packageOf(engine);
    for (let i = 0; i < 3; i++) {
      const report = await importPackage(engine, pkg);
      expect(report.remapped).toBe(0);
      expect(report.imported).toEqual({});
      expect(report.skippedIdentical).toBe(5);
    }
    expect(await counts(engine)).toEqual({ workspaces: 1, projects: 1, workPackages: 1, datasets: 1, calculationRuns: 1 });
    const ids = (await engine.getAll<{ id: string }>("projects")).map((p) => p.id);
    expect(ids).toEqual(["pr1"]);
  });
});

describe("the import is atomic", () => {
  it("writes nothing when a value cannot be stored, on the memory engine", async () => {
    const engine = createMemoryEngine();
    await seed(engine);
    const before = await counts(engine);
    const poison = { id: "bad", value: () => 1 };
    await expect(engine.putAll({ workspaces: [{ id: "new-ws" } as never], calculationRuns: [poison as never] })).rejects.toBeTruthy();
    expect(await counts(engine)).toEqual(before);
  });

  it("writes nothing when a value cannot be stored, on the IndexedDB engine", async () => {
    await deleteDatabase();
    const engine = await openIndexedDb();
    try {
      await engine.put("projects", { schemaVersion: SCHEMA_VERSION, kind: "project", id: "pr1", workspaceId: "ws1", name: "p", description: "", status: "active", settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 }, createdAt: "2026-12-13T08:00:00.000Z", updatedAt: "2026-12-13T08:00:00.000Z" } as never);
      const before = (await engine.getAll("projects")).length;
      const poison = { id: "bad", value: () => 1 };
      await expect(engine.putAll({ workspaces: [{ id: "new-ws" } as never], calculationRuns: [poison as never] })).rejects.toBeTruthy();
      expect((await engine.getAll("projects")).length).toBe(before);
      expect(await engine.getAll("workspaces")).toEqual([]);
    } finally {
      engine.close();
      await deleteDatabase();
    }
  });

  it("leaves the database untouched when the write fails during an import", async () => {
    const engine = createMemoryEngine();
    await seed(engine);
    const pkg = await buildPackage(engine, "2.0.0");
    const before = await counts(engine);
    // A store that fails on the last write, as a full disk would.
    const failing: StorageEngine = {
      ...engine,
      putAll: async (writes) => {
        const stores = Object.keys(writes) as (keyof typeof writes)[];
        for (const store of stores.slice(0, -1)) await engine.putMany(store as never, writes[store] as never[]);
        throw new Error("disk full");
      },
    };
    const parsed = parsePackage(pkg);
    if (!parsed.ok) throw new Error(parsed.error);
    await expect(importPackage(failing, parsed.pkg)).rejects.toThrow(/disk full/);
    expect(await counts(engine)).toEqual(before);
  });
});

describe("round trip into an empty database", () => {
  it("restores every record of every store, field for field", async () => {
    const source = createMemoryEngine();
    await seed(source);
    const pkg = await buildPackage(source, "2.0.0");
    const target = createMemoryEngine();
    const parsed = parsePackage(pkg);
    if (!parsed.ok) throw new Error(parsed.error);
    const report = await importPackage(target, parsed.pkg);
    expect(report.ok).toBe(true);
    for (const store of ["workspaces", "projects", "workPackages", "datasets", "calculationRuns"] as const) {
      expect(await target.getAll(store), store).toEqual(await source.getAll(store));
    }
  });
});
