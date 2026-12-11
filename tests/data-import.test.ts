import { describe, expect, it } from "vitest";
import {
  detectDecimalSeparator,
  detectDelimiter,
  detectHeader,
  looksNumeric,
  normalizeNumberCell,
  parseDelimited,
} from "../src/lib/dataImport";

describe("detectDelimiter", () => {
  it("detects commas, semicolons, tabs, pipes and spaces", () => {
    expect(detectDelimiter("Name,Easting,Northing\nA,100,200\nB,300,400")).toBe(",");
    expect(detectDelimiter("Name;Easting;Northing\nA;100;200\nB;300;400")).toBe(";");
    expect(detectDelimiter("Name\tEasting\tNorthing\nA\t100\t200\nB\t300\t400")).toBe("\t");
    expect(detectDelimiter("Name|Easting|Northing\nA|100|200\nB|300|400")).toBe("|");
    expect(detectDelimiter("Name Easting Northing\nA 100 200\nB 300 400")).toBe(" ");
  });

  it("does not count delimiters inside quoted cells", () => {
    expect(detectDelimiter('"A, B",100,200\n"C, D",300,400')).toBe(",");
    expect(detectDelimiter('Name\tE\tN\n"A, B"\t100\t200')).toBe("\t");
  });

  it("treats a comma between digits as a decimal point when semicolons are present", () => {
    expect(detectDelimiter("Name;E;N\nA;1,5;2,5\nB;3,5;4,5")).toBe(";");
  });

  it("falls back to spaces for aligned text and commas for a single column", () => {
    expect(detectDelimiter("Name Easting Northing\nA 100 200")).toBe(" ");
    expect(detectDelimiter("A\nB\nC")).toBe(",");
    expect(detectDelimiter("")).toBe(",");
  });

  it("ignores comment lines when counting", () => {
    expect(detectDelimiter("# Name, Easting\nA,100\nB,200")).toBe(",");
  });
});

describe("detectHeader", () => {
  it("recognises labels followed by numbers", () => {
    expect(detectHeader([["Name", "Easting", "Northing"], ["A", "100", "200"]]).header).toBe(true);
  });

  it("treats a first row of numbers as data", () => {
    expect(detectHeader([["1", "2"], ["3", "4"]]).header).toBe(false);
  });

  it("uses header vocabulary when every column is text", () => {
    expect(detectHeader([["Point name", "Remark"], ["A", "ok"], ["B", "missing"]]).header).toBe(true);
    expect(detectHeader([["A", "B"], ["C", "D"]]).header).toBe(false);
  });

  it("needs at least two rows", () => {
    expect(detectHeader([["Name", "Easting"]]).header).toBe(false);
  });
});

describe("detectDecimalSeparator", () => {
  it("detects decimal commas and decimal points", () => {
    expect(detectDecimalSeparator([["1,5"], ["2,5"]], ";")).toBe(",");
    expect(detectDecimalSeparator([["1.5"], ["2.5"]], ",")).toBe(".");
  });

  it("handles thousands separators", () => {
    expect(detectDecimalSeparator([["1,234.5"]], ",")).toBe(".");
    expect(detectDecimalSeparator([["1.234,56"]], ";")).toBe(",");
  });

  it("sees a comma inside a quoted cell of a comma file as a decimal comma", () => {
    expect(detectDecimalSeparator([["1,5"]], ",")).toBe(",");
  });
});

describe("looksNumeric and normalizeNumberCell", () => {
  it("recognises numbers in the supported notations", () => {
    expect(looksNumeric("123")).toBe(true);
    expect(looksNumeric("-1.5")).toBe(true);
    expect(looksNumeric("1,234.5")).toBe(true);
    expect(looksNumeric("1.234,56")).toBe(true);
    expect(looksNumeric("A 100")).toBe(false);
    expect(looksNumeric("")).toBe(false);
  });

  it("converts decimal commas and removes thousands separators", () => {
    expect(normalizeNumberCell("1,5", ",")).toBe("1.5");
    expect(normalizeNumberCell("1.234,56", ",")).toBe("1234.56");
    expect(normalizeNumberCell("1,234", ",")).toBe("1234");
    expect(normalizeNumberCell("1,234.5", ".")).toBe("1234.5");
    expect(normalizeNumberCell("Plot 1", ",")).toBe("Plot 1");
  });
});

