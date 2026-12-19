// Pure logic for the import wizard: step rules, preview and message text.
// No DOM and no React, so every rule can be tested in Node.
import { CRS } from "../lib/crs";
import { roleInfo } from "../lib/dataio/roles";
import type {
  AngleUnit,
  ChangeRecord,
  ColumnAssignment,
  Confidence,
  FormatGuess,
  ImportedDataset,
  LengthUnit,
  ParseProblem,
  RawTable,
  RoleKind,
  Separator,
  TextEncoding,
} from "../lib/dataio/types";

export type WizardStep = 1 | 2 | 3 | 4;

/** The file an imported data set came from, as the browser read it. */
export interface ImportedFile {
  /** Media type reported by the browser, e.g. "text/csv"; may be empty. */
  mediaType: string;
  bytes: Uint8Array;
}

export interface Ticks {
  columns: boolean;
  units: boolean;
  crs: boolean;
}

export interface StepRule {
  blocked: boolean;
  reason: string;
}

export interface PreviewRow {
  line: number;
  cells: string[];
  changed: boolean[];
}

export interface ChangeGroup {
  kind: ChangeRecord["kind"];
  label: string;
  count: number;
  examples: string[];
}

export interface CrsOption {
  key: string;
  label: string;
  epsg?: string;
  unverified: boolean;
  area: string;
}

const OK: StepRule = { blocked: false, reason: "" };

export const STEP_NAMES: Record<WizardStep, string> = { 1: "File", 2: "Format", 3: "Columns", 4: "Confirm" };

export function stepTitle(step: WizardStep): string {
  return `Step ${step} of 4: ${STEP_NAMES[step]}`;
}

export function emptyTicks(): Ticks {
  return { columns: false, units: false, crs: false };
}

/** Whether Next may be used on a step, and why not. */
export function nextRule(
  step: WizardStep,
  hasFile: boolean,
  damage: RawTable["damage"],
  dataRows: number,
  roles: string[],
  assignments: ColumnAssignment[],
): StepRule {
  if (step === 1) {
    return hasFile ? OK : { blocked: true, reason: "Choose a file first." };
  }
  if (step === 2) {
    if (damage) {
      return { blocked: true, reason: "The file has a quote that is never closed, so it cannot be read safely. Fix the file and choose it again." };
    }
    if (dataRows === 0) return { blocked: true, reason: "There are no data rows to import." };
    return OK;
  }
  if (step === 3) {
    if (roles.length > 0 && assignments.every((assignment) => assignment.column < 0)) {
      return { blocked: true, reason: "Choose at least one file column." };
    }
    return OK;
  }
  return { blocked: true, reason: "This is the last step." };
}

/**
 * The one reason the rows cannot be used yet. The import is a single panel, so
 * there is no step to be blocked on: this is what the button says instead.
 */
export function importBlockReason(
  hasFile: boolean,
  damage: RawTable["damage"],
  dataRows: number,
  roles: string[],
  assignments: ColumnAssignment[],
): string | null {
  if (!hasFile) return "Choose a file first.";
  if (damage) return "The file has a quote that is never closed, so it cannot be read safely. Fix the file and choose it again.";
  if (dataRows === 0) return "There are no data rows to import.";
  if (roles.length > 0 && assignments.every((assignment) => assignment.column < 0)) return "Choose at least one file column.";
  return null;
}

/** Which confirmations apply to this layout. */
export function applicableTicks(assignments: ColumnAssignment[]): Ticks {
  const kinds = assignments.filter((assignment) => assignment.column >= 0).map((assignment) => roleInfo(assignment.role).kind);
  const units = kinds.some(
    (kind) => kind === "easting" || kind === "northing" || kind === "elevation" || kind === "length" || kind === "angle" || kind === "latitude" || kind === "longitude",
  );
  const crs =
    (kinds.includes("easting") && kinds.includes("northing")) ||
    (kinds.includes("latitude") && kinds.includes("longitude"));
  return { columns: assignments.length > 0, units, crs };
}

export function allTicksDone(ticks: Ticks, applicable: Ticks): boolean {
  return (!applicable.columns || ticks.columns) && (!applicable.units || ticks.units) && (!applicable.crs || ticks.crs);
}

/** The first rows as GeoCalc will receive them, with changed cells marked. */
export function livePreview(ds: ImportedDataset, limit = 8): PreviewRow[] {
  return ds.rows.slice(0, limit).map((row) => ({
    line: row.line,
    cells: row.cells,
    changed: row.cells.map((cell, index) => cell !== (row.original[index] ?? "").trim()),
  }));
}

export function problemLines(problems: ParseProblem[], limit = 20): { lines: string[]; hidden: number } {
  const lines = problems.slice(0, limit).map((problem) => {
    const where = [`line ${problem.line}`, problem.column ? `column "${problem.column}"` : ""].filter(Boolean).join(", ");
    const value = problem.value ? `, value "${problem.value}"` : "";
    return `${where}${value}: ${problem.problem}. ${problem.why}`;
  });
  return { lines, hidden: Math.max(0, problems.length - limit) };
}

export function moreLine(hidden: number): string {
  return `and ${hidden} more`;
}

