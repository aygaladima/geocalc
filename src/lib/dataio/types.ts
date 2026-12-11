// src/lib/dataio/types.ts  (shared contract: create it EXACTLY like this if it does not exist; if it exists, leave it unchanged)

export type Separator = "comma" | "semicolon" | "tab" | "space" | "pipe";
export type DecimalMark = "." | ",";
export type Thousands = "none" | "comma" | "dot" | "space";
export type TextEncoding = "utf-8" | "utf-8-bom" | "utf-16le" | "utf-16be" | "windows-1252";
export type Confidence = "high" | "medium" | "low";

/** How the file is written. Every field can be overridden by the user. */
export interface FormatChoice {
  encoding: TextEncoding;
  separator: Separator;
  decimal: DecimalMark;
  /** How thousands are written inside numbers; "none" means thousands separators are not used. */
  thousands: Thousands;
  hasHeader: boolean;
  /** Physical lines to ignore at the top of the file (titles, job notes). */
  skipLines: number;
  /** A line that starts with one of these is ignored. Default ["#", "//"]. */
  commentPrefixes: string[];
  /** Cell texts that mean "no value". Default ["", "-", "–", "NA", "N/A", "null"]. */
  missingTokens: string[];
}

/** What the program guesses from the file, with plain-language notes. */
export interface FormatGuess {
  choice: FormatChoice;
  separatorConfidence: Confidence;
  decimalConfidence: Confidence;
  headerConfidence: Confidence;
  notes: string[];
}

export interface ParsedLine {
  /** First physical line of the record in the file, counting from 1. */
  line: number;
  /** The exact original text of the record. */
  raw: string;
  cells: string[];
}

export interface RawTable {
  header?: string[];
  headerLine?: number;
  /** Data records (the header is not included). */
  lines: ParsedLine[];
  ignored: { line: number; text: string; reason: "skipped" | "comment" | "blank" }[];
  /** The most common number of cells per record. */
  columnCount: number;
  /** Records whose number of cells differs from columnCount. */
  ragged: { line: number; cells: number }[];
  /** Set when the file looks damaged (for example a quote that is never closed). */
  damage?: { kind: "unterminated-quote"; line: number; message: string };
}

/** Why a file cannot be read, in words for the user. */
export interface Rejection {
  kind:
    | "empty" | "binary" | "zip" | "excel" | "pdf" | "image" | "dxf" | "json" | "xml"
    | "too-large" | "too-many-rows" | "too-many-columns" | "damaged" | "unsupported-extension" | "unreadable-text";
  message: string;
  hint: string;
}

export type LengthUnit = "m" | "mm" | "cm" | "km" | "ft" | "us-ft";
/** "geocalc" = angles in any form GeoCalc already reads (45 30 15, 45°30′15″, 45.504, N 45 30 E): no conversion. */
export type AngleUnit = "geocalc" | "gon" | "rad" | "packed-dms";

export type RoleKind = "id" | "text" | "time" | "easting" | "northing" | "latitude" | "longitude" | "elevation" | "length" | "angle" | "number";

export interface RoleInfo {
  role: string;
  kind: RoleKind;
  /** false for id, text and time: the cell is passed on as typed. */
  numeric: boolean;
}

export interface ColumnAssignment {
  role: string;
  /** Index of the file column (0-based), or -1 for "leave empty". */
  column: number;
  length?: LengthUnit;
  angle?: AngleUnit;
  confidence?: Confidence;
  reason?: string;
}

export interface ImportLayout {
  format: FormatChoice;
  assignments: ColumnAssignment[];
  /** A key of CRS in src/lib/crs.ts, or "local" (site grid, no coordinate system), or "none" (no coordinates). */
  crs: string;
  /** The user must confirm each of these before data is used. */
  confirmed: { columns: boolean; units: boolean; crs: boolean };
}

export interface ChangeRecord {
  no: number;
  /** Line in the original file. */
  line: number;
  /** The role (column meaning) the cell belongs to. */
  column: string;
  old: string;
  new: string;
  kind: "decimal-mark" | "thousands" | "minus-sign" | "unit" | "angle" | "odd-space";
  reason: string;
}

export interface ParseProblem {
  line: number;
  column: string;
  value: string;
  problem: string;
  why: string;
}

export interface DatasetRow {
  line: number;
  /** The text handed to the calculator, one entry per role. */
  cells: string[];
  /** The exact original cell text for the same roles ("" when the column is left empty). */
  original: string[];
}

export interface ImportedDataset {
  source: { fileName: string; size: number; sha256: string; importedAt: string };
  layout: ImportLayout;
  roles: string[];
  rows: DatasetRow[];
  changes: ChangeRecord[];
  problems: ParseProblem[];
  ignored: RawTable["ignored"];
}
