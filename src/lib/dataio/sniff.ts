import type { Rejection } from "./types";
import { decodeBytes } from "./decode";

const MAX_BYTES = 26_214_400; // 25 MB
const MAX_ROWS = 100_050;

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  for (let i = 0; i < signature.length; i++) if (bytes[i] !== signature[i]) return false;
  return true;
}

function containsAscii(bytes: Uint8Array, start: number, end: number, needle: string): boolean {
  const wanted: number[] = [];
  for (let i = 0; i < needle.length; i++) wanted.push(needle.charCodeAt(i));
  const last = Math.min(end, bytes.length) - wanted.length;
  for (let i = start; i <= last; i++) {
    let ok = true;
    for (let j = 0; j < wanted.length; j++) {
      if (bytes[i + j] !== wanted[j]) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

function looksEmpty(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true;
  let start = 0;
  let utf16: "le" | "be" | null = null;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  else if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) { start = 2; utf16 = "le"; }
  else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) { start = 2; utf16 = "be"; }
  const space = (unit: number) => unit === 0x20 || (unit >= 0x09 && unit <= 0x0d);
  if (utf16) {
    for (let i = start; i + 1 < bytes.length; i += 2) {
      const unit = utf16 === "le" ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1];
      if (!space(unit)) return false;
    }
    return true;
  }
  for (let i = start; i < bytes.length; i++) {
    if (!space(bytes[i])) return false;
  }
  return true;
}

function isUtf16Bom(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff));
}

function isImage(bytes: Uint8Array): boolean {
  return (
    startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) || // PNG
    startsWith(bytes, [0xff, 0xd8, 0xff]) || // JPEG
    containsAscii(bytes, 0, 6, "GIF87a") ||
    containsAscii(bytes, 0, 6, "GIF89a") ||
    startsWith(bytes, [0x42, 0x4d]) || // BMP
    startsWith(bytes, [0x49, 0x49, 0x2a, 0x00]) || // TIFF little endian
    startsWith(bytes, [0x4d, 0x4d, 0x00, 0x2a]) // TIFF big endian
  );
}

/**
 * Look only at the file name and bytes.  Returns null when the file may be
 * read, or the exact rejection the user should see.  Never throws.
 */
export function checkFile(fileName: string, bytes: Uint8Array): Rejection | null {
  try {
    // ArrayBuffer.isView also accepts a typed array from another realm.
    const data = ArrayBuffer.isView(bytes) ? bytes : new Uint8Array(0);
    const name = typeof fileName === "string" ? fileName : "";

    if (looksEmpty(data)) {
      return { kind: "empty", message: "This file is empty.", hint: "Choose a file that contains rows of data." };
    }
    if (data.length > MAX_BYTES) {
      return {
        kind: "too-large",
        message: "This file is larger than 25 MB, which is too large to import safely.",
        hint: "Split it into smaller files, or remove columns and rows you do not need.",
      };
    }
    const zip = startsWith(data, [0x50, 0x4b, 0x03, 0x04]);
    if (zip && (/\.(xlsx|xlsm|xlsb)$/i.test(name) || containsAscii(data, 0, 4096, "xl/"))) {
      return {
        kind: "excel",
        message: "This is an Excel workbook, not a CSV or TXT file.",
        hint: "Open it in Excel, choose File, Save As, CSV (comma delimited), then import that file.",
      };
    }
    if (zip) {
      return {
        kind: "zip",
        message: "This is a compressed (zip) file.",
        hint: "Extract it first, then choose the CSV or TXT file inside.",
      };
    }
    if (startsWith(data, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
      return {
        kind: "excel",
        message: "This is an old Excel (.xls) file, not a CSV or TXT file.",
        hint: "Open it in Excel, choose File, Save As, CSV (comma delimited), then import that file.",
      };
    }
    if (containsAscii(data, 0, 4, "%PDF")) {
      return {
        kind: "pdf",
        message: "This is a PDF document, not a data file.",
        hint: "Export the table from the program that made it as CSV or TXT.",
      };
    }
    if (isImage(data)) {
      return {
        kind: "image",
        message: "This is an image, not a data file.",
        hint: "Choose a CSV or TXT file with the numbers.",
      };
    }
    if (!isUtf16Bom(data) && containsAscii(data, 0, 8192, "\u0000")) {
      return {
        kind: "binary",
        message: "This is not a text file: it contains binary data, so it may be damaged or in an unsupported format.",
        hint: "GeoCalc reads CSV and TXT text files. Export your data again as CSV or TXT.",
      };
    }

    let head = "";
    try {
      head = decodeBytes(data.subarray(0, 4096)).text;
    } catch {
      head = "";
    }
    if (/^\s*0\s*\r?\n\s*SECTION\s*\r?\n/.test(head) || /^\s*999\s*\r?\n/.test(head)) {
      return {
        kind: "dxf",
        message: "This is a DXF drawing. DXF import is planned but is not available yet.",
        hint: "Export the point list from your CAD program as CSV or TXT.",
      };
    }
    const trimmed = head.trimStart();
    if (trimmed.startsWith("{") || /^\[\s*[{["]/.test(trimmed)) {
      return {
        kind: "json",
        message: "This is a JSON or GeoJSON file. Importing it is not available yet.",
        hint: "Export the points as CSV or TXT.",
      };
    }
    if (trimmed.startsWith("<")) {
      return {
        kind: "xml",
        message: "This is an XML file (for example KML, GPX or LandXML). Importing it is not available yet.",
        hint: "Export the points as CSV or TXT.",
      };
    }

    const extension = (name.match(/\.([^.\\/]+)$/) ?? [])[1]?.toLowerCase();
    if (!extension || !["csv", "txt", "tsv"].includes(extension)) {
      return {
        kind: "unsupported-extension",
        message: `GeoCalc can import only .csv, .txt and .tsv files, and this file is "${name}".`,
        hint: "If it is a text file, rename it to end in .txt and try again.",
      };
    }

    let text = "";
    try {
      text = decodeBytes(data).text;
    } catch {
      text = "";
    }
    const nonBlank = text.split(/\r\n|\n|\r/).filter((line) => line.trim() !== "").length;
    if (nonBlank > MAX_ROWS) {
      return {
        kind: "too-many-rows",
        message: "This file has more than 100,000 rows, which is too many to import safely.",
        hint: "Split it into smaller files.",
      };
    }

    return null;
  } catch {
    return {
      kind: "unreadable-text",
      message: "Too much of this file could not be read as text, so it may be damaged or in an unsupported format.",
      hint: "Export the data again as CSV or TXT.",
    };
  }
}
