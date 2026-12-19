// Repositories: the only code that touches the storage engine.
// UI and domain logic call these methods and never the engine directly.
import {
  CalculationRunRecord,
  DatasetRecord,
  ProjectRecord,
  SCHEMA_VERSION,
  WorkspaceRecord,
  WorkPackageRecord,
  makeProject,
  makeWorkPackage,
  makeWorkspace,
  newId,
  now,
} from "../domain/models";
import { StorageEngine } from "./engine";

export const DEFAULT_WORKSPACE_NAME = "My Workspace";

/** Truthful save state shown in the UI. "saved" never means "backed up". */
export interface SaveState {
  status: "idle" | "saving" | "saved" | "failed";
  message: string;
  savedAt?: string;
}

const byNewest = <T extends { updatedAt: string }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));

export class WorkspaceRepository {
  constructor(private readonly engine: StorageEngine) {}

  async list(): Promise<WorkspaceRecord[]> {
    return byNewest(await this.engine.getAll<WorkspaceRecord>("workspaces"));
  }

  async get(id: string): Promise<WorkspaceRecord | undefined> {
    return this.engine.get<WorkspaceRecord>("workspaces", id);
  }

  /** The first workspace is created on first run so the app is never empty. */
  async ensureDefault(): Promise<WorkspaceRecord> {
    const existing = await this.list();
    const active = existing.find((w) => !w.archived);
    if (active) return active;
    return this.create(DEFAULT_WORKSPACE_NAME);
  }

  async create(name: string): Promise<WorkspaceRecord> {
    const record = makeWorkspace(name.trim() || DEFAULT_WORKSPACE_NAME);
    await this.engine.put("workspaces", record);
    return record;
  }

  async rename(id: string, name: string): Promise<WorkspaceRecord | undefined> {
    const current = await this.get(id);
    if (!current) return undefined;
    const next: WorkspaceRecord = { ...current, name: name.trim() || current.name, updatedAt: now() };
    await this.engine.put("workspaces", next);
    return next;
  }

  async archive(id: string, archived: boolean): Promise<WorkspaceRecord | undefined> {
    const current = await this.get(id);
    if (!current) return undefined;
    const next: WorkspaceRecord = { ...current, archived, updatedAt: now() };
    await this.engine.put("workspaces", next);
    return next;
  }

  /** Refuses to delete a workspace that still holds projects: no silent loss. */
  async remove(id: string): Promise<{ ok: boolean; reason?: string }> {
    const projects = await this.engine.getAll<ProjectRecord>("projects");
    if (projects.some((p) => p.workspaceId === id)) {
      return { ok: false, reason: "This workspace still contains projects. Move or delete them first." };
    }
    await this.engine.remove("workspaces", id);
    return { ok: true };
  }
}

export class ProjectRepository {
  constructor(private readonly engine: StorageEngine) {}

  async list(workspaceId?: string): Promise<ProjectRecord[]> {
    const all = await this.engine.getAll<ProjectRecord>("projects");
    const rows = workspaceId ? all.filter((p) => p.workspaceId === workspaceId) : all;
    return byNewest(rows);
  }

  async get(id: string): Promise<ProjectRecord | undefined> {
    return this.engine.get<ProjectRecord>("projects", id);
  }

  async create(workspaceId: string, name: string, description = ""): Promise<ProjectRecord> {
    const record = makeProject(workspaceId, name.trim() || "Untitled project", description);
    await this.engine.put("projects", record);
    return record;
  }

  async rename(id: string, name: string): Promise<ProjectRecord | undefined> {
    const current = await this.get(id);
    if (!current) return undefined;
    const next: ProjectRecord = { ...current, name: name.trim() || current.name, updatedAt: now() };
    await this.engine.put("projects", next);
    return next;
  }

  async archive(id: string, archived: boolean): Promise<ProjectRecord | undefined> {
    const current = await this.get(id);
    if (!current) return undefined;
    const next: ProjectRecord = { ...current, status: archived ? "archived" : "active", updatedAt: now() };
    await this.engine.put("projects", next);
    return next;
  }

  async remove(id: string): Promise<{ ok: boolean; reason?: string }> {
    const packages = await this.engine.getAll<WorkPackageRecord>("workPackages");
    if (packages.some((p) => p.projectId === id)) {
      return { ok: false, reason: "This project still contains work packages. Delete them first." };
    }
    await this.engine.remove("projects", id);
    return { ok: true };
  }
}

