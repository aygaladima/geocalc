import { describe, expect, it } from "vitest";
import type { ChangeRecord, ColumnAssignment, ImportedDataset, ParseProblem } from "../src/lib/dataio/types";
import {
  allTicksDone,
  applicableTicks,
  columnLabel,
  crsLabel,
  crsOptions,
  editedLine,
  emptyTicks,
  kindWords,
  livePreview,
  moreLine,
  nextRule,
  problemLines,
  provenanceLine,
  separatorGuessLine,
  stepTitle,
  summarizeChanges,
} from "../src/ui/importWizardLogic";

const format = {
  encoding: "utf-8" as const,
  separator: "semicolon" as const,
  decimal: "," as const,
  thousands: "none" as const,
  hasHeader: true,
  skipLines: 0,
  commentPrefixes: ["#", "//"],
  missingTokens: ["", "-", "–", "NA", "N/A", "null"],
};

function dataset(over: Partial<ImportedDataset> = {}): ImportedDataset {
  return {
    source: { fileName: "points.csv", size: 120, sha256: "abcdef1234567890ffff", importedAt: "2026-12-08T00:00:00.000Z" },
    layout: { format, assignments: [{ role: "E", column: 1, length: "m" }], crs: "none", confirmed: { columns: true, units: true, crs: true } },
    roles: ["E"],
    rows: [{ line: 2, cells: ["1000.5"], original: ["1000,5"] }],
    changes: [],
    problems: [],
    ignored: [],
    ...over,
  };
}