describe("parseDelimited", () => {
  it("handles a BOM, CRLF and quoted cells with commas", () => {
    const r = parseDelimited("\uFEFFName,Easting,Northing\r\n\"A, B\",100,200\r\nC,300,400");
    expect(r.delimiter).toBe(",");
    expect(r.header).toEqual(["Name", "Easting", "Northing"]);
    expect(r.rows).toEqual([
      { line: 2, cells: ["A, B", "100", "200"] },
      { line: 3, cells: ["C", "300", "400"] },
    ]);
  });

  it("handles doubled quotes and newlines inside quoted cells", () => {
    const r = parseDelimited('Name,Note\nA,"He said ""hi"""\nB,"line one\nline two"');
    expect(r.header).toEqual(["Name", "Note"]);
    expect(r.rows[0].cells).toEqual(["A", 'He said "hi"']);
    expect(r.rows[1].cells).toEqual(["B", "line one\nline two"]);
    expect(r.rows[1].line).toBe(3);
  });

  it("keeps original line numbers and skips blank and comment lines", () => {
    const r = parseDelimited("# a comment\n\nA,1\nB,2\n// another\nC,3");
    expect(r.rows.map((x) => x.line)).toEqual([3, 4, 6]);
  });

  it("parses tab-separated and space-aligned text", () => {
    expect(parseDelimited("Name\tE\tN\nA\t100\t200").rows[0].cells).toEqual(["A", "100", "200"]);
    expect(parseDelimited("Name E N\nA 100 200").rows[0].cells).toEqual(["A", "100", "200"]);
  });

  it("accepts explicit delimiter and header overrides", () => {
    const r = parseDelimited("A;B;C\n1;2;3", { delimiter: ";", header: false });
    expect(r.header).toBeNull();
    expect(r.rows).toEqual([{ line: 1, cells: ["A", "B", "C"] }, { line: 2, cells: ["1", "2", "3"] }]);
    const h = parseDelimited("1,2,3\n4,5,6", { header: true });
    expect(h.header).toEqual(["1", "2", "3"]);
    expect(h.rows).toEqual([{ line: 2, cells: ["4", "5", "6"] }]);
  });

  it("detects decimal commas and can force a decimal separator", () => {
    expect(parseDelimited("Name;E;N\nA;1,5;2,5").decimal).toBe(",");
    expect(parseDelimited("A;1;2", { decimal: "." }).decimal).toBe(".");
  });

  it("warns about ragged rows and reports the widest row", () => {
    const r = parseDelimited("A,B,C\n1,2\n3,4,5");
    expect(r.columns).toBe(3);
    expect(r.warnings.join(" ")).toMatch(/different number of cells/);
    expect(r.warnings.join(" ")).toMatch(/line 2/);
  });

  it("returns no rows for empty text", () => {
    const r = parseDelimited("   \n\n");
    expect(r.rows).toEqual([]);
    expect(r.columns).toBe(0);
  });
});

describe("suggestMapping", () => {
  it("maps exact header names in order", async () => {
    const { suggestMapping } = await import("../src/lib/dataImport");
    expect(suggestMapping(["Name", "Easting", "Northing"], ["Name", "Easting", "Northing"], 3)).toEqual([0, 1, 2]);
  });

  it("maps synonyms, units and shuffled columns", async () => {
    const { suggestMapping } = await import("../src/lib/dataImport");
    expect(suggestMapping(["Point", "E (m)", "N (m)"], ["Name", "Easting", "Northing"], 3)).toEqual([0, 1, 2]);
    expect(suggestMapping(["Northing", "Name", "Easting"], ["Name", "Easting", "Northing"], 3)).toEqual([1, 2, 0]);
    expect(suggestMapping(["STN", "EAST", "NORTH", "RL"], ["Name", "Easting", "Northing", "Height"], 4)).toEqual([0, 1, 2, 3]);
  });

  it("is case-insensitive and ignores punctuation", async () => {
    const { suggestMapping } = await import("../src/lib/dataImport");
    expect(suggestMapping(["point name", "easting (m)", "northing (m)"], ["Name", "Easting", "Northing"], 3)).toEqual([0, 1, 2]);
  });

  it("falls back to position when there is no header", async () => {
    const { suggestMapping } = await import("../src/lib/dataImport");
    expect(suggestMapping(null, ["Name", "Easting", "Northing"], 3)).toEqual([0, 1, 2]);
    expect(suggestMapping(null, ["Name", "Easting", "Northing"], 2)).toEqual([0, 1, -1]);
  });

  it("never uses one column for two fields", async () => {
    const { suggestMapping } = await import("../src/lib/dataImport");
    const map = suggestMapping(["E", "E"], ["Easting", "Northing"], 2);
    expect(new Set(map.filter((c) => c >= 0)).size).toBe(map.filter((c) => c >= 0).length);
  });

  it("leaves a role unmapped when there is no spare column", async () => {
    const { suggestMapping } = await import("../src/lib/dataImport");
    expect(suggestMapping(["Name"], ["Name", "Easting"], 1)).toEqual([0, -1]);
  });
});

