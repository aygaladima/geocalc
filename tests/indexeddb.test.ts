// Real IndexedDB code path exercised with fake-indexeddb.
// This is not a real browser: it validates the IndexedDB logic (transactions,
// upgrades, error handling) but real-browser testing is still outstanding.
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openIndexedDb, type StorageEngine } from "../src/storage/engine";
import {
  CalculationRunRepository,
  ProjectRepository,
  WorkPackageRepository,
  WorkspaceRepository,
} from "../src/storage/repositories";
import { SCHEMA_VERSION, type CalculationRunRecord } from "../src/domain/models";

const DB_NAME = "geocalc";
let engine: StorageEngine | null = null;

async function deleteDatabase(): Promise<void> {
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  await deleteDatabase();
});

afterEach(async () => {
  engine?.close();
  engine = null;
  await deleteDatabase();
});

function sampleRun(projectId: string): CalculationRunRecord {
  const t = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: "calculationRun",
    id: "run-1",
    projectId,
    calculatorId: "traverse",
    calculatorVersion: 1,
    inputs: { angles: "60,60,60" },
    result: { blocks: [{ kind: "kv", title: "Result", rows: [["Misclosure", "5\""]] }], working: ["example"] },
    resultSummary: "Misclosure 5\"",
    warnings: [],
    method: "Traverse",
    evidence: "source-identified",
    appVersion: "2.0.0-dev",
    createdAt: t,
    updatedAt: t,
  };
}

describe("IndexedDB code path", () => {
  it("creates a project, saves a calculation and keeps both after reopening", async () => {
    engine = await openIndexedDb();
    expect(engine.kind).toBe("indexeddb");

    const workspaces = new WorkspaceRepository(engine);
    const projects = new ProjectRepository(engine);
    const packages = new WorkPackageRepository(engine);
    const runs = new CalculationRunRepository(engine);

    const workspace = await workspaces.ensureDefault();
    const project = await projects.create(workspace.id, "Yola Industrial Layout");
    await packages.create(project.id, "Levelling", "Levelling");
    await runs.put(sampleRun(project.id));

    engine.close();
    engine = null;

    // Reopen: a new connection to the same database.
    engine = await openIndexedDb();
    const reloadedProjects = await new ProjectRepository(engine).list(workspace.id);
    expect(reloadedProjects.map((p) => p.name)).toEqual(["Yola Industrial Layout"]);

    const reloadedRuns = await new CalculationRunRepository(engine).list(project.id);
    expect(reloadedRuns).toHaveLength(1);
    expect(reloadedRuns[0].inputs).toEqual({ angles: "60,60,60" });
    expect(reloadedRuns[0].result?.blocks[0].kind).toBe("kv");
    expect(reloadedRuns[0].method).toBe("Traverse");
    expect(reloadedRuns[0].evidence).toBe("source-identified");

    const reloadedPackages = await new WorkPackageRepository(engine).list(project.id);
    expect(reloadedPackages.map((p) => p.name)).toEqual(["Levelling"]);
  });

  it("upgrades a version 1 database without losing records", async () => {
    // Build a version 1 database the way an older GeoCalc would have.
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const store = db.createObjectStore("calculationRuns", { keyPath: "id" });
        store.createIndex("projectId", "projectId", { unique: false });
        store.put({
          schemaVersion: 1,
          kind: "calculationRun",
          id: "old-run",
          projectId: "old-project",
          calculatorId: "traverse",
          calculatorVersion: 1,
          inputs: { angles: "90,90,90" },
          resultSummary: "old summary",
          warnings: [],
          appVersion: "1.0.0",
          createdAt: "2024-01-01T00:00:00.000Z",
          updatedAt: "2024-01-01T00:00:00.000Z",
        });
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });

    engine = await openIndexedDb();
    const record = await engine.get<CalculationRunRecord>("calculationRuns", "old-run");
    expect(record?.schemaVersion).toBe(2);
    expect(record?.inputs).toEqual({ angles: "90,90,90" });
    expect(record?.resultSummary).toBe("old summary");
    expect(record?.appVersion).toBe("1.0.0");
  });

  it("turns a failed write into a StorageError instead of throwing raw", async () => {
    engine = await openIndexedDb();
    await expect(engine.put("no-such-store" as never, { id: "x" } as never)).rejects.toThrow(/Storage write failed/);
  });

  it("rejects cleanly after the connection is closed", async () => {
    engine = await openIndexedDb();
    engine.close();
    engine = null;
    const closed = await openIndexedDb();
    closed.close();
    await expect(closed.get("workspaces", "any")).rejects.toThrow(/Storage read failed/);
  });
});
