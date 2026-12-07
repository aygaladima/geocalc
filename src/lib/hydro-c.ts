// Hydrographic surveying, Stage M-c: pure maths (no DOM, no React).
//
// Conventions (whole module): depths are positive downwards, heights and tides positive
// upwards, chart datum (CD) is the reference. Offsets are metres from the channel
// centreline, negative to port and positive to starboard. Distances in metres.
//
// Dredging volumes: end areas by exact integration of the piece-wise linear bed profile
// against the design template, volumes between sections by the average-end-area method.
// See docs/sources_M_C.md.

import { UserError } from "./angles";
import { num, splitRows } from "./parse";

// ---------------------------------------------------------------------------
// Shared small helpers (private to this stage)
// ---------------------------------------------------------------------------

/** Parse a number and refuse Infinity (a value such as 1e999 passes the plain number test). */
export function finiteNum(s: string | undefined, what: string, rowLabel?: string): number {
  const v = num(s, what, rowLabel);
  if (!Number.isFinite(v)) {
    throw new UserError(`${rowLabel ? rowLabel + ": " : ""}${what} "${s ?? ""}" is too large to use`);
  }
  return v;
}

/** Chainage as plain metres ("1250.5") or road-style kilometres+metres ("1+250.5"). */
export function parseChainage(s: string | undefined, rowLabel?: string): number {
  const t = (s ?? "").trim();
  const m = t.match(/^(\d+)\+(\d+(?:\.\d+)?)$/);
  if (m) return parseInt(m[1], 10) * 1000 + parseFloat(m[2]);
  return finiteNum(t, "Chainage", rowLabel);
}

// ---------------------------------------------------------------------------
// Dredging and channel volumes
// ---------------------------------------------------------------------------

export interface BedPoint {
  offset: number;
  depth: number;
}

export interface BedSection {
  chainage: number;
  /** Sorted by offset, strictly increasing. */
  pts: BedPoint[];
}

export interface Template {
  /** Flat bottom width (m). */
  bottomWidth: number;
  /** Horizontal run per 1 of vertical (3 means 3H:1V). */
  slope: number;
  /** Design depth below datum (m, positive down). */
  designDepth: number;
  /** Allowable (paid) over-depth below the design depth (m, zero or more). */
  overDepth: number;
}

export function makeTemplate(bottomWidth: number, slope: number, designDepth: number, overDepth: number): Template {
  if (!(bottomWidth > 0)) throw new UserError("The bottom width must be greater than zero (metres).");
  if (!(slope > 0)) {
    throw new UserError("The side slope must be greater than zero (horizontal run per 1 of vertical, for example 3 for 3H:1V). For a near-vertical wall use a small number such as 0.1.");
  }
  if (!(designDepth > 0)) throw new UserError("The design depth must be greater than zero (metres below datum, positive down).");
  if (!(overDepth >= 0)) throw new UserError("The allowable over-depth cannot be negative. Enter 0 if no over-depth is paid.");
  return { bottomWidth, slope, designDepth, overDepth };
}

/** Depth (positive down) of the template surface at an offset. `extra` shifts the whole
 *  template down by that many metres (used for the allowable over-depth template). */
export function templateDepth(t: Template, offset: number, extra = 0): number {
  const outside = Math.max(0, Math.abs(offset) - t.bottomWidth / 2);
  return t.designDepth + extra - outside / t.slope;
}

/** Template outline for drawing: [offset, depth] vertices between xmin and xmax, shifted down by
 *  `extra`, cut off where the sloping sides rise above `topDepth` (a depth, positive down).
 *  Returns an empty list if the template never appears inside the range. */
export function templateProfile(t: Template, xmin: number, xmax: number, extra: number, topDepth: number): [number, number][] {
  const half = t.bottomWidth / 2;
  const reach = half + (t.designDepth + extra - topDepth) * t.slope;
  const xl = Math.max(xmin, -reach);
  const xr = Math.min(xmax, reach);
  if (!(xl < xr)) return [];
  const xs = [xl, ...[-half, half].filter((x) => x > xl && x < xr), xr];
  return xs.map((x) => [x, templateDepth(t, x, extra)] as [number, number]);
}

/** Linear interpolation of the bed depth at an offset inside the surveyed range. */
export function bedDepthAt(pts: BedPoint[], x: number): number {
  if (x <= pts[0].offset) return pts[0].depth;
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i].offset) {
      const a = pts[i - 1];
      const b = pts[i];
      return a.depth + ((x - a.offset) / (b.offset - a.offset)) * (b.depth - a.depth);
    }
  }
  return pts[pts.length - 1].depth;
}

/** Exact integral of max(0, f) over a panel of width w where f is linear from f1 to f2. */
export function positivePartArea(w: number, f1: number, f2: number): number {
  if (f1 >= 0 && f2 >= 0) return (w * (f1 + f2)) / 2;
  if (f1 <= 0 && f2 <= 0) return 0;
  const p = Math.max(f1, f2);
  const n = Math.min(f1, f2);
  // The positive part is a triangle of height p and base w * p / (p - n).
  return (w * p * p) / (2 * (p - n));
}

/** Panel breakpoints: every surveyed offset plus the two template shoulders inside the range. */
export function breakpoints(pts: BedPoint[], t: Template): number[] {
  const xs = pts.map((p) => p.offset);
  const lo = xs[0];
  const hi = xs[xs.length - 1];
  const half = t.bottomWidth / 2;
  for (const s of [-half, half]) if (s > lo && s < hi && !xs.includes(s)) xs.push(s);
  return xs.sort((a, b) => a - b);
}

export interface Panel {
  x1: number;
  x2: number;
  /** Cut thickness (template depth minus bed depth) at each end; negative means the bed is already deeper. */
  f1: number;
  f2: number;
  area: number;
}

