// Stage F maths (pure functions, no DOM, no React).
// Part 1 (checkpoint F-1): position fixing for hydrographic surveying.
// Conventions: E (easting) then N (northing); bearings are clockwise from north, in degrees at the
// edges of each function; trigonometry is done in radians inside.
import { DEG, RAD, UserError, norm180, norm360 } from "./angles";
import type { Pt } from "./cogo";

/* ------------------------------------------------------------------ */
/* Small private helpers                                               */
/* ------------------------------------------------------------------ */

export const dist = (a: Pt, b: Pt): number => Math.hypot(b.e - a.e, b.n - a.n);

/** Whole-circle bearing (degrees, clockwise from north) from one point to another. */
export const bearingDeg = (from: Pt, to: Pt): number => norm360(Math.atan2(to.e - from.e, to.n - from.n) * RAD);

/** Angle (0 to 180 degrees) at point `at` between the directions to p and q. */
export function angleAtDeg(at: Pt, p: Pt, q: Pt): number {
  const ue = p.e - at.e, un = p.n - at.n, ve = q.e - at.e, vn = q.n - at.n;
  return Math.atan2(Math.abs(ue * vn - un * ve), ue * ve + un * vn) * RAD;
}

const cot = (x: number): number => Math.cos(x) / Math.sin(x);

function finite(x: number, what: string): number {
  if (!Number.isFinite(x)) throw new UserError(`${what} is not a usable number`);
  return x;
}

/* ------------------------------------------------------------------ */
/* Angle-of-cut quality rule of thumb                                   */
/* ------------------------------------------------------------------ */

/** Common rule of thumb for the angle of cut of two lines of position: 30° to 150°.
 *  Quoted in IHO Manual on Hydrography C-13 (1st ed. 2005, chapter 6). It is guidance, NOT a standard. */
export const CUT_MIN_DEG = 30;
export const CUT_MAX_DEG = 150;

export function cutIsStrong(cutDeg: number): boolean {
  return cutDeg >= CUT_MIN_DEG && cutDeg <= CUT_MAX_DEG;
}

/* ------------------------------------------------------------------ */
/* (1) Range-range fix: intersection of two circles                     */
/* ------------------------------------------------------------------ */

export type Side = "port" | "starboard";

export interface RangeRangeResult {
  baseline: number;
  /** distance from station 1 to the foot of the common chord, along the baseline */
  a: number;
  /** half-length of the common chord (distance from the baseline to each intersection) */
  h: number;
  foot: Pt;
  port: Pt;
  starboard: Pt;
  fix: Pt;
  other: Pt;
  /** angle at the fix between the directions to station 1 and station 2 (0 to 180°) */
  cutDeg: number;
  tangent: boolean;
}

/** Side rule: stand at station 1 and look towards station 2. Port is on your left, starboard on your right. */
export function rangeRange(s1: Pt, s2: Pt, r1: number, r2: number, side: Side): RangeRangeResult {
  [s1.e, s1.n, s2.e, s2.n].forEach((x) => finite(x, "A station coordinate"));
  finite(r1, "Range 1");
  finite(r2, "Range 2");
  if (r1 <= 0) throw new UserError("Range 1 must be greater than zero.");
  if (r2 <= 0) throw new UserError("Range 2 must be greater than zero.");
  const d = dist(s1, s2);
  if (d < 1e-9) throw new UserError("The two stations are at the same position, so there is no baseline. Check the station coordinates.");
  const tol = 1e-9;
  if (r1 + r2 < d - tol) {
    throw new UserError(
      `The two ranges (${r1} m and ${r2} m) add up to less than the distance between the stations (${d.toFixed(3)} m), so the circles do not reach each other. Check the ranges and the station coordinates.`,
    );
  }
  if (Math.abs(r1 - r2) > d + tol) {
    throw new UserError(
      `The two ranges (${r1} m and ${r2} m) differ by more than the distance between the stations (${d.toFixed(3)} m), so one circle lies completely inside the other and they never cross. Check the ranges and the station coordinates.`,
    );
  }
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h2 = r1 * r1 - a * a;
  const h = Math.sqrt(Math.max(0, h2));
  const ue = (s2.e - s1.e) / d;
  const un = (s2.n - s1.n) / d;
  const foot: Pt = { e: s1.e + a * ue, n: s1.n + a * un };
  // left of the direction (ue, un) is (-un, ue)
  const port: Pt = { e: foot.e - h * un, n: foot.n + h * ue };
  const starboard: Pt = { e: foot.e + h * un, n: foot.n - h * ue };
  const fix = side === "port" ? port : starboard;
  const other = side === "port" ? starboard : port;
  return { baseline: d, a, h, foot, port, starboard, fix, other, cutDeg: angleAtDeg(fix, s1, s2), tangent: h < 1e-9 * Math.max(r1, r2) };
}

