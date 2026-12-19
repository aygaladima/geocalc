import type { AngleFormat } from "../lib/angles";

export type Values = Record<string, string | boolean>;

/** One column of a multi-line data field, as the table input shows it. */
export interface TableColumn {
  /** Shown in the header and used by screen readers. */
  name: string;
  /** Shown after the name, e.g. "m". Omit when the column has no single unit. */
  unit?: string;
  /** How a value is checked. "angle" accepts bearings and DMS. Default "text". */
  kind?: "text" | "number" | "angle";
  /** A blank cell is normal here, so it is not marked as a problem. */
  optional?: boolean;
}

export interface Field {
  key: string;
  label: string;
  type: "text" | "textarea" | "select" | "checkbox";
  options?: { value: string; label: string }[];
  placeholder?: string;
  rows?: number;
  hint?: string;
  /** Show only when this returns true. */
  showIf?: (v: Values) => boolean;
  /** Column roles for the data import helper. Leave out (or empty) for a field that takes raw text. */
  importColumns?: string[];
  /**
   * Columns for the table input: name, unit and how a value is checked. When
   * this is left out, the table falls back to `importColumns` with no units.
   */
  columns?: TableColumn[];
  /** Build the columns from the widest row, for a table whose width varies. */
  dynamicColumns?: (width: number) => TableColumn[];
  /** Each line is one value, even when it contains a separator (NMEA sentences). */
  rawLines?: boolean;
  /** Occupy half the width on wide screens. */
  half?: boolean;
  /** A heading above this field, to group related inputs. */
  group?: string;
}

export interface Ctx {
  dec: number;
  angle: AngleFormat;
  /** Format a number with the user's decimals (or an explicit count). */
  f: (n: number, dec?: number) => string;
  /** Format an angle in degrees in the user's angle format. */
  ang: (deg: number) => string;
}

export interface PlotData {
  polys?: { pts: [number, number][]; closed?: boolean; dashed?: boolean }[];
  points?: { e: number; n: number; label?: string; fixed?: boolean }[];
  ellipses?: { e: number; n: number; a: number; b: number; az: number }[];
  circles?: { e: number; n: number; r: number }[];
}

/** Data for the side-view levelling sketch (ground, instrument set-ups, staff readings). */
export interface LevelSketchData {
  unit: string;
  /** True when no distances were entered and the points are drawn evenly spaced. */
  evenSpacing?: boolean;
  points: { name: string; ch: number; rl: number }[];
  /** from / to are indexes into points: the backsight point and the foresight point of the set-up. */
  setups: { n: number; hpc: number; instCh: number; from: number; to: number }[];
  staffs: { setup: number; kind: "BS" | "IS" | "FS"; point: number; reading: number }[];
}

export type Block =
  | { kind: "kv"; title?: string; rows: [string, string][] }
  | { kind: "table"; title?: string; columns: string[]; rows: string[][]; totals?: string[]; csvName?: string }
  | { kind: "checks"; items: { label: string; pass: boolean; detail?: string }[] }
  | { kind: "note"; text: string; tone?: "warn" | "info" | "error" }
  | { kind: "plot"; title?: string; data: PlotData }
  | { kind: "levelsketch"; title?: string; data: LevelSketchData };

export interface Result {
  blocks: Block[];
  working?: string[];
}

export interface Calculator {
  id: string;
  group: string;
  title: string;
  hint: string;
  keywords?: string;
  fields: Field[];
  example: Values;
  compute: (v: Values, ctx: Ctx) => Result;
}

export const GROUPS = [
  "Coordinate geometry",
  "Traverse",
  "Levelling & heights",
  "Areas & volumes",
  "Curves & alignment",
  "Triangles & field",
  "Adjustment & transformation",
  "Geodesy & projections",
  "Basics & units",
  "Photogrammetry, UAV & remote sensing",
  "Hydrographic surveying",
  "GNSS & positioning",
  "Cadastral, construction & mining",
  "Astronomy (optional)",
] as const;
