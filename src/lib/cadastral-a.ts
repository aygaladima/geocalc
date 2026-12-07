// Stage N-a: pure maths for cadastral / construction calculators. No DOM, no React.
// Conventions: plane grid coordinates E then N in metres; bearings clockwise from north (degrees at the edges).
import { DEG, RAD, UserError, norm360 } from "./angles";

/** Exact: 1 international foot = 0.3048 m (International Yard and Pound Agreement 1959; NIST SP 811 / Handbook 44 App. C). */
export const FT_TO_M = 0.3048;
/** Exact: 1 acre = 43 560 international ft² = 43 560 × 0.3048² m² (NIST SP 811 App. B.9 / Handbook 44 App. C). */
export const ACRE_M2 = 4046.8564224;
/** 1 hectare = 10 000 m² (SI, definition). */
export const HECTARE_M2 = 10000;
/** Closing errors below this (metres) are reported as "exact closure" (the prompt's 1 mm rule). */
export const EXACT_CLOSURE_M = 0.001;

export interface CaPt {
  e: number;
  n: number;
}

// ---------------------------------------------------------------- basic geometry

/** Whole-circle bearing (degrees, clockwise from north) and distance from one point to another. */
export function bearingDist(from: CaPt, to: CaPt): { az: number; dist: number } {
  const dE = to.e - from.e;
  const dN = to.n - from.n;
  const dist = Math.hypot(dE, dN);
  return { az: dist === 0 ? 0 : norm360(Math.atan2(dE, dN) * RAD), dist };
}

/** Signed shoelace area (m²): positive when the points run anticlockwise on an E (x) / N (y) plane.
 *  Computed relative to the first point so large coordinates do not lose precision. */
export function signedArea(pts: CaPt[]): number {
  if (pts.length < 3) return 0;
  const o = pts[0];
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += (a.e - o.e) * (b.n - o.n) - (b.e - o.e) * (a.n - o.n);
  }
  return s / 2;
}

export const polygonArea = (pts: CaPt[]): number => Math.abs(signedArea(pts));

const cross = (o: CaPt, a: CaPt, b: CaPt) => (a.e - o.e) * (b.n - o.n) - (a.n - o.n) * (b.e - o.e);

function onSegment(a: CaPt, b: CaPt, p: CaPt): boolean {
  return Math.min(a.e, b.e) <= p.e && p.e <= Math.max(a.e, b.e) && Math.min(a.n, b.n) <= p.n && p.n <= Math.max(a.n, b.n);
}

/** True when the closed segments ab and cd share at least one point (touching counts). */
export function segmentsIntersect(a: CaPt, b: CaPt, c: CaPt, d: CaPt): boolean {
  const d1 = Math.sign(cross(a, b, c));
  const d2 = Math.sign(cross(a, b, d));
  const d3 = Math.sign(cross(c, d, a));
  const d4 = Math.sign(cross(c, d, b));
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  if (d1 === 0 && onSegment(a, b, c)) return true;
  if (d2 === 0 && onSegment(a, b, d)) return true;
  if (d3 === 0 && onSegment(c, d, a)) return true;
  if (d4 === 0 && onSegment(c, d, b)) return true;
  return false;
}

/** A polygon is simple when no two edges cross or touch (except neighbours at their shared corner)
 *  and no corner folds straight back on itself. */
export function isSimplePolygon(pts: CaPt[]): boolean {
  const m = pts.length;
  if (m < 3) return false;
  for (let i = 0; i < m; i++) {
    for (let j = i + 1; j < m; j++) {
      const a = pts[i], b = pts[(i + 1) % m];
      const c = pts[j], d = pts[(j + 1) % m];
      const adjacent = j === i + 1 || (i === 0 && j === m - 1);
      if (adjacent) {
        // shared corner s; the other ends must not lie in the same direction from s
        // (edges i, i+1 share b = c; edges 0 and m-1 share a = d)
        const s = j === i + 1 ? b : a;
        const p = j === i + 1 ? a : b;
        const q = j === i + 1 ? d : c;
        const u = { e: p.e - s.e, n: p.n - s.n };
        const w = { e: q.e - s.e, n: q.n - s.n };
        const cr = u.e * w.n - u.n * w.e;
        const dt = u.e * w.e + u.n * w.n;
        if (Math.abs(cr) <= 1e-12 * Math.hypot(u.e, u.n) * Math.hypot(w.e, w.n) && dt > 0) return false;
      } else if (segmentsIntersect(a, b, c, d)) return false;
    }
  }
  return true;
}

/** Beacon letters: A…Z, then AA, AB, … */
export function letterName(i: number): string {
  let s = "";
  let k = i;
  do {
    s = String.fromCharCode(65 + (k % 26)) + s;
    k = Math.floor(k / 26) - 1;
  } while (k >= 0);
  return s;
}

// ---------------------------------------------------------------- deed closure

export interface DeedCall {
  /** whole-circle bearing, degrees */
  az: number;
  /** distance, metres (already converted from feet if needed) */
  dist: number;
}

