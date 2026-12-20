// Project package: one JSON file holding every workspace, project, work
// package, dataset and calculation run, so a browser-only store can be backed
// up and moved to another device.
//
// Rules, from D-009 and the standing instructions:
//  - the file is validated before anything is written;
//  - nothing is executed: the file is data, and only data is read from it;
//  - an existing record is never overwritten: a record whose id is already
//    present and whose content differs is imported under a new id, and its
//    children are re-pointed to that new id;
//  - a record whose id and content are both already present is skipped.
import { SCHEMA_VERSION, type AnyRecord } from "../domain/models";
import { STORE_NAMES, type StorageEngine, type StoreName } from "./engine";
import { base64ToBytes } from "../lib/dataio/base64";
import { sha256Hex } from "../lib/dataio/sha256";

export const PACKAGE_FORMAT = "geocalc-package";
export const PACKAGE_VERSION = 1;
/** D-009: 100 MB uncompressed. */
export const MAX_PACKAGE_BYTES = 100 * 1024 * 1024;
/** D-009: 5,000 entries in one package. */
export const MAX_PACKAGE_ENTRIES = 5000;
const MAX_ID_LENGTH = 200;
const MAX_TEXT_LENGTH = 500;

export interface GeoCalcPackage {
  format: typeof PACKAGE_FORMAT;
  version: number;
  exportedAt: string;
  appVersion: string;
  workspaces: AnyRecord[];
  projects: AnyRecord[];
  workPackages: AnyRecord[];
  datasets: AnyRecord[];
  calculationRuns: AnyRecord[];
}

export type PackageParseResult = { ok: true; pkg: GeoCalcPackage } | { ok: false; error: string };

export interface ImportReport {
  ok: boolean;
  error?: string;
  /** Records written, by store. */
  imported: Record<string, number>;
  /** Records written under a new id because the id was already taken. */
  remapped: number;
  /** Records already present with the same id and content. */
  skippedIdentical: number;
  /**
   * Records matched to an unchanged copy left by an earlier import of the same
   * file, so they are not written a second time.
   */
  recognised: number;
}

const DATA_STORES = ["workspaces", "projects", "workPackages", "datasets", "calculationRuns"] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, what: string, max = MAX_TEXT_LENGTH): string {
  if (typeof value !== "string") throw new PackageError(`${what} must be text`);
  if (value.length > max) throw new PackageError(`${what} is longer than ${max} characters`);
  return value;
}

/** A long text field with no 500-character cap, used for a carried file. */
function longText(value: unknown, what: string): string {
  if (typeof value !== "string") throw new PackageError(`${what} is not text`);
  return value;
}

function optionalText(value: unknown, what: string): string | undefined {
  if (value === undefined) return undefined;
  return text(value, what);
}

function boolean(value: unknown, what: string): boolean {
  if (typeof value !== "boolean") throw new PackageError(`${what} must be true or false`);
  return value;
}

function id(value: unknown, what: string): string {
  const s = text(value, what, MAX_ID_LENGTH);
  if (!s.trim()) throw new PackageError(`${what} is empty`);
  return s;
}

function isoDate(value: unknown, what: string): string {
  const s = text(value, what, 40);
  if (Number.isNaN(Date.parse(s))) throw new PackageError(`${what} is not a date: "${s}"`);
  return s;
}

function positiveInteger(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) throw new PackageError(`${what} must be a positive whole number`);
  return value;
}

function schemaVersion(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) throw new PackageError(`${what} must be a whole number`);
  if (value < 1 || value > SCHEMA_VERSION) throw new PackageError(`${what} is ${value}, which this GeoCalc cannot read (it understands 1 to ${SCHEMA_VERSION})`);
  return value;
}

/** Thrown for any package that must be refused. The message is shown to the user. */
export class PackageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PackageError";
  }
}

