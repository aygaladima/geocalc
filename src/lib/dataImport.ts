/**
 * Data import helpers: detect the format of pasted or uploaded text, parse it
 * into rows, guess which source column belongs to which calculator field, and
 * turn the chosen columns back into the comma-separated text the calculators
 * expect.  Everything here is pure (no DOM), so it is tested directly.
 */

export type Delimiter = "," | ";" | "\t" | "|" | " ";
export type QuoteChar = '"' | "'";
export type DecimalSeparator = "." | ",";

/** A parsed row. `line` is the 1-based line in the original text where the row starts. */
export interface ImportRow {
  line: number;
  cells: string[];
}

export interface ParseOptions {
  /** Delimiter to use; "auto" detects it from the text. */
  delimiter?: Delimiter | "auto";
  /** Whether the first row is a header; "auto" detects it. */
  header?: boolean | "auto";
  /** Quote character; "auto" picks the one that appears in the text. */
  quote?: QuoteChar | "auto";
  /** Decimal separator used by numbers in the text; "auto" detects it. */
  decimal?: DecimalSeparator | "auto";
  /** Trim spaces around each cell (default true). */
  trim?: boolean;
  /** Skip lines whose first cell starts with # or // (default true, like the calculators). */
  comments?: boolean;
}

export interface ParseResult {
  delimiter: Delimiter;
  quote: QuoteChar;
  decimal: DecimalSeparator;
  /** Header names when the first row is a header, otherwise null. */
  header: string[] | null;
  /** Data rows (the header row is removed). */
  rows: ImportRow[];
  /** Every non-empty row, including the header. */
  allRows: ImportRow[];
  /** The largest number of cells in any row. */
  columns: number;
  /** 0 to 1 confidence scores for the automatic choices. */
  confidence: { delimiter: number; header: number; decimal: number };
  warnings: string[];
}

const CANDIDATES: Delimiter[] = [",", ";", "\t", "|", " "];
const DELIMITER_NAMES: Record<Delimiter, string> = {
  ",": "comma",
  ";": "semicolon",
  "\t": "tab",
  "|": "pipe",
  " ": "space",
};

/** Words that strongly suggest a header cell when the data itself is all text. */
const HEADER_WORDS = new Set([
  "name", "point", "pt", "id", "station", "stn", "label", "code",
  "easting", "east", "northing", "north", "latitude", "lat", "longitude", "lon", "long",
  "height", "elev", "elevation", "rl", "zenith", "z",
  "bearing", "brg", "azimuth", "az", "direction", "angle", "ha",
  "distance", "dist", "length", "len", "chainage", "ch", "offset",
  "depth", "time", "date", "from", "to", "type", "value", "sigma", "sd", "std",
  "bs", "is", "fs", "reading", "temperature", "salinity", "velocity", "area", "volume",
  "e", "n", "x", "y", "h", "d",
]);

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function delimiterName(d: Delimiter): string {
  return DELIMITER_NAMES[d];
}

function physicalLines(text: string): string[] {
  return stripBom(text).split(/\r\n|\n|\r/);
}

function isComment(line: string): boolean {
  const t = line.trim();
  return t.startsWith("#") || t.startsWith("//");
}

function countOutsideQuotes(line: string, delimiter: Delimiter, quote: QuoteChar): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === quote) {
      if (inQuotes && line[i + 1] === quote) {
        i++;
        continue;
      }
      inQuotes = !inQuotes;
    } else if (!inQuotes && c === delimiter) {
      count++;
    }
  }
  return count;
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
 * Detect the delimiter from the first non-empty lines.  Delimiters inside
 * quoted fields do not count.  A decimal comma in the data is not mistaken for
 * a comma delimiter when another delimiter is plausible.
 */
