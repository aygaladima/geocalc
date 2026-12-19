// Versioned local data models for GeoCalc 2.0.
import type { Result } from "../calculators/types";
// Records are plain data: no functions, no React, no DOM. Every record carries
// its schema version so a migration can always tell what it is looking at.

export const SCHEMA_VERSION = 2 as const;
export type SchemaVersion = typeof SCHEMA_VERSION;

export type LengthUnit = "m" | "mm" | "cm" | "km" | "ft" | "us-ft";
export type AngleFormatSetting = "dms" | "deg" | "gon";

export interface BaseRecord {
  schemaVersion: SchemaVersion;
  /** Stable id, independent of the display name. */
  id: string;
  /** ISO 8601, always UTC (timezone safe). */
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceRecord extends BaseRecord {
  kind: "workspace";
  name: string;
  archived: boolean;
}

export interface ProjectSettings {
  lengthUnit: LengthUnit;
  angleFormat: AngleFormatSetting;
  decimals: number;
  /** Catalogue id of the project's default coordinate reference system, if any. */
  crs?: string;
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  lengthUnit: "m",
  angleFormat: "dms",
  decimals: 3,
};

export interface ProjectRecord extends BaseRecord {
  kind: "project";
  workspaceId: string;
  name: string;
  description: string;
  status: "active" | "archived";
  settings: ProjectSettings;
}

export interface WorkPackageRecord extends BaseRecord {
  kind: "workPackage";
  projectId: string;
  name: string;
  /** Professional discipline, e.g. "Levelling", "GNSS Control Survey". */
  discipline: string;
  notes: string;
}

export interface DatasetRecord extends BaseRecord {
  kind: "dataset";
  projectId: string;
  workPackageId?: string;
  name: string;
  /** Original file name, kept for provenance. */
  fileName?: string;
  /** SHA-256 of the original bytes, when the import path could compute it. */
  sha256?: string;
  /**
   * The original file's bytes, base64-encoded, so a backup package can carry
   * the observations exactly as the surveyor wrote them. `sha256` is their
   * checksum; a package is refused when the two disagree.
   */
  sourceBytes?: string;
  /** Media type of the original file, as the browser reported it. */
  mediaType?: string;
  header?: string[];
  /** Raw cells exactly as imported. Never overwritten by a derived result. */
  rows: string[][];
}

export interface CalculationRunRecord extends BaseRecord {
  kind: "calculationRun";
  projectId: string;
  workPackageId?: string;
  calculatorId: string;
  /** Catalogue version of the calculator when the run was made. */
  calculatorVersion: number;
  /** Input snapshot, keyed by field name. */
  inputs: Record<string, string | boolean>;
  /** Full result snapshot as plain data, so the run can be reviewed without recomputing. */
  result?: Result;
  /** Short human-readable result summary. */
  resultSummary: string;
  warnings: string[];
  /** Provenance fields from section 5.4, recorded where applicable. */
  method?: string;
  parameters?: Record<string, string | number | boolean>;
  units?: Record<string, string>;
  crs?: string;
  assumptions?: string[];
  overrides?: string[];
  sourceDatasetIds?: string[];
  sourceDatasetHashes?: Record<string, string>;
  evidence?: string;
  appVersion: string;
}

export type AnyRecord =
  | WorkspaceRecord
  | ProjectRecord
  | WorkPackageRecord
  | DatasetRecord
  | CalculationRunRecord;

/** Create a collision-resistant id without a dependency. */
export function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

export function now(): string {
  return new Date().toISOString();
}

export function makeWorkspace(name: string): WorkspaceRecord {
  const t = now();
  return { schemaVersion: SCHEMA_VERSION, kind: "workspace", id: newId(), name, archived: false, createdAt: t, updatedAt: t };
}

export function makeProject(workspaceId: string, name: string, description = ""): ProjectRecord {
  const t = now();
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: "project",
    id: newId(),
    workspaceId,
    name,
    description,
    status: "active",
    settings: { ...DEFAULT_PROJECT_SETTINGS },
    createdAt: t,
    updatedAt: t,
  };
}

export function makeWorkPackage(projectId: string, name: string, discipline: string, notes = ""): WorkPackageRecord {
  const t = now();
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: "workPackage",
    id: newId(),
    projectId,
    name,
    discipline,
    notes,
    createdAt: t,
    updatedAt: t,
  };
}
