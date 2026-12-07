// Hydrographic surveying, Stage M-a: pure maths (no DOM, no React).
// Conventions: depths positive DOWN, heights and tides positive UP, chart datum (CD) is the reference.
// Metres, seconds, m/s. Angles are not needed in this stage.
import { UserError } from "./angles";

// ───────────────────────── 1. Sounding reduction ─────────────────────────

export interface ReductionInput {
  draft: number; // transducer draft below the water surface (m), >= 0
  squat: number; // vessel sinkage due to speed (m), >= 0
  settlement: number; // vessel sinkage due to loading/settlement (m), >= 0
  reading: number; // observed depth below the transducer (m)
  tide: number | null; // height of water surface above chart datum (m), null = missing
  heave: number; // heave, positive UP (m)
}

export interface ReductionResult {
  depthBelowSurface: number;
  reducedDepth: number | null; // below chart datum, positive down (null when the tide is missing)
  seabedHeight: number | null; // height of seabed above chart datum = −reducedDepth
  drying: boolean;
}

/** Depth below surface = reading + draft + squat + settlement − heave.
 *  Reduced depth = depth below surface − tide.  Seabed height = −reduced depth.
 *  Convention (UNVERIFIED against IHO C-13 wording; see docs/sources_M_A.md). */
export function reduceSounding(i: ReductionInput): ReductionResult {
  const depthBelowSurface = i.reading + i.draft + i.squat + i.settlement - i.heave;
  if (i.tide === null) return { depthBelowSurface, reducedDepth: null, seabedHeight: null, drying: false };
  const reducedDepth = depthBelowSurface - i.tide;
  return { depthBelowSurface, reducedDepth, seabedHeight: -reducedDepth, drying: reducedDepth < 0 };
}

// ───────────────────────── 2. Tide and datum ─────────────────────────

/** "hh:mm" or "hh:mm:ss" (24 h clock) → seconds after midnight. */
export function parseClock(s: string, label: string): number {
  const t = String(s ?? "").trim();
  const m = t.match(/^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?$/);
  if (!m) throw new UserError(`${label}: time "${t}" must look like hh:mm or hh:mm:ss (for example 06:30)`);
  const h = Number(m[1]), mi = Number(m[2]), se = m[3] ? Number(m[3]) : 0;
  if (h > 23 || mi > 59 || se >= 60) throw new UserError(`${label}: time "${t}" is not a valid 24-hour clock time`);
  return h * 3600 + mi * 60 + se;
}