export interface DeedBowditch {
  /** correction applied to each call's ΔE and ΔN (metres) */
  corrE: number[];
  corrN: number[];
  /** corrected points, start first (n+1 points; the last one equals the start to rounding error) */
  pts: CaPt[];
  /** corrected bearing and distance of every call */
  calls: DeedCall[];
  area: number;
  /** what is left over after the correction (should be ~1e-12 m) */
  residualE: number;
  residualN: number;
}

export interface DeedResult {
  /** start point followed by the end point of every call (n+1 points) */
  pts: CaPt[];
  dE: number[];
  dN: number[];
  /** computed end minus start */
  misE: number;
  misN: number;
  closingError: number;
  /** bearing of the closing line from the computed end back to the start; null when closure is exact */
  closingAz: number | null;
  perimeter: number;
  /** perimeter / closing error (Infinity when the closing error is exactly zero) */
  precision: number;
  exact: boolean;
  area: number;
  simple: boolean;
  bowditch: DeedBowditch;
}

export function deedTraverse(start: CaPt, calls: DeedCall[]): DeedResult {
  if (calls.length < 2) throw new UserError("A deed needs at least 2 calls (bearing and distance lines) to enclose anything. Add more lines.");
  const dE = calls.map((c) => c.dist * Math.sin(c.az * DEG));
  const dN = calls.map((c) => c.dist * Math.cos(c.az * DEG));
  const pts: CaPt[] = [{ ...start }];
  for (let i = 0; i < calls.length; i++) {
    const p = pts[i];
    pts.push({ e: p.e + dE[i], n: p.n + dN[i] });
  }
  const end = pts[pts.length - 1];
  const misE = end.e - start.e;
  const misN = end.n - start.n;
  const closingError = Math.hypot(misE, misN);
  const exact = closingError < EXACT_CLOSURE_M;
  const perimeter = calls.reduce((s, c) => s + c.dist, 0);
  const precision = closingError === 0 ? Infinity : perimeter / closingError;
  const closingAz = exact ? null : bearingDist(end, start).az;
  const area = polygonArea(pts);
  const ring = exact ? pts.slice(0, -1) : pts;
  const simple = ring.length < 4 ? true : isSimplePolygon(ring);

  // Bowditch (compass rule): each call gets a share of the misclosure in proportion to its length.
  const corrE = calls.map((c) => (-misE * c.dist) / perimeter);
  const corrN = calls.map((c) => (-misN * c.dist) / perimeter);
  const bpts: CaPt[] = [{ ...start }];
  const bcalls: DeedCall[] = [];
  for (let i = 0; i < calls.length; i++) {
    const de = dE[i] + corrE[i];
    const dn = dN[i] + corrN[i];
    const p = bpts[i];
    bpts.push({ e: p.e + de, n: p.n + dn });
    bcalls.push({ az: norm360(Math.atan2(de, dn) * RAD), dist: Math.hypot(de, dn) });
  }
  const bend = bpts[bpts.length - 1];
  const bowditch: DeedBowditch = {
    corrE,
    corrN,
    pts: bpts,
    calls: bcalls,
    area: polygonArea(bpts),
    residualE: bend.e - start.e,
    residualN: bend.n - start.n,
  };
  return { pts, dE, dN, misE, misN, closingError, closingAz, perimeter, precision, exact, area, simple, bowditch };
}

// ---------------------------------------------------------------- beacon subdivision

export interface SubBeacon {
  name: string;
  e: number;
  n: number;
  /** "corner" (an original corner) or "division" (a new point on a divided side) */
  kind: "corner" | "division";
  /** index of the original corner (0-based) when kind is "corner" */
  cornerIndex?: number;
}

export interface SubPlot {
  no: number;
  beacons: string[];
  pts: CaPt[];
  area: number;
  /** length of the plot's side on the first divided side and on the opposite divided side */
  lenFirst: number;
  lenSecond: number;
}

export interface SubBoundary {
  from: string;
  to: string;
  az: number;
  dist: number;
}

export interface Subdivision {
  beacons: SubBeacon[];
  plots: SubPlot[];
  boundaries: SubBoundary[];
  parcelArea: number;
  sumAreas: number;
  /** sumAreas − parcelArea (should be below 1e-6 m², i.e. 1 mm²) */
  difference: number;
}

/**
 * Divide a quadrilateral into equal-frontage plots.
 * corners: P1..P4 in order round the parcel. pair 0 divides sides P1–P2 and P3–P4; pair 1 divides P2–P3 and P4–P1.
 * The first divided side is cut at t = k/N from its first corner; the opposite side is cut at the matching
 * fractions measured in the opposite direction (so the dividing lines run across the parcel); each new boundary joins matching points.
 * Beacons B1…Bn are numbered walking round the perimeter from P1 (P1, points on P1–P2, P2, P2–P3, P3, P3–P4, P4, P4–P1).
 */