export function detectDelimiter(text: string, quote: QuoteChar = '"'): Delimiter {
  const lines = physicalLines(text)
    .map((l) => l.trim())
    .filter((l) => l && !isComment(l))
    .slice(0, 30);
  if (lines.length === 0) return ",";

  let best: { delimiter: Delimiter; score: number } | null = null;
  for (const delimiter of CANDIDATES) {
    const counts = delimiter === " "
      ? lines.map((l) => Math.max(0, l.split(/\s+/).length - 1))
      : lines.map((l) => countOutsideQuotes(l, delimiter, quote));
    const positive = counts.filter((c) => c > 0);
    if (positive.length === 0) continue;
    const modal = mode(positive);
    const consistent = positive.filter((c) => c === modal).length / positive.length;
    const coverage = positive.length / lines.length;
    if (coverage < 0.5 || consistent < 0.5) continue;

    let score = modal * (0.5 + 0.5 * consistent) * coverage;
    if (delimiter === " ") score *= 0.6; // prefer an explicit delimiter when both work

    // A decimal comma looks like a comma delimiter.  If semicolons are also
    // present, the commas are almost certainly decimal points.
    if (delimiter === ",") {
      const decimalCommas = (text.match(/\d,\d/g) ?? []).length;
      const semicolons = (text.match(/;/g) ?? []).length;
      if (decimalCommas > 0 && semicolons > 0) score *= 0.2;
    }
    if (delimiter === ";") {
      const decimalSemis = (text.match(/\d;\d/g) ?? []).length;
      if (decimalSemis > 0) score *= 0.2;
    }

    if (!best || score > best.score) best = { delimiter, score };
  }
  if (best) return best.delimiter;

  // No delimiter found: either one column, or columns separated by spaces.
  return lines.some((l) => l.split(/\s+/).length > 1) ? " " : ",";
}

function normCell(s: string): string {
  return s
    .toLowerCase()
    .replace(/[()]/g, " ")
    .replace(/[°]/g, " ")
    .replace(/[δ]/g, " delta ")
    .replace(/[σ]/g, " sigma ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokens(s: string): string[] {
  return normCell(s).split(/\s+/).filter(Boolean);
}

/** True for plain numbers, including thousands separators and decimal commas. */
export function looksNumeric(s: string): boolean {
  const t = s.trim().replace(/\s+/g, "");
  if (!t) return false;
  return (
    /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t) ||
    /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ||
    /^[-+]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ||
    /^[-+]?\d+,\d+$/.test(t)
  );
}

function numericFraction(cells: string[]): number {
  const nonEmpty = cells.filter((c) => c.trim() !== "");
  if (nonEmpty.length === 0) return 0;
  return nonEmpty.filter(looksNumeric).length / nonEmpty.length;
}

function headerWordCount(cells: string[]): number {
  return cells.reduce((n, c) => {
    const t = tokens(c);
    return n + (t.some((x) => HEADER_WORDS.has(x)) ? 1 : 0);
  }, 0);
}

/** Decide whether the first parsed row is a header row. */
export function detectHeader(rows: string[][]): { header: boolean; confidence: number } {
  if (rows.length < 2) return { header: false, confidence: 0 };
  const first = rows[0];
  const rest = rows.slice(1);
  const restCells = rest.flat();
  const firstNumeric = numericFraction(first);
  const restNumeric = numericFraction(restCells);

  // A first row of numbers is data (years as headers are not worth guessing).
  if (firstNumeric >= 0.8) return { header: false, confidence: 0.9 };

  // Labels followed by numbers is the usual surveying file.
  if (firstNumeric <= 0.25 && restNumeric >= 0.5) return { header: true, confidence: 0.9 };

  const firstWords = headerWordCount(first);
  const restWords = headerWordCount(restCells);
  if (firstWords > 0 && restWords === 0) return { header: true, confidence: 0.8 };

  // All-text columns (for example a list of names): header vocabulary decides.
  if (firstNumeric === 0 && restNumeric === 0 && firstWords >= Math.max(1, first.length - 1) && restWords <= restCells.length * 0.5) {
    return { header: true, confidence: 0.7 };
  }

  const firstNonEmpty = first.filter((c) => c.trim() !== "");
  const restNonEmpty = restCells.filter((c) => c.trim() !== "");
  const firstDuplicates = new Set(firstNonEmpty.map(normCell)).size < firstNonEmpty.length;
  const restDuplicates = new Set(restNonEmpty.map(normCell)).size < restNonEmpty.length;
  if (firstDuplicates && !restDuplicates) return { header: true, confidence: 0.6 };

  return { header: false, confidence: 0.5 };
}

/** Detect whether numbers use a dot or a comma as the decimal separator. */
export function detectDecimalSeparator(rows: string[][], delimiter: Delimiter): DecimalSeparator {
  let dotDecimal = 0;
  let commaDecimal = 0;
  let commaThousands = 0;
  for (const cells of rows) {
    for (const cell of cells) {
      const t = cell.trim().replace(/\s+/g, "");
      if (!t) continue;
      if (/^[-+]?\d+\.\d+$/.test(t) || /^[-+]?\d{1,3}(,\d{3})+\.\d+$/.test(t)) dotDecimal++;
      else if (/^[-+]?\d+,\d+$/.test(t) || /^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(t)) commaDecimal++;
      else if (/^[-+]?\d{1,3}(,\d{3})+$/.test(t)) commaThousands++;
    }
  }
  // In a comma-delimited file a comma inside a parsed cell can only come from a
  // quoted field, so it is a decimal comma.
  if (delimiter === ",") {
    if (commaDecimal > 0 && dotDecimal === 0 && commaThousands === 0) return ",";
    return ".";
  }
  return commaDecimal > dotDecimal ? "," : ".";
}

