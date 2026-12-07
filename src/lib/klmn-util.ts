// Shared tiny helpers for modules K to N (pure, no DOM). Listed in docs/MERGE_KLMN.md as an extra new file.
import { UserError } from "./angles";
import { splitRows } from "./parse";

/**
 * Split a textarea into rows and check the number of columns.
 * `columns` names the columns in order (for the error text); `minCols` columns are required.
 */
export function rowsOf(text: string, columns: string[], minCols: number, minRows: number, what: string): { line: number; cells: string[] }[] {
  const rows = splitRows(text);
  if (rows.length === 0) throw new UserError(`${what} is empty. Enter one record per line: ${columns.join(", ")}.`);
  for (const r of rows) {
    if (r.cells.length < minCols) {
      throw new UserError(`Line ${r.line}: expected ${minCols} values (${columns.slice(0, minCols).join(", ")}) but found ${r.cells.length}.`);
    }
  }
  if (rows.length < minRows) throw new UserError(`${what} needs at least ${minRows} line${minRows === 1 ? "" : "s"}; you entered ${rows.length}.`);
  return rows;
}

/** A number cell with the plain "Line n: Name "x" is not a number" error. */
export function cellNum(cells: string[], i: number, name: string, line: number): number {
  const s = (cells[i] ?? "").trim();
  if (s === "") throw new UserError(`Line ${line}: ${name} is missing.`);
  const n = Number(s);
  if (!Number.isFinite(n) || !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) throw new UserError(`Line ${line}: ${name} "${s}" is not a number.`);
  return n;
}

export function cellNumOpt(cells: string[], i: number, name: string, line: number): number | undefined {
  const s = (cells[i] ?? "").trim();
  if (s === "") return undefined;
  return cellNum(cells, i, name, line);
}

export function cellName(cells: string[], i: number, what: string, line: number): string {
  const s = (cells[i] ?? "").trim();
  if (s === "") throw new UserError(`Line ${line}: ${what} is missing.`);
  return s;
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
