// Tree helpers for the simplified Projects / Contracts interface.
//
// Nothing here changes the stored shape of a record, the package format or a
// calculation. It only adds the operations the new interface needs: a default
// hidden work package for newly saved calculations, and deep copy / delete of a
// stored project (a Project) or stored workspace (a Contract).
import {
  type AnyRecord,
  type CalculationRunRecord,
  type DatasetRecord,
  type ProjectRecord,
  SCHEMA_VERSION,
  type WorkPackageRecord,
  type WorkspaceRecord,
  newId,
  now,
} from "../domain/models";
import type { StorageEngine, StoreName } from "./engine";

/** Marker on the automatically created, hidden work package. */
export const DEFAULT_WORK_PACKAGE_NAME = "Default";
export const DEFAULT_WORK_PACKAGE_DISCIPLINE = "General";
export const DEFAULT_WORK_PACKAGE_NOTES = "Created automatically for saved calculations.";

export function isDefaultWorkPackage(record: Pick<WorkPackageRecord, "notes">): boolean {
  return record.notes === DEFAULT_WORK_PACKAGE_NOTES;
}

/**
 * The hidden work package new calculations in this contract are saved under.
 * Existing packages are left alone; one is created once and reused.
 */
export async function ensureDefaultWorkPackage(
  engine: StorageEngine,
  contractId: string,
): Promise<WorkPackageRecord> {
  const all = await engine.getAll<WorkPackageRecord>("workPackages");
  const existing = all.find((w) => w.projectId === contractId && isDefaultWorkPackage(w));
  if (existing) return existing;
  const t = now();
  const record: WorkPackageRecord = {
    schemaVersion: SCHEMA_VERSION,
    kind: "workPackage",
    id: newId(),
    projectId: contractId,
    name: DEFAULT_WORK_PACKAGE_NAME,
    discipline: DEFAULT_WORK_PACKAGE_DISCIPLINE,
    notes: DEFAULT_WORK_PACKAGE_NOTES,
    createdAt: t,
    updatedAt: t,
  };
  await engine.put("workPackages", record);
  return record;
}

const copyName = (name: string, taken: Iterable<string>): string => {
  const used = new Set(taken);
  let candidate = `${name} (copy)`;
  let n = 2;
  while (used.has(candidate)) candidate = `${name} (copy ${n++})`;
  return candidate;
};

const mapRun = (
  run: CalculationRunRecord,
  contractId: string,
  contractMap: Map<string, string>,
  packageMap: Map<string, string>,
  datasetMap: Map<string, string>,
  t: string,
): CalculationRunRecord => {
  const sourceDatasetIds = run.sourceDatasetIds?.map((id) => datasetMap.get(id) ?? id);
  let sourceDatasetHashes = run.sourceDatasetHashes;
  if (sourceDatasetHashes) {
    const next: Record<string, string> = {};
    for (const [id, hash] of Object.entries(sourceDatasetHashes)) next[datasetMap.get(id) ?? id] = hash;
    sourceDatasetHashes = next;
  }
  return {
    ...run,
    id: newId(),
    projectId: contractMap.get(run.projectId) ?? contractId,
    ...(run.workPackageId !== undefined
      ? { workPackageId: packageMap.get(run.workPackageId) ?? run.workPackageId }
      : {}),
    ...(sourceDatasetIds !== undefined ? { sourceDatasetIds } : {}),
    ...(sourceDatasetHashes !== undefined ? { sourceDatasetHashes } : {}),
    createdAt: t,
    updatedAt: t,
  };
};

const mapDataset = (
  dataset: DatasetRecord,
  contractId: string,
  contractMap: Map<string, string>,
  packageMap: Map<string, string>,
  t: string,
  newDatasetId: string,
): DatasetRecord => ({
  ...dataset,
  id: newDatasetId,
  projectId: contractMap.get(dataset.projectId) ?? contractId,
  ...(dataset.workPackageId !== undefined
    ? { workPackageId: packageMap.get(dataset.workPackageId) ?? dataset.workPackageId }
    : {}),
  createdAt: t,
  updatedAt: t,
});

/** Copy one stored project record (a Contract) and everything under it. */
export async function duplicateContract(
  engine: StorageEngine,
  contractId: string,
): Promise<ProjectRecord | undefined> {
  const contract = await engine.get<ProjectRecord>("projects", contractId);
  if (!contract) return undefined;
  const [siblings, workPackages, datasets, runs] = await Promise.all([
    engine.getAll<ProjectRecord>("projects"),
    engine.getAll<WorkPackageRecord>("workPackages"),
    engine.getAll<DatasetRecord>("datasets"),
    engine.getAll<CalculationRunRecord>("calculationRuns"),
  ]);
  const t = now();
  const copy: ProjectRecord = {
    ...contract,
    id: newId(),
    name: copyName(
      contract.name,
      siblings.filter((p) => p.workspaceId === contract.workspaceId).map((p) => p.name),
    ),
    createdAt: t,
    updatedAt: t,
  };
  const contractMap = new Map([[contract.id, copy.id]]);
  const packageMap = new Map<string, string>();
  const owners = workPackages.filter((w) => w.projectId === contract.id);
  for (const wp of owners) packageMap.set(wp.id, newId());
  const copiedPackages: WorkPackageRecord[] = owners.map((wp) => ({
    ...wp,
    id: packageMap.get(wp.id)!,
    projectId: copy.id,
    createdAt: t,
    updatedAt: t,
  }));
  const datasetMap = new Map<string, string>();
  const ownedDatasets = datasets.filter(
    (d) => d.projectId === contract.id || (d.workPackageId !== undefined && packageMap.has(d.workPackageId)),
  );
  for (const d of ownedDatasets) datasetMap.set(d.id, newId());
  const copiedDatasets = ownedDatasets.map((d) => mapDataset(d, contract.id, contractMap, packageMap, t, datasetMap.get(d.id)!));
  const ownedRuns = runs.filter(
    (r) => r.projectId === contract.id || (r.workPackageId !== undefined && packageMap.has(r.workPackageId)),
  );
  const copiedRuns = ownedRuns.map((r) => mapRun(r, contract.id, contractMap, packageMap, datasetMap, t));
  await engine.putAll<AnyRecord>({
    projects: [copy],
    workPackages: copiedPackages,
    datasets: copiedDatasets,
    calculationRuns: copiedRuns,
  });
  return copy;
}