export function formatClock(sec: number): string {
  const r = Math.round(sec);
  const h = Math.floor(r / 3600), m = Math.floor((r % 3600) / 60), s = r % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(h)}:${p(m)}${s ? ":" + p(s) : ""}`;
}

export interface Interp {
  value: number;
  extrapolated: boolean;
}

/** Linear interpolation in a series with strictly increasing x. Returns null if x is outside the
 *  series and extrapolation is not allowed. Extrapolation continues the first or last segment. */
export function interpSeries(xs: number[], ys: number[], x: number, allowExtrapolation: boolean): Interp | null {
  const n = xs.length;
  if (n < 2) throw new UserError("A record needs at least two readings to interpolate between.");
  const outside = x < xs[0] || x > xs[n - 1];
  if (outside && !allowExtrapolation) return null;
  let i = 0;
  if (x >= xs[n - 1]) i = n - 2;
  else if (x > xs[0]) while (xs[i + 1] < x) i++;
  const w = (x - xs[i]) / (xs[i + 1] - xs[i]);
  return { value: ys[i] + w * (ys[i + 1] - ys[i]), extrapolated: outside };
}

export interface GaugeRec {
  t: number; // seconds
  a: number; // height at gauge A
  b: number; // height at gauge B
}

export interface TideAtPoint {
  hA: number;
  hB: number;
  h: number;
  tA: number;
  tB: number;
  extrapolated: boolean;
}

/** Tide at a survey point a fraction f (0 = gauge A, 1 = gauge B) along the line A→B.
 *  lagMin = minutes by which the tide at B is later than at A (0 = no co-tidal lag).
 *  The point's tide curve is the A curve delayed by f·lag, so
 *    h(t) = (1−f)·hA(t − f·lag) + f·hB(t + (1−f)·lag).
 *  Returns null when a needed time is outside a gauge record and extrapolation is off. */
export function tideAtPoint(g: GaugeRec[], t: number, f: number, lagMin: number, allow: boolean): TideAtPoint | null {
  const ts = g.map((r) => r.t);
  const tA = t - f * lagMin * 60;
  const tB = t + (1 - f) * lagMin * 60;
  const a = interpSeries(ts, g.map((r) => r.a), tA, allow);
  const b = interpSeries(ts, g.map((r) => r.b), tB, allow);
  if (!a || !b) return null;
  return { hA: a.value, hB: b.value, h: (1 - f) * a.value + f * b.value, tA, tB, extrapolated: a.extrapolated || b.extrapolated };
}

export type Datum = "cd" | "msl" | "local";
export const DATUM_NAMES: Record<Datum, string> = { cd: "Chart datum (CD)", msl: "Mean sea level (MSL)", local: "Local levelling datum" };

/** height above new datum = height above old datum + offset.
 *  offCdMsl converts CD → MSL; offMslLocal converts MSL → local. Returns the net offset from → to. */
export function datumOffset(from: Datum, to: Datum, offCdMsl: number, offMslLocal: number): number {
  const fromCd: Record<Datum, number> = { cd: 0, msl: offCdMsl, local: offCdMsl + offMslLocal }; // height above datum X = height above CD + fromCd[X]
  return fromCd[to] - fromCd[from];
}

export const convertDatum = (h: number, from: Datum, to: Datum, offCdMsl: number, offMslLocal: number) =>
  h + datumOffset(from, to, offCdMsl, offMslLocal);

// ───────────────────────── 3. Sound velocity ─────────────────────────

export interface SvLayer {
  z0: number;
  z1: number;
  c0: number;
  c1: number;
  thickness: number;
  layerSpeed: number; // mean of the two end speeds
  time: number; // one-way travel time through the layer (s)
  cumTime: number; // one-way time from the surface to z1 (s)
  meanToHere: number; // Σh / Σ(h/c) from the surface to z1
}

export interface SvProfile {
  layers: SvLayer[];
  totalDepth: number;
  totalTime: number;
  meanSpeed: number;
  addedSurfacePoint: boolean;
}

/** Layer-thickness-weighted harmonic mean, c = Σh / Σ(h/c_layer), with c_layer = mean of the layer's
 *  two end speeds. If the first depth is below 0, a surface point with the first speed is added. */
export function soundProfile(depths: number[], speeds: number[]): SvProfile {
  if (depths.length !== speeds.length || depths.length < 2) throw new UserError("A sound-speed profile needs at least two rows (depth, speed).");
  let z = [...depths], c = [...speeds];
  let added = false;
  if (z[0] > 0) {
    z = [0, ...z];
    c = [c[0], ...c];
    added = true;
  }
  const layers: SvLayer[] = [];
  let sumH = 0, sumT = 0;
  for (let i = 0; i < z.length - 1; i++) {
    const h = z[i + 1] - z[i];
    const cl = (c[i] + c[i + 1]) / 2;
    const dt = h / cl;
    sumH += h;
    sumT += dt;
    layers.push({ z0: z[i], z1: z[i + 1], c0: c[i], c1: c[i + 1], thickness: h, layerSpeed: cl, time: dt, cumTime: sumT, meanToHere: sumH / sumT });
  }
  return { layers, totalDepth: sumH, totalTime: sumT, meanSpeed: sumH / sumT, addedSurfacePoint: added };
}

/** Mackenzie (1981), J. Acoust. Soc. Am. 70(3), 807–812, nine-term equation. T °C, S ppt, D m → m/s. */
export function mackenzie(T: number, S: number, D: number): number {
  return (
    1448.96 +
    4.591 * T -
    5.304e-2 * T * T +
    2.374e-4 * T * T * T +
    1.34 * (S - 35) +
    1.63e-2 * D +
    1.675e-7 * D * D -
    1.025e-2 * T * (S - 35) -
    7.139e-13 * T * D * D * D
  );
}

/** Validity range stated in the abstract of Mackenzie (1981). */
export const MACKENZIE_RANGE = { T: [-2, 30], S: [30, 40], D: [0, 8000] } as const;

export function mackenzieWarnings(T: number, S: number, D: number): string[] {
  const w: string[] = [];
  const R = MACKENZIE_RANGE;
  if (T < R.T[0] || T > R.T[1]) w.push(`temperature ${T} °C is outside ${R.T[0]} to ${R.T[1]} °C`);
  if (S < R.S[0] || S > R.S[1]) w.push(`salinity ${S} ppt is outside ${R.S[0]} to ${R.S[1]} ppt`);
  if (D < R.D[0] || D > R.D[1]) w.push(`depth ${D} m is outside ${R.D[0]} to ${R.D[1]} m`);
  return w;
}

export interface BarCheck {
  cTrue: number;
  factor: number;
  percent: number;
}

/** c_true = c_assumed × bar depth / measured depth. */
export function barCheck(barDepth: number, assumedC: number, measuredDepth: number): BarCheck {
  if (!(barDepth > 0) || !(assumedC > 0) || !(measuredDepth > 0)) throw new UserError("Bar depth, assumed sound speed and measured depth must all be greater than zero.");
  const factor = barDepth / measuredDepth;
  return { cTrue: assumedC * factor, factor, percent: (factor - 1) * 100 };
}

/** d_true = d_measured × c_true / c_assumed. */
export const correctDepth = (dMeasured: number, cAssumed: number, cTrue: number) => (dMeasured * cTrue) / cAssumed;

// ───────────────────────── 4. IHO S-44 ─────────────────────────

export const S44_EDITION = "IHO S-44 Edition 6.1.0 (October 2022), Table 1";

export type S44Id = "exclusive" | "special" | "1a1b" | "2";

export interface S44Order {
  id: S44Id;
  label: string;
  a: number; // TVU depth-independent part (m)
  b: number; // TVU depth-dependent part (fraction of depth)
  thuFixed: number; // THU fixed part (m)
  thuFraction: number; // THU depth-dependent part (fraction of depth), 0 where the order defines none
}

export const S44_ORDERS: S44Order[] = [
  { id: "exclusive", label: "Exclusive", a: 0.15, b: 0.0075, thuFixed: 1, thuFraction: 0 },
  { id: "special", label: "Special", a: 0.25, b: 0.0075, thuFixed: 2, thuFraction: 0 },
  { id: "1a1b", label: "Order 1a/1b", a: 0.5, b: 0.013, thuFixed: 5, thuFraction: 0.05 },
  { id: "2", label: "Order 2", a: 1.0, b: 0.023, thuFixed: 20, thuFraction: 0.1 },
];

export function s44Order(id: string): S44Order {
  const o = S44_ORDERS.find((x) => x.id === id);
  if (!o) throw new UserError(`Unknown IHO order "${id}". Choose Exclusive, Special, 1a/1b or 2.`);
  return o;
}

function checkDepth(d: number) {
  if (!Number.isFinite(d) || d < 0) throw new UserError("Depth must be zero or more (depths are positive downwards).");
}

/** Maximum allowable TVU (95 %) = √(a² + (b·d)²). */
export function s44Tvu(order: S44Order | string, d: number): number {
  const o = typeof order === "string" ? s44Order(order) : order;
  checkDepth(d);
  return Math.sqrt(o.a * o.a + (o.b * d) * (o.b * d));
}

/** Maximum allowable THU (95 %) = fixed part + fraction × depth. */
export function s44Thu(order: S44Order | string, d: number): number {
  const o = typeof order === "string" ? s44Order(order) : order;
  checkDepth(d);
  return o.thuFixed + o.thuFraction * d;
}

// ───────────────────────── 5. Cross-line analysis ─────────────────────────

export function meanOf(x: number[]): number {
  return x.reduce((s, v) => s + v, 0) / x.length;
}

/** Sample standard deviation (n − 1). */
export function sdSample(x: number[]): number {
  if (x.length < 2) throw new UserError("At least two crossings are needed to compute a standard deviation.");
  const m = meanOf(x);
  return Math.sqrt(x.reduce((s, v) => s + (v - m) * (v - m), 0) / (x.length - 1));
}

export interface CrossRow {
  main: number;
  cross: number;
  diff: number; // main − cross
  depth: number; // mean of the two depths, used for the limit
  limit: number;
  pass: boolean;
}

export interface CrossStats {
  rows: CrossRow[];
  mean: number;
  sd: number;
  rms: number;
  maxAbs: number;
  nPass: number;
  percentWithin: number;
  factor: number; // 1 or √2
}

/** Cross-line statistics. The limit at each crossing is s44Tvu(order, mean of the two depths),
 *  multiplied by √2 when root2 is true. */
export function crossLineStats(main: number[], cross: number[], order: S44Order | string, root2: boolean): CrossStats {
  if (main.length !== cross.length || main.length < 2) throw new UserError("At least two crossings are needed for cross-line statistics.");
  const factor = root2 ? Math.SQRT2 : 1;
  const rows: CrossRow[] = main.map((m, i) => {
    const depth = (m + cross[i]) / 2;
    const limit = factor * s44Tvu(order, depth);
    const diff = m - cross[i];
    return { main: m, cross: cross[i], diff, depth, limit, pass: Math.abs(diff) <= limit };
  });
  const d = rows.map((r) => r.diff);
  const nPass = rows.filter((r) => r.pass).length;
  return {
    rows,
    mean: meanOf(d),
    sd: sdSample(d),
    rms: Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length),
    maxAbs: Math.max(...d.map(Math.abs)),
    nPass,
    percentWithin: (100 * nPass) / rows.length,
    factor,
  };
}
