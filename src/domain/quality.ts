// Deterministic data-quality rules for an imported data set. Every rule is a
// pure function of the data set, so the same file always produces the same
// findings, and each finding says how serious it is and what to do about it.
import type { ImportedDataset } from "../lib/dataio/types";
import { roleInfo } from "../lib/dataio/roles";

export type Severity = "info" | "warning" | "error";

export interface QualityFinding {
  /** Stable name, so a finding can be referred to in a report. */
  id: string;
  severity: Severity;
  message: string;
  /** What the user can do about it, in plain words. */
  remedy: string;
}

/** Share of empty cells in a numeric column above which the column is flagged. */
export const MISSING_VALUE_LIMIT = 0.1;

/**
 * Check an imported data set. Nothing here recomputes a survey result: the
 * rules only describe the data that was read, so they cannot contradict the
 * calculator or the saved run.
 */
export function checkImportedDataset(ds: ImportedDataset): QualityFinding[] {
  const findings: QualityFinding[] = [];
  const assignments = ds.layout.assignments;
  const rows = ds.rows;

  if (rows.length < 2) {
    findings.push({
      id: "too-few-rows",
      severity: "info",
      message: `The file has ${rows.length} row${rows.length === 1 ? "" : "s"}.`,
      remedy: "A computation normally needs at least two rows: a start and an end, or two points.",
    });
  }

  // A repeated identifier makes it impossible to tell rows apart in a result.
  const idIndex = assignments.findIndex((a) => roleInfo(a.role).kind === "id" && a.column >= 0);
  if (idIndex >= 0) {
    const seen = new Map<string, number>();
    for (const row of rows) {
      const name = (row.original[idIndex] ?? "").trim();
      if (!name) continue;
      seen.set(name, (seen.get(name) ?? 0) + 1);
    }
    const repeats = Array.from(seen.entries()).filter(([, n]) => n > 1);
    if (repeats.length > 0) {
      findings.push({
        id: "repeated-identifier",
        severity: "warning",
        message: `The name${repeats.length === 1 ? "" : "s"} ${repeats.map(([name]) => `“${name}”`).join(", ")} appear${repeats.length === 1 ? "s" : ""} more than once in “${assignments[idIndex].role}”.`,
        remedy: "Give every row a unique name, or remove the repeated row if it was pasted twice.",
      });
    }
  }

  // Empty cells in a column the calculator will read as a number.
  assignments.forEach((assignment, index) => {
    if (assignment.column < 0) return;
    const info = roleInfo(assignment.role);
    if (!info.numeric) return;
    const missing = rows.filter((row) => (row.cells[index] ?? "").trim() === "").length;
    if (rows.length === 0 || missing === 0) return;
    const share = missing / rows.length;
    if (share >= 0.5) {
      findings.push({
        id: `mostly-missing-${assignment.role}`,
        severity: "error",
        message: `${missing} of ${rows.length} values in “${assignment.role}” are empty.`,
        remedy: `Fill in the column, or map it to a different column in step 3. A calculator cannot use a column that is mostly empty.`,
      });
    } else if (share > MISSING_VALUE_LIMIT) {
      findings.push({
        id: `some-missing-${assignment.role}`,
        severity: "warning",
        message: `${missing} of ${rows.length} values in “${assignment.role}” are empty.`,
        remedy: `Check whether the empty cells are real gaps. A blank is read as zero by some calculations and as a missing value by others.`,
      });
    }
  });

  // Coordinates with no coordinate system cannot be transformed or compared
  // with anything else.
  const hasCoordinates = assignments.some((a) => {
    const kind = roleInfo(a.role).kind;
    return a.column >= 0 && (kind === "easting" || kind === "northing" || kind === "latitude" || kind === "longitude");
  });
  if (hasCoordinates && ds.layout.crs === "none") {
    findings.push({
      id: "coordinates-without-crs",
      severity: "warning",
      message: "The file has coordinates but no coordinate system was chosen.",
      remedy: "Choose the coordinate system in step 3, or confirm that the values are on a local site grid.",
    });
  }

  return findings;
}
