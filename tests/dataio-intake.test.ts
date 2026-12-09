import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decodeBytes } from "../src/lib/dataio/decode";
import { defaultChoice, detectFormat } from "../src/lib/dataio/detect";
import { openBytes } from "../src/lib/dataio/intake";
import { parseTable } from "../src/lib/dataio/parse";
import { sha256Hex } from "../src/lib/dataio/sha256";
import { checkFile } from "../src/lib/dataio/sniff";
import type { FormatChoice } from "../src/lib/dataio/types";

const enc = (text: string) => new TextEncoder().encode(text);
const choice = (over: Partial<FormatChoice> = {}): FormatChoice => ({ ...defaultChoice("utf-8"), ...over });

function utf16le(text: string, bom = true): Uint8Array {
  const bytes = new Uint8Array((bom ? 2 : 0) + text.length * 2);
  if (bom) { bytes[0] = 0xff; bytes[1] = 0xfe; }
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes[(bom ? 2 : 0) + i * 2] = code & 0xff;
    bytes[(bom ? 2 : 0) + i * 2 + 1] = code >> 8;
  }
  return bytes;
}

function utf16be(text: string, bom = true): Uint8Array {
  const bytes = new Uint8Array((bom ? 2 : 0) + text.length * 2);
  if (bom) { bytes[0] = 0xfe; bytes[1] = 0xff; }
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes[(bom ? 2 : 0) + i * 2] = code >> 8;
    bytes[(bom ? 2 : 0) + i * 2 + 1] = code & 0xff;
  }
  return bytes;
}

