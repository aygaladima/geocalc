import { readNumber } from "./numbers";
import { roleInfo } from "./roles";
import { angleToText, lengthToMetresText } from "./units";
import type {
  AngleUnit,
  ChangeRecord,
  ImportedDataset,
  ImportLayout,
  LengthUnit,
  ParseProblem,
  RawTable,
} from "./types";

const NON_NUMERIC = new Set(["id", "text", "time"]);
const LENGTH_KINDS = new Set(["easting", "northing", "elevation", "length"]);
const ANGLE_KINDS = new Set(["angle", "latitude", "longitude"]);

const UNIT_NAME: Record<LengthUnit, string> = {
  mm: "millimetres",
  cm: "centimetres",
  m: "metres",
  km: "kilometres",
  ft: "feet",
  "us-ft": "US survey feet",
};

const UNIT_FACTOR: Record<LengthUnit, string> = {
  mm: "1 mm = 0.001 m",
  cm: "1 cm = 0.01 m",
  m: "1 m = 1 m",
  km: "1 km = 1000 m",
  ft: "1 ft = 0.3048 m",
  "us-ft": "1 US survey foot = 0.3048006096 m",
};

const ANGLE_NAME: Record<AngleUnit, string> = {
  geocalc: "GeoCalc angle",
  gon: "gons",
  rad: "radians",
  "packed-dms": "DDD.MMSSss",
};

const ANGLE_NOTE: Record<AngleUnit, string> = {
  geocalc: "",
  gon: "1 gon = 0.9 degrees",
  rad: "180 degrees = \u03c0 radians",
  "packed-dms": "45.3015 means 45\u00b030\u203215\u2033",
};

function reasonFor(changes: ChangeRecord["kind"][], unitKind: "unit" | "angle" | null, unit?: LengthUnit, angle?: AngleUnit): string {
  const parts: string[] = [];
  if (unitKind === "unit" && unit) {
    parts.push(`length converted from ${UNIT_NAME[unit]} to metres (${UNIT_FACTOR[unit]})`);
  } else if (unitKind === "angle" && angle) {
    const note = ANGLE_NOTE[angle];
    parts.push(`angle converted from ${ANGLE_NAME[angle]} to decimal degrees${note ? ` (${note})` : ""}`);
  }
  if (changes.includes("decimal-mark")) parts.push("decimal comma changed to a decimal point");
  if (changes.includes("thousands")) parts.push("thousands separators removed");
  if (changes.includes("odd-space")) parts.push("non-breaking spaces removed");
  if (changes.includes("minus-sign")) parts.push("the minus sign changed to an ordinary minus");
  const formatChanged = changes.some((kind) => kind !== "unit" && kind !== "angle");
  return parts.join(" and ") + (formatChanged ? " (confirmed format)" : "");
}

function changeKind(changes: ChangeRecord["kind"][], unitKind: "unit" | "angle" | null): ChangeRecord["kind"] {
  if (unitKind) return unitKind;
  if (changes.includes("decimal-mark")) return "decimal-mark";
  if (changes.includes("thousands")) return "thousands";
  if (changes.includes("odd-space")) return "odd-space";
  return "minus-sign";
}

/**
 * Turn a raw table into the rows a calculator can read. Every change is
 * recorded and every problem is named; no row is dropped and no value invented.
 */
export function buildDataset(
  raw: RawTable,
  layout: ImportLayout,
  source: ImportedDataset["source"],
): ImportedDataset {
  const roles = layout.assignments.map((assignment) => assignment.role);
  const changes: ChangeRecord[] = [];
  const problems: ParseProblem[] = [];

  const rows = raw.lines.map((line) => {
    const cells: string[] = [];
    const original: string[] = [];
    let lineHasProblem = false;

    layout.assignments.forEach((assignment, index) => {
      const kind = roleInfo(assignment.role).kind;
      const column = assignment.column;
      const rawCell = column >= 0 && column < line.cells.length ? line.cells[column] : "";
      original[index] = rawCell;

      if (column < 0) {
        cells[index] = "";
        return;
      }

      if (column >= line.cells.length) {
        cells[index] = "";
        problems.push({
          line: line.line,
          column: assignment.role,
          value: "",
          problem: `the line has only ${line.cells.length} values`,
          why: `column ${column + 1} ("${assignment.role}") is missing, so its value is left empty`,
        });
        lineHasProblem = true;
        return;
      }

      const typed = rawCell.trim();

      if (NON_NUMERIC.has(kind)) {
        cells[index] = typed;
        if (kind === "id") {
          if (/[,;\t]/.test(typed)) {
            problems.push({
              line: line.line,
              column: assignment.role,
              value: typed,
              problem: "The name contains a comma, semicolon or tab",
              why: "GeoCalc splits each row at these characters, so everything after it would move into the wrong column",
            });
            lineHasProblem = true;
          }
          if (typed.startsWith("#") || typed.startsWith("//")) {
            problems.push({
              line: line.line,
              column: assignment.role,
              value: typed,
              problem: "The name starts with # or //",
              why: "The row would be ignored as a comment",
            });
            lineHasProblem = true;
          }
        }
        return;
      }

      const read = readNumber(typed, layout.format);
      if (read.kind === "missing") {
        cells[index] = "";
        return;
      }
      if (read.kind === "bad") {
        cells[index] = typed;
        problems.push({
          line: line.line,
          column: assignment.role,
          value: typed,
          problem: "not a number",
          why: `${read.why}; this row will stop the calculation until the value is fixed`,
        });
        lineHasProblem = true;
        return;
      }

      let text = read.text;
      let unitKind: "unit" | "angle" | null = null;
      let unit: LengthUnit | undefined;
      let angle: AngleUnit | undefined;

      if (LENGTH_KINDS.has(kind)) {
        unit = assignment.length ?? "m";
        const converted = lengthToMetresText(text, unit);
        text = converted.text;
        if (converted.changed) unitKind = "unit";
      } else if (ANGLE_KINDS.has(kind)) {
        angle = assignment.angle ?? "geocalc";
        const converted = angleToText(text, angle);
        if (!converted.ok) {
          cells[index] = typed;
          problems.push({
            line: line.line,
            column: assignment.role,
            value: typed,
            problem: "not a valid angle",
            why: `${converted.why}; this row will stop the calculation until the value is fixed`,
          });
          lineHasProblem = true;
          return;
        }
        text = converted.text;
        if (converted.changed) unitKind = "angle";
      }

      cells[index] = text;
      if (text !== typed) {
        changes.push({
          no: changes.length + 1,
          line: line.line,
          column: assignment.role,
          old: typed,
          new: text,
          kind: changeKind(read.changes, unitKind),
          reason: reasonFor(read.changes, unitKind, unit, angle),
        });
      }
    });

    if (line.cells.length !== raw.columnCount && !lineHasProblem) {
      problems.push({
        line: line.line,
        column: "",
        value: String(line.cells.length),
        problem: `the line has ${line.cells.length} values`,
        why: `the other lines have ${raw.columnCount} values; the extra or missing values may shift the columns`,
      });
    }

    return { line: line.line, cells, original };
  });

  return { source, layout, roles, rows, changes, problems, ignored: raw.ignored };
}

/** One line per record, cells joined with ", " and no trailing newline. */
export function datasetToText(ds: ImportedDataset): string {
  return ds.rows.map((row) => row.cells.join(", ")).join("\n");
}
