// River discharge by the velocity-area method (pure maths, no DOM, no React).
//
// Conventions: distances in metres measured from the bank datum, depths positive downwards,
// velocities in m/s, discharge in m3/s. Verticals are in order of increasing distance.
//
// Sources (full list in docs/sources_RIVER.md):
//  - ISO 748:2021, Hydrometry - Measurement of liquid flow in open channels - Velocity area
//    methods using point velocity measurements (5th ed.): mean-section and mid-section methods,
//    minimum number of verticals, segment share limits.
//  - Turnipseed & Sauer (2010), USGS Techniques and Methods 3-A8; Rantz et al. (1982), USGS WSP 2175:
//    0.6-depth and 0.2/0.8-depth mean velocity, mid-section computation.

import { UserError } from "./angles";

export type VelocityMethod = "one-point" | "two-point";
export type DischargeMethod = "mid-section" | "mean-section";

/** One measuring vertical. `line` is the 1-based input line (for error messages). */
export interface Vertical {
  line: number;
  x: number; // distance from the bank datum, m
  depth: number; // m, >= 0
  v: number; // mean velocity in the vertical, m/s, >= 0
}

/** One segment of the cross-section (a vertical's strip for mid-section, a panel for mean-section). */
export interface Segment {
  /** Distance of the vertical (mid-section) or of the panel's start (mean-section). */
  x0: number;
  /** Equals x0 for mid-section; end distance of the panel for mean-section. */
  x1: number;
  width: number;
  depth: number;
  velocity: number;
  area: number;
  q: number;
  /** Share of the total discharge, in per cent (0 when the total discharge is 0). */
  pct: number;
}

export interface DischargeResult {
  method: DischargeMethod;
  segments: Segment[];
  width: number; // last distance minus first distance
  totalArea: number;
  totalQ: number;
  meanVelocity: number;
  maxPct: number;
  maxIndex: number;
  /** Indices of segments carrying more than 10 % of the total. */
  over10: number[];
  /** Indices of segments carrying more than 5 % (and at most 10 %) of the total. */
  over5: number[];
}

/** Mean velocity in a vertical from the point readings (m/s).
 *  one-point: the reading at 0.6 of the depth below the surface is the mean.
 *  two-point: the mean of the readings at 0.2 and 0.8 of the depth. */
export function verticalMeanVelocity(method: VelocityMethod, reading1: number, reading2?: number): number {
  if (method === "one-point") return reading1;
  if (reading2 === undefined) throw new UserError("The two-point method needs two velocities (at 0.2 and 0.8 of the depth).");
  return (reading1 + reading2) / 2;
}

/** Check the verticals and throw a plain-sentence UserError naming the line. */
export function validateVerticals(verts: Vertical[]): void {
  if (verts.length < 3) {
    throw new UserError(
      "At least 3 verticals are needed: the two water's edges and at least one measuring vertical in between. Add more rows.",
    );
  }
  verts.forEach((p, i) => {
    const lbl = `Line ${p.line}`;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.depth) || !Number.isFinite(p.v)) {
      throw new UserError(`${lbl}: every value must be a finite number.`);
    }
    if (p.depth < 0) throw new UserError(`${lbl}: the depth is negative. Depths are positive downwards; use 0 at a water's edge.`);
    if (p.v < 0) {
      throw new UserError(`${lbl}: the velocity is negative. Enter velocities as positive numbers (flow reversal is not handled here).`);
    }
    if (i > 0 && !(p.x > verts[i - 1].x)) {
      throw new UserError(
        `${lbl}: the distance must be larger than on the previous row (Line ${verts[i - 1].line}). Put the rows in order of distance from the bank, with no repeats.`,
      );
    }
  });
  if (!verts.some((p) => p.depth > 0)) throw new UserError("All depths are zero, so there is no flow area. Check the depth column.");
}

/** Mid-section method: Q = sum v_i * d_i * w_i, where w_i runs from the mid-point to the previous
 *  vertical to the mid-point to the next vertical (end verticals: half the adjacent interval). */