function base(rec: Record<string, unknown>, kind: string, where: string) {
  if (rec.kind !== kind) throw new PackageError(`${where}: expected a ${kind}, found ${JSON.stringify(rec.kind)}`);
  const out: Record<string, unknown> = {
    schemaVersion: schemaVersion(rec.schemaVersion, `${where}: schema version`),
    kind,
    id: id(rec.id, `${where}: id`),
    createdAt: isoDate(rec.createdAt, `${where}: created date`),
    updatedAt: isoDate(rec.updatedAt, `${where}: updated date`),
  };
  return out;
}

function sanitiseWorkspace(rec: unknown, where: string) {
  if (!isPlainObject(rec)) throw new PackageError(`${where} is not an object`);
  return {
    ...base(rec, "workspace", where),
    name: text(rec.name, `${where}: name`),
    archived: boolean(rec.archived, `${where}: archived`),
  };
}

function sanitiseProject(rec: unknown, where: string) {
  if (!isPlainObject(rec)) throw new PackageError(`${where} is not an object`);
  const settings = rec.settings;
  if (!isPlainObject(settings)) throw new PackageError(`${where}: settings are missing`);
  const status = rec.status;
  if (status !== "active" && status !== "archived") throw new PackageError(`${where}: status must be active or archived`);
  const lengthUnit = settings.lengthUnit;
  if (lengthUnit !== "m" && lengthUnit !== "mm" && lengthUnit !== "cm" && lengthUnit !== "km" && lengthUnit !== "ft" && lengthUnit !== "us-ft")
    throw new PackageError(`${where}: length unit "${String(lengthUnit)}" is not known`);
  const angleFormat = settings.angleFormat;
  if (angleFormat !== "dms" && angleFormat !== "deg" && angleFormat !== "gon") throw new PackageError(`${where}: angle format "${String(angleFormat)}" is not known`);
  if (typeof settings.decimals !== "number" || !Number.isInteger(settings.decimals) || settings.decimals < 0 || settings.decimals > 12)
    throw new PackageError(`${where}: decimals must be a whole number from 0 to 12`);
  return {
    ...base(rec, "project", where),
    workspaceId: id(rec.workspaceId, `${where}: workspace id`),
    name: text(rec.name, `${where}: name`),
    description: text(rec.description ?? "", `${where}: description`),
    status,
    settings: {
      lengthUnit,
      angleFormat,
      decimals: settings.decimals,
      ...(settings.crs === undefined ? {} : { crs: text(settings.crs, `${where}: settings crs`) }),
    },
  };
}

function sanitiseWorkPackage(rec: unknown, where: string) {
  if (!isPlainObject(rec)) throw new PackageError(`${where} is not an object`);
  return {
    ...base(rec, "workPackage", where),
    projectId: id(rec.projectId, `${where}: project id`),
    name: text(rec.name, `${where}: name`),
    discipline: text(rec.discipline ?? "", `${where}: discipline`),
    notes: text(rec.notes ?? "", `${where}: notes`, 5000),
  };
}

function sanitiseDataset(rec: unknown, where: string) {
  if (!isPlainObject(rec)) throw new PackageError(`${where} is not an object`);
  if (!Array.isArray(rec.rows)) throw new PackageError(`${where}: rows are missing`);
  const rows = rec.rows.map((row, i) => {
    if (!Array.isArray(row)) throw new PackageError(`${where}: row ${i + 1} is not a list of cells`);
    return row.map((cell, j) => {
      if (typeof cell !== "string") throw new PackageError(`${where}: row ${i + 1}, cell ${j + 1} is not text`);
      if (cell.length > 10000) throw new PackageError(`${where}: row ${i + 1}, cell ${j + 1} is longer than 10,000 characters`);
      return cell;
    });
  });
  return {
    ...base(rec, "dataset", where),
    projectId: id(rec.projectId, `${where}: project id`),
    ...(rec.workPackageId === undefined ? {} : { workPackageId: id(rec.workPackageId, `${where}: work package id`) }),
    name: text(rec.name, `${where}: name`),
    ...(rec.fileName === undefined ? {} : { fileName: text(rec.fileName, `${where}: file name`) }),
    ...(rec.sha256 === undefined ? {} : { sha256: text(rec.sha256, `${where}: sha256`) }),
    ...(rec.mediaType === undefined ? {} : { mediaType: text(rec.mediaType, `${where}: media type`) }),
    ...(rec.sourceBytes === undefined ? {} : { sourceBytes: longText(rec.sourceBytes, `${where}: source bytes`) }),
    ...(Array.isArray(rec.header) ? { header: rec.header.map((h, i) => text(h, `${where}: header ${i + 1}`)) } : {}),
    rows,
  };
}

