import { UserError } from "./angles";
import type { Pt } from "./cogo";

export interface AreaResult {
  signedArea: number;
  area: number;
  perimeter: number;
  clockwise: boolean;
  selfIntersecting: boolean;
  crossings: [number, number][];
  rows: { i: number; e: number; n: number; a: number; b: number; cross: number }[];
  sumA: number;
  sumB: number;
}

function segCross(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const d = (a: Pt, b: Pt, c: Pt) => (b.e - a.e) * (c.n - a.n) - (b.n - a.n) * (c.e - a.e);
  const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Coordinate (shoelace) area. Points listed in boundary order; polygon closes automatically. */
export function areaByCoordinates(pts: Pt[]): AreaResult {
  const n = pts.length;
  if (n < 3) throw new UserError("at least 3 points are needed to enclose an area");
  const o = pts[0];
  let sumA = 0, sumB = 0, per = 0;
  const rows: AreaResult["rows"] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    // shift to first point to keep precision with large coordinates
    const a = (p.e - o.e) * (q.n - o.n);
    const b = (q.e - o.e) * (p.n - o.n);
    sumA += a;
    sumB += b;
    per += Math.hypot(q.e - p.e, q.n - p.n);
    rows.push({ i, e: p.e, n: p.n, a: p.e * q.n, b: q.e * p.n, cross: a - b });
  }
  const signed = (sumA - sumB) / 2; // positive = anticlockwise in an E/N frame
  const crossings: [number, number][] = [];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segCross(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) crossings.push([i, j]);
    }
  return {
    signedArea: signed,
    area: Math.abs(signed),
    perimeter: per,
    clockwise: signed < 0,
    selfIntersecting: crossings.length > 0,
    crossings,
    rows,
    sumA,
    sumB,
  };
}

/** Trapezoidal rule for equally spaced offsets. */
export function trapezoidal(offsets: number[], h: number): number {
  if (offsets.length < 2) throw new UserError("at least 2 offsets are needed");
  let s = (offsets[0] + offsets[offsets.length - 1]) / 2;
  for (let i = 1; i < offsets.length - 1; i++) s += offsets[i];
  return s * h;
}

/** Simpson's rule: needs an odd number of offsets (even number of intervals). */
export function simpson(offsets: number[], h: number): number {
  const n = offsets.length - 1;
  if (n < 2 || n % 2 !== 0) throw new UserError("Simpson's rule needs an odd number of offsets (an even number of intervals)");
  let s = offsets[0] + offsets[n];
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * offsets[i];
  return (s * h) / 3;
}