describe("validateMapping", () => {
  const rows = [
    { line: 2, cells: ["A", "100", "200"] },
    { line: 3, cells: ["B", "", "400"] },
    { line: 4, cells: ["", "", ""] },
  ];

  it("reports empty cells with their original line numbers", async () => {
    const { validateMapping } = await import("../src/lib/dataImport");
    const v = validateMapping(rows, [0, 1, 2], ["Name", "Easting", "Northing"], 3);
    expect(v.errors).toEqual([]);
    expect(v.emptyCells).toBe(1);
    expect(v.warnings.join(" ")).toMatch(/Row 3: "Easting" is empty/);
    expect(v.warnings.join(" ")).toMatch(/Row 4 is empty in every mapped column/);
  });

  it("refuses a column used twice and a column that does not exist", async () => {
    const { validateMapping } = await import("../src/lib/dataImport");
    const twice = validateMapping(rows, [0, 0, 2], ["Name", "Easting", "Northing"], 3);
    expect(twice.errors.join(" ")).toMatch(/Column 1 is used for Name and Easting/);
    const missing = validateMapping(rows, [0, 1, 5], ["Name", "Easting", "Northing"], 3);
    expect(missing.errors.join(" ")).toMatch(/column 6/);
  });

  it("does not demand a column when the field takes raw text", async () => {
    const { validateMapping } = await import("../src/lib/dataImport");
    const v = validateMapping([{ line: 1, cells: ["$GPGGA,123519"] }], [], [], 1);
    expect(v.errors).toEqual([]);
  });

  it("refuses an empty mapping or empty data", async () => {
    const { validateMapping } = await import("../src/lib/dataImport");
    expect(validateMapping(rows, [-1, -1, -1], ["Name", "Easting", "Northing"], 3).errors.join(" ")).toMatch(/at least one column/);
    expect(validateMapping([], [0, 1, 2], ["Name", "Easting", "Northing"], 3).errors.join(" ")).toMatch(/no data rows/);
  });

  it("refuses data where every mapped row is empty", async () => {
    const { validateMapping } = await import("../src/lib/dataImport");
    const v = validateMapping([{ line: 2, cells: ["", ""] }], [0, 1], ["Name", "Easting"], 2);
    expect(v.errors.join(" ")).toMatch(/Every row is empty/);
  });

  it("warns about ragged rows", async () => {
    const { validateMapping } = await import("../src/lib/dataImport");
    const v = validateMapping([
      { line: 2, cells: ["A", "1"] },
      { line: 3, cells: ["B", "2", "3"] },
    ], [0, 1, 2], ["Name", "Easting", "Northing"], 3);
    expect(v.raggedRows).toBe(1);
    expect(v.warnings.join(" ")).toMatch(/different number of cells/);
  });
});

describe("toImportText", () => {
  it("writes the mapped columns and converts decimal commas", async () => {
    const { toImportText } = await import("../src/lib/dataImport");
    const r = toImportText([{ line: 2, cells: ["A", "1,5", "2,5"] }], [0, 1, 2], { decimal: "," });
    expect(r.text).toBe("A, 1.5, 2.5");
    expect(r.skipped).toBe(0);
  });

  it("removes thousands separators and leaves text alone", async () => {
    const { toImportText } = await import("../src/lib/dataImport");
    const r = toImportText([{ line: 2, cells: ["A", "1,234.5", "1.234,56"] }], [0, 1, 2], { decimal: "." });
    expect(r.text).toBe("A, 1234.5, 1.234,56");
  });

  it("skips rows that are empty in every mapped column", async () => {
    const { toImportText } = await import("../src/lib/dataImport");
    const r = toImportText([
      { line: 2, cells: ["", "", ""] },
      { line: 3, cells: ["A", "1", "2"] },
    ], [0, 1, 2]);
    expect(r.text).toBe("A, 1, 2");
    expect(r.skipped).toBe(1);
  });

  it("replaces commas and tabs inside a cell so the calculator still sees the right columns", async () => {
    const { toImportText } = await import("../src/lib/dataImport");
    const r = toImportText([{ line: 2, cells: ["Plot 1, Phase 2", "100", "200"] }], [0, 1, 2]);
    expect(r.text).toBe("Plot 1 Phase 2, 100, 200");
    expect(r.replaced).toBe(1);
  });
});

describe("detectFormat", () => {
  it("summarises the detected format", async () => {
    const { detectFormat } = await import("../src/lib/dataImport");
    expect(detectFormat("Name;E;N\nA;1,5;2,5")).toEqual({
      delimiter: ";",
      quote: '"',
      header: true,
      decimal: ",",
      columns: 3,
      rows: 1,
    });
  });
});
