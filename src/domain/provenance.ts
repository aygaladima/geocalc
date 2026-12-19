// Calculation provenance: everything needed to understand a saved run.
import type { Result } from "../calculators/types";
import { CalculationRunRecord, DatasetRecord, SCHEMA_VERSION, newId, now } from "./models";
import { bytesToBase64 } from "../lib/dataio/base64";

/** Warnings and failed checks extracted from a result, in display order. */
export function resultWarnings(r: Result): string[] {
  const out: string[] = [];
  for (const block of r.blocks) {
    if (block.kind === "checks") {
      for (const item of block.items) {
        if (!item.pass) out.push(`${item.label}: ${item.detail ?? "fails"}`);
      }
    } else if (block.kind === "note") {
      out.push(block.text);
    }
  }
  return out;
}

/** A short human-readable summary; the full result stays recomputable. */
export function summarizeResult(r: Result, max = 200): string {
  const parts: string[] = [];
  for (const block of r.blocks) {
    if (block.kind === "kv" && block.rows.length > 0) {
      parts.push(block.rows.slice(0, 3).map(([k, v]) => `${k} ${v}`).join("; "));
    } else if (block.kind === "table" && block.rows.length > 0) {
      parts.push(`${block.rows.length} rows`);
    } else if (block.kind === "checks") {
      const passed = block.items.filter((i) => i.pass).length;
      parts.push(`${passed}/${block.items.length} checks pass`);
    }
  }
  const text = parts.join(" · ");
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

export interface CalculationRunInput {
  projectId: string;
  workPackageId?: string;
  calculatorId: string;
  calculatorVersion: number;
  inputs: Record<string, string | boolean>;
  result: Result;
  appVersion: string;
  method?: string;
  evidence?: string;
  units?: Record<string, string>;
  crs?: string;
  assumptions?: string[];
  overrides?: string[];
  sourceDatasetIds?: string[];
  sourceDatasetHashes?: Record<string, string>;
}

/** Build the record stored for one calculation run. Never throws. */
export function buildCalculationRun(input: CalculationRunInput): CalculationRunRecord {
  const t = now();
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: "calculationRun",
    id: newId(),
    projectId: input.projectId,
    workPackageId: input.workPackageId,
    calculatorId: input.calculatorId,
    calculatorVersion: input.calculatorVersion,
    inputs: { ...input.inputs },
    result: input.result,
    resultSummary: summarizeResult(input.result),
    warnings: resultWarnings(input.result),
    method: input.method,
    evidence: input.evidence,
    units: input.units,
    crs: input.crs,
    assumptions: input.assumptions,
    overrides: input.overrides,
    sourceDatasetIds: input.sourceDatasetIds,
    sourceDatasetHashes: input.sourceDatasetHashes,
    appVersion: input.appVersion,
    createdAt: t,
    updatedAt: t,
  };
}

export interface DatasetRecordInput {
  projectId: string;
  workPackageId?: string;
  /** The file the observations came from, as the import wizard read it. */
  fileName: string;
  sha256: string;
  /** The exact original cell text, one row per observation line. */
  rows: string[][];
  /** The original file's bytes, so a package can carry them. */
  sourceBytes?: Uint8Array;
  /** Media type of the original file, as the browser reported it. */
  mediaType?: string;
  header?: string[];
  appVersion: string;
}

/**
 * Build the record stored for one imported data set. The cells are the
 * original text, not the values converted for the calculator, so the raw
 * observations stay exactly as the surveyor wrote them.
 */
export function buildDatasetRecord(input: DatasetRecordInput): DatasetRecord {
  const t = now();
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: "dataset",
    id: newId(),
    projectId: input.projectId,
    workPackageId: input.workPackageId,
    name: input.fileName.replace(/\.[^.]+$/, "") || input.fileName || "Imported data",
    fileName: input.fileName,
    sha256: input.sha256,
    ...(input.sourceBytes ? { sourceBytes: bytesToBase64(input.sourceBytes) } : {}),
    ...(input.mediaType ? { mediaType: input.mediaType } : {}),
    header: input.header,
    rows: input.rows.map((row) => [...row]),
    createdAt: t,
    updatedAt: t,
  };
}