export function subdivideQuad(corners: CaPt[], nPlots: number, pair: 0 | 1): Subdivision {
  if (corners.length !== 4) throw new UserError(`Enter exactly 4 corners (one per line); you entered ${corners.length}.`);
  if (!Number.isInteger(nPlots) || nPlots < 2) throw new UserError("The number of plots must be a whole number of 2 or more.");
  if (nPlots > 200) throw new UserError("The number of plots is limited to 200. Enter a smaller number.");
  if (!isSimplePolygon(corners)) {
    throw new UserError("The four corners make a self-intersecting (crossed or touching) figure. Re-check the corner order: go round the parcel one way, without crossing.");
  }
  const parcelSigned = signedArea(corners);
  if (Math.abs(parcelSigned) < 1e-9) throw new UserError("The four corners enclose no area (they lie on a straight line). Check the coordinates.");

  const a = pair;
  const Q = [0, 1, 2, 3].map((k) => corners[(a + k) % 4]); // Q1..Q4: Q1Q2 and Q3Q4 are the divided sides
  const N = nPlots;
  const lerp = (p: CaPt, q: CaPt, t: number): CaPt => ({ e: p.e + t * (q.e - p.e), n: p.n + t * (q.n - p.n) });
  const U: CaPt[] = [];
  const V: CaPt[] = [];
  for (let k = 0; k <= N; k++) {
    U.push(k === 0 ? Q[0] : k === N ? Q[1] : lerp(Q[0], Q[1], k / N));
    V.push(k === 0 ? Q[3] : k === N ? Q[2] : lerp(Q[3], Q[2], k / N));
  }

  // Walk round the perimeter from P1 and name the beacons.
  const keyPt = new Map<string, CaPt>();
  const walk: { key: string; kind: "corner" | "division"; cornerIndex?: number }[] = [];
  for (let s = 0; s < 4; s++) {
    walk.push({ key: `C${s}`, kind: "corner", cornerIndex: s });
    keyPt.set(`C${s}`, corners[s]);
    if (s === a) for (let k = 1; k < N; k++) walk.push({ key: `U${k}`, kind: "division" });
    if (s === (a + 2) % 4) for (let k = N - 1; k >= 1; k--) walk.push({ key: `V${k}`, kind: "division" });
  }
  for (let k = 1; k < N; k++) {
    keyPt.set(`U${k}`, U[k]);
    keyPt.set(`V${k}`, V[k]);
  }
  const nameOf = new Map<string, string>();
  const beacons: SubBeacon[] = walk.map((w, i) => {
    const name = `B${i + 1}`;
    nameOf.set(w.key, name);
    const p = keyPt.get(w.key)!;
    return { name, e: p.e, n: p.n, kind: w.kind, cornerIndex: w.cornerIndex };
  });

  const keyU = (k: number) => (k === 0 ? `C${a}` : k === N ? `C${(a + 1) % 4}` : `U${k}`);
  const keyV = (k: number) => (k === 0 ? `C${(a + 3) % 4}` : k === N ? `C${(a + 2) % 4}` : `V${k}`);
  const plots: SubPlot[] = [];
  const sign = Math.sign(parcelSigned);
  for (let k = 1; k <= N; k++) {
    const pts = [U[k - 1], U[k], V[k], V[k - 1]];
    const sa = signedArea(pts);
    if (Math.sign(sa) !== sign || !isSimplePolygon(pts)) {
      throw new UserError("The dividing lines would fall outside the parcel because its shape is too irregular. Try dividing the other pair of sides.");
    }
    plots.push({
      no: k,
      beacons: [keyU(k - 1), keyU(k), keyV(k), keyV(k - 1)].map((x) => nameOf.get(x)!),
      pts,
      area: Math.abs(sa),
      lenFirst: bearingDist(U[k - 1], U[k]).dist,
      lenSecond: bearingDist(V[k - 1], V[k]).dist,
    });
  }
  const boundaries: SubBoundary[] = [];
  for (let k = 1; k < N; k++) {
    const bd = bearingDist(U[k], V[k]);
    boundaries.push({ from: nameOf.get(`U${k}`)!, to: nameOf.get(`V${k}`)!, az: bd.az, dist: bd.dist });
  }
  const parcelArea = Math.abs(parcelSigned);
  const sumAreas = plots.reduce((s, p) => s + p.area, 0);
  return { beacons, plots, boundaries, parcelArea, sumAreas, difference: sumAreas - parcelArea };
}

// ---------------------------------------------------------------- tolerance rules

/** Angular misclosure limit c·√n (seconds of arc), n = number of stations/angles. */
export function angularLimit(cSeconds: number, nStations: number): number {
  if (!(cSeconds > 0)) throw new UserError("The angular constant c must be more than zero.");
  if (!(nStations >= 1)) throw new UserError("The number of stations must be 1 or more.");
  return cSeconds * Math.sqrt(nStations);
}

/** Levelling misclosure limit c·√K (millimetres), K = levelled distance in km. */
export function levellingLimit(cMm: number, kKm: number): number {
  if (!(cMm > 0)) throw new UserError("The levelling constant c must be more than zero.");
  if (!(kKm > 0)) throw new UserError("The levelled distance K must be more than zero.");
  return cMm * Math.sqrt(kKm);
}
