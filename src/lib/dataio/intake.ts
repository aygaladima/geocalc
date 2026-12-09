import { decodeBytes } from "./decode";
import { detectFormat } from "./detect";
import { parseTable } from "./parse";
import { sha256Hex } from "./sha256";
import { checkFile } from "./sniff";
import type { FormatGuess, Rejection, TextEncoding } from "./types";

export type OpenResult =
  | { rejection: Rejection }
  | {
      text: string;
      encoding: TextEncoding;
      notes: string[];
      size: number;
      sha256: string;
      guess: FormatGuess;
    };

const UNREADABLE: Rejection = {
  kind: "unreadable-text",
  message: "Too much of this file could not be read as text, so it may be damaged or in an unsupported format.",
  hint: "Export the data again as CSV or TXT.",
};

/**
 * Check, decode and inspect a file.  Never throws: a file that cannot be read
 * comes back as a rejection in plain words.
 */
export function openBytes(fileName: string, bytes: Uint8Array): OpenResult {
  try {
    const rejection = checkFile(fileName, bytes);
    if (rejection) return { rejection };

    // ArrayBuffer.isView also accepts a typed array from another realm (jsdom).
    const data = ArrayBuffer.isView(bytes) ? bytes : new Uint8Array(0);
    const decoded = decodeBytes(data);
    const text = decoded.text;

    if (text.length > 0) {
      let bad = 0;
      for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 0xfffd) bad++;
      if (bad / text.length > 0.005) return { rejection: UNREADABLE };
    }

    const guess = detectFormat(text, decoded.encoding);
    const table = parseTable(text, guess.choice);

    const guessedColumns = Math.max(table.columnCount, table.header?.length ?? 0);
    if (guessedColumns > 200) {
      return {
        rejection: {
          kind: "too-many-columns",
          message: "This file has more than 200 columns, which is too many to import safely.",
          hint: "Remove the columns you do not need and try again.",
        },
      };
    }

    const cells = [...(table.header ?? []), ...table.lines.slice(0, 500).flatMap((row) => row.cells)];
    if (cells.some((cell) => cell.length > 10_000)) {
      return {
        rejection: {
          kind: "damaged",
          message: "A value in this file is longer than 10,000 characters, so the file may be damaged.",
          hint: "Export the data again as CSV or TXT.",
        },
      };
    }

    return {
      text,
      encoding: decoded.encoding,
      notes: decoded.notes,
      size: data.length,
      sha256: sha256Hex(data),
      guess,
    };
  } catch {
    return { rejection: UNREADABLE };
  }
}