export class WorkPackageRepository {
  constructor(private readonly engine: StorageEngine) {}

  async list(projectId: string): Promise<WorkPackageRecord[]> {
    const all = await this.engine.getAll<WorkPackageRecord>("workPackages");
    return byNewest(all.filter((p) => p.projectId === projectId));
  }

  async get(id: string): Promise<WorkPackageRecord | undefined> {
    return this.engine.get<WorkPackageRecord>("workPackages", id);
  }

  async create(projectId: string, name: string, discipline = "", notes = ""): Promise<WorkPackageRecord> {
    const record = makeWorkPackage(projectId, name.trim() || "Untitled work package", discipline.trim(), notes);
    await this.engine.put("workPackages", record);
    return record;
  }

  async rename(id: string, name: string): Promise<WorkPackageRecord | undefined> {
    const current = await this.get(id);
    if (!current) return undefined;
    const next: WorkPackageRecord = { ...current, name: name.trim() || current.name, updatedAt: now() };
    await this.engine.put("workPackages", next);
    return next;
  }

  async remove(id: string): Promise<void> {
    await this.engine.remove("workPackages", id);
  }
}

export class DatasetRepository {
  constructor(private readonly engine: StorageEngine) {}

  async list(projectId: string): Promise<DatasetRecord[]> {
    const all = await this.engine.getAll<DatasetRecord>("datasets");
    return byNewest(all.filter((d) => d.projectId === projectId));
  }

  async put(record: DatasetRecord): Promise<void> {
    await this.engine.put("datasets", { ...record, updatedAt: now() });
  }

  async remove(id: string): Promise<void> {
    await this.engine.remove("datasets", id);
  }
}

export class CalculationRunRepository {
  constructor(private readonly engine: StorageEngine) {}

  async list(projectId: string): Promise<CalculationRunRecord[]> {
    const all = await this.engine.getAll<CalculationRunRecord>("calculationRuns");
    return byNewest(all.filter((r) => r.projectId === projectId));
  }

  async put(record: CalculationRunRecord): Promise<void> {
    await this.engine.put("calculationRuns", { ...record, updatedAt: now() });
  }

  async remove(id: string): Promise<void> {
    await this.engine.remove("calculationRuns", id);
  }
}

/** The shape of a GeoCalc 1.x project stored in LocalStorage (`sc.projects`). */
export interface LegacyProject {
  name: string;
  saved: string;
  values: Record<string, Record<string, string | boolean>>;
  current?: string;
}

/**
 * Copy the flat 1.x project list into the workspace model.
 * Idempotent: a second call with the same data does not create duplicates.
 * The original LocalStorage key is left untouched so nothing is lost.
 */
export async function importLegacyProjects(
  engine: StorageEngine,
  legacy: LegacyProject[],
  appVersion: string,
): Promise<{ imported: number; skipped: number; workspaceId?: string }> {
  if (legacy.length === 0) return { imported: 0, skipped: 0 };
  const signature = JSON.stringify(legacy.map((p) => [p.name, p.saved]));
  const marker = await engine.get<{ id: string; value: string }>("meta", "legacyProjectsSignature");
  if (marker && marker.value === signature) return { imported: 0, skipped: legacy.length };

  const workspaces = new WorkspaceRepository(engine);
  const workspace = await workspaces.ensureDefault();
  const projects = new ProjectRepository(engine);
  const runs = new CalculationRunRepository(engine);

  let imported = 0;
  for (const item of legacy) {
    const project = await projects.create(workspace.id, item.name);
    for (const [calculatorId, inputs] of Object.entries(item.values ?? {})) {
      await runs.put({
        schemaVersion: SCHEMA_VERSION,
        kind: "calculationRun",
        id: newId(),
        projectId: project.id,
        calculatorId,
        calculatorVersion: 1,
        inputs,
        resultSummary: "Imported from a GeoCalc 1.x project. Recompute to produce a result.",
        warnings: ["This record was migrated from an older GeoCalc project."],
        appVersion,
        createdAt: item.saved || now(),
        updatedAt: now(),
      });
    }
    imported++;
  }

  await engine.put("meta", { id: "legacyProjectsSignature", value: signature });
  return { imported, skipped: 0, workspaceId: workspace.id };
}
