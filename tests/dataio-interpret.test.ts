import { describe, expect, it } from "vitest";
import { CALCULATORS } from "../src/calculators";
import { num } from "../src/lib/parse";
import { buildDataset, datasetToText } from "../src/lib/dataio/dataset";
import { readNumber } from "../src/lib/dataio/numbers";
import { applyPreset, PresetStore, presetFromLayout, rankPresets } from "../src/lib/dataio/presets";
import { ROLE_KINDS, roleInfo, suggestAssignments } from "../src/lib/dataio/roles";
import type { ColumnAssignment, FormatChoice, ImportLayout, RawTable } from "../src/lib/dataio/types";
import { angleToText, lengthToMetresText } from "../src/lib/dataio/units";

function fmt(over: Partial<FormatChoice> = {}): FormatChoice {
  return {
    encoding: "utf-8",
    separator: "semicolon",
    decimal: ",",
    thousands: "none",
    hasHeader: true,
    skipLines: 0,
    commentPrefixes: ["#", "//"],
    missingTokens: ["", "-", "–", "NA", "N/A", "null"],
    ...over,
  };
}

function makeLayout(assignments: ColumnAssignment[], over: Partial<FormatChoice> = {}, crs = "none"): ImportLayout {
  return {
    format: fmt(over),
    assignments,
    crs,
    confirmed: { columns: true, units: true, crs: true },
  };
}

function makeTable(rows: string[][], columnCount = rows[0]?.length ?? 0, extra: Partial<RawTable> = {}): RawTable {
  return {
    lines: rows.map((cells, index) => ({ line: index + 2, raw: cells.join(";"), cells })),
    ignored: [],
    columnCount,
    ragged: rows
      .map((cells, index) => ({ line: index + 2, cells: cells.length }))
      .filter((entry) => entry.cells !== columnCount),
    ...extra,
  };
}

const source = { fileName: "points.csv", size: 120, sha256: "abc", importedAt: "2026-12-08T00:00:00.000Z" };