/** Change a number written with decimal commas into the dot form the calculators use. */
export function normalizeNumberCell(cell: string, decimal: DecimalSeparator): string {
  const t = cell.trim().replace(/\s+/g, "");
  if (!t) return "";
  if (decimal === ",") {
    if (/^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(t)) return t.replace(/\./g, "").replace(",", ".");
    // Groups of exactly three digits are thousands separators; otherwise a
    // comma between digits is a decimal comma.
    if (/^[-+]?\d{1,3}(,\d{3})+$/.test(t)) return t.replace(/,/g, "");
    if (/^[-+]?\d+,\d+$/.test(t)) return t.replace(",", ".");
    return cell;
  }
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return t.replace(/,/g, "");
  return cell;
}

function quoteFor(_text: string, quote: QuoteChar | "auto"): QuoteChar {
  // Always use double quotes unless the caller asks for single quotes:
  // apostrophes are common in names and must not start a quoted field.
  return quote === "auto" ? '"' : quote;
}

/**
 * Parse delimited text into rows.  Handles a UTF-8 BOM, CR, LF and CRLF line
 * endings, quoted fields, doubled quotes inside quoted fields, and newlines
 * inside quoted fields.  Blank rows and comment lines are skipped.
 */
export function parseDelimited(text: string, options: ParseOptions = {}): ParseResult {
  const clean = stripBom(text ?? "");
  const quote = quoteFor(clean, options.quote ?? "auto");
  const delimiter = options.delimiter === "auto" || !options.delimiter
    ? detectDelimiter(clean, quote)
    : options.delimiter;
  const trim = options.trim !== false;
  const comments = options.comments !== false;

  const allRows: ImportRow[] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let line = 1;
  let rowStart = 1;

  const pushCell = () => {
    row.push(trim ? cell.trim() : cell);
    cell = "";
  };
  const pushRow = () => {
    if (cell !== "" || row.length > 0) pushCell();
    if (row.length > 0) {
      const first = row[0] ?? "";
      const empty = row.every((c) => c.trim() === "");
      if (!empty && !(comments && (first.trim().startsWith("#") || first.trim().startsWith("//")))) {
        allRows.push({ line: rowStart, cells: row });
      }
    }
    row = [];
  };

  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];

    if (inQuotes) {
      if (c === quote) {
        if (clean[i + 1] === quote) {
          cell += quote;
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (c === "\n") line++;
        cell += c;
      }
      continue;
    }

    if (c === quote && cell.trim() === "") {
      inQuotes = true;
      continue;
    }
    if (delimiter !== " " && c === delimiter) {
      pushCell();
      continue;
    }
    if (delimiter === " " && c !== "\n" && c !== "\r" && /\s/.test(c)) {
      // Runs of spaces are one separator; do not create empty cells.
      if (cell !== "") pushCell();
      continue;
    }
    if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      pushRow();
      line++;
      rowStart = line;
      continue;
    }
    cell += c;
  }
  pushRow();

  const headerChoice = options.header === "auto" || options.header === undefined
    ? detectHeader(allRows.map((r) => r.cells))
    : { header: options.header, confidence: 1 };
  const header = headerChoice.header && allRows.length > 0 ? allRows[0].cells : null;
  const rows = header ? allRows.slice(1) : allRows;
  const columns = allRows.reduce((m, r) => Math.max(m, r.cells.length), 0);
  const decimal = options.decimal === "auto" || options.decimal === undefined
    ? detectDecimalSeparator(rows.map((r) => r.cells), delimiter)
    : options.decimal;

  const warnings: string[] = [];
  const ragged = allRows.filter((r) => r.cells.length !== columns);
  if (ragged.length > 0) {
    warnings.push(`${ragged.length} row${ragged.length > 1 ? "s" : ""} ${ragged.length > 1 ? "have" : "has"} a different number of cells (line${ragged.length > 1 ? "s" : ""} ${ragged.slice(0, 5).map((r) => r.line).join(", ")}). Check the separator.`);
  }

  return {
    delimiter,
    quote,
    decimal,
    header,
    rows,
    allRows,
    columns,
    confidence: {
      delimiter: Math.min(1, 0.4 + 0.1 * columns),
      header: headerChoice.confidence,
      decimal: Math.min(1, 0.5 + 0.1 * columns),
    },
    warnings,
  };
}

