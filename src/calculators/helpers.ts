import { UserError, parseAngle } from "../lib/angles";
import { num, numOpt, splitRows } from "../lib/parse";
import type { Pt } from "../lib/cogo";
import type { Block, Ctx, Values } from "./types";

export const str = (v: Values, k: string) => String(v[k] ?? "").trim();

export interface NamedPt extends Pt {
  name: string;
  line: number;
}

/** "name, E, N" per line; or just "E, N" (names become P1, P2…). */
export function parsePoints(text: string, what = "point"): NamedPt[] {
  const rows = splitRows(text);
  return rows.map((r, i) => {
    const c = r.cells;
    const lbl = `Line ${r.line}`;
    if (c.length >= 3) return { name: c[0], e: num(c[1], "Easting", lbl), n: num(c[2], "Northing", lbl), line: r.line };
    if (c.length === 2) return { name: `P${i + 1}`, e: num(c[0], "Easting", lbl), n: num(c[1], "Northing", lbl), line: r.line };
    throw new UserError(`${lbl}: each ${what} needs a name, Easting and Northing separated by commas (for example: A, 1000.00, 2000.00)`);
  });
}

export function parseEN(text: string, label: string): Pt {
  const rows = splitRows(text);
  if (rows.length === 0 || rows[0].cells.length < 2) throw new UserError(`${label}: enter Easting and Northing separated by a comma (for example: 1000.00, 2000.00)`);
  const c = rows[0].cells;
  return { e: num(c[0], `${label} Easting`), n: num(c[1], `${label} Northing`) };
}

export function parseAng(s: string, label: string): number {
  try {
    return parseAngle(s);
  } catch (e) {
    throw new UserError(`${label}: ${(e as Error).message}`);
  }
}

export function reqNum(v: Values, k: string, label: string): number {
  return num(str(v, k), label);
}

export function optNum(v: Values, k: string): number | undefined {
  return numOpt(str(v, k));
}

export const kv = (rows: [string, string][], title?: string): Block => ({ kind: "kv", title, rows });

export function sgn(n: number, ctx: Ctx, d?: number) {
  return (n >= 0 ? "+" : "") + ctx.f(n, d);
}

export const note = (text: string, tone: "warn" | "info" | "error" = "info"): Block => ({ kind: "note", text, tone });

export function ratio(n: number): string {
  if (!Number.isFinite(n)) return "perfect closure";
  return `1 : ${Math.round(n).toLocaleString("en-GB")}`;
}