const CHANGE_LABELS: Record<ChangeRecord["kind"], string> = {
  "decimal-mark": "decimal commas changed to decimal points",
  thousands: "thousands separators removed",
  "odd-space": "non-breaking spaces removed",
  "minus-sign": "minus signs changed",
  unit: "lengths converted to metres",
  angle: "angles converted to decimal degrees",
};

const CHANGE_ORDER: ChangeRecord["kind"][] = ["decimal-mark", "thousands", "odd-space", "minus-sign", "unit", "angle"];

/** Changes grouped by kind, with a count and the first three examples. */
export function summarizeChanges(changes: ChangeRecord[]): ChangeGroup[] {
  return CHANGE_ORDER.filter((kind) => changes.some((change) => change.kind === kind)).map((kind) => {
    const group = changes.filter((change) => change.kind === kind);
    return {
      kind,
      label: CHANGE_LABELS[kind],
      count: group.length,
      examples: group.slice(0, 3).map((change) => `${change.old} → ${change.new}, line ${change.line}`),
    };
  });
}

/** Coordinate systems that fit the roles: projected for E/N, geographic for lat/lon. */
export function crsOptions(kinds: RoleKind[]): CrsOption[] {
  const projected = kinds.includes("easting") && kinds.includes("northing");
  const geographic = kinds.includes("latitude") && kinds.includes("longitude");
  if (!projected && !geographic) return [];
  const options: CrsOption[] = [
    {
      key: "local",
      label: "Local or site grid (no coordinate system)",
      unverified: false,
      area: "The coordinates are used as they are, without a coordinate system.",
    },
  ];
  for (const def of Object.values(CRS)) {
    const isProjected = Boolean(def.projection);
    if ((projected && isProjected) || (geographic && !isProjected)) {
      options.push({
        key: def.id,
        label: crsLabel(def),
        epsg: def.epsg,
        unverified: def.status === "UNVERIFIED",
        area: def.areaOfUse,
      });
    }
  }
  return options;
}

export function crsLabel(def: { name: string; epsg?: string; status?: string }): string {
  return `${def.name}${def.epsg ? ` (${def.epsg})` : ""}${def.status === "UNVERIFIED" ? " — UNVERIFIED" : ""}`;
}

export function defaultCrs(kinds: RoleKind[]): string {
  return crsOptions(kinds).length > 0 ? "local" : "none";
}

export function crsName(crs: string): string {
  if (crs === "none") return "none";
  if (crs === "local") return "local";
  return CRS[crs]?.name ?? crs;
}

export function provenanceLine(ds: ImportedDataset): string {
  return `Imported from ${ds.source.fileName} · ${ds.rows.length} rows · SHA-256 ${ds.source.sha256.slice(0, 8)} · ${ds.changes.length} values converted · coordinate system ${crsName(ds.layout.crs)}`;
}

export function editedLine(fileName: string): string {
  return `Edited after import (${fileName})`;
}

export function kindWords(kind: RoleKind): string {
  switch (kind) {
    case "id":
      return "name or identifier";
    case "text":
      return "text";
    case "time":
      return "time";
    case "easting":
    case "northing":
      return "grid coordinate";
    case "latitude":
      return "latitude";
    case "longitude":
      return "longitude";
    case "elevation":
      return "elevation or height";
    case "length":
      return "length";
    case "angle":
      return "angle";
    default:
      return "number";
  }
}

export function columnLabel(index: number, header: string[] | undefined, firstRow: string[] | undefined): string {
  const name = header?.[index] ?? `Column ${index + 1}`;
  const value = firstRow?.[index];
  return `${index + 1}: ${name}${value !== undefined && value !== "" ? `  (${value})` : ""}`;
}

export const SEPARATOR_LABELS: Record<Separator, string> = {
  comma: "commas",
  semicolon: "semicolons",
  tab: "tabs",
  space: "spaces",
  pipe: "pipes",
};

export const ENCODING_LABELS: Record<TextEncoding, string> = {
  "utf-8": "UTF-8",
  "utf-8-bom": "UTF-8 with BOM",
  "utf-16le": "UTF-16 little endian",
  "utf-16be": "UTF-16 big endian",
  "windows-1252": "Windows-1252",
};

export const LENGTH_UNITS: { value: LengthUnit; label: string }[] = [
  { value: "m", label: "metres" },
  { value: "mm", label: "millimetres" },
  { value: "cm", label: "centimetres" },
  { value: "km", label: "kilometres" },
  { value: "ft", label: "international feet" },
  { value: "us-ft", label: "US survey feet" },
];

export const ANGLE_UNITS: { value: AngleUnit; label: string }[] = [
  { value: "geocalc", label: "degrees as they are, or degrees minutes seconds" },
  { value: "gon", label: "gon" },
  { value: "rad", label: "radians" },
  { value: "packed-dms", label: "packed DDD.MMSSss" },
];

export function separatorGuessLine(guess: FormatGuess): string {
  return `Fields are separated by ${SEPARATOR_LABELS[guess.choice.separator]}: ${guess.separatorConfidence} confidence`;
}

export function decimalGuessLine(guess: FormatGuess): string {
  const mark = guess.choice.decimal === "," ? "comma" : "point";
  return `The decimal mark is a ${mark}: ${guess.decimalConfidence} confidence`;
}

export function fileSizeText(size: number): string {
  if (size < 1024) return `${size} bytes`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} kB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function confidenceText(confidence: Confidence | undefined): string {
  return confidence ? `${confidence} confidence` : "";
}
