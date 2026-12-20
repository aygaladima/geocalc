import { describe, expect, it } from "vitest";
import {
  CalculationRunRepository,
  DatasetRepository,
  ProjectRepository,
  WorkPackageRepository,
  WorkspaceRepository,
  importLegacyProjects,
} from "../src/storage/repositories";
import { createMemoryEngine, migrationPlan } from "../src/storage/engine";
import { SCHEMA_VERSION } from "../src/domain/models";

async function fresh() {
  const engine = createMemoryEngine();
  return {
    engine,
    workspaces: new WorkspaceRepository(engine),
    projects: new ProjectRepository(engine),
    packages: new WorkPackageRepository(engine),
    datasets: new DatasetRepository(engine),
    runs: new CalculationRunRepository(engine),
  };
}

describe("workspace repository", () => {
  it("creates the default workspace once and reuses it", async () => {
    const { workspaces } = await fresh();
    const first = await workspaces.ensureDefault();
    const second = await workspaces.ensureDefault();
    expect(second.id).toBe(first.id);
    expect(first.name).toBe("My Workspace");
    expect(await workspaces.list()).toHaveLength(1);
  });

  it("renames and archives without changing the id", async () => {
    const { workspaces } = await fresh();
    const w = await workspaces.create("Yola Survey Office");
    const renamed = await workspaces.rename(w.id, "Yola Office");
    expect(renamed?.id).toBe(w.id);
    expect(renamed?.name).toBe("Yola Office");
    const archived = await workspaces.archive(w.id, true);
    expect(archived?.archived).toBe(true);
  });

  it("refuses to delete a workspace that still holds projects", async () => {
    const { workspaces, projects } = await fresh();
    const w = await workspaces.create("Office");
    await projects.create(w.id, "Yola Industrial Layout");
    const result = await workspaces.remove(w.id);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/still contains contracts/i);
  });

  it("deletes an empty workspace", async () => {
    const { workspaces } = await fresh();
    const w = await workspaces.create("Empty");
    expect((await workspaces.remove(w.id)).ok).toBe(true);
    expect(await workspaces.list()).toHaveLength(0);
  });
});

describe("project and work-package repositories", () => {
  it("keeps the workspace relationship through a rename", async () => {
    const { workspaces, projects } = await fresh();
    const w = await workspaces.create("Office");
    const p = await projects.create(w.id, "London Road Survey");
    const renamed = await projects.rename(p.id, "London Road");
    expect(renamed?.workspaceId).toBe(w.id);
    expect((await projects.list(w.id)).map((x) => x.name)).toEqual(["London Road"]);
  });

  it("lists only the projects of one workspace", async () => {
    const { workspaces, projects } = await fresh();
    const a = await workspaces.create("A");
    const b = await workspaces.create("B");
    await projects.create(a.id, "Project A1");
    await projects.create(b.id, "Project B1");
    expect((await projects.list(a.id)).map((p) => p.name)).toEqual(["Project A1"]);
    expect(await projects.list()).toHaveLength(2);
  });

  it("refuses to delete a project that still holds work packages", async () => {
    const { workspaces, projects, packages } = await fresh();
    const w = await workspaces.create("Office");
    const p = await projects.create(w.id, "Project");
    await packages.create(p.id, "Levelling", "Levelling");
    const result = await projects.remove(p.id);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/still contains saved records/i);
  });

  it("keeps the project relationship when a work package is renamed", async () => {
    const { workspaces, projects, packages } = await fresh();
    const w = await workspaces.create("Office");
    const p = await projects.create(w.id, "Project");
    const pkg = await packages.create(p.id, "GNSS Control", "GNSS");
    const renamed = await packages.rename(pkg.id, "GNSS Control Survey");
    expect(renamed?.projectId).toBe(p.id);
    expect((await packages.list(p.id)).map((x) => x.name)).toEqual(["GNSS Control Survey"]);
  });
});