/**
 * A data set may carry the original observation file. When it does, the bytes
 * must still hash to the checksum stored beside them; otherwise the package is
 * damaged and must not be imported. Returns the problem in plain words, or null.
 */
export function datasetFileProblem(rec: unknown, where = "data set"): string | null {
  if (!isPlainObject(rec) || rec.sourceBytes === undefined) return null;
  if (typeof rec.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(rec.sha256)) {
    return `${where}: the original file is stored without a valid SHA-256 checksum, so it cannot be checked.`;
  }
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(rec.sourceBytes as string);
  } catch {
    return `${where}: the original file is not valid base64, so this package is damaged.`;
  }
  if (sha256Hex(bytes) !== rec.sha256) {
    return `${where}: the original file does not match its SHA-256 checksum, so this package is damaged and was refused.`;
  }
  return null;
}

function sanitiseRun(rec: unknown, where: string) {
  if (!isPlainObject(rec)) throw new PackageError(`${where} is not an object`);
  if (!isPlainObject(rec.inputs)) throw new PackageError(`${where}: inputs are missing`);
  const inputs: Record<string, string | boolean> = {};
  for (const [key, value] of Object.entries(rec.inputs)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") throw new PackageError(`${where}: input name "${key}" is not allowed`);
    if (typeof value !== "string" && typeof value !== "boolean") throw new PackageError(`${where}: input "${key}" is not text or true/false`);
    inputs[key] = value;
  }
  if (!Array.isArray(rec.warnings)) throw new PackageError(`${where}: warnings are missing`);
  const warnings = rec.warnings.map((w, i) => text(w, `${where}: warning ${i + 1}`));
  if (rec.result !== undefined && !isPlainObject(rec.result)) throw new PackageError(`${where}: result is not an object`);
  const optionalList = (value: unknown, what: string): string[] | undefined =>
    value === undefined ? undefined : (Array.isArray(value) ? value.map((v, i) => text(v, `${what} ${i + 1}`)) : (() => { throw new PackageError(`${what} is not a list`); })());
  const optionalMap = (value: unknown, what: string): Record<string, string> | undefined => {
    if (value === undefined) return undefined;
    if (!isPlainObject(value)) throw new PackageError(`${what} is not an object`);
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") throw new PackageError(`${what} has an entry name that is not allowed`);
      if (typeof v !== "string") throw new PackageError(`${what}: "${k}" is not text`);
      out[k] = v;
    }
    return out;
  };
  return {
    ...base(rec, "calculationRun", where),
    projectId: id(rec.projectId, `${where}: project id`),
    ...(rec.workPackageId === undefined ? {} : { workPackageId: id(rec.workPackageId, `${where}: work package id`) }),
    calculatorId: id(rec.calculatorId, `${where}: calculator id`),
    calculatorVersion: positiveInteger(rec.calculatorVersion, `${where}: calculator version`),
    inputs,
    ...(rec.result === undefined ? {} : { result: rec.result }),
    resultSummary: text(rec.resultSummary, `${where}: result summary`, 5000),
    warnings,
    ...(optionalText(rec.method, `${where}: method`) === undefined ? {} : { method: optionalText(rec.method, `${where}: method`) }),
    ...(rec.parameters === undefined ? {} : { parameters: rec.parameters }),
    ...(optionalMap(rec.units, `${where}: units`) === undefined ? {} : { units: optionalMap(rec.units, `${where}: units`) }),
    ...(optionalText(rec.crs, `${where}: crs`) === undefined ? {} : { crs: optionalText(rec.crs, `${where}: crs`) }),
    ...(optionalList(rec.assumptions, `${where}: assumptions`) === undefined ? {} : { assumptions: optionalList(rec.assumptions, `${where}: assumptions`)! }),
    ...(optionalList(rec.overrides, `${where}: overrides`) === undefined ? {} : { overrides: optionalList(rec.overrides, `${where}: overrides`)! }),
    ...(optionalList(rec.sourceDatasetIds, `${where}: source dataset ids`) === undefined
      ? {}
      : { sourceDatasetIds: optionalList(rec.sourceDatasetIds, `${where}: source dataset ids`)! }),
    ...(optionalMap(rec.sourceDatasetHashes, `${where}: source dataset hashes`) === undefined
      ? {}
      : { sourceDatasetHashes: optionalMap(rec.sourceDatasetHashes, `${where}: source dataset hashes`)! }),
    ...(rec.evidence === undefined ? {} : { evidence: text(rec.evidence, `${where}: evidence`, 5000) }),
    appVersion: text(rec.appVersion, `${where}: app version`),
  };
}