/** Column aliases for the roles used by the calculators. */
const ROLE_ALIASES: Record<string, string[]> = {
  name: ["name", "point", "pt", "id", "station", "stn", "label", "point name", "point id", "point no"],
  point: ["point", "pt", "name", "id", "station", "stn", "label"],
  easting: ["easting", "east", "e", "x", "em", "e m", "eastings"],
  east: ["east", "easting", "e", "x"],
  northing: ["northing", "north", "n", "y", "nm", "n m", "northings"],
  north: ["north", "northing", "n", "y"],
  height: ["height", "elev", "elevation", "rl", "z", "h", "heights"],
  bearing: ["bearing", "brg", "azimuth", "az", "direction", "bearings"],
  azimuth: ["azimuth", "az", "bearing", "brg", "direction"],
  distance: ["distance", "dist", "d", "length", "len", "distances", "distance m"],
  sigma: ["sigma", "sd", "std", "std dev", "standard deviation", "sigma mm", "sigma m"],
  angle: ["angle", "horizontal angle", "ha", "angles"],
  depth: ["depth", "dep", "depths"],
  time: ["time", "t", "epoch", "utc"],
  latitude: ["latitude", "lat", "phi"],
  longitude: ["longitude", "lon", "long", "lambda"],
  chainage: ["chainage", "ch", "chainages"],
  offset: ["offset", "off", "offsets"],
  area: ["area", "a"],
  velocity: ["velocity", "v", "speed"],
};

function aliasesFor(role: string): string[] {
  const out = new Set<string>();
  const words = new Set(tokens(role));
  Object.entries(ROLE_ALIASES).forEach(([key, aliases]) => {
    if (words.has(key)) aliases.forEach((a) => out.add(a));
  });
  return [...out];
}

function mappingScore(column: string, role: string): number {
  const c = normCell(column);
  const r = normCell(role);
  if (!c || !r) return 0;
  if (c === r) return 100;

  const aliases = aliasesFor(role);
  if (aliases.some((a) => normCell(a) === c)) return 95;
  if (aliases.some((a) => {
    const na = normCell(a);
    return na.length >= 2 && (c.startsWith(na) || na.startsWith(c));
  })) return 85;

  const ct = new Set(tokens(column));
  const rt = new Set(tokens(role));
  let overlap = 0;
  ct.forEach((t) => { if (rt.has(t)) overlap++; });
  if (overlap > 0) return 45 + overlap * 8;
  if (c.startsWith(r) || r.startsWith(c)) return 60;
  if (c.includes(r) || r.includes(c)) return 50;
  return 0;
}

/**
 * Guess which source column belongs to each role.  Returns one column index
 * (or -1 for "not imported") per role, never using a column twice.
 */
export function suggestMapping(header: string[] | null, roles: string[], columns: number): number[] {
  if (!header) return roles.map((_, i) => (i < columns ? i : -1));

  const scored: { role: number; column: number; score: number }[] = [];
  roles.forEach((role, j) => {
    for (let c = 0; c < columns; c++) {
      const score = mappingScore(header[c] ?? `Column ${c + 1}`, role);
      if (score >= 45) scored.push({ role: j, column: c, score });
    }
  });
  scored.sort((a, b) => b.score - a.score || a.role - b.role || a.column - b.column);

  const map = new Array<number>(roles.length).fill(-1);
  const used = new Set<number>();
  for (const s of scored) {
    if (map[s.role] >= 0 || used.has(s.column)) continue;
    map[s.role] = s.column;
    used.add(s.column);
  }
  // Anything still unmatched falls back to the next free column in order.
  roles.forEach((_, j) => {
    if (map[j] >= 0) return;
    for (let c = 0; c < columns; c++) {
      if (!used.has(c)) {
        map[j] = c;
        used.add(c);
        break;
      }
    }
  });
  return map;
}

export interface ImportValidation {
  errors: string[];
  warnings: string[];
  emptyCells: number;
  raggedRows: number;
}