/* ------------------------------------------------------------------ */
/* (2) Angle intersection: two lines of sight from shore stations       */
/* ------------------------------------------------------------------ */

/** Bearing from `from` to the boat, given the horizontal angle measured CLOCKWISE from the direction
 *  `from` → `reference` (the other station) to the boat. */
export function bearingFromBaseline(from: Pt, reference: Pt, angleDeg: number): number {
  return norm360(bearingDeg(from, reference) + angleDeg);
}

export interface IntersectionResult {
  baseline: number;
  fix: Pt;
  /** distance station 1 → fix and station 2 → fix */
  range1: number;
  range2: number;
  /** angle at the fix between the two lines of sight (0 to 180°) */
  cutDeg: number;
}

export function angleIntersection(s1: Pt, s2: Pt, brg1Deg: number, brg2Deg: number): IntersectionResult {
  [s1.e, s1.n, s2.e, s2.n, brg1Deg, brg2Deg].forEach((x) => finite(x, "An input value"));
  const baseline = dist(s1, s2);
  if (baseline < 1e-9) throw new UserError("The two stations are at the same position, so there is no baseline. Check the station coordinates.");
  const b1 = brg1Deg * DEG, b2 = brg2Deg * DEG;
  const d1e = Math.sin(b1), d1n = Math.cos(b1);
  const d2e = Math.sin(b2), d2n = Math.cos(b2);
  const crossD = d1e * d2n - d1n * d2e; // = sin(b1 - b2)
  if (Math.abs(crossD) < 1e-9) {
    throw new UserError("The two lines of sight are parallel (the bearings are equal or exactly opposite), so they never cross. Check the two bearings or angles.");
  }
  const dE = s2.e - s1.e, dN = s2.n - s1.n;
  // s1 + t1·d1 = s2 + t2·d2
  const t1 = (dE * d2n - dN * d2e) / crossD;
  const t2 = (dE * d1n - dN * d1e) / crossD;
  if (t1 < -1e-9 || t2 < -1e-9) {
    const which = t1 < -1e-9 && t2 < -1e-9 ? "both stations" : t1 < -1e-9 ? "station 1" : "station 2";
    throw new UserError(
      `The lines of sight cross behind ${which}, not in front of it. One of the bearings is probably 180° out or the stations are swapped. Check the bearings or angles.`,
    );
  }
  const fix: Pt = { e: s1.e + t1 * d1e, n: s1.n + t1 * d1n };
  return { baseline, fix, range1: t1, range2: t2, cutDeg: Math.abs(norm180(brg1Deg - brg2Deg)) };
}

/* ------------------------------------------------------------------ */
/* (3) Three-point resection, Tienstra's method, and the danger circle  */
/* ------------------------------------------------------------------ */

export interface Circle {
  centre: Pt;
  radius: number;
}

/** Circle through three points. Throws UserError when they are in a straight line. */
export function circumcircle(a: Pt, b: Pt, c: Pt): Circle {
  const bx = b.e - a.e, by = b.n - a.n, cx = c.e - a.e, cy = c.n - a.n;
  const cross = bx * cy - by * cx;
  if (Math.abs(cross) < 1e-9 * Math.hypot(bx, by) * Math.hypot(cx, cy) || Math.abs(cross) < 1e-12) {
    throw new UserError("The three stations are in a straight line (or two are at the same spot), so there is no triangle to work with. Choose three stations that are not in a line.");
  }
  const d = 2 * cross;
  const b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
  const ux = (cy * b2 - by * c2) / d;
  const uy = (bx * c2 - cx * b2) / d;
  return { centre: { e: a.e + ux, n: a.n + uy }, radius: Math.hypot(ux, uy) };
}

/** Angles seen from a boat at P to stations A, B, C, measured CLOCKWISE from the boat:
 *  alpha = A→B, beta = B→C, gamma = C→A (each 0–360°). Used to build test data and to check a fix. */
export function resectionAngles(p: Pt, a: Pt, b: Pt, c: Pt): { alpha: number; beta: number; gamma: number } {
  const ba = bearingDeg(p, a), bb = bearingDeg(p, b), bc = bearingDeg(p, c);
  return { alpha: norm360(bb - ba), beta: norm360(bc - bb), gamma: norm360(ba - bc) };
}

/** Warning distance for the danger circle. A blank/undefined user value means 10 % of the circle radius
 *  (a rule of thumb chosen for this tool, not a published standard). */
export function dangerWarnDistance(radius: number, userValue?: number): number {
  return userValue !== undefined && userValue > 0 ? userValue : 0.1 * radius;
}