const SANITISERS = {
  workspaces: sanitiseWorkspace,
  projects: sanitiseProject,
  workPackages: sanitiseWorkPackage,
  datasets: sanitiseDataset,
  calculationRuns: sanitiseRun,
} as const;

/** Read every data store into a package. `meta` is internal and is not exported. */
export async function buildPackage(engine: StorageEngine, appVersion: string): Promise<GeoCalcPackage> {
  const pkg: GeoCalcPackage = {
    format: PACKAGE_FORMAT,
    version: PACKAGE_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion,
    workspaces: [],
    projects: [],
    workPackages: [],
    datasets: [],
    calculationRuns: [],
  };
  for (const store of DATA_STORES) {
    pkg[store] = await engine.getAll<AnyRecord>(store as StoreName);
  }
  return pkg;
}

/**
 * A package holding one project and everything under it: its workspace, its
 * work packages, its data sets and its runs. The workspace travels with the
 * project so the file can be imported on its own.
 */
export async function buildProjectPackage(engine: StorageEngine, projectId: string, appVersion: string): Promise<GeoCalcPackage | undefined> {
  const project = await engine.get<{ id: string; workspaceId: string }>("projects", projectId);
  if (!project) return undefined;
  const [workspaces, projects, workPackages, datasets, calculationRuns] = await Promise.all([
    engine.getAll<AnyRecord>("workspaces"),
    engine.getAll<AnyRecord>("projects"),
    engine.getAll<AnyRecord>("workPackages"),
    engine.getAll<AnyRecord>("datasets"),
    engine.getAll<AnyRecord>("calculationRuns"),
  ]);
  const packageIds = new Set(workPackages.filter((w) => (w as { projectId: string }).projectId === projectId).map((w) => w.id));
  return {
    format: PACKAGE_FORMAT,
    version: PACKAGE_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion,
    workspaces: workspaces.filter((w) => w.id === project.workspaceId),
    projects: projects.filter((p) => p.id === projectId),
    workPackages: workPackages.filter((w) => packageIds.has(w.id)),
    datasets: datasets.filter((d) => {
      const r = d as { projectId: string; workPackageId?: string };
      return r.projectId === projectId || (r.workPackageId !== undefined && packageIds.has(r.workPackageId));
    }),
    calculationRuns: calculationRuns.filter((r) => {
      const run = r as { projectId: string; workPackageId?: string };
      return run.projectId === projectId || (run.workPackageId !== undefined && packageIds.has(run.workPackageId));
    }),
  };
}

