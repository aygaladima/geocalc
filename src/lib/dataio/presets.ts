import { normaliseRole } from "./roles";
import type {
  AngleUnit,
  ColumnAssignment,
  DecimalMark,
  FormatChoice,
  ImportLayout,
  LengthUnit,
  Separator,
  Thousands,
} from "./types";

export const PRESET_STORAGE_KEY = "geocalc.importPresets.v1";
export const PRESET_LIMIT = 200;
export const PRESET_NAME_LIMIT = 60;
export const PRESET_STRING_LIMIT = 200;

/** A saved layout. Applying it never counts as confirming the columns, units or CRS. */
export interface ImportPreset {
  version: 1;
  name: string;
  createdAt: string;
  calculatorId?: string;
  roles: string[];
  format: Omit<FormatChoice, "encoding">;
  headerSignature?: string[];
  columnCount: number;
  assignments: { role: string; headerName?: string; column: number; length?: LengthUnit; angle?: AngleUnit }[];
  crs: string;
}

export interface PresetStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AppliedPreset {
  layout: ImportLayout;
  notes: string[];
  fitScore: number;
}

const SEPARATORS: Separator[] = ["comma", "semicolon", "tab", "space", "pipe"];
const DECIMALS: DecimalMark[] = [".", ","];
const THOUSANDS: Thousands[] = ["none", "comma", "dot", "space"];
const LENGTHS: LengthUnit[] = ["m", "mm", "cm", "km", "ft", "us-ft"];
const ANGLES: AngleUnit[] = ["geocalc", "gon", "rad", "packed-dms"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function shortText(value: unknown, max = PRESET_STRING_LIMIT): string | null {
  return typeof value === "string" && value.length <= max ? value : null;
}

function stringList(value: unknown, maxItems = PRESET_LIMIT): string[] | null {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const out: string[] = [];
  for (const item of value) {
    const text = shortText(item);
    if (text === null) return null;
    out.push(text);
  }
  return out;
}

function isSeparator(value: unknown): value is Separator {
  return typeof value === "string" && (SEPARATORS as string[]).includes(value);
}

function isDecimal(value: unknown): value is DecimalMark {
  return typeof value === "string" && (DECIMALS as string[]).includes(value);
}

function isThousands(value: unknown): value is Thousands {
  return typeof value === "string" && (THOUSANDS as string[]).includes(value);
}

function isLengthUnit(value: unknown): value is LengthUnit {
  return typeof value === "string" && (LENGTHS as string[]).includes(value);
}

function isAngleUnit(value: unknown): value is AngleUnit {
  return typeof value === "string" && (ANGLES as string[]).includes(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** Check one stored entry. Anything wrong makes it null, never an exception. */
function sanitizePreset(value: unknown): ImportPreset | null {
  if (!isRecord(value) || value.version !== 1) return null;
  const name = typeof value.name === "string" ? value.name.trim() : "";
  if (!name || name.length > PRESET_NAME_LIMIT) return null;
  const createdAt = shortText(value.createdAt);
  if (createdAt === null) return null;

  let calculatorId: string | undefined;
  if (value.calculatorId !== undefined) {
    const text = shortText(value.calculatorId);
    if (text === null) return null;
    calculatorId = text;
  }

  const roles = stringList(value.roles);
  if (roles === null) return null;

  if (!isRecord(value.format)) return null;
  const format = value.format;
  if (!isSeparator(format.separator) || !isDecimal(format.decimal) || !isThousands(format.thousands)) return null;
  if (typeof format.hasHeader !== "boolean" || !isCount(format.skipLines)) return null;
  const commentPrefixes = stringList(format.commentPrefixes, 50);
  const missingTokens = stringList(format.missingTokens, 50);
  if (commentPrefixes === null || missingTokens === null) return null;

  let headerSignature: string[] | undefined;
  if (value.headerSignature !== undefined) {
    const signature = stringList(value.headerSignature);
    if (signature === null) return null;
    headerSignature = signature;
  }

  if (!isCount(value.columnCount)) return null;
  if (!Array.isArray(value.assignments) || value.assignments.length > PRESET_LIMIT) return null;
  const assignments: ImportPreset["assignments"] = [];
  for (const entry of value.assignments) {
    if (!isRecord(entry)) return null;
    const role = shortText(entry.role);
    if (role === null) return null;
    if (typeof entry.column !== "number" || !Number.isInteger(entry.column) || entry.column < -1) return null;
    let headerName: string | undefined;
    if (entry.headerName !== undefined) {
      const text = shortText(entry.headerName);
      if (text === null) return null;
      headerName = text;
    }
    let length: LengthUnit | undefined;
    if (entry.length !== undefined) {
      if (!isLengthUnit(entry.length)) return null;
      length = entry.length;
    }
    let angle: AngleUnit | undefined;
    if (entry.angle !== undefined) {
      if (!isAngleUnit(entry.angle)) return null;
      angle = entry.angle;
    }
    assignments.push({
      role,
      ...(headerName === undefined ? {} : { headerName }),
      column: entry.column,
      ...(length === undefined ? {} : { length }),
      ...(angle === undefined ? {} : { angle }),
    });
  }

  const crs = shortText(value.crs);
  if (crs === null) return null;

  return {
    version: 1,
    name,
    createdAt,
    ...(calculatorId === undefined ? {} : { calculatorId }),
    roles,
    format: {
      separator: format.separator,
      decimal: format.decimal,
      thousands: format.thousands,
      hasHeader: format.hasHeader,
      skipLines: format.skipLines,
      commentPrefixes,
      missingTokens,
    },
    ...(headerSignature === undefined ? {} : { headerSignature }),
    columnCount: value.columnCount,
    assignments,
    crs,
  };
}

function readPresets(text: string): { presets: ImportPreset[]; skipped: number; error?: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { presets: [], skipped: 1, error: "the saved presets are not valid text, so none could be read" };
  }
  const list = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.presets)
      ? value.presets
      : null;
  if (!list) return { presets: [], skipped: 1, error: "the saved presets are not a list, so none could be read" };
  const presets: ImportPreset[] = [];
  let skipped = 0;
  for (const entry of list) {
    if (presets.length >= PRESET_LIMIT) {
      skipped++;
      continue;
    }
    const preset = sanitizePreset(entry);
    if (preset) presets.push(preset);
    else skipped++;
  }
  return { presets, skipped };
}

/** Save everything the user confirmed, except the confirmations themselves. */
export function presetFromLayout(
  name: string,
  layout: ImportLayout,
  options: { calculatorId?: string; header?: string[]; columnCount?: number } = {},
): ImportPreset {
  const format = layout.format;
  const assignments: ImportPreset["assignments"] = layout.assignments.map((assignment) => ({
    role: assignment.role,
    ...(options.header && assignment.column >= 0 && options.header[assignment.column] !== undefined
      ? { headerName: options.header[assignment.column] }
      : {}),
    column: assignment.column,
    ...(assignment.length === undefined ? {} : { length: assignment.length }),
    ...(assignment.angle === undefined ? {} : { angle: assignment.angle }),
  }));
  return {
    version: 1,
    name: String(name ?? "").trim(),
    createdAt: new Date().toISOString(),
    ...(options.calculatorId === undefined ? {} : { calculatorId: options.calculatorId }),
    roles: layout.assignments.map((assignment) => assignment.role),
    format: {
      separator: format.separator,
      decimal: format.decimal,
      thousands: format.thousands,
      hasHeader: format.hasHeader,
      skipLines: format.skipLines,
      commentPrefixes: [...format.commentPrefixes],
      missingTokens: [...format.missingTokens],
    },
    ...(options.header ? { headerSignature: options.header.map(normaliseRole) } : {}),
    columnCount: options.columnCount ?? assignments.reduce((most, assignment) => Math.max(most, assignment.column + 1), 0),
    assignments,
    crs: layout.crs,
  };
}

/** Re-find columns by heading first, then by position. Never confirms anything. */
export function applyPreset(preset: ImportPreset, header: string[] | undefined, columnCount: number): AppliedPreset {
  const notes: string[] = [];
  const used = new Set<number>();
  const headings = header?.map(normaliseRole);
  let foundByHeading = 0;

  const assignments: ColumnAssignment[] = preset.assignments.map((saved) => {
    let column = -1;
    const wanted = normaliseRole(saved.headerName ?? saved.role);
    if (headings) {
      const index = headings.findIndex((heading, j) => heading === wanted && !used.has(j));
      if (index >= 0) {
        used.add(index);
        column = index;
        foundByHeading++;
        notes.push(`Column "${saved.role}" was found by its heading "${header?.[index] ?? wanted}".`);
      } else if (saved.column >= 0 && saved.column < columnCount && !used.has(saved.column)) {
        used.add(saved.column);
        column = saved.column;
        notes.push(`Column "${saved.role}" was taken by position (column ${saved.column + 1}) because its heading "${wanted}" was not found.`);
      } else {
        notes.push(`Column "${saved.role}" was left empty because there is no column for it.`);
      }
    } else if (saved.column >= 0 && saved.column < columnCount && !used.has(saved.column)) {
      used.add(saved.column);
      column = saved.column;
      notes.push(`Column "${saved.role}" was taken by position (column ${saved.column + 1}) because the file has no header.`);
    } else {
      notes.push(`Column "${saved.role}" was left empty because there is no column for it.`);
    }
    return {
      role: saved.role,
      column,
      ...(saved.length === undefined ? {} : { length: saved.length }),
      ...(saved.angle === undefined ? {} : { angle: saved.angle }),
    };
  });

  const fitScore = preset.assignments.length ? foundByHeading / preset.assignments.length : 1;
  const layout: ImportLayout = {
    format: { ...preset.format, encoding: "utf-8" },
    assignments,
    crs: preset.crs,
    confirmed: { columns: false, units: false, crs: false },
  };
  return { layout, notes, fitScore };
}

function sameRoles(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((role, index) => normaliseRole(role) === normaliseRole(b[index]));
}

/** Best matches first: header signature, then calculator, then column count. */
export function rankPresets(
  presets: ImportPreset[],
  calculatorId: string | undefined,
  roles: string[],
  header: string[] | undefined,
  columnCount: number,
): ImportPreset[] {
  return presets
    .filter((preset) => sameRoles(preset.roles, roles))
    .map((preset) => {
      let score = 0;
      if (calculatorId !== undefined && preset.calculatorId === calculatorId) score += 2;
      if (header && preset.headerSignature && sameRoles(preset.headerSignature, header)) score += 3;
      if (preset.columnCount === columnCount) score += 1;
      return { preset, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.preset);
}

/** Presets in an injected storage, so tests need no browser. */
export class PresetStore {
  private readonly key = PRESET_STORAGE_KEY;

  constructor(private readonly storage: PresetStorage) {}

  list(): { presets: ImportPreset[]; skipped: number; error?: string } {
    let text: string | null = null;
    try {
      text = this.storage.getItem(this.key);
    } catch {
      return { presets: [], skipped: 1, error: "the saved presets could not be read" };
    }
    if (text === null || text === "") return { presets: [], skipped: 0 };
    return readPresets(text);
  }

  save(preset: ImportPreset, options: { overwrite?: boolean } = {}): { ok: boolean; error?: string } {
    const name = String(preset?.name ?? "").trim();
    if (!name) return { ok: false, error: "the preset needs a name" };
    if (name.length > PRESET_NAME_LIMIT) {
      return { ok: false, error: `the name must be ${PRESET_NAME_LIMIT} characters or fewer, and this one has ${name.length}` };
    }
    const clean = sanitizePreset({ ...preset, name });
    if (!clean) return { ok: false, error: "the preset is not complete, so it was not saved" };

    const current = this.list();
    const existing = current.presets.findIndex((entry) => entry.name.toLowerCase() === name.toLowerCase());
    if (existing >= 0 && !options.overwrite) {
      return { ok: false, error: `a preset named "${name}" already exists` };
    }
    const next = current.presets.filter((entry) => entry.name.toLowerCase() !== name.toLowerCase());
    next.push(clean);
    if (next.length > PRESET_LIMIT) {
      return { ok: false, error: `no more than ${PRESET_LIMIT} presets can be saved` };
    }
    try {
      this.storage.setItem(this.key, JSON.stringify(next));
    } catch {
      return { ok: false, error: "the presets could not be saved in this browser" };
    }
    return { ok: true };
  }

  remove(name: string): boolean {
    const current = this.list();
    const wanted = String(name ?? "").trim().toLowerCase();
    const next = current.presets.filter((entry) => entry.name.toLowerCase() !== wanted);
    if (next.length === current.presets.length) return false;
    try {
      this.storage.setItem(this.key, JSON.stringify(next));
      return true;
    } catch {
      return false;
    }
  }

  exportJson(): string {
    return JSON.stringify(this.list().presets, null, 2);
  }

  importJson(text: string, options: { overwrite?: boolean } = {}): { imported: number; skipped: number; error?: string } {
    const parsed = readPresets(String(text ?? ""));
    if (parsed.error) return { imported: 0, skipped: parsed.skipped, error: parsed.error };
    const current = this.list();
    const byName = new Map<string, ImportPreset>();
    for (const preset of current.presets) byName.set(preset.name.toLowerCase(), preset);

    let imported = 0;
    let skipped = parsed.skipped;
    for (const preset of parsed.presets) {
      const key = preset.name.toLowerCase();
      if (byName.has(key) && !options.overwrite) {
        skipped++;
        continue;
      }
      byName.set(key, preset);
      imported++;
    }

    const all = [...byName.values()].slice(0, PRESET_LIMIT);
    if (all.length < byName.size) skipped += byName.size - all.length;
    try {
      this.storage.setItem(this.key, JSON.stringify(all));
    } catch {
      return { imported: 0, skipped, error: "the presets could not be saved in this browser" };
    }
    return { imported, skipped };
  }
}
