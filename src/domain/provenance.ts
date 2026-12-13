// Calculation provenance: everything needed to understand a saved run.
import type { Result } from "../calculators/types";
import { CalculationRunRecord, SCHEMA_VERSION, newId, now } from "./models";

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