/**
 * A package holding one workspace and everything in it: its projects, their
 * work packages, and the data sets and runs that belong to those projects or
 * work packages. Records of other workspaces are left out.
 */
export async function buildWorkspacePackage(engine: StorageEngine, workspaceId: string, appVersion: string): Promise<GeoCalcPackage | undefined> {
  const workspace = await engine.get<{ id: string }>("workspaces", workspaceId);
  if (!workspace) return undefined;
  const [workspaces, projects, workPackages, datasets, calculationRuns] = await Promise.all([
    engine.getAll<AnyRecord>("workspaces"),
    engine.getAll<AnyRecord>("projects"),
    engine.getAll<AnyRecord>("workPackages"),
    engine.getAll<AnyRecord>("datasets"),
    engine.getAll<AnyRecord>("calculationRuns"),
  ]);
  const projectIds = new Set(projects.filter((p) => (p as { workspaceId: string }).workspaceId === workspaceId).map((p) => p.id));
  const packageIds = new Set(workPackages.filter((w) => projectIds.has((w as { projectId: string }).projectId)).map((w) => w.id));
  return {
    format: PACKAGE_FORMAT,
    version: PACKAGE_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion,
    workspaces: workspaces.filter((w) => w.id === workspaceId),
    projects: projects.filter((p) => projectIds.has(p.id)),
    workPackages: workPackages.filter((w) => packageIds.has(w.id)),
    datasets: datasets.filter((d) => {
      const r = d as { projectId: string; workPackageId?: string };
      return projectIds.has(r.projectId) || (r.workPackageId !== undefined && packageIds.has(r.workPackageId));
    }),
    calculationRuns: calculationRuns.filter((r) => {
      const run = r as { projectId: string; workPackageId?: string };
      return projectIds.has(run.projectId) || (run.workPackageId !== undefined && packageIds.has(run.workPackageId));
    }),
  };
}

export function serialisePackage(pkg: GeoCalcPackage): string {
  return JSON.stringify(pkg, null, 2);
}

/** Validate and clean a package read from a file. Nothing is written here. */
export function parsePackageText(text: string): PackageParseResult {
  if (packageBytes(text) > MAX_PACKAGE_BYTES) return { ok: false, error: `This package is larger than ${MAX_PACKAGE_BYTES / 1024 / 1024} MB, so it is refused.` };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file is not valid JSON, so it cannot be a GeoCalc package." };
  }
  return parsePackage(parsed);
}

export function parsePackage(value: unknown): PackageParseResult {
  try {
    return { ok: true, pkg: readPackage(value) };
  } catch (e) {
    if (e instanceof PackageError) return { ok: false, error: e.message };
    throw e;
  }
}

function readPackage(value: unknown): GeoCalcPackage {
  if (!isPlainObject(value)) throw new PackageError("This file is not a GeoCalc package: the top level is not an object.");
  if (value.format !== PACKAGE_FORMAT) throw new PackageError(`This file is not a GeoCalc package: its format is "${String(value.format)}".`);
  if (typeof value.version !== "number" || !Number.isInteger(value.version)) throw new PackageError("This package has no format version, so it cannot be read safely.");
  if (value.version > PACKAGE_VERSION)
    throw new PackageError(`This package was written by a newer GeoCalc (format version ${value.version}). Update GeoCalc to import it.`);
  if (value.version < 1) throw new PackageError(`This package has an invalid format version (${String(value.version)}).`);

  const out: GeoCalcPackage = {
    format: PACKAGE_FORMAT,
    version: value.version,
    exportedAt: isoDate(value.exportedAt, "exported date"),
    appVersion: text(value.appVersion ?? "unknown", "app version"),
    workspaces: [],
    projects: [],
    workPackages: [],
    datasets: [],
    calculationRuns: [],
  };

  let total = 0;
  for (const store of DATA_STORES) {
    const list = value[store];
    if (list === undefined) continue;
    if (!Array.isArray(list)) throw new PackageError(`The ${store} section is not a list.`);
    total += list.length;
    if (total > MAX_PACKAGE_ENTRIES) throw new PackageError(`This package holds more than ${MAX_PACKAGE_ENTRIES} entries, so it is refused.`);
    const seen = new Set<string>();
    out[store] = list.map((rec, i) => {
      const where = `${store}[${i}]`;
      const clean = SANITISERS[store](rec, where);
      const record = clean as unknown as AnyRecord;
      if (seen.has(record.id)) throw new PackageError(`${where}: the id "${record.id}" appears more than once in this package.`);
      if (store === "datasets") {
        const problem = datasetFileProblem(record, where);
        if (problem) throw new PackageError(problem);
      }
      seen.add(record.id);
      return record;
    });
  }
  checkReferences(out);
  return out;
}