/** Check a mapping against the parsed rows and describe any problems in plain sentences. */
export function validateMapping(rows: ImportRow[], mapping: number[], roles: string[], columns: number): ImportValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (rows.length === 0) errors.push("There are no data rows to import.");
  if (mapping.length !== roles.length) errors.push("The column mapping does not match the fields to import.");
  if (roles.length > 0 && mapping.every((c) => c < 0)) errors.push("Choose at least one column to import.");

  const used = new Map<number, string[]>();
  mapping.forEach((c, j) => {
    if (c >= 0) used.set(c, [...(used.get(c) ?? []), roles[j]]);
  });
  used.forEach((roleNames, c) => {
    if (roleNames.length > 1) {
      errors.push(`Column ${c + 1} is used for ${roleNames.join(" and ")}. Choose a different column for one of them.`);
    }
  });
  mapping.forEach((c, j) => {
    if (c >= columns) {
      errors.push(`"${roles[j]}" is mapped to column ${c + 1}, but the data has only ${columns} column${columns === 1 ? "" : "s"}.`);
    }
  });

  const modal = rows.length ? mode(rows.map((r) => r.cells.length)) : columns;
  const ragged = rows.filter((r) => r.cells.length !== modal);
  if (ragged.length > 0) {
    warnings.push(`${ragged.length} row${ragged.length > 1 ? "s" : ""} ${ragged.length > 1 ? "have" : "has"} a different number of cells (line${ragged.length > 1 ? "s" : ""} ${ragged.slice(0, 5).map((r) => r.line).join(", ")}). Check the separator.`);
  }

  let emptyCells = 0;
  let emptyRows = 0;
  const emptyMessages: string[] = [];
  rows.forEach((r) => {
    const mapped = mapping.map((c) => (c >= 0 ? (r.cells[c] ?? "").trim() : ""));
    if (mapping.length > 0 && mapped.every((v) => v === "")) {
      emptyRows++;
      warnings.push(`Row ${r.line} is empty in every mapped column and will be skipped.`);
      return;
    }
    mapping.forEach((c, j) => {
      if (c >= 0 && (r.cells[c] ?? "").trim() === "") {
        emptyCells++;
        if (emptyMessages.length < 6) emptyMessages.push(`Row ${r.line}: "${roles[j]}" is empty`);
      }
    });
  });
  if (emptyCells > 0) {
    warnings.push(`${emptyCells} empty cell${emptyCells > 1 ? "s" : ""} in the mapped columns: ${emptyMessages.join("; ")}${emptyCells > 6 ? `; and ${emptyCells - 6} more` : ""}.`);
  }
  if (rows.length > 0 && emptyRows === rows.length) {
    errors.push("Every row is empty in the mapped columns.");
  }

  return { errors, warnings, emptyCells, raggedRows: ragged.length };
}

export interface ImportTextOptions {
  decimal?: DecimalSeparator;
  /** Replace commas, semicolons and tabs inside a cell with spaces (the calculators split on those). */
  sanitize?: boolean;
}

export interface ImportText {
  text: string;
  skipped: number;
  replaced: number;
}

/** Build the comma-separated text that goes into a calculator's textarea. */
export function toImportText(rows: ImportRow[], mapping: number[], options: ImportTextOptions = {}): ImportText {
  const decimal = options.decimal ?? ".";
  const sanitize = options.sanitize ?? true;
  const lines: string[] = [];
  let skipped = 0;
  let replaced = 0;

  for (const row of rows) {
    const cells = mapping.map((c) => (c >= 0 ? row.cells[c] ?? "" : ""));
    if (cells.every((c) => c.trim() === "")) {
      skipped++;
      continue;
    }
    const out = cells.map((value) => {
      let v = normalizeNumberCell(value, decimal);
      if (sanitize && !looksNumeric(v) && /[,;\t]/.test(v)) {
        replaced++;
        v = v.replace(/[,;\t]+/g, " ").replace(/\s+/g, " ").trim();
      }
      return v;
    });
    lines.push(out.join(", "));
  }

  return { text: lines.join("\n"), skipped, replaced };
}

/** A short summary of the format detected in a piece of text. */
export interface FormatInfo {
  delimiter: Delimiter;
  quote: QuoteChar;
  header: boolean;
  decimal: DecimalSeparator;
  columns: number;
  rows: number;
}

/** Detect the separator, header and decimal sign without doing the mapping. */
export function detectFormat(text: string): FormatInfo {
  const r = parseDelimited(text);
  return {
    delimiter: r.delimiter,
    quote: r.quote,
    header: r.header !== null,
    decimal: r.decimal,
    columns: r.columns,
    rows: r.rows.length,
  };
}

/** Alias kept for callers that use the shorter name. */
export const parseImport = parseDelimited;