/** Copy one stored workspace record (a Project), its contracts and all their records. */
export async function duplicateProject(
  engine: StorageEngine,
  workspaceId: string,
): Promise<WorkspaceRecord | undefined> {
  const workspace = await engine.get<WorkspaceRecord>("workspaces", workspaceId);
  if (!workspace) return undefined;
  const [workspaces, projects, workPackages, datasets, runs] = await Promise.all([
    engine.getAll<WorkspaceRecord>("workspaces"),
    engine.getAll<ProjectRecord>("projects"),
    engine.getAll<WorkPackageRecord>("workPackages"),
    engine.getAll<DatasetRecord>("datasets"),
    engine.getAll<CalculationRunRecord>("calculationRuns"),
  ]);
  const t = now();
  const copy: WorkspaceRecord = {
    ...workspace,
    id: newId(),
    name: copyName(workspace.name, workspaces.map((w) => w.name)),
    createdAt: t,
    updatedAt: t,
  };
  const contracts = projects.filter((p) => p.workspaceId === workspaceId);
  const contractMap = new Map<string, string>();
  for (const p of contracts) contractMap.set(p.id, newId());
  const copiedContracts: ProjectRecord[] = contracts.map((p) => ({
    ...p,
    id: contractMap.get(p.id)!,
    workspaceId: copy.id,
    name: copyName(p.name, contracts.filter((x) => x.workspaceId === p.workspaceId && x.id !== p.id).map((x) => x.name)),
    createdAt: t,
    updatedAt: t,
  }));
  const packageMap = new Map<string, string>();
  const ownedPackages = workPackages.filter((w) => contractMap.has(w.projectId));
  for (const w of ownedPackages) packageMap.set(w.id, newId());
  const copiedPackages: WorkPackageRecord[] = ownedPackages.map((w) => ({
    ...w,
    id: packageMap.get(w.id)!,
    projectId: contractMap.get(w.projectId)!,
    createdAt: t,
    updatedAt: t,
  }));
  const datasetMap = new Map<string, string>();
  const ownedDatasets = datasets.filter(
    (d) => contractMap.has(d.projectId) || (d.workPackageId !== undefined && packageMap.has(d.workPackageId)),
  );
  for (const d of ownedDatasets) datasetMap.set(d.id, newId());
  const copiedDatasets = ownedDatasets.map((d) =>
    mapDataset(d, contractMap.get(d.projectId)!, contractMap, packageMap, t, datasetMap.get(d.id)!),
  );
  const ownedRuns = runs.filter(
    (r) => contractMap.has(r.projectId) || (r.workPackageId !== undefined && packageMap.has(r.workPackageId)),
  );
  const copiedRuns = ownedRuns.map((r) => mapRun(r, contractMap.get(r.projectId)!, contractMap, packageMap, datasetMap, t));

  await engine.putAll<AnyRecord>({
    workspaces: [copy],
    projects: copiedContracts,
    workPackages: copiedPackages,
    datasets: copiedDatasets,
    calculationRuns: copiedRuns,
  });
  return copy;
}

/** Remove a contract and everything stored under it. */
export async function deleteContract(engine: StorageEngine, contractId: string): Promise<void> {
  const [workPackages, datasets, runs] = await Promise.all([
    engine.getAll<WorkPackageRecord>("workPackages"),
    engine.getAll<DatasetRecord>("datasets"),
    engine.getAll<CalculationRunRecord>("calculationRuns"),
  ]);
  const packageIds = new Set(workPackages.filter((w) => w.projectId === contractId).map((w) => w.id));
  for (const d of datasets) {
    if (d.projectId === contractId || (d.workPackageId !== undefined && packageIds.has(d.workPackageId))) {
      await engine.remove("datasets", d.id);
    }
  }
  for (const r of runs) {
    if (r.projectId === contractId || (r.workPackageId !== undefined && packageIds.has(r.workPackageId))) {
      await engine.remove("calculationRuns", r.id);
    }
  }
  for (const id of packageIds) await engine.remove("workPackages", id);
  await engine.remove("projects", contractId);
}

/** Remove a project and every contract and record stored inside it. */
export async function deleteProject(engine: StorageEngine, workspaceId: string): Promise<string[]> {
  const projects = await engine.getAll<ProjectRecord>("projects");
  const contractIds = projects.filter((p) => p.workspaceId === workspaceId).map((p) => p.id);
  for (const id of contractIds) await deleteContract(engine, id);
  await engine.remove("workspaces", workspaceId);
  return contractIds;
}

/** Every record in the data stores, one per store name, for tests and checks. */
export async function allData(engine: StorageEngine): Promise<Record<StoreName, AnyRecord[]>> {
  const out = {} as Record<StoreName, AnyRecord[]>;
  for (const store of ["workspaces", "projects", "workPackages", "datasets", "calculationRuns", "meta"] as const) {
    out[store] = await engine.getAll<AnyRecord>(store);
  }
  return out;
}