/** Deterministic pseudo-random generator, so a failing test fails the same way twice. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

describe("readNumber", () => {
  it("reads the numbers in the prompt table", () => {
    const space = readNumber("1 234,5", fmt({ decimal: ",", thousands: "space" }));
    expect(space).toEqual({ kind: "number", value: 1234.5, text: "1234.5", changes: ["thousands", "decimal-mark"] });

    const comma = readNumber("1,234.5", fmt({ decimal: ".", thousands: "comma" }));
    expect(comma).toEqual({ kind: "number", value: 1234.5, text: "1234.5", changes: ["thousands"] });

    const dot = readNumber("1.234,5", fmt({ decimal: ",", thousands: "dot" }));
    expect(dot).toEqual({ kind: "number", value: 1234.5, text: "1234.5", changes: ["thousands", "decimal-mark"] });

    const odd = readNumber("1\u00A0234,5", fmt({ decimal: ",", thousands: "space" }));
    expect(odd.kind).toBe("number");
    expect(odd.kind === "number" && odd.value).toBe(1234.5);
    expect(odd.kind === "number" && odd.changes).toContain("odd-space");
  });

  it("keeps a number GeoCalc already reads exactly as typed", () => {
    for (const text of ["123", "-4.5", "+5", "1.2e3", ".5", "5."]) {
      const result = readNumber(text, fmt({ decimal: ".", thousands: "none" }));
      expect(result).toEqual({ kind: "number", value: Number(text), text, changes: [] });
    }
  });

  it("changes a Unicode minus and a decimal comma", () => {
    expect(readNumber("\u221212.5", fmt({ decimal: "." }))).toEqual({
      kind: "number",
      value: -12.5,
      text: "-12.5",
      changes: ["minus-sign"],
    });
    expect(readNumber("1,5", fmt({ decimal: "," }))).toEqual({
      kind: "number",
      value: 1.5,
      text: "1.5",
      changes: ["decimal-mark"],
    });
    expect(readNumber("1,5e3", fmt({ decimal: "," }))).toEqual({
      kind: "number",
      value: 1500,
      text: "1.5e3",
      changes: ["decimal-mark"],
    });
  });

  it("treats a declared missing token as missing and never invents a value", () => {
    for (const text of ["-", "NA", "", "na", "N/A"]) {
      expect(readNumber(text, fmt({ decimal: "." }))).toEqual({ kind: "missing" });
    }
  });

  it("refuses a bad number and says why", () => {
    expect(readNumber("12,34", fmt({ decimal: ".", thousands: "comma" })).kind).toBe("bad");
    const comma = readNumber("1,5", fmt({ decimal: ".", thousands: "none" }));
    expect(comma).toEqual({
      kind: "bad",
      why: "contains a comma; if the comma is a decimal mark, choose 'decimal comma' in the format",
    });
    for (const text of ["12abc", "1.2.3", "5-", "--5", "0x10", "1/2", "NaN", "1e"]) {
      const result = readNumber(text, fmt({ decimal: ".", thousands: "none" }));
      expect(result.kind, text).toBe("bad");
      if (result.kind === "bad") {
        expect(result.why.length, text).toBeGreaterThan(0);
        expect(result.why, text).not.toMatch(/NaN|undefined/);
      }
    }
  });

  it("reads strict thousands groups and scientific notation", () => {
    expect(readNumber("1,234,567", fmt({ decimal: ".", thousands: "comma" }))).toEqual({
      kind: "number",
      value: 1234567,
      text: "1234567",
      changes: ["thousands"],
    });
    expect(readNumber("1234,567", fmt({ decimal: ".", thousands: "comma" })).kind).toBe("bad");
    expect(readNumber("1,234", fmt({ decimal: ".", thousands: "none" })).kind).toBe("bad");
    expect(readNumber("1.234", fmt({ decimal: ".", thousands: "dot" }))).toEqual({
      kind: "number",
      value: 1.234,
      text: "1.234",
      changes: [],
    });
    expect(readNumber("1,5E-3", fmt({ decimal: "," }))).toEqual({
      kind: "number",
      value: 0.0015,
      text: "1.5E-3",
      changes: ["decimal-mark"],
    });
  });

  it("refuses a number with more than 30 digits", () => {
    const result = readNumber("1".repeat(31), fmt({ decimal: "." }));
    expect(result.kind).toBe("bad");
    if (result.kind === "bad") expect(result.why).toContain("30");
  });

  it("never throws on 500 random cells", () => {
    const random = seeded(20261208);
    const chars = "0123456789.,-+eE /naN\u00A0\u2212";
    const thousands = ["none", "comma", "dot", "space"] as const;
    for (let i = 0; i < 500; i++) {
      const length = Math.floor(random() * 12);
      let cell = "";
      for (let j = 0; j < length; j++) cell += chars[Math.floor(random() * chars.length)];
      const result = readNumber(cell, fmt({ decimal: random() > 0.5 ? "," : ".", thousands: thousands[Math.floor(random() * 4)] }));
      expect(["missing", "number", "bad"]).toContain(result.kind);
    }
  });
});

describe("lengthToMetresText", () => {
  it("converts the lengths in the prompt table", () => {
    expect(lengthToMetresText("100", "ft")).toEqual({ text: "30.48", changed: true });
    expect(lengthToMetresText("1000", "us-ft")).toEqual({ text: "304.8006096012", changed: true });
    expect(lengthToMetresText("2500", "mm")).toEqual({ text: "2.5", changed: true });
    expect(lengthToMetresText("1.5", "km")).toEqual({ text: "1500", changed: true });
    expect(lengthToMetresText("-12.3", "ft")).toEqual({ text: "-3.74904", changed: true });
    expect(lengthToMetresText("12.5", "m")).toEqual({ text: "12.5", changed: false });
  });
});

describe("angleToText", () => {
  it("converts gons, radians and packed DMS", () => {
    expect(angleToText("100", "gon")).toEqual({ ok: true, text: "90", changed: true });
    expect(angleToText("400", "gon")).toEqual({ ok: true, text: "360", changed: true });
    expect(angleToText(String(Math.PI / 2), "rad")).toEqual({ ok: true, text: "90", changed: true });
    expect(angleToText("45.3015", "packed-dms")).toEqual({ ok: true, text: "45.5041666667", changed: true });
  });

  it("names the field that is not below 60", () => {
    expect(angleToText("45.6015", "packed-dms")).toEqual({ ok: false, why: "the minutes part 60 is not below 60" });
    expect(angleToText("45.3075", "packed-dms")).toEqual({ ok: false, why: "the seconds part 75 is not below 60" });
  });

  it("passes GeoCalc angles through unchanged", () => {
    for (const text of ["45 30 15", "45°30′15″", "N 45 30 E", "45.504"]) {
      expect(angleToText(text, "geocalc")).toEqual({ ok: true, text, changed: false });
    }
  });

  it("reports an angle GeoCalc cannot read", () => {
    const result = angleToText("45 75 10", "geocalc");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.why).toContain("minutes");
  });
});

describe("roles", () => {
  it("covers every role used by every calculator", () => {
    const roles = new Set<string>();
    for (const calculator of CALCULATORS) {
      for (const field of calculator.fields) {
        for (const role of field.importColumns ?? []) roles.add(role);
      }
    }
    expect(roles.size).toBeGreaterThan(20);
    for (const role of roles) {
      expect(ROLE_KINDS[role], role).toBeTruthy();
      expect(roleInfo(role).role).toBe(role);
    }
  });

  it("gives an explicit list of roles the expected kind", () => {
    const expected: [string, string][] = [
      ["name", "id"],
      ["From", "id"],
      ["to", "id"],
      ["Station", "id"],
      ["Type", "text"],
      ["time", "time"],
      ["E", "easting"],
      ["Easting", "easting"],
      ["X_meas", "easting"],
      ["N", "northing"],
      ["Northing", "northing"],
      ["Y_ref", "northing"],
      ["lat", "latitude"],
      ["lon", "longitude"],
      ["Z", "elevation"],
      ["Height", "elevation"],
      ["h", "elevation"],
      ["distance", "length"],
      ["depth", "length"],
      ["chainage", "length"],
      ["offset", "length"],
      ["dx", "length"],
      ["tide", "length"],
      ["bearing", "angle"],
      ["az", "angle"],
      ["GHA", "angle"],
      ["declination", "angle"],
      ["horizontal angle", "angle"],
      ["Value", "number"],
      ["sigmaE", "number"],
      ["Area", "number"],
      ["col", "number"],
      ["dn", "number"],
      ["x", "number"],
    ];
    for (const [role, kind] of expected) expect(roleInfo(role).kind, role).toBe(kind);
    expect(roleInfo("not-a-known-role")).toEqual({ role: "not-a-known-role", kind: "number", numeric: true });
    expect(roleInfo("name").numeric).toBe(false);
    expect(roleInfo("time").numeric).toBe(false);
    expect(roleInfo("E").numeric).toBe(true);
  });

  it("suggests columns by synonym, by exact heading and by position", () => {
    const bySynonym = suggestAssignments(["name", "E", "N", "Z"], ["Point", "Easting", "Northing", "Height"], 4);
    expect(bySynonym.map((assignment) => assignment.column)).toEqual([0, 1, 2, 3]);
    expect(bySynonym.every((assignment) => assignment.confidence === "medium")).toBe(true);
    expect(bySynonym[0].length).toBeUndefined();
    expect(bySynonym[1].length).toBe("m");
    expect(bySynonym[3].length).toBe("m");

    const exact = suggestAssignments(["name", "E", "N", "Z"], ["name", "E", "N", "Z"], 4);
    expect(exact.map((assignment) => assignment.column)).toEqual([0, 1, 2, 3]);
    expect(exact.every((assignment) => assignment.confidence === "high")).toBe(true);

    const positional = suggestAssignments(["name", "E", "N", "Z"], undefined, 4);
    expect(positional.map((assignment) => assignment.column)).toEqual([0, 1, 2, 3]);
    expect(positional.every((assignment) => assignment.confidence === "low")).toBe(true);
    expect(positional[0].reason).toBe("no matching heading; taken by position");

    const short = suggestAssignments(["name", "E", "N", "Z"], undefined, 2);
    expect(short.map((assignment) => assignment.column)).toEqual([0, 1, -1, -1]);
  });

  it("gives angle roles the GeoCalc angle unit by default", () => {
    const assignments = suggestAssignments(["bearing", "distance"], ["Bearing", "Distance"], 2);
    expect(assignments[0].angle).toBe("geocalc");
    expect(assignments[0].length).toBeUndefined();
    expect(assignments[1].length).toBe("m");
  });
});

describe("buildDataset", () => {
  it("converts a European file and records every changed cell with file line numbers", () => {
    const raw = makeTable(
      [
        ["A", "1 234,5", "2 345,6", "10,5"],
        ["B", "3 456,7", "4 567,8", "20,25"],
      ],
      4,
      { header: ["Point", "E", "N", "Height"], headerLine: 1 },
    );
    raw.lines[0].line = 3;
    raw.lines[1].line = 4;
    const layout = makeLayout(
      [
        { role: "name", column: 0 },
        { role: "E", column: 1, length: "m" },
        { role: "N", column: 2, length: "m" },
        { role: "Height", column: 3, length: "m" },
      ],
      { decimal: ",", thousands: "space" },
    );

    const ds = buildDataset(raw, layout, source);
    expect(datasetToText(ds)).toBe("A, 1234.5, 2345.6, 10.5\nB, 3456.7, 4567.8, 20.25");
    expect(ds.changes).toHaveLength(6);
    expect(ds.changes[0]).toEqual({
      no: 1,
      line: 3,
      column: "E",
      old: "1 234,5",
      new: "1234.5",
      kind: "decimal-mark",
      reason: "decimal comma changed to a decimal point and thousands separators removed (confirmed format)",
    });
    expect(ds.changes[3].line).toBe(4);
    expect(ds.changes[3].no).toBe(4);
    expect(ds.problems).toEqual([]);
    expect(ds.original).toBeUndefined();
    expect(ds.rows[0].original).toEqual(["A", "1 234,5", "2 345,6", "10,5"]);
  });

  it("never lets a decimal comma through to num()", () => {
    const raw = makeTable([["A", "1,5"]], 2);
    const layout = makeLayout([{ role: "name", column: 0 }, { role: "E", column: 1, length: "m" }], { decimal: "," });
    const text = datasetToText(buildDataset(raw, layout, source));
    const value = text.split(", ")[1];
    expect(value).toBe("1.5");
    expect(num(value, "value")).toBe(1.5);
  });

  it("converts feet to metres with a change record", () => {
    const raw = makeTable([["A", "100"], ["B", "2500"]], 2);
    const layout = makeLayout([{ role: "name", column: 0 }, { role: "distance", column: 1, length: "ft" }]);
    const ds = buildDataset(raw, layout, source);
    expect(ds.rows.map((row) => row.cells[1])).toEqual(["30.48", "762"]);
    expect(ds.changes).toHaveLength(2);
    expect(ds.changes[0]).toMatchObject({ line: 2, column: "distance", old: "100", new: "30.48", kind: "unit" });
    expect(ds.changes[0].reason).toContain("feet to metres");
    expect(ds.changes[0].reason).toContain("1 ft = 0.3048 m");
  });

  it("converts gons to degrees", () => {
    const raw = makeTable([["A", "100"], ["B", "400"]], 2);
    const layout = makeLayout([{ role: "name", column: 0 }, { role: "angle", column: 1, angle: "gon" }]);
    const ds = buildDataset(raw, layout, source);
    expect(ds.rows.map((row) => row.cells[1])).toEqual(["90", "360"]);
    expect(ds.changes[0].kind).toBe("angle");
    expect(ds.changes[0].reason).toContain("gons");
  });

  it("keeps a bad value and names the row, the role and the problem", () => {
    const raw = makeTable([["A", "12abc"], ["B", "5-"]], 2);
    const layout = makeLayout([{ role: "name", column: 0 }, { role: "E", column: 1, length: "m" }], { decimal: "." });
    const ds = buildDataset(raw, layout, source);
    expect(ds.rows[0].cells[1]).toBe("12abc");
    expect(ds.rows[1].cells[1]).toBe("5-");
    expect(ds.problems).toHaveLength(2);
    expect(ds.problems[0]).toMatchObject({ line: 2, column: "E", value: "12abc", problem: "not a number" });
    expect(ds.problems[0].why).toContain("this row will stop the calculation");
    expect(ds.problems[1].value).toBe("5-");
  });

  it("reports a comma, semicolon or tab in a name", () => {
    const raw = makeTable([["A,B", "10"]], 2);
    const layout = makeLayout([{ role: "name", column: 0 }, { role: "E", column: 1, length: "m" }], { decimal: "." });
    const ds = buildDataset(raw, layout, source);
    expect(ds.problems[0]).toMatchObject({
      line: 2,
      column: "name",
      value: "A,B",
      problem: "The name contains a comma, semicolon or tab",
    });
    expect(ds.problems[0].why).toContain("wrong column");
  });

  it("reports a name that starts with a comment marker", () => {
    const raw = makeTable([["#A", "10"]], 2);
    const layout = makeLayout([{ role: "name", column: 0 }, { role: "E", column: 1, length: "m" }], { decimal: "." });
    const ds = buildDataset(raw, layout, source);
    expect(ds.problems[0]).toMatchObject({ problem: "The name starts with # or //" });
    expect(ds.problems[0].why).toContain("comment");
  });

  it("reports ragged lines and a missing column", () => {
    const ragged = makeTable([["A", "10"], ["B"]], 2);
    const raggedLayout = makeLayout([{ role: "name", column: 0 }, { role: "E", column: 1, length: "m" }], { decimal: "." });
    const ds = buildDataset(ragged, raggedLayout, source);
    expect(ds.problems.some((problem) => problem.line === 3)).toBe(true);
    expect(ds.problems[0].problem).toContain("the line has only 1 values");

    const missing = makeTable([["A", "10"]], 2);
    const missingLayout = makeLayout([{ role: "name", column: 0 }, { role: "E", column: 5, length: "m" }], { decimal: "." });
    const missingDs = buildDataset(missing, missingLayout, source);
    expect(missingDs.problems[0]).toMatchObject({ line: 2, column: "E", problem: "the line has only 2 values" });
    expect(missingDs.rows[0].cells[1]).toBe("");
  });

  it("leaves a missing cell empty and never fills it in", () => {
    const raw = makeTable([["A", "NA"]], 2);
    const layout = makeLayout([{ role: "name", column: 0 }, { role: "E", column: 1, length: "m" }], { decimal: "." });
    const ds = buildDataset(raw, layout, source);
    expect(ds.rows[0].cells[1]).toBe("");
    expect(ds.rows[0].original[1]).toBe("NA");
    expect(ds.changes).toEqual([]);
    expect(ds.problems).toEqual([]);
  });

  it("changes nothing for a clean file", () => {
    const raw = makeTable([["A", "1234.5", "7"]], 3);
    const layout = makeLayout([
      { role: "name", column: 0 },
      { role: "E", column: 1, length: "m" },
      { role: "distance", column: 2, length: "m" },
    ], { decimal: ".", thousands: "none" });
    const ds = buildDataset(raw, layout, source);
    expect(datasetToText(ds)).toBe("A, 1234.5, 7");
    expect(ds.changes).toEqual([]);
    expect(ds.problems).toEqual([]);
  });

  it("builds 10,000 rows in under 2 seconds", () => {
    const rows: string[][] = [];
    for (let i = 0; i < 10000; i++) rows.push([`P${i}`, String(i + 0.5), "1 234,5"]);
    const raw = makeTable(rows, 3);
    const layout = makeLayout([
      { role: "name", column: 0 },
      { role: "E", column: 1, length: "m" },
      { role: "N", column: 2, length: "m" },
    ], { decimal: ",", thousands: "space" });
    const started = Date.now();
    const ds = buildDataset(raw, layout, source);
    const elapsed = Date.now() - started;
    expect(ds.rows).toHaveLength(10000);
    expect(elapsed).toBeLessThan(2000);
  });
});

describe("presets", () => {
  function memoryStorage() {
    const map = new Map<string, string>();
    return {
      getItem: (key: string) => (map.has(key) ? map.get(key) ?? null : null),
      setItem: (key: string, value: string) => {
        map.set(key, String(value));
      },
      removeItem: (key: string) => {
        map.delete(key);
      },
    };
  }

  const layout = makeLayout([
    { role: "name", column: 0 },
    { role: "E", column: 1, length: "m" },
  ], { decimal: ".", thousands: "none" });

  it("saves, lists, refuses a duplicate, overwrites and removes", () => {
    const store = new PresetStore(memoryStorage());
    const preset = presetFromLayout("Site A", layout, { calculatorId: "cogo-join", header: ["Point", "E"], columnCount: 2 });
    expect(store.save(preset)).toEqual({ ok: true });
    expect(store.list()).toMatchObject({ presets: [{ name: "Site A", version: 1 }], skipped: 0 });

    const again = store.save(presetFromLayout("site a", layout));
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error).toContain("already exists");

    expect(store.save(presetFromLayout("site a", layout), { overwrite: true })).toEqual({ ok: true });
    expect(store.list().presets).toHaveLength(1);
    expect(store.remove("SITE A")).toBe(true);
    expect(store.list().presets).toHaveLength(0);
    expect(store.remove("SITE A")).toBe(false);
  });

  it("refuses an empty name and a name over 60 characters", () => {
    const store = new PresetStore(memoryStorage());
    const empty = store.save(presetFromLayout("   ", layout));
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toContain("name");

    const long = store.save(presetFromLayout("x".repeat(61), layout));
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.error).toContain("60");
  });

  it("exports and imports presets", () => {
    const first = new PresetStore(memoryStorage());
    first.save(presetFromLayout("One", layout, { header: ["Point", "E"], columnCount: 2 }));
    first.save(presetFromLayout("Two", layout, { header: ["Name", "East"], columnCount: 2 }));
    const json = first.exportJson();

    const second = new PresetStore(memoryStorage());
    expect(second.importJson(json)).toEqual({ imported: 2, skipped: 0 });
    expect(second.list().presets.map((preset) => preset.name)).toEqual(["One", "Two"]);
    expect(second.importJson(json, { overwrite: true })).toEqual({ imported: 2, skipped: 0 });
    expect(second.importJson(json)).toEqual({ imported: 0, skipped: 2 });
  });

  it("survives garbage, wrong versions, wrong types and huge strings", () => {
    const store = new PresetStore(memoryStorage());
    const garbage = store.importJson("{not json");
    expect(garbage.imported).toBe(0);
    expect(garbage.skipped).toBe(1);
    if (garbage.error) expect(garbage.error).not.toMatch(/undefined|NaN/);

    expect(store.importJson('{"version": 2, "name": "x"}')).toMatchObject({ imported: 0, skipped: 1 });
    expect(store.importJson('[{"version": 1}]')).toMatchObject({ imported: 0, skipped: 1 });

    const huge = {
      version: 1,
      name: "Huge",
      createdAt: "2026-12-08T00:00:00.000Z",
      roles: ["x".repeat(300)],
      format: layout.format,
      columnCount: 2,
      assignments: [{ role: "name", column: 0 }],
      crs: "none",
    };
    expect(store.importJson(JSON.stringify([huge]))).toMatchObject({ imported: 0, skipped: 1 });

    const broken = new PresetStore({ ...memoryStorage(), getItem: () => "{oops" });
    expect(broken.list()).toMatchObject({ presets: [], skipped: 1 });
  });

  it("caps the stored list at 200 presets", () => {
    const store = new PresetStore(memoryStorage());
    const many = Array.from({ length: 201 }, (_, index) => presetFromLayout(`P${index}`, layout));
    const result = store.importJson(JSON.stringify(many));
    expect(result.imported).toBe(200);
    expect(result.skipped).toBe(1);
    expect(store.list().presets).toHaveLength(200);
  });

  it("applies a preset to a file whose columns are in a different order", () => {
    const preset = presetFromLayout("Order", layout, { header: ["Point", "E"], columnCount: 2 });
    const applied = applyPreset(preset, ["E", "Point"], 2);
    expect(applied.layout.assignments.map((assignment) => assignment.column)).toEqual([1, 0]);
    expect(applied.fitScore).toBe(1);
    expect(applied.notes.join(" ")).toContain("heading");
    expect(applied.layout.confirmed).toEqual({ columns: false, units: false, crs: false });
    expect(applied.layout.format.encoding).toBe("utf-8");
  });

  it("applies a preset to a file without a header by position and says so", () => {
    const preset = presetFromLayout("No header", layout, { columnCount: 2 });
    const applied = applyPreset(preset, undefined, 2);
    expect(applied.layout.assignments.map((assignment) => assignment.column)).toEqual([0, 1]);
    expect(applied.notes.join(" ")).toContain("no header");
    expect(applied.fitScore).toBe(0);
  });

  it("ranks presets with the same roles, header signature first", () => {
    const a = presetFromLayout("A", layout, { calculatorId: "cogo-join", header: ["Point", "E"], columnCount: 2 });
    const b = presetFromLayout("B", layout, { header: ["Name", "East"], columnCount: 2 });
    const otherRoles = makeLayout([{ role: "bearing", column: 0 }, { role: "distance", column: 1 }]);
    const c = presetFromLayout("C", otherRoles, { header: ["Point", "E"], columnCount: 2 });
    const ranked = rankPresets([b, c, a], "cogo-join", ["name", "E"], ["Point", "E"], 2);
    expect(ranked.map((preset) => preset.name)).toEqual(["A", "B"]);
  });
});
