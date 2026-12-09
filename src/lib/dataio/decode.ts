import type { TextEncoding } from "./types";

export interface DecodedBytes {
  text: string;
  encoding: TextEncoding;
  notes: string[];
}

const WINDOWS_1252_NOTE =
  "This file is not UTF-8, so it was read as Windows-1252 (Western European). If symbols such as ° look wrong, tell us.";

/** Decode a UTF-16 byte array manually, so UTF-16BE works without ICU. */
function decodeUtf16(bytes: Uint8Array, littleEndian: boolean): string {
  const units: number[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const unit = littleEndian ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1];
    if (unit >= 0xd800 && unit <= 0xdbff && i + 3 < bytes.length) {
      const next = littleEndian ? bytes[i + 2] | (bytes[i + 3] << 8) : (bytes[i + 2] << 8) | bytes[i + 3];
      if (next >= 0xdc00 && next <= 0xdfff) {
        units.push(0x10000 + ((unit - 0xd800) << 10) + (next - 0xdc00));
        i += 2;
        continue;
      }
    }
    units.push(unit >= 0xd800 && unit <= 0xdfff ? 0xfffd : unit);
  }
  const parts: string[] = [];
  for (let i = 0; i < units.length; i += 4096) {
    parts.push(String.fromCharCode.apply(null, units.slice(i, i + 4096)));
  }
  return parts.join("");
}

/** Windows-1252 mapping for the bytes that differ from ISO-8859-1. */
const CP1252: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021,
  0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d,
  0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
};

function decodeWindows1252(bytes: Uint8Array): string {
  const units: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    units.push(b >= 0x80 && b <= 0x9f ? (CP1252[b] ?? 0xfffd) : b);
  }
  const parts: string[] = [];
  for (let i = 0; i < units.length; i += 8192) {
    parts.push(String.fromCharCode.apply(null, units.slice(i, i + 8192)));
  }
  return parts.join("");
}

/**
 * Turn bytes into text.  A byte-order mark wins; without one, strict UTF-8 is
 * tried first and Windows-1252 is the fallback.  Never throws.
 */
export function decodeBytes(bytes: Uint8Array): DecodedBytes {
  const empty: DecodedBytes = { text: "", encoding: "utf-8", notes: [] };
  try {
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) return empty;

    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      return { text: new TextDecoder("utf-8").decode(bytes.subarray(3)), encoding: "utf-8-bom", notes: [] };
    }
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      return { text: decodeUtf16(bytes.subarray(2), true), encoding: "utf-16le", notes: [] };
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      return { text: decodeUtf16(bytes.subarray(2), false), encoding: "utf-16be", notes: [] };
    }

    try {
      return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), encoding: "utf-8", notes: [] };
    } catch {
      try {
        return { text: new TextDecoder("windows-1252").decode(bytes), encoding: "windows-1252", notes: [WINDOWS_1252_NOTE] };
      } catch {
        return { text: decodeWindows1252(bytes), encoding: "windows-1252", notes: [WINDOWS_1252_NOTE] };
      }
    }
  } catch {
    return { text: decodeWindows1252(bytes instanceof Uint8Array ? bytes : new Uint8Array(0)), encoding: "windows-1252", notes: [WINDOWS_1252_NOTE] };
  }
}