describe("import wizard logic", () => {
  it("blocks Next on step 1 until a file is chosen", () => {
    expect(nextRule(1, false, undefined, 0, ["E"], [])).toEqual({ blocked: true, reason: "Choose a file first." });
    expect(nextRule(1, true, undefined, 1, ["E"], [{ role: "E", column: 0 }]).blocked).toBe(false);
    expect(stepTitle(2)).toBe("Step 2 of 4: Format");
  });

  it("blocks Next on step 2 while there is damage or no data rows", () => {
    const damage = { kind: "unterminated-quote" as const, line: 3, message: "A quote is never closed." };
    expect(nextRule(2, true, damage, 4, ["E"], []).blocked).toBe(true);
    expect(nextRule(2, true, undefined, 0, ["E"], []).blocked).toBe(true);
    expect(nextRule(2, true, undefined, 4, ["E"], []).blocked).toBe(false);
  });

  it("blocks Next on step 3 when no column is chosen", () => {
    const assignments: ColumnAssignment[] = [{ role: "E", column: -1 }];
    expect(nextRule(3, true, undefined, 4, ["E"], assignments)).toEqual({
      blocked: true,
      reason: "Choose at least one file column.",
    });
    expect(nextRule(3, true, undefined, 4, ["E"], [{ role: "E", column: 0 }]).blocked).toBe(false);
    expect(nextRule(3, true, undefined, 4, [], []).blocked).toBe(false);
  });

  it("requires every applicable confirmation and no others", () => {
    expect(applicableTicks([{ role: "name", column: 0 }, { role: "E", column: 1 }])).toEqual({ columns: true, units: true, crs: false });
    expect(applicableTicks([{ role: "name", column: 0 }, { role: "E", column: 1 }, { role: "N", column: 2 }])).toEqual({
      columns: true,
      units: true,
      crs: true,
    });
    expect(applicableTicks([{ role: "lat", column: 0 }, { role: "lon", column: 1 }])).toEqual({ columns: true, units: true, crs: true });
    expect(applicableTicks([])).toEqual({ columns: false, units: false, crs: false });

    const applicable = { columns: true, units: true, crs: false };
    expect(allTicksDone(emptyTicks(), applicable)).toBe(false);
    expect(allTicksDone({ columns: true, units: false, crs: false }, applicable)).toBe(false);
    expect(allTicksDone({ columns: true, units: true, crs: false }, applicable)).toBe(true);
    expect(allTicksDone({ columns: true, units: true, crs: true }, applicable)).toBe(true);
  });

  it("marks changed cells in the live preview", () => {
    const ds = dataset({
      rows: [
        { line: 2, cells: ["1000.5"], original: ["1000,5"] },
        { line: 3, cells: ["7"], original: ["7"] },
      ],
    });
    expect(livePreview(ds)).toEqual([
      { line: 2, cells: ["1000.5"], changed: [true] },
      { line: 3, cells: ["7"], changed: [false] },
    ]);
  });

  it("lists problems with line, column, value and reason, then cuts off", () => {
    const problems: ParseProblem[] = Array.from({ length: 25 }, (_, index) => ({
      line: index + 2,
      column: "E",
      value: `x${index}`,
      problem: "not a number",
      why: "this row will stop the calculation until the value is fixed",
    }));
    const result = problemLines(problems);
    expect(result.lines).toHaveLength(20);
    expect(result.hidden).toBe(5);
    expect(result.lines[0]).toBe(
      'line 2, column "E", value "x0": not a number. this row will stop the calculation until the value is fixed',
    );
    expect(moreLine(result.hidden)).toBe("and 5 more");
  });

  it("groups changes by kind with a count and three examples", () => {
    const changes: ChangeRecord[] = [
      { no: 1, line: 2, column: "E", old: "1,5", new: "1.5", kind: "decimal-mark", reason: "decimal comma" },
      { no: 2, line: 3, column: "E", old: "2,5", new: "2.5", kind: "decimal-mark", reason: "decimal comma" },
      { no: 3, line: 4, column: "E", old: "3,5", new: "3.5", kind: "decimal-mark", reason: "decimal comma" },
      { no: 4, line: 5, column: "E", old: "4,5", new: "4.5", kind: "decimal-mark", reason: "decimal comma" },
      { no: 5, line: 6, column: "distance", old: "100", new: "30.48", kind: "unit", reason: "feet" },
    ];
    const groups = summarizeChanges(changes);
    expect(groups.map((group) => group.kind)).toEqual(["decimal-mark", "unit"]);
    expect(groups[0].count).toBe(4);
    expect(groups[0].examples).toEqual(["1,5 → 1.5, line 2", "2,5 → 2.5, line 3", "3,5 → 3.5, line 4"]);
    expect(groups[1].examples).toEqual(["100 → 30.48, line 6"]);
  });

  it("offers projected systems for easting and northing and geographic ones for latitude and longitude", () => {
    const projected = crsOptions(["easting", "northing"]).map((option) => option.key);
    expect(projected[0]).toBe("local");
    expect(projected).toContain("EPSG:32631");
    expect(projected).toContain("EPSG:26391");
    expect(projected).not.toContain("EPSG:4326");

    const geographic = crsOptions(["latitude", "longitude"]).map((option) => option.key);
    expect(geographic[0]).toBe("local");
    expect(geographic).toContain("EPSG:4326");
    expect(geographic).toContain("EPSG:4263");
    expect(geographic).not.toContain("EPSG:32631");

    expect(crsOptions(["length"])).toEqual([]);
    expect(crsOptions(["easting"])).toEqual([]);
  });

  it("shows an UNVERIFIED system in words", () => {
    expect(crsLabel({ name: "Test grid", epsg: "EPSG:9999", status: "UNVERIFIED" })).toBe("Test grid (EPSG:9999) — UNVERIFIED");
    expect(crsLabel({ name: "Test grid", epsg: "EPSG:9999", status: "VERIFIED" })).toBe("Test grid (EPSG:9999)");
  });

  it("writes the provenance and edited lines", () => {
    expect(provenanceLine(dataset())).toBe(
      "Imported from points.csv · 1 rows · SHA-256 abcdef12 · 0 values converted · coordinate system none",
    );
    expect(provenanceLine(dataset({ layout: { format, assignments: [], crs: "EPSG:32631", confirmed: { columns: true, units: true, crs: true } } }))).toContain(
      "coordinate system WGS 84 / UTM zone 31N",
    );
    expect(editedLine("points.csv")).toBe("Edited after import (points.csv)");
  });

  it("names roles and columns in words", () => {
    expect(kindWords("easting")).toBe("grid coordinate");
    expect(kindWords("number")).toBe("number");
    expect(columnLabel(1, ["Point", "Easting"], ["A", "1000.5"])).toBe("2: Easting  (1000.5)");
    expect(columnLabel(0, undefined, undefined)).toBe("1: Column 1");
  });

  it("describes the detected format with its confidence", () => {
    expect(
      separatorGuessLine({
        choice: format,
        separatorConfidence: "high",
        decimalConfidence: "medium",
        headerConfidence: "low",
        notes: [],
      }),
    ).toBe("Fields are separated by semicolons: high confidence");
  });
});
