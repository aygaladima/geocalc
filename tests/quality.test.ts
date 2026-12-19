// Deterministic data-quality rules: the same file must always give the same
// findings, each with a severity and a remedy.
import { describe, expect, it } from "vitest";
import { checkImportedDataset } from "../src/domain/quality";
import type { ImportedDataset } from "../src/lib/dataio/types";

const format = {
  encoding: "utf-8" as const,
  separator: "comma" as const,
  decimal: "." as const,
  thousands: "none" as const,
  hasHeader: true,
  skipLines: 0,
  commentPrefixes: ["#", "//"],
  missingTokens: ["", "-", "–", "NA", "N/A", "null"],
};

function dataset(over: Partial<ImportedDataset> = {}): ImportedDataset {
  return {
    source: { fileName: "points.csv", size: 100, sha256: "a".repeat(64), importedAt: "2026-12-09T00:00:00.000Z" },
    layout: {
      format,
      assignments: [
        { role: "Point", column: 0, confidence: "high", reason: "name" },
        { role: "Easting", column: 1, confidence: "high", reason: "number" },
        { role: "Northing", column: 2, confidence: "high", reason: "number" },
      ],
      crs: "EPSG:32632",
      confirmed: { columns: true, units: true, crs: true },
    },
    roles: ["Point", "Easting", "Northing"],
    rows: [
      { line: 2, cells: ["A", "1000", "2000"], original: ["A", "1000", "2000"] },
      { line: 3, cells: ["B", "1010", "2010"], original: ["B", "1010", "2010"] },
    ],
    changes: [],
    problems: [],
    ignored: { lines: [], comments: [], blanks: 0 },
    ...over,
  };
}

describe("data quality rules", () => {
  it("reports nothing for a clean file", () => {
    expect(checkImportedDataset(dataset())).toEqual([]);
  });

  it("flags a repeated identifier and says what to do", () => {
    const ds = dataset({
      rows: [
        { line: 2, cells: ["A", "1000", "2000"], original: ["A", "1000", "2000"] },
        { line: 3, cells: ["A", "1010", "2010"], original: ["A", "1010", "2010"] },
      ],
    });
    const findings = checkImportedDataset(ds);
    const repeat = findings.find((f) => f.id === "repeated-identifier");
    expect(repeat?.severity).toBe("warning");
    expect(repeat?.message).toContain("“A”");
    expect(repeat?.remedy).toMatch(/unique name/i);
  });

  it("separates a mostly empty column (error) from a partly empty one (warning)", () => {
    const mostly = dataset({
      rows: [
        { line: 2, cells: ["A", "", "2000"], original: ["A", "", "2000"] },
        { line: 3, cells: ["B", "", "2010"], original: ["B", "", "2010"] },
      ],
    });
    expect(checkImportedDataset(mostly).find((f) => f.id === "mostly-missing-Easting")?.severity).toBe("error");

    const partly = dataset({
      rows: [
        { line: 2, cells: ["A", "1000", "2000"], original: ["A", "1000", "2000"] },
        { line: 3, cells: ["B", "", "2010"], original: ["B", "", "2010"] },
        { line: 4, cells: ["C", "1020", "2020"], original: ["C", "1020", "2020"] },
        { line: 5, cells: ["D", "1030", "2030"], original: ["D", "1030", "2030"] },
      ],
    });
    expect(checkImportedDataset(partly).find((f) => f.id === "some-missing-Easting")?.severity).toBe("warning");
  });

  it("flags coordinates with no coordinate system", () => {
    const ds = dataset();
    ds.layout.crs = "none";
    const finding = checkImportedDataset(ds).find((f) => f.id === "coordinates-without-crs");
    expect(finding?.severity).toBe("warning");
    expect(finding?.remedy).toMatch(/coordinate system/i);
  });

  it("says plainly when a file has fewer than two rows", () => {
    const ds = dataset({ rows: [{ line: 2, cells: ["A", "1000", "2000"], original: ["A", "1000", "2000"] }] });
    expect(checkImportedDataset(ds).find((f) => f.id === "too-few-rows")?.severity).toBe("info");
  });
});