/** Every child must point at a parent that is either in the package or already stored. */
function checkReferences(pkg: GeoCalcPackage): void {
  const workspaces = new Set(pkg.workspaces.map((w) => w.id));
  const projects = new Set(pkg.projects.map((p) => p.id));
  const packages = new Set(pkg.workPackages.map((p) => p.id));
  pkg.projects.forEach((p, i) => {
    if (!workspaces.has((p as { workspaceId: string }).workspaceId))
      throw new PackageError(`projects[${i}] ("${(p as { name: string }).name}") belongs to a project that is not in this package.`);
  });
  pkg.workPackages.forEach((p, i) => {
    if (!projects.has((p as { projectId: string }).projectId))
      throw new PackageError(`workPackages[${i}] ("${(p as { name: string }).name}") belongs to a contract that is not in this package.`);
  });
  pkg.datasets.forEach((d, i) => {
    if (!projects.has((d as { projectId: string }).projectId))
      throw new PackageError(`datasets[${i}] ("${(d as { name: string }).name}") belongs to a contract that is not in this package.`);
    const wp = (d as { workPackageId?: string }).workPackageId;
    if (wp !== undefined && !packages.has(wp))
      throw new PackageError(`datasets[${i}] ("${(d as { name: string }).name}") is linked to a record inside its contract that is not in this package. Export the whole contract again.`);
  });
  pkg.calculationRuns.forEach((r, i) => {
    if (!projects.has((r as { projectId: string }).projectId))
      throw new PackageError(`calculationRuns[${i}] belongs to a contract that is not in this package.`);
    const wp = (r as { workPackageId?: string }).workPackageId;
    if (wp !== undefined && !packages.has(wp))
      throw new PackageError(`calculationRuns[${i}] is linked to a record inside its contract that is not in this package. Export the whole contract again.`);
  });
}

function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, v) => (isPlainObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
}

function sameRecord(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}

/**
 * Write a validated package.
 *
 * Everything is planned first and written in one transaction, so a failure
 * leaves the database exactly as it was. A record is only treated as "already
 * here" when both its own content and every record it points at are unchanged:
 * if a parent was copied, the child is copied too, with its own new id, so a
 * copied project always arrives with the whole of its subtree.
 */