export interface ResectionResult {
  fix: Pt;
  alpha: number;
  beta: number;
  /** third angle at the boat, C to A: 360° − α − β */
  gamma: number;
  /** interior angles of triangle ABC at A, B, C (degrees, always positive) */
  interior: { A: number; B: number; C: number };
  /** +1 when A→B→C runs clockwise on the plan, −1 when anticlockwise */
  orientation: 1 | -1;
  /** Tienstra weights at A, B, C */
  K: { A: number; B: number; C: number };
  circle: Circle;
  /** distance of the fix from the danger circle (absolute, metres) */
  dangerDistance: number;
  /** distances boat → A, B, C */
  ranges: { A: number; B: number; C: number };
  /** angles recomputed from the fix minus the observed ones (degrees); should be ~0 */
  residual: { alpha: number; beta: number };
}

/** Tienstra's formula (J. M. Tienstra; see docs/sources_F.md).
 *  alpha = clockwise angle at the boat from A to B, beta = from B to C, gamma = 360° − alpha − beta (C to A).
 *  The angle that sees side BC is beta, the angle that sees side CA is gamma, the angle that sees side AB is alpha, so
 *    K_A = 1 / (cot A − cot β),  K_B = 1 / (cot B − cot γ),  K_C = 1 / (cot C − cot α)
 *    P = (K_A·A + K_B·B + K_C·C) / (K_A + K_B + K_C).
 *  The interior angles A, B, C carry the sign +1 for a clockwise triangle ABC and −1 for an anticlockwise one;
 *  this makes the formula work for oriented areas, so the boat may be inside or outside the triangle. */
export function resectionTienstra(A: Pt, B: Pt, C: Pt, alphaDeg: number, betaDeg: number): ResectionResult {
  [A.e, A.n, B.e, B.n, C.e, C.n, alphaDeg, betaDeg].forEach((x) => finite(x, "An input value"));
  if (alphaDeg <= 0 || alphaDeg >= 360) throw new UserError("Angle α must be greater than 0° and less than 360°.");
  if (betaDeg <= 0 || betaDeg >= 360) throw new UserError("Angle β must be greater than 0° and less than 360°.");
  const gammaDeg = 360 - alphaDeg - betaDeg;
  if (gammaDeg <= 0) {
    throw new UserError(
      "Angles α and β add up to 360° or more, which leaves no room for the third angle. Measure both angles clockwise from the boat, with A, B and C seen from left to right.",
    );
  }
  const circle = circumcircle(A, B, C); // also refuses collinear stations
  const crossABC = (B.e - A.e) * (C.n - A.n) - (B.n - A.n) * (C.e - A.e);
  const orientation: 1 | -1 = crossABC < 0 ? 1 : -1;
  const ia = angleAtDeg(A, B, C), ib = angleAtDeg(B, C, A), ic = angleAtDeg(C, A, B);

  const al = alphaDeg * DEG, be = betaDeg * DEG, ga = gammaDeg * DEG;
  for (const [x, nm] of [[al, "α"], [be, "β"], [ga, "γ"]] as [number, string][]) {
    if (Math.abs(Math.sin(x)) < 1e-12) {
      throw new UserError(`Angle ${nm} is exactly 0° or 180°, which the Tienstra formula cannot handle. Check the angle, or use a different set of stations.`);
    }
  }
  const dA = cot(orientation * ia * DEG) - cot(be);
  const dB = cot(orientation * ib * DEG) - cot(ga);
  const dC = cot(orientation * ic * DEG) - cot(al);
  const dangerMsg =
    "The boat is on the danger circle (the circle through the three stations), so these two angles do not give a single position. Observe a different set of stations, or move the vessel away from the circle.";
  if ([dA, dB, dC].some((x) => !Number.isFinite(x) || Math.abs(x) < 1e-9)) throw new UserError(dangerMsg);
  const KA = 1 / dA, KB = 1 / dB, KC = 1 / dC;
  const sum = KA + KB + KC;
  if (Math.abs(sum) < 1e-9 * Math.max(Math.abs(KA), Math.abs(KB), Math.abs(KC))) throw new UserError(dangerMsg);
  const fix: Pt = { e: (KA * A.e + KB * B.e + KC * C.e) / sum, n: (KA * A.n + KB * B.n + KC * C.n) / sum };
  if (!Number.isFinite(fix.e) || !Number.isFinite(fix.n)) throw new UserError(dangerMsg);

  const back = resectionAngles(fix, A, B, C);
  return {
    fix,
    alpha: alphaDeg,
    beta: betaDeg,
    gamma: gammaDeg,
    interior: { A: ia, B: ib, C: ic },
    orientation,
    K: { A: KA, B: KB, C: KC },
    circle,
    dangerDistance: Math.abs(dist(fix, circle.centre) - circle.radius),
    ranges: { A: dist(fix, A), B: dist(fix, B), C: dist(fix, C) },
    residual: { alpha: norm180(back.alpha - alphaDeg), beta: norm180(back.beta - betaDeg) },
  };
}
