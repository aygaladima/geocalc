import type { Confidence, DecimalMark, FormatChoice, FormatGuess, Separator, TextEncoding, Thousands } from "./types";

export const DEFAULT_MISSING_TOKENS = ["", "-", "–", "NA", "N/A", "null"];
export const DEFAULT_COMMENT_PREFIXES = ["#", "//"];

const SEPARATOR_PRIORITY: Separator[] = ["tab", "semicolon", "pipe", "comma", "space"];
const SEPARATOR_WORDS: Record<Separator, string> = {
  comma: "commas",
  semicolon: "semicolons",
  tab: "tabs",
  pipe: "pipes",
  space: "spaces",
};

export function defaultChoice(encoding: TextEncoding = "utf-8"): FormatChoice {
  return {
    encoding,
    separator: "comma",
    decimal: ".",
    thousands: "none",
    hasHeader: false,
    skipLines: 0,
    commentPrefixes: [...DEFAULT_COMMENT_PREFIXES],
    missingTokens: [...DEFAULT_MISSING_TOKENS],
  };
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

function delimiterOf(separator: Separator): string {
  if (separator === "comma") return ",";
  if (separator === "semicolon") return ";";
  if (separator === "tab") return "\t";
  if (separator === "pipe") return "|";
  return " ";
}

/** Count the fields in one line, ignoring separators inside double quotes. */
export function countFields(line: string, separator: Separator): number {
  if (separator === "space") {
    const t = line.trim();
    if (t === "") return 0;
    let fields = 1;
    let inQuotes = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (c === '"') {
        if (inQuotes && t[i + 1] === '"') i++;
        else inQuotes = !inQuotes;
      } else if (!inQuotes && (c === " " || c === "\t")) {
        fields++;
        while (t[i + 1] === " " || t[i + 1] === "\t") i++;
      }
    }
    return fields;
  }
  const delimiter = delimiterOf(separator);
  let fields = 1;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQuotes && line[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
    } else if (!inQuotes && c === delimiter) {
      fields++;
    }
  }
  return fields;
}

/** Split one line for inspection. Cells are trimmed; quotes are removed. */
export function splitCells(line: string, separator: Separator): string[] {
  if (separator === "space") {
    const t = line.trim();
    if (t === "") return [];
    const cells: string[] = [];
    let cell = "";
    let inQuotes = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (c === '"') {
        if (inQuotes && t[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (!inQuotes && (c === " " || c === "\t")) {
        if (cell !== "") {
          cells.push(cell.trim());
          cell = "";
        }
      } else {
        cell += c;
      }
    }
    if (cell !== "") cells.push(cell.trim());
    return cells;
  }
  const delimiter = delimiterOf(separator);
  const cells: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && c === delimiter) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += c;
    }
  }
  cells.push(cell.trim());
  return cells;
}

const NUMERIC_PATTERNS = [
  /^[-+]?\d+([.,]\d+)?$/,
  /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/,
  /^[-+]?\d{1,3}(\.\d{3})+,\d+$/,
  /^[-+]?\d{1,3}([ \u00a0]\d{3})+(,\d+)?$/,
];

/** True when a cell looks like a number in any notation used by survey files. */
export function isNumericCell(cell: string): boolean {
  const t = cell.trim();
  return t !== "" && NUMERIC_PATTERNS.some((re) => re.test(t));
}

function priority(separator: Separator): number {
  return SEPARATOR_PRIORITY.indexOf(separator);
}

function pickBest<T extends { separator: Separator; m: number; numeric: number }>(items: T[]): T | undefined {
  // A tie on the field count is broken by which split produces more cells
  // that look like numbers (so "A 1000,5" is space-separated, not comma),
  // then by the fixed priority tab, semicolon, pipe, comma, space.
  return [...items].sort((a, b) => b.m - a.m || b.numeric - a.numeric || priority(a.separator) - priority(b.separator))[0];
}

/**
 * Guess the file format.  Never throws: an unreadable file returns the default
 * choice with low confidence and a note.
 */