describe("datasets and calculation runs", () => {
  it("stores a dataset with its source hash and lists it by project", async () => {
    const { workspaces, projects, datasets } = await fresh();
    const w = await workspaces.create("Office");
    const p = await projects.create(w.id, "Project");
    await datasets.put({
      schemaVersion: SCHEMA_VERSION,
      kind: "dataset",
      id: "ds-1",
      projectId: p.id,
      name: "level-book.csv",
      fileName: "level-book.csv",
      sha256: "abc123",
      header: ["BS", "IFS", "FS"],
      rows: [["1.234", "1.100", "0.900"]],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const rows = await datasets.list(p.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].sha256).toBe("abc123");
  });

  it("stores a calculation run with the inputs needed to reproduce it", async () => {
    const { workspaces, projects, runs } = await fresh();
    const w = await workspaces.create("Office");
    const p = await projects.create(w.id, "Project");
    await runs.put({
      schemaVersion: SCHEMA_VERSION,
      kind: "calculationRun",
      id: "run-1",
      projectId: p.id,
      calculatorId: "traverse",
      calculatorVersion: 1,
      inputs: { angles: "60,60,60" },
      resultSummary: "Misclosure 5\"",
      warnings: [],
      appVersion: "2.0.0",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const rows = await runs.list(p.id);
    expect(rows[0].calculatorId).toBe("traverse");
    expect(rows[0].inputs).toEqual({ angles: "60,60,60" });
  });
});

describe("legacy project migration", () => {
  const legacy = [
    { name: "Plot 14 Garki", saved: "2024-01-01T00:00:00.000Z", values: { traverse: { angles: "60" } }, current: "traverse" },
    { name: "London Road", saved: "2024-02-01T00:00:00.000Z", values: { "level-book": { text: "1,2,3" } } },
  ];

  it("copies every legacy project and its inputs into the workspace model", async () => {
    const { engine, projects, runs } = await fresh();
    const result = await importLegacyProjects(engine, legacy, "2.0.0");
    expect(result.imported).toBe(2);
    const all = await projects.list();
    expect(all.map((p) => p.name).sort()).toEqual(["London Road", "Plot 14 Garki"]);
    expect(await runs.list(all[0].id)).toHaveLength(1);
  });

  it("is idempotent: a second import of the same data adds nothing", async () => {
    const { engine, projects } = await fresh();
    await importLegacyProjects(engine, legacy, "2.0.0");
    const second = await importLegacyProjects(engine, legacy, "2.0.0");
    expect(second.imported).toBe(0);
    expect(second.skipped).toBe(2);
    expect(await projects.list()).toHaveLength(2);
  });

  it("does nothing when there is no legacy data", async () => {
    const { engine } = await fresh();
    const result = await importLegacyProjects(engine, [], "2.0.0");
    expect(result).toEqual({ imported: 0, skipped: 0 });
  });
});

describe("storage engine", () => {
  it("returns copies, so callers cannot mutate stored records by accident", async () => {
    const engine = createMemoryEngine();
    await engine.put("workspaces", { id: "w1", name: "Before" } as never);
    const row = await engine.get<{ id: string; name: string }>("workspaces", "w1");
    row!.name = "After";
    expect((await engine.get<{ id: string; name: string }>("workspaces", "w1"))!.name).toBe("Before");
  });

  it("writes many records in one call and can clear a store", async () => {
    const engine = createMemoryEngine();
    await engine.putMany("projects", [
      { id: "p1" } as never,
      { id: "p2" } as never,
    ]);
    expect(await engine.getAll("projects")).toHaveLength(2);
    await engine.clear("projects");
    expect(await engine.getAll("projects")).toHaveLength(0);
  });

  it("plans migrations only forward and refuses a downgrade", () => {
    expect(migrationPlan(0, 1)).toHaveLength(1);
    expect(migrationPlan(1, 1)).toHaveLength(0);
    expect(() => migrationPlan(1, 0)).toThrow(/downgrade/i);
  });
});