export function midSection(verts: Vertical[]): Segment[] {
  validateVerticals(verts);
  const n = verts.length;
  const raw = verts.map((p, i) => {
    const w = i === 0 ? (verts[1].x - p.x) / 2 : i === n - 1 ? (p.x - verts[n - 2].x) / 2 : (verts[i + 1].x - verts[i - 1].x) / 2;
    const area = p.depth * w;
    return { x0: p.x, x1: p.x, width: w, depth: p.depth, velocity: p.v, area, q: area * p.v };
  });
  return withShares(raw);
}

/** Mean-section method: each panel between two adjacent verticals has area (d_i + d_i+1)/2 * dx and
 *  velocity (v_i + v_i+1)/2; the discharge is the sum of the panel products. */
export function meanSection(verts: Vertical[]): Segment[] {
  validateVerticals(verts);
  const raw = [];
  for (let i = 0; i < verts.length - 1; i++) {
    const a = verts[i];
    const b = verts[i + 1];
    const width = b.x - a.x;
    const depth = (a.depth + b.depth) / 2;
    const velocity = (a.v + b.v) / 2;
    const area = depth * width;
    raw.push({ x0: a.x, x1: b.x, width, depth, velocity, area, q: area * velocity });
  }
  return withShares(raw);
}

function withShares(raw: Omit<Segment, "pct">[]): Segment[] {
  const total = raw.reduce((s, r) => s + r.q, 0);
  return raw.map((r) => ({ ...r, pct: total > 0 ? (r.q / total) * 100 : 0 }));
}

/** Full velocity-area computation with totals and share warnings. */
export function computeDischarge(verts: Vertical[], method: DischargeMethod): DischargeResult {
  const segments = method === "mid-section" ? midSection(verts) : meanSection(verts);
  const totalArea = segments.reduce((s, r) => s + r.area, 0);
  const totalQ = segments.reduce((s, r) => s + r.q, 0);
  if (!(totalArea > 0)) throw new UserError("The total flow area is zero. Check the distances and depths.");
  let maxPct = 0;
  let maxIndex = 0;
  segments.forEach((s, i) => {
    if (s.pct > maxPct) {
      maxPct = s.pct;
      maxIndex = i;
    }
  });
  return {
    method,
    segments,
    width: verts[verts.length - 1].x - verts[0].x,
    totalArea,
    totalQ,
    meanVelocity: totalQ / totalArea,
    maxPct,
    maxIndex,
    over10: segments.flatMap((s, i) => (s.pct > 10 ? [i] : [])),
    over5: segments.flatMap((s, i) => (s.pct > 5 && s.pct <= 10 ? [i] : [])),
  };
}

/** Number of sampling verticals: verticals with a water depth above zero.
 *  (ISO 748:2021 treats the depth measurement at the water's edge as additional to the minimum.) */
export function countSamplingVerticals(verts: Vertical[]): number {
  return verts.filter((p) => p.depth > 0).length;
}

/** Recommended minimum number of verticals by channel width (ISO 748:2021, 5th ed.):
 *  width < 0.5 m: 15; 0.5 m to 5 m: 20; over 5 m: 22. The standard leaves exactly 0.5 m and 5 m open;
 *  here 0.5 m counts as the narrow class and 5 m as the middle class. */
export function minimumVerticals(width: number): number {
  if (width <= 0.5) return 15;
  if (width <= 5) return 20;
  return 22;
}

/** A tidy vertical exaggeration so the section is readable on a plot: depth is multiplied by this. */
export function plotExaggeration(width: number, maxDepth: number): number {
  if (!(width > 0) || !(maxDepth > 0)) return 1;
  const ideal = width / (maxDepth * 4); // aim for a section about 4 times wider than deep
  if (ideal <= 1) return 1;
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
  let best = 1;
  for (const s of steps) if (s <= ideal) best = s;
  return best;
}
