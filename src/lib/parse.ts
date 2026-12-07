import { UserError } from "./angles";

/** Split pasted text into trimmed non-empty rows, with their original 1-based line numbers.
 *  Lines starting with # or // are comments. */
export function splitRows(text: string): { line: number; cells: string[] }[] {
  const out: { line: number; cells: string[] }[] = [];
  String(text ?? "")
    .split(/\r?\n/)
    .forEach((raw, i) => {
      const t = raw.trim();
      if (!t || t.startsWith("#") || t.startsWith("//")) return;
      out.push({ line: i + 1, cells: splitCells(t) });
    });
  return out;
}

/** Cells separated by comma, semicolon or tab. If none of those is present, by whitespace. */
export function splitCells(line: string): string[] {
  if (/[,;\t]/.test(line)) return line.split(/[,;\t]/).map((c) => c.trim());
  return line.split(/\s+/);
}

export function num(s: string | undefined, what: string, rowLabel?: string): number {
  const t = (s ?? "").trim().replace(/,/g, "");
  if (t === "" || !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) {
    throw new UserError(`${rowLabel ? rowLabel + ": " : ""}${what} "${s ?? ""}" is not a number`);
  }
  return parseFloat(t);
}

export function numOpt(s: string | undefined): number | undefined {
  const t = (s ?? "").trim();
  if (t === "" || t === "-" || t === "–") return undefined;
  const v = Number(t);
  return Number.isFinite(v) ? v : undefined;
}

export function fieldNum(v: Record<string, string | boolean>, key: string, label: string): number {
  return num(String(v[key] ?? ""), label);
}

export function need(cond: boolean, msg: string): void {
  if (!cond) throw new UserError(msg);
}