export function detectFormat(text: string, encoding: TextEncoding): FormatGuess {
  const choice = defaultChoice(encoding);
  const notes: string[] = [];
  try {
    const source = typeof text === "string" ? text : "";
    const physical = source.split(/\r\n|\n|\r/);
    const sample: { line: number; text: string }[] = [];
    for (let i = 0; i < physical.length && sample.length < 500; i++) {
      const trimmed = physical[i].trim();
      if (trimmed === "") continue;
      if (choice.commentPrefixes.some((p) => trimmed.startsWith(p))) continue;
      sample.push({ line: i + 1, text: physical[i] });
    }
    if (sample.length === 0) {
      return {
        choice,
        separatorConfidence: "low",
        decimalConfidence: "low",
        headerConfidence: "low",
        notes: ["The file has no rows to inspect, so the format is a guess."],
      };
    }

    // 1. Separator.
    const numericScore = (separator: Separator): number => {
      let numeric = 0;
      let nonEmpty = 0;
      for (const s of sample) {
        for (const c of splitCells(s.text, separator)) {
          if (c.trim() === "") continue;
          nonEmpty++;
          if (isNumericCell(c)) numeric++;
        }
      }
      return nonEmpty ? numeric / nonEmpty : 0;
    };
    const stats = SEPARATOR_PRIORITY.map((separator) => {
      const counts = sample.map((s) => countFields(s.text, separator));
      const m = mode(counts);
      const consistency = counts.filter((c) => c === m).length / counts.length;
      return { separator, counts, m, consistency, numeric: numericScore(separator) };
    });
    const qualifying = stats.filter((s) => s.m >= 2 && s.consistency >= 0.9);
    let chosen = pickBest(qualifying);
    let separatorConfidence: Confidence;
    let irregular = false;
    if (chosen) {
      separatorConfidence = chosen.consistency >= 0.98 ? "high" : "medium";
    } else {
      const fallback = pickBest(stats.filter((s) => s.m >= 2 && s.consistency >= 0.6));
      if (fallback) {
        chosen = fallback;
        separatorConfidence = "low";
        irregular = true;
      } else {
        const comma = stats.find((s) => s.separator === "comma")!;
        chosen = comma;
        const oneColumn = comma.counts.every((c) => c === 1);
        separatorConfidence = oneColumn ? "medium" : "low";
        if (!oneColumn) notes.push("The separator could not be detected, so commas are assumed. Please check.");
        else notes.push("The file has one column, so no separator is needed.");
      }
    }
    choice.separator = chosen.separator;
    notes.push(`The file is separated by ${SEPARATOR_WORDS[chosen.separator]}, with ${chosen.m} field${chosen.m === 1 ? "" : "s"} per line.`);
    if (irregular) notes.push("Some rows have a different number of fields, so the separator is a guess. Please check.");

    // 2. Skipped lines at the top.
    let skipLines = 0;
    if (chosen.m >= 2) {
      const firstGood = sample.find((s) => countFields(s.text, chosen.separator) === chosen.m);
      if (firstGood) {
        skipLines = Math.min(20, Math.max(0, firstGood.line - 1));
        if (skipLines > 0) notes.push(`The first ${skipLines} lines look like a title or job notes and are skipped.`);
      }
    }
    choice.skipLines = skipLines;

    // 3. Decimal mark and thousands separators.
    const cells: string[] = [];
    for (const s of sample) cells.push(...splitCells(s.text, chosen.separator));
    let point = 0;
    let comma = 0;
    let group3 = 0;
    let thousandsCommaPoint = 0;
    let thousandsDotComma = 0;
    let thousandsSpaceComma = 0;
    for (const raw of cells) {
      const t = raw.trim();
      if (t === "") continue;
      if (/^[-+]?\d{1,3}(,\d{3})+\.\d+$/.test(t)) { thousandsCommaPoint++; continue; }
      if (/^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(t)) { thousandsDotComma++; continue; }
      if (chosen.separator !== "space" && /^[-+]?\d{1,3}([ \u00a0]\d{3})+,\d+$/.test(t)) { thousandsSpaceComma++; continue; }
      if (/^[-+]?\d{1,3}(,\d{3})+$/.test(t)) { group3++; continue; }
      if (/^[-+]?\d*,\d+$/.test(t)) { comma++; continue; }
      if (/^[-+]?\d*\.\d+$/.test(t)) { point++; continue; }
    }

    let decimal: DecimalMark = ".";
    let thousands: Thousands = "none";
    let decimalConfidence: Confidence = "high";
    let decimalCount = 0;

    if (chosen.separator === "comma") {
      if (thousandsDotComma > 0) {
        thousands = "dot";
        decimal = ",";
        decimalConfidence = "high";
        decimalCount = thousandsDotComma;
      } else if (thousandsSpaceComma > 0) {
        thousands = "space";
        decimal = ",";
        decimalConfidence = "high";
        decimalCount = thousandsSpaceComma;
      } else {
        let quotedNumeric = 0;
        let quotedComma = 0;
        for (const s of sample) {
          const re = /"([^"]*)"/g;
          let match: RegExpExecArray | null;
          while ((match = re.exec(s.text)) !== null) {
            const value = match[1].trim();
            if (isNumericCell(value)) quotedNumeric++;
            if (/^[-+]?\d+,\d+$/.test(value)) quotedComma++;
          }
        }
        if (quotedComma > 0 && quotedComma >= quotedNumeric / 2) {
          decimal = ",";
          decimalConfidence = "medium";
          decimalCount = quotedComma;
          notes.push("Some numbers are in quotes and use a comma as the decimal mark. Please check.");
        } else {
          decimal = ".";
          decimalConfidence = "high";
          decimalCount = thousandsCommaPoint + point;
        }
        if (thousandsCommaPoint > 0) thousands = "comma";
      }
    } else if (thousandsDotComma > 0) {
      thousands = "dot";
      decimal = ",";
      decimalConfidence = "high";
      decimalCount = thousandsDotComma;
    } else if (thousandsSpaceComma > 0) {
      thousands = "space";
      decimal = ",";
      decimalConfidence = "high";
      decimalCount = thousandsSpaceComma;
    } else if (thousandsCommaPoint > 0) {
      thousands = "comma";
      decimal = ".";
      decimalConfidence = "high";
      decimalCount = thousandsCommaPoint;
    } else if (group3 > 0 && comma === 0 && point === 0) {
      decimal = ",";
      decimalConfidence = "low";
      decimalCount = group3;
      notes.push("1,234 could mean 1.234 or 1234. Please check.");
    } else if (comma + group3 > 0 && point === 0) {
      decimal = ",";
      decimalConfidence = "high";
      decimalCount = comma + group3;
    } else if (point > 0 && comma + group3 === 0) {
      decimal = ".";
      decimalConfidence = "high";
      decimalCount = point;
    } else if (comma + group3 > 0 && point > 0) {
      decimal = comma + group3 >= point ? "," : ".";
      decimalConfidence = "low";
      decimalCount = Math.max(comma + group3, point);
      notes.push("Both decimal commas and decimal points appear (for example 1,5 and 2.5). Please check.");
    } else {
      decimal = ".";
      decimalConfidence = "low";
      decimalCount = 0;
    }
    choice.decimal = decimal;
    choice.thousands = thousands;
    if (decimalCount > 0) {
      notes.push(`The decimal mark is a ${decimal === "." ? "point" : "comma"}; ${decimalCount} number${decimalCount === 1 ? "" : "s"} use${decimalCount === 1 ? "s" : ""} it.`);
    } else {
      notes.push("No decimal numbers were found.");
    }
    if (thousands !== "none") {
      const word = thousands === "comma" ? "commas" : thousands === "dot" ? "dots" : "spaces";
      notes.push(`Thousands are separated by ${word}.`);
    }

    // 4. Header.
    const firstRecord = sample.find((s) => s.line > skipLines);
    const nextRecords = firstRecord
      ? sample.filter((s) => s.line > firstRecord.line).slice(0, 10)
      : [];
    let hasHeader = false;
    let headerConfidence: Confidence = "low";
    if (firstRecord) {
      const firstCells = splitCells(firstRecord.text, chosen.separator);
      const allNumeric = firstCells.length > 0 && firstCells.every(isNumericCell);
      if (allNumeric) {
        const numericRows = nextRecords.filter((r) => splitCells(r.text, chosen.separator).some(isNumericCell)).length;
        headerConfidence = nextRecords.length > 0 && numericRows / nextRecords.length >= 0.8 ? "high" : "medium";
        notes.push("The first row is data, not a header.");
      } else {
        let headerColumn = false;
        for (let j = 0; j < firstCells.length; j++) {
          if (isNumericCell(firstCells[j])) continue;
          const numeric = nextRecords.filter((r) => isNumericCell(splitCells(r.text, chosen.separator)[j] ?? "")).length;
          if (nextRecords.length > 0 && numeric / nextRecords.length >= 0.8) {
            headerColumn = true;
            break;
          }
        }
        if (headerColumn) {
          hasHeader = true;
          headerConfidence = nextRecords.length >= 3 ? "high" : "medium";
          notes.push("The first row is a header.");
        } else {
          const allText = firstCells.every((c) => !isNumericCell(c))
            && nextRecords.every((r) => splitCells(r.text, chosen.separator).every((c) => !isNumericCell(c)));
          if (allText) {
            hasHeader = true;
            headerConfidence = "low";
            notes.push("This file is all text, so the first row may be a header. Please check.");
          } else {
            hasHeader = false;
            headerConfidence = nextRecords.length > 0 ? "medium" : "low";
            notes.push("The first row is data, not a header.");
          }
        }
      }
    } else {
      notes.push("There are no rows after the skipped lines.");
    }
    choice.hasHeader = hasHeader;

    return { choice, separatorConfidence, decimalConfidence, headerConfidence, notes };
  } catch {
    return {
      choice,
      separatorConfidence: "low",
      decimalConfidence: "low",
      headerConfidence: "low",
      notes: ["The format could not be detected, so the defaults are shown. Please check."],
    };
  }
}
