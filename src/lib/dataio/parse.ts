import type { FormatChoice, ParsedLine, RawTable, Separator } from "./types";

function delimiterOf(separator: Separator): string {
  if (separator === "comma") return ",";
  if (separator === "semicolon") return ";";
  if (separator === "tab") return "\t";
  if (separator === "pipe") return "|";
  return " ";
}

function mode(values: number[]): number {
  const counts = new Map<number, number>();
  values.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  let best = 0;
  let bestCount = -1;
  counts.forEach((n, v) => {
    if (n > bestCount || (n === bestCount && v > best)) {
      best = v;
      bestCount = n;
    }
  });
  return best;
}

/**
 * Parse text into a raw table.  Never throws.  An unterminated quote sets
 * `damage` but keeps every complete record before it.
 */
export function parseTable(text: string, f: FormatChoice): RawTable {
  const source = typeof text === "string" ? text : "";
  const result: RawTable = { lines: [], ignored: [], columnCount: 0, ragged: [] };
  const records: ParsedLine[] = [];

  try {
    // Physical line starts, so skipLines can be honoured exactly.
    const lineStarts: number[] = [0];
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (c === "\r") {
        if (source[i + 1] === "\n") {
          lineStarts.push(i + 2);
          i++;
        } else {
          lineStarts.push(i + 1);
        }
      } else if (c === "\n") {
        lineStarts.push(i + 1);
      }
    }

    const requestedSkip = Number.isFinite(f.skipLines) ? Math.floor(f.skipLines) : 0;
    const skipCount = Math.max(0, Math.min(requestedSkip, lineStarts.length));
    for (let i = 0; i < skipCount; i++) {
      const start = lineStarts[i];
      const end = i + 1 < lineStarts.length ? lineStarts[i + 1] : source.length;
      const raw = source.slice(start, end).replace(/\r?\n$/, "").replace(/\r$/, "");
      result.ignored.push({ line: i + 1, text: raw, reason: "skipped" });
    }

    let pos = skipCount < lineStarts.length ? lineStarts[skipCount] : source.length;
    let line = skipCount + 1;
    const delimiter = delimiterOf(f.separator);
    const isSpace = f.separator === "space";

    let cells: string[] = [];
    let cell = "";
    let inQuotes = false;
    let recordStart = pos;
    let recordLine = line;
    let quoteLine = 0;

    const pushCell = () => {
      cells.push(cell.trim());
      cell = "";
    };

    const finish = (end: number) => {
      const raw = source.slice(recordStart, end);
      const trimmedStart = raw.trimStart();
      if (raw.trim() === "") {
        result.ignored.push({ line: recordLine, text: raw, reason: "blank" });
      } else if ((f.commentPrefixes ?? []).some((p) => trimmedStart.startsWith(p))) {
        result.ignored.push({ line: recordLine, text: raw, reason: "comment" });
      } else {
        records.push({ line: recordLine, raw, cells });
      }
      cells = [];
      cell = "";
    };

    for (let i = pos; i < source.length; i++) {
      const c = source[i];

      if (inQuotes) {
        if (c === '"') {
          if (source[i + 1] === '"') {
            cell += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cell += c;
          if (c === "\n") line++;
        }
        continue;
      }

      if (c === '"' && cell.trim() === "") {
        inQuotes = true;
        quoteLine = line;
        continue;
      }

      if (!isSpace && c === delimiter) {
        pushCell();
        continue;
      }

      if (isSpace && (c === " " || c === "\t")) {
        if (cell !== "") pushCell();
        while (source[i + 1] === " " || source[i + 1] === "\t") i++;
        continue;
      }

      if (c === "\r" || c === "\n") {
        if (isSpace) {
          if (cell !== "") pushCell();
        } else {
          pushCell();
        }
        finish(i);
        if (c === "\r" && source[i + 1] === "\n") i++;
        line++;
        recordStart = i + 1;
        recordLine = line;
        continue;
      }

      cell += c;
    }

    if (inQuotes) {
      result.damage = {
        kind: "unterminated-quote",
        line: quoteLine,
        message: `A quoted value that starts on line ${quoteLine} is never closed, so the rest of the file would be read as one value. The file may be damaged or cut short.`,
      };
    } else if (cell !== "" || cells.length > 0) {
      if (isSpace) {
        if (cell !== "") pushCell();
      } else {
        pushCell();
      }
      finish(source.length);
    } else if (recordStart < source.length) {
      const raw = source.slice(recordStart);
      if (raw.trim() === "") {
        result.ignored.push({ line: recordLine, text: raw, reason: "blank" });
      }
    }

    if (f.hasHeader && records.length > 0) {
      result.header = records[0].cells;
      result.headerLine = records[0].line;
      result.lines = records.slice(1);
    } else {
      result.lines = records;
    }

    result.columnCount = result.lines.length ? mode(result.lines.map((l) => l.cells.length)) : 0;
    result.ragged = result.lines
      .filter((l) => l.cells.length !== result.columnCount)
      .map((l) => ({ line: l.line, cells: l.cells.length }));

    return result;
  } catch {
    return result;
  }
}