export async function importPackage(engine: StorageEngine, pkg: GeoCalcPackage): Promise<ImportReport> {
  // A carried observation file must match its checksum before anything is
  // planned, so a damaged package writes nothing at all.
  pkg.datasets.forEach((record, i) => {
    const problem = datasetFileProblem(record, `datasets[${i}]`);
    if (problem) throw new PackageError(problem);
  });
  const imported: Record<string, number> = {};
  let remapped = 0;
  let skippedIdentical = 0;
  let recognised = 0;
  // Content of every record already in a store, with the id blanked, so an
  // unchanged copy from an earlier import can be recognised without writing it
  // again. Built once per store.
  const copies: Record<string, Map<string, string>> = {};
  const signature = (record: unknown) =>
    stableStringify({ ...((record as Record<string, unknown>) ?? {}), id: "" });
  const copyIndex = async (store: StoreName): Promise<Map<string, string>> => {
    const cached = copies[store];
    if (cached) return cached;
    const index = new Map<string, string>();
    for (const row of await engine.getAll<AnyRecord>(store)) index.set(signature(row), row.id);
    copies[store] = index;
    return index;
  };
  // old id -> new id, per store, for records that had to be renamed.
  const remap: Record<string, Map<string, string>> = {};
  // ids already claimed by this import, so two copies cannot collide.
  const planned: Record<string, Set<string>> = {};
  const writes: Partial<Record<StoreName, AnyRecord[]>> = {};
  const mapped = (store: string, id: string) => remap[store]?.get(id) ?? id;

  const freshId = async (store: StoreName, base: string): Promise<string> => {
    const used = (planned[store] ??= new Set<string>());
    let candidate = `imported-${base}`.slice(0, MAX_ID_LENGTH);
    for (let n = 1; used.has(candidate) || (await engine.get(store, candidate)); n++) {
      candidate = `imported-${n}-${base}`.slice(0, MAX_ID_LENGTH);
    }
    used.add(candidate);
    return candidate;
  };

  for (const store of DATA_STORES) {
    for (const record of pkg[store]) {
      const r = record as unknown as Record<string, unknown>;
      const next: Record<string, unknown> = { ...r };
      // Re-point every reference through the copies made so far.
      if (store === "projects") next.workspaceId = mapped("workspaces", r.workspaceId as string);
      if (store === "workPackages") next.projectId = mapped("projects", r.projectId as string);
      if (store === "datasets") {
        next.projectId = mapped("projects", r.projectId as string);
        if (r.workPackageId !== undefined) next.workPackageId = mapped("workPackages", r.workPackageId as string);
      }
      if (store === "calculationRuns") {
        next.projectId = mapped("projects", r.projectId as string);
        if (r.workPackageId !== undefined) next.workPackageId = mapped("workPackages", r.workPackageId as string);
        if (Array.isArray(r.sourceDatasetIds)) next.sourceDatasetIds = r.sourceDatasetIds.map((d) => mapped("datasets", String(d)));
        if (isPlainObject(r.sourceDatasetHashes)) {
          const hashes: Record<string, string> = {};
          for (const [key, value] of Object.entries(r.sourceDatasetHashes)) hashes[mapped("datasets", key)] = value as string;
          next.sourceDatasetHashes = hashes;
        }
      }

      // A record whose references moved belongs to a new subtree, even when
      // its own fields are unchanged.
      const rePointed = !sameRecord(record, next);
      const existing = await engine.get(store as StoreName, record.id);
      if (existing && !rePointed && sameRecord(existing, record)) {
        skippedIdentical++;
        continue;
      }
      if (existing) {
        // The same file may have been imported before: an unchanged copy of
        // this record already in the store is that copy, so use it.
        const copyId = (await copyIndex(store as StoreName)).get(signature(next));
        if (copyId && copyId !== record.id) {
          (remap[store] ??= new Map<string, string>()).set(record.id, copyId);
          recognised++;
          continue;
        }
        next.id = await freshId(store as StoreName, record.id);
        (remap[store] ??= new Map<string, string>()).set(record.id, next.id as string);
        remapped++;
      } else if (planned[store]?.has(record.id)) {
        // Another record in this import already claimed a copy with this id.
        next.id = await freshId(store as StoreName, record.id);
        (remap[store] ??= new Map<string, string>()).set(record.id, next.id as string);
        remapped++;
      }
      (writes[store] ??= []).push(next as unknown as AnyRecord);
      imported[store] = (imported[store] ?? 0) + 1;
    }
  }

  await engine.putAll(writes);
  return { ok: true, imported, remapped, skippedIdentical, recognised };
}

/** Size of a package in bytes, for the 100 MB limit. */
export function packageBytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

export { DATA_STORES, STORE_NAMES };