/** Cut area (m²) between the bed and the template shifted down by `extra`. Material is cut
 *  where the bed is shallower than the template. Only the surveyed offset range is counted. */
export function cutPanels(pts: BedPoint[], t: Template, extra = 0): Panel[] {
  const xs = breakpoints(pts, t);
  const out: Panel[] = [];
  for (let i = 1; i < xs.length; i++) {
    const x1 = xs[i - 1];
    const x2 = xs[i];
    const f1 = templateDepth(t, x1, extra) - bedDepthAt(pts, x1);
    const f2 = templateDepth(t, x2, extra) - bedDepthAt(pts, x2);
    out.push({ x1, x2, f1, f2, area: positivePartArea(x2 - x1, f1, f2) });
  }
  return out;
}

export function cutArea(pts: BedPoint[], t: Template, extra = 0): number {
  return cutPanels(pts, t, extra).reduce((s, p) => s + p.area, 0);
}

/** Greatest height of the bed above the design template (m), 0 if the bed is nowhere above it. */
export function maxShoal(pts: BedPoint[], t: Template): number {
  let m = 0;
  for (const x of breakpoints(pts, t)) m = Math.max(m, templateDepth(t, x) - bedDepthAt(pts, x));
  return m;
}

export interface SectionResult {
  chainage: number;
  minOffset: number;
  maxOffset: number;
  /** Area above the design template (required, "neat-line"). */
  reqArea: number;
  /** Area above the over-depth template (maximum payable). */
  payArea: number;
  /** payArea - reqArea: the allowable over-depth slice. */
  odArea: number;
  maxShoal: number;
  /** True when the survey covers the full flat bottom of the template. */
  coversBottom: boolean;
}

export interface Segment {
  from: number;
  to: number;
  length: number;
  reqVol: number;
  payVol: number;
  odVol: number;
}

export interface DredgeResult {
  sections: SectionResult[];
  segments: Segment[];
  totalReq: number;
  totalPay: number;
  totalOd: number;
}

export function sectionResult(s: BedSection, t: Template): SectionResult {
  const reqArea = cutArea(s.pts, t, 0);
  const payArea = cutArea(s.pts, t, t.overDepth);
  const minOffset = s.pts[0].offset;
  const maxOffset = s.pts[s.pts.length - 1].offset;
  const half = t.bottomWidth / 2;
  return {
    chainage: s.chainage,
    minOffset,
    maxOffset,
    reqArea,
    payArea,
    odArea: payArea - reqArea,
    maxShoal: maxShoal(s.pts, t),
    coversBottom: minOffset <= -half && maxOffset >= half,
  };
}

/** Average-end-area volume between two sections: V = (A1 + A2) / 2 × L. */
export function averageEndArea(a1: number, a2: number, length: number): number {
  return ((a1 + a2) / 2) * length;
}

export function dredgeVolumes(sections: BedSection[], t: Template): DredgeResult {
  const res = sections.map((s) => sectionResult(s, t));
  const segments: Segment[] = [];
  for (let i = 1; i < res.length; i++) {
    const a = res[i - 1];
    const b = res[i];
    const length = b.chainage - a.chainage;
    segments.push({
      from: a.chainage,
      to: b.chainage,
      length,
      reqVol: averageEndArea(a.reqArea, b.reqArea, length),
      payVol: averageEndArea(a.payArea, b.payArea, length),
      odVol: averageEndArea(a.odArea, b.odArea, length),
    });
  }
  return {
    sections: res,
    segments,
    totalReq: segments.reduce((s, x) => s + x.reqVol, 0),
    totalPay: segments.reduce((s, x) => s + x.payVol, 0),
    totalOd: segments.reduce((s, x) => s + x.odVol, 0),
  };
}

/** Parse "chainage, offset, depth" rows into sections (sorted by chainage, then offset). */
export function parseBedSections(text: string): BedSection[] {
  const rows = splitRows(text);
  if (rows.length === 0) {
    throw new UserError("Enter the bed sections, one sounding per line as: chainage, offset, depth (for example: 0, -40, 6.8).");
  }
  const groups = new Map<number, { offset: number; depth: number; line: number }[]>();
  for (const r of rows) {
    const lbl = `Line ${r.line}`;
    if (r.cells.length !== 3) {
      throw new UserError(`${lbl}: each row needs exactly three values: chainage, offset, depth (for example: 0, -40, 6.8). This row has ${r.cells.length}.`);
    }
    const ch = parseChainage(r.cells[0], lbl);
    const offset = finiteNum(r.cells[1], "Offset", lbl);
    const depth = finiteNum(r.cells[2], "Depth", lbl);
    const list = groups.get(ch) ?? [];
    const dup = list.find((p) => p.offset === offset);
    if (dup) throw new UserError(`${lbl}: offset ${offset} at chainage ${ch} is already given on line ${dup.line}. Each offset may appear once per chainage.`);
    list.push({ offset, depth, line: r.line });
    groups.set(ch, list);
  }
  const sections: BedSection[] = [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([chainage, list]) => ({
      chainage,
      pts: list.sort((a, b) => a.offset - b.offset).map((p) => ({ offset: p.offset, depth: p.depth })),
    }));
  if (sections.length < 2) {
    throw new UserError("At least two chainages are needed to compute a volume. Only one chainage was found; add another section.");
  }
  for (const s of sections) {
    if (s.pts.length < 3) {
      throw new UserError(`Chainage ${s.chainage} has only ${s.pts.length} offset${s.pts.length === 1 ? "" : "s"}. Each chainage needs at least three offsets.`);
    }
  }
  return sections;
}