/** Deterministic pseudo-random generator, so a failing test fails the same way twice. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("sha256Hex", () => {
  it("matches the standard vectors", () => {
    expect(sha256Hex(new Uint8Array(0))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex(enc("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex(enc("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"))).toBe("248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    const million = new Uint8Array(1_000_000).fill(0x61);
    expect(sha256Hex(million)).toBe("cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
  });

  it("matches Node crypto for every length from 0 to 130 and for 1 MB", () => {
    for (let length = 0; length <= 130; length++) {
      const bytes = randomBytes(length);
      expect(sha256Hex(new Uint8Array(bytes)), `length ${length}`).toBe(createHash("sha256").update(bytes).digest("hex"));
    }
    const big = randomBytes(1_000_000);
    expect(sha256Hex(new Uint8Array(big))).toBe(createHash("sha256").update(big).digest("hex"));
  });
});

describe("decodeBytes", () => {
  it("reads UTF-8, UTF-8 with BOM, and UTF-16 with BOM", () => {
    expect(decodeBytes(enc("abc"))).toEqual({ text: "abc", encoding: "utf-8", notes: [] });
    expect(decodeBytes(enc("\uFEFFabc"))).toEqual({ text: "abc", encoding: "utf-8-bom", notes: [] });
    expect(decodeBytes(utf16le("name,E\nA,1"))).toEqual({ text: "name,E\nA,1", encoding: "utf-16le", notes: [] });
    expect(decodeBytes(utf16be("name,E\nA,1"))).toEqual({ text: "name,E\nA,1", encoding: "utf-16be", notes: [] });
  });

  it("reads Windows-1252 and adds the note", () => {
    const bytes = new Uint8Array([0x34, 0x35, 0xb0, 0x33, 0x30, 0x27, 0x31, 0x35, 0x22, 0x20, 0xe9, 0x20, 0xb2]);
    const decoded = decodeBytes(bytes);
    expect(decoded.encoding).toBe("windows-1252");
    expect(decoded.text).toContain("°");
    expect(decoded.text).toContain("é");
    expect(decoded.text).toContain("²");
    expect(decoded.notes).toEqual(["This file is not UTF-8, so it was read as Windows-1252 (Western European). If symbols such as ° look wrong, tell us."]);
  });

  it("never throws on arbitrary bytes", () => {
    const random = seeded(7);
    for (let i = 0; i < 100; i++) {
      const bytes = new Uint8Array(Math.floor(random() * 50));
      for (let j = 0; j < bytes.length; j++) bytes[j] = Math.floor(random() * 256);
      expect(() => decodeBytes(bytes)).not.toThrow();
    }
  });
});

describe("checkFile", () => {
  it("returns the exact rejection words", () => {
    expect(checkFile("x.csv", new Uint8Array(0))).toEqual({
      kind: "empty", message: "This file is empty.", hint: "Choose a file that contains rows of data.",
    });
    expect(checkFile("x.csv", enc("   \n\t"))).toEqual({
      kind: "empty", message: "This file is empty.", hint: "Choose a file that contains rows of data.",
    });
    expect(checkFile("x.csv", new Uint8Array(26_214_401))).toEqual({
      kind: "too-large",
      message: "This file is larger than 25 MB, which is too large to import safely.",
      hint: "Split it into smaller files, or remove columns and rows you do not need.",
    });
    expect(checkFile("x.xlsx", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]))).toEqual({
      kind: "excel", message: "This is an Excel workbook, not a CSV or TXT file.",
      hint: "Open it in Excel, choose File, Save As, CSV (comma delimited), then import that file.",
    });
    expect(checkFile("x.zip", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]))).toEqual({
      kind: "zip", message: "This is a compressed (zip) file.", hint: "Extract it first, then choose the CSV or TXT file inside.",
    });
    expect(checkFile("x.csv", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toEqual({
      kind: "excel", message: "This is an old Excel (.xls) file, not a CSV or TXT file.",
      hint: "Open it in Excel, choose File, Save As, CSV (comma delimited), then import that file.",
    });
    expect(checkFile("x.csv", enc("%PDF-1.4"))).toEqual({
      kind: "pdf", message: "This is a PDF document, not a data file.", hint: "Export the table from the program that made it as CSV or TXT.",
    });
    expect(checkFile("x.csv", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toEqual({
      kind: "image", message: "This is an image, not a data file.", hint: "Choose a CSV or TXT file with the numbers.",
    });
    expect(checkFile("x.csv", new Uint8Array([0x41, 0x00, 0x42]))).toEqual({
      kind: "binary",
      message: "This is not a text file: it contains binary data, so it may be damaged or in an unsupported format.",
      hint: "GeoCalc reads CSV and TXT text files. Export your data again as CSV or TXT.",
    });
    expect(checkFile("x.csv", enc("  0\nSECTION\n  2\nHEADER"))).toEqual({
      kind: "dxf", message: "This is a DXF drawing. DXF import is planned but is not available yet.",
      hint: "Export the point list from your CAD program as CSV or TXT.",
    });
    expect(checkFile("x.csv", enc('{"type":"FeatureCollection"}'))).toEqual({
      kind: "json", message: "This is a JSON or GeoJSON file. Importing it is not available yet.", hint: "Export the points as CSV or TXT.",
    });
    expect(checkFile("x.csv", enc('<?xml version="1.0"?><kml>'))).toEqual({
      kind: "xml", message: "This is an XML file (for example KML, GPX or LandXML). Importing it is not available yet.",
      hint: "Export the points as CSV or TXT.",
    });
    expect(checkFile("data.xlsx", enc("name,E,N\nA,1,2"))).toEqual({
      kind: "unsupported-extension",
      message: 'GeoCalc can import only .csv, .txt and .tsv files, and this file is "data.xlsx".',
      hint: "If it is a text file, rename it to end in .txt and try again.",
    });
    expect(checkFile("points.dat", enc("name,E,N\nA,1,2"))).toEqual({
      kind: "unsupported-extension",
      message: 'GeoCalc can import only .csv, .txt and .tsv files, and this file is "points.dat".',
      hint: "If it is a text file, rename it to end in .txt and try again.",
    });
  });

  it("rejects too many rows with the exact words", () => {
    const text = Array.from({ length: 100_100 }, (_, i) => `row${i},1,2`).join("\n");
    expect(checkFile("x.csv", enc(text))).toEqual({
      kind: "too-many-rows", message: "This file has more than 100,000 rows, which is too many to import safely.",
      hint: "Split it into smaller files.",
    });
  });
});

describe("detectFormat", () => {
  it("1. comma, point decimal, header, all high", () => {
    const g = detectFormat("name,E,N\nA,1000.5,2000.25\nB,1010.5,2005.75\nC,1020,2010", "utf-8");
    expect(g.choice.separator).toBe("comma");
    expect(g.choice.decimal).toBe(".");
    expect(g.choice.thousands).toBe("none");
    expect(g.choice.hasHeader).toBe(true);
    expect(g.separatorConfidence).toBe("high");
    expect(g.decimalConfidence).toBe("high");
    expect(g.headerConfidence).toBe("high");
  });

  it("2. semicolon with decimal commas and a header", () => {
    const g = detectFormat("name;E;N\nA;1000,5;2000,25\nB;1010,5;2005,75\nC;1020;2010", "utf-8");
    expect(g.choice.separator).toBe("semicolon");
    expect(g.choice.decimal).toBe(",");
    expect(g.choice.hasHeader).toBe(true);
  });

  it("3. tab separated, decimal commas, no header", () => {
    const g = detectFormat("A\t1000,5\t2000,25\nB\t1010,5\t2005,75", "utf-8");
    expect(g.choice.separator).toBe("tab");
    expect(g.choice.decimal).toBe(",");
    expect(g.choice.hasHeader).toBe(false);
  });

  it("4. aligned columns with several spaces", () => {
    const g = detectFormat("A    1000.5   2000.25", "utf-8");
    expect(g.choice.separator).toBe("space");
    expect(g.choice.decimal).toBe(".");
    expect(g.choice.hasHeader).toBe(false);
  });

  it("5. spaces and decimal commas", () => {
    const g = detectFormat("A 1000,5 2000,25", "utf-8");
    expect(g.choice.separator).toBe("space");
    expect(g.choice.decimal).toBe(",");
  });

  it("6. quoted decimal commas with a comma separator", () => {
    const g = detectFormat('"A","1000,5","2000,25"', "utf-8");
    expect(g.choice.separator).toBe("comma");
    expect(g.choice.decimal).toBe(",");
    expect(g.decimalConfidence).toBe("medium");
  });

  it("7. comma thousands and point decimal", () => {
    const g = detectFormat('"A","1,234.50","2,000.25"', "utf-8");
    expect(g.choice.separator).toBe("comma");
    expect(g.choice.thousands).toBe("comma");
    expect(g.choice.decimal).toBe(".");
  });

  it("7b. quoted dot and space thousands with a comma separator", () => {
    const dot = detectFormat('"A","1.234,5","2.000,25"', "utf-8");
    expect(dot.choice.thousands).toBe("dot");
    expect(dot.choice.decimal).toBe(",");
    const space = detectFormat('"A","1 234,5","2 000,25"', "utf-8");
    expect(space.choice.thousands).toBe("space");
    expect(space.choice.decimal).toBe(",");
  });

  it("8. dot thousands and comma decimal", () => {
    const g = detectFormat("A;1.234,5;2.000,25", "utf-8");
    expect(g.choice.separator).toBe("semicolon");
    expect(g.choice.thousands).toBe("dot");
    expect(g.choice.decimal).toBe(",");
  });

  it("9. space thousands and comma decimal", () => {
    const g = detectFormat("A;1 234,5;2 000,25", "utf-8");
    expect(g.choice.separator).toBe("semicolon");
    expect(g.choice.thousands).toBe("space");
    expect(g.choice.decimal).toBe(",");
  });

  it("10. skips title and job notes, then sees the header", () => {
    const text = "Job: Kano boundary\nSurveyor: AB\nname,E,N\nA,1,2\nB,3,4\nC,5,6";
    const g = detectFormat(text, "utf-8");
    expect(g.choice.skipLines).toBe(2);
    expect(g.choice.hasHeader).toBe(true);
    const table = parseTable(text, g.choice);
    expect(table.ignored.map((x) => [x.line, x.reason])).toEqual([[1, "skipped"], [2, "skipped"]]);
    expect(table.headerLine).toBe(3);
    expect(table.header).toEqual(["name", "E", "N"]);
  });

  it("11. comment lines are ignored and do not change the result", () => {
    const text = "name,E,N\nA,1,2\n# a note\nB,3,4\n// another\nC,5,6";
    const g = detectFormat(text, "utf-8");
    expect(g.choice.separator).toBe("comma");
    expect(g.choice.hasHeader).toBe(true);
    const table = parseTable(text, g.choice);
    expect(table.lines).toHaveLength(3);
    expect(table.ignored.filter((x) => x.reason === "comment").map((x) => x.line)).toEqual([3, 5]);
  });

  it("12. a single column of numbers", () => {
    const g = detectFormat("1.5\n2.5\n3.5", "utf-8");
    expect(g.choice.separator).toBe("comma");
    expect(g.choice.hasHeader).toBe(false);
    const table = parseTable("1.5\n2.5\n3.5", g.choice);
    expect(table.columnCount).toBe(1);
    expect(table.lines).toHaveLength(3);
  });

  it("13. mixed decimal commas and points", () => {
    const g = detectFormat("A;1,5;2.5\nB;3,5;4.5", "utf-8");
    expect(g.decimalConfidence).toBe("low");
    expect(g.notes.join(" ")).toContain("Please check");
  });

  it("14. a lone 1,234 is ambiguous", () => {
    const g = detectFormat("A;1,234;2,345", "utf-8");
    expect(g.choice.thousands).toBe("none");
    expect(g.choice.decimal).toBe(",");
    expect(g.decimalConfidence).toBe("low");
    expect(g.notes.join(" ")).toContain("could mean");
  });

  it("15. UTF-8 BOM and CRLF give the same result as LF", () => {
    const lf = "name,E,N\nA,1000.5,2000.25\nB,1010.5,2005.75";
    const crlf = lf.replace(/\n/g, "\r\n");
    const a = decodeBytes(enc(lf));
    const b = decodeBytes(enc("\uFEFF" + crlf));
    expect(b.encoding).toBe("utf-8-bom");
    const ga = detectFormat(a.text, a.encoding);
    const gb = detectFormat(b.text, b.encoding);
    expect({ ...gb.choice, encoding: "utf-8" }).toEqual({ ...ga.choice, encoding: "utf-8" });
    expect(gb.separatorConfidence).toBe(ga.separatorConfidence);
    expect(gb.decimalConfidence).toBe(ga.decimalConfidence);
    expect(gb.headerConfidence).toBe(ga.headerConfidence);
    expect(gb.notes).toEqual(ga.notes);
  });

  it("16. UTF-16LE with a BOM is decoded", () => {
    const d = decodeBytes(utf16le("name,E,N\nA,1,2"));
    expect(d.encoding).toBe("utf-16le");
    expect(d.text).toBe("name,E,N\nA,1,2");
    expect(detectFormat(d.text, d.encoding).choice.separator).toBe("comma");
  });

  it("17. Windows-1252 degree sign", () => {
    const bytes = new Uint8Array([0x34, 0x35, 0xb0, 0x33, 0x30, 0x27, 0x31, 0x35, 0x22]);
    const d = decodeBytes(bytes);
    expect(d.encoding).toBe("windows-1252");
    expect(d.text).toBe("45°30'15\"");
    expect(d.notes).toHaveLength(1);
  });
});

describe("parseTable", () => {
  it("18. quoted comma and escaped quotes", () => {
    const table = parseTable('"Smith, J ""Jr""",5', choice());
    expect(table.lines[0].cells).toEqual(['Smith, J "Jr"', "5"]);
    expect(table.lines[0].raw).toBe('"Smith, J ""Jr""",5');
  });

  it("19. a quoted field with a line break stays in one record", () => {
    const table = parseTable('A,"line one\nline two"\nB,2', choice());
    expect(table.lines).toHaveLength(2);
    expect(table.lines[0].line).toBe(1);
    expect(table.lines[0].cells).toEqual(["A", "line one\nline two"]);
    expect(table.lines[1].line).toBe(3);
  });

  it("20. ragged records", () => {
    const table = parseTable("name,E\nA,1\nB,2,3\nC,4", choice({ hasHeader: true }));
    expect(table.header).toEqual(["name", "E"]);
    expect(table.columnCount).toBe(2);
    expect(table.ragged).toEqual([{ line: 3, cells: 3 }]);
  });

  it("21. an unterminated quote", () => {
    const table = parseTable('A,1\nB,"unclosed', choice());
    expect(table.lines).toHaveLength(1);
    expect(table.lines[0].cells).toEqual(["A", "1"]);
    expect(table.damage?.kind).toBe("unterminated-quote");
    expect(table.damage?.line).toBe(2);
    expect(table.damage?.message).toBe(
      "A quoted value that starts on line 2 is never closed, so the rest of the file would be read as one value. The file may be damaged or cut short.",
    );
  });

  it("22. blank and skipped lines are recorded", () => {
    const table = parseTable("title\n\nname,E\nA,1\n\nB,2", choice({ skipLines: 1, hasHeader: true }));
    expect(table.ignored.map((x) => [x.line, x.reason])).toEqual([[1, "skipped"], [2, "blank"], [5, "blank"]]);
    expect(table.headerLine).toBe(3);
    expect(table.lines).toHaveLength(2);
  });
});

describe("openBytes", () => {
  it("23-24. rejects binary and unsupported files", () => {
    expect(openBytes("x.csv", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])).rejection?.kind).toBe("image");
    expect(openBytes("x.csv", enc("%PDF-1.4")).rejection?.kind).toBe("pdf");
    expect(openBytes("x.xlsx", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00])).rejection?.kind).toBe("excel");
    expect(openBytes("x.zip", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00])).rejection?.kind).toBe("zip");
    expect(openBytes("x.csv", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])).rejection?.kind).toBe("excel");
    expect(openBytes("x.csv", new Uint8Array([0x41, 0x00, 0x42])).rejection?.kind).toBe("binary");
    expect(openBytes("x.csv", enc("  0\nSECTION\n  2\nHEADER")).rejection?.kind).toBe("dxf");
    expect(openBytes("x.csv", enc('{"type":"FeatureCollection"}')).rejection?.kind).toBe("json");
    expect(openBytes("x.csv", enc('<?xml version="1.0"?><kml>')).rejection?.kind).toBe("xml");
    expect(openBytes("data.xlsx", enc("name,E,N\nA,1,2")).rejection?.kind).toBe("unsupported-extension");
    expect(openBytes("points.dat", enc("name,E,N\nA,1,2")).rejection?.kind).toBe("unsupported-extension");
  });

  it("25. enforces the size, row, column and cell limits", () => {
    expect(openBytes("x.csv", new Uint8Array(26_214_401)).rejection?.kind).toBe("too-large");
    const manyRows = Array.from({ length: 100_100 }, (_, i) => `row${i},1,2`).join("\n");
    expect(openBytes("x.csv", enc(manyRows)).rejection?.kind).toBe("too-many-rows");
    const wide = Array.from({ length: 201 }, (_, i) => `c${i}`).join(",");
    expect(openBytes("x.csv", enc(wide)).rejection?.kind).toBe("too-many-columns");
    expect(openBytes("x.csv", enc(`A,${"x".repeat(10_001)}`)).rejection?.kind).toBe("damaged");
  });

  it("26. random garbage without NUL is safe", () => {
    const random = seeded(99);
    const bytes = new Uint8Array(20_000);
    let filled = 0;
    while (filled < bytes.length) {
      const b = Math.floor(random() * 256);
      if (b !== 0) bytes[filled++] = b;
    }
    let result: ReturnType<typeof openBytes> | undefined;
    expect(() => { result = openBytes("x.csv", bytes); }).not.toThrow();
    expect(result).toBeDefined();
  });

  it("27. 300 random byte arrays and 300 random strings never throw", () => {
    const random = seeded(1234);
    for (let i = 0; i < 300; i++) {
      const bytes = new Uint8Array(Math.floor(random() * 200));
      for (let j = 0; j < bytes.length; j++) bytes[j] = Math.floor(random() * 256);
      expect(() => openBytes("x.csv", bytes)).not.toThrow();
    }
    const chars = "abcXYZ0123456789 ,;\t\n\r\"'#-.";
    for (let i = 0; i < 300; i++) {
      let text = "";
      const length = Math.floor(random() * 300);
      for (let j = 0; j < length; j++) text += chars[Math.floor(random() * chars.length)];
      const f = choice({ hasHeader: random() > 0.5, separator: ["comma", "semicolon", "tab", "space", "pipe"][Math.floor(random() * 5)] as FormatChoice["separator"] });
      expect(() => parseTable(text, f)).not.toThrow();
      expect(() => detectFormat(text, "utf-8")).not.toThrow();
    }
  });

  it("28. parses 100,000 rows in under 3 seconds", () => {
    const text = Array.from({ length: 100_000 }, (_, i) => `A${i},${i},${i + 1}`).join("\n");
    const started = performance.now();
    const table = parseTable(text, choice());
    const elapsed = performance.now() - started;
    expect(table.lines).toHaveLength(100_000);
    expect(table.columnCount).toBe(3);
    expect(elapsed).toBeLessThan(3000);
  }, 10_000);
});
