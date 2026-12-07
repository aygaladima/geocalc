// Stage L-b2 maths: map-accuracy statistics (NSSDA) and collinearity equations.
// Pure functions, double precision, no DOM, no React. Angles are RADIANS in here.
//
// NOTE FOR MERGE: Stage L-b1 (lidar-density) also puts its maths in this file name in the real project.
// This copy only holds the Stage L-b2 sections. See docs/MERGE_L_B.md.

import { UserError } from "./angles";
import type { Matrix } from "./matrix";

/* ------------------------------------------------------------------ */
/* Section 1: map accuracy against checkpoints (NSSDA)                 */
/* ------------------------------------------------------------------ */

/** Constants. Sources in docs/sources_L_B.md. */
export const NSSDA_H_FACTOR = 1.7308; // Accuracy_r = 1.7308 x RMSE_r when RMSE_x = RMSE_y (FGDC-STD-007.3-1998, ch. 3, Appendix 3-A)
export const NSSDA_V_FACTOR = 1.96; // Accuracy_z = 1.9600 x RMSE_z (FGDC-STD-007.3-1998)
export const NSSDA_CIRC_FACTOR = 2.4477; // 95 % circular factor on one axis sigma (Greenwalt & Shultz 1968, quoted by NSSDA)
export const NSSDA_RATIO_LIMIT = 0.6; // NSSDA: 0.5(RMSE_x+RMSE_y) approximation allowed when RMSE_min/RMSE_max is 0.6 to 1.0
export const NSSDA_MIN_POINTS = 20; // NSSDA: "A minimum of 20 check points shall be tested"
export const ASPRS2_MIN_POINTS = 30; // ASPRS Positional Accuracy Standards, Edition 2 (2023/2024): minimum 30 checkpoints

export interface Checkpoint {
  name: string;
  line: number;
  meas: [number, number, number];
  ref: [number, number, number];
}

export interface AxisStat {
  mean: number;
  sd: number; // sample standard deviation (n - 1)
  rmse: number;
  min: number;
  max: number;
}

export type HorizontalCase = "equal-ish" | "unequal";

export interface PointError {
  name: string;
  line: number;
  dx: number;
  dy: number;
  dz: number;
  dr: number;
}

export interface AccuracyStats {
  n: number;
  errors: PointError[]; // error = measured - reference
  x: AxisStat;
  y: AxisStat;
  z: AxisStat;
  r: AxisStat; // statistics of the radial error dr (rmse here equals RMSE_r)
  rmseX: number;
  rmseY: number;
  rmseR: number;
  rmseZ: number;
  worstR: PointError;
  worstZ: PointError;
  ratio: number; // RMSE_min / RMSE_max (1 when both are zero)
  hCase: HorizontalCase;
  accR95: number; // headline horizontal accuracy at 95 %
  accR95Formula: string;
  accR95Approx: number; // 2.4477 x 0.5 x (RMSE_x + RMSE_y)
  accR95Exact: number; // numerical 95 % radius for independent normal errors with sigma = RMSE_x, RMSE_y
  accZ95: number; // 1.9600 x RMSE_z
}

function axisStat(e: number[]): AxisStat {
  const n = e.length;
  const mean = e.reduce((s, v) => s + v, 0) / n;
  const sd = n > 1 ? Math.sqrt(e.reduce((s, v) => s + (v - mean) * (v - mean), 0) / (n - 1)) : 0;
  const rmse = Math.sqrt(e.reduce((s, v) => s + v * v, 0) / n);
  return { mean, sd, rmse, min: Math.min(...e), max: Math.max(...e) };
}

/**
 * Radius R such that P(radial error <= R) = p for independent, zero-mean normal errors with
 * standard deviations sx and sy. P(R) = (1 / (2 pi sx sy)) * Int_0^{2pi} (1 - exp(-R^2 q/2)) / q dtheta,
 * with q(theta) = cos^2/sx^2 + sin^2/sy^2. Solved by bisection. With sx = sy this gives sigma*sqrt(-2 ln(1-p)),
 * i.e. 2.4477 sigma for p = 0.95, which is the NSSDA circular factor.
 */
export function circularError(sx: number, sy: number, p = 0.95): number {
  const a = Math.abs(sx);
  const b = Math.abs(sy);
  const big = Math.max(a, b);
  const small = Math.min(a, b);
  if (big === 0) return 0;
  // one error component is (almost) zero: the problem is one-dimensional
  if (small < 1e-12 * big) return big * oneDimNormalQuantile(p);
  const N = 2000;
  const prob = (r: number) => {
    let sum = 0;
    for (let i = 0; i < N; i++) {
      const th = ((i + 0.5) / N) * (Math.PI / 2);
      const c = Math.cos(th);
      const s = Math.sin(th);
      const q = (c * c) / (a * a) + (s * s) / (b * b);
      sum += -Math.expm1((-r * r * q) / 2) / q;
    }
    return (sum / N) * (Math.PI / 2) * (4 / (2 * Math.PI * a * b));
  };
  let lo = 0;
  let hi = 10 * big;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (prob(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Two-sided normal quantile for P(|Z| <= z) = p (bisection on erf). Used only for the one-dimensional limit. */
function oneDimNormalQuantile(p: number): number {
  const erf = (x: number) => {
    // Abramowitz & Stegun 7.1.26 is too coarse for 1e-7; use a series / continued fraction instead
    const t = Math.abs(x);
    let r: number;
    if (t < 3) {
      let term = t;
      let sum = t;
      for (let n = 1; n < 100; n++) {
        term *= (-t * t) / n;
        sum += term / (2 * n + 1);
      }
      r = (2 / Math.sqrt(Math.PI)) * sum;
    } else {
      // continued fraction for erfc
      let f = 0;
      for (let k = 60; k >= 1; k--) f = k / 2 / (t + f);
      r = 1 - Math.exp(-t * t) / Math.sqrt(Math.PI) / (t + f);
    }
    return x < 0 ? -r : r;
  };
  let lo = 0;
  let hi = 10;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (erf(mid / Math.SQRT2) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function accuracyStats(pts: Checkpoint[]): AccuracyStats {
  if (pts.length < 2) {
    throw new UserError("Enter at least 2 checkpoints (one per line) to compute accuracy statistics.");
  }
  const errors: PointError[] = pts.map((p) => {
    const dx = p.meas[0] - p.ref[0];
    const dy = p.meas[1] - p.ref[1];
    const dz = p.meas[2] - p.ref[2];
    return { name: p.name, line: p.line, dx, dy, dz, dr: Math.hypot(dx, dy) };
  });
  const x = axisStat(errors.map((e) => e.dx));
  const y = axisStat(errors.map((e) => e.dy));
  const z = axisStat(errors.map((e) => e.dz));
  const r = axisStat(errors.map((e) => e.dr));
  const rmseX = x.rmse;
  const rmseY = y.rmse;
  const rmseR = Math.sqrt(rmseX * rmseX + rmseY * rmseY);
  const rmseZ = z.rmse;
  const worstR = errors.reduce((a, b) => (b.dr > a.dr ? b : a));
  const worstZ = errors.reduce((a, b) => (Math.abs(b.dz) > Math.abs(a.dz) ? b : a));
  const mx = Math.max(rmseX, rmseY);
  const mn = Math.min(rmseX, rmseY);
  const ratio = mx === 0 ? 1 : mn / mx;
  const accR95Approx = NSSDA_CIRC_FACTOR * 0.5 * (rmseX + rmseY);
  const accR95Exact = circularError(rmseX, rmseY, 0.95);
  let hCase: HorizontalCase;
  let accR95: number;
  let accR95Formula: string;
  if (ratio >= NSSDA_RATIO_LIMIT) {
    hCase = "equal-ish";
    accR95 = NSSDA_H_FACTOR * rmseR;
    accR95Formula = `${NSSDA_H_FACTOR.toFixed(4)} x RMSEr`;
  } else {
    hCase = "unequal";
    accR95 = accR95Exact;
    accR95Formula = "95 % radius for independent normal errors with sigma_x = RMSEx and sigma_y = RMSEy (solved numerically)";
  }
  return {
    n: pts.length,
    errors,
    x,
    y,
    z,
    r,
    rmseX,
    rmseY,
    rmseR,
    rmseZ,
    worstR,
    worstZ,
    ratio,
    hCase,
    accR95,
    accR95Formula,
    accR95Approx,
    accR95Exact,
    accZ95: NSSDA_V_FACTOR * rmseZ,
  };
}

/* ------------------------------------------------------------------ */
/* Section 2: collinearity equations                                    */
/* ------------------------------------------------------------------ */

/**
 * Rotation matrix M = R_kappa * R_phi * R_omega (Wolf, Dewitt & Wilkinson, "Elements of Photogrammetry with
 * Applications in GIS", 4th ed., 2014, Appendix C, the omega-phi-kappa matrix used in the collinearity equations).
 * It rotates a ground-space vector (X - X0, Y - Y0, Z - Z0) into the image-space axes (x, y, z).
 * Angles in radians.
 */
export function rotationMatrix(omega: number, phi: number, kappa: number): Matrix {
  const so = Math.sin(omega), co = Math.cos(omega);
  const sp = Math.sin(phi), cp = Math.cos(phi);
  const sk = Math.sin(kappa), ck = Math.cos(kappa);
  return [
    [cp * ck, so * sp * ck + co * sk, -co * sp * ck + so * sk],
    [-cp * sk, -so * sp * sk + co * ck, co * sp * sk + so * ck],
    [sp, -so * cp, co * cp],
  ];
}

export interface CameraPose {
  f: number; // focal length (same unit as the image coordinates, normally mm)
  xp: number; // principal point
  yp: number;
  X0: number; // exposure station (ground units, normally m)
  Y0: number;
  Z0: number;
  M: Matrix;
}

export function makeCamera(
  f: number,
  xp: number,
  yp: number,
  X0: number,
  Y0: number,
  Z0: number,
  omega: number,
  phi: number,
  kappa: number,
): CameraPose {
  if (!(f > 0)) throw new UserError("The focal length must be greater than zero.");
  return { f, xp, yp, X0, Y0, Z0, M: rotationMatrix(omega, phi, kappa) };
}

/** Largest absolute entry of M * M^T - I (0 for a perfect rotation matrix). */
export function orthonormalityError(M: Matrix): number {
  let worst = 0;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += M[i][k] * M[j][k];
      worst = Math.max(worst, Math.abs(s - (i === j ? 1 : 0)));
    }
  return worst;
}

export interface ImagePoint {
  x: number;
  y: number;
  /** Denominator m31 dX + m32 dY + m33 dZ (negative for a point in front of the camera). */
  depth: number;
  /** Distance camera to ground point. */
  range: number;
}

const EPS_LEVEL = 1e-9;

/** Ground point to image coordinates (collinearity equations). */
export function groundToImage(c: CameraPose, X: number, Y: number, Z: number, label = "The point"): ImagePoint {
  const dX = X - c.X0;
  const dY = Y - c.Y0;
  const dZ = Z - c.Z0;
  if (Math.abs(dZ) < EPS_LEVEL) {
    throw new UserError(`${label} is at the camera height (its Z equals the camera Z0), so the collinearity equations cannot be used. Check the Z values.`);
  }
  const M = c.M;
  const num1 = M[0][0] * dX + M[0][1] * dY + M[0][2] * dZ;
  const num2 = M[1][0] * dX + M[1][1] * dY + M[1][2] * dZ;
  const den = M[2][0] * dX + M[2][1] * dY + M[2][2] * dZ;
  if (!(den < -EPS_LEVEL)) {
    throw new UserError(`${label} is behind the camera (or level with it), so it cannot appear in the photo. Check the Z values and the camera attitude angles.`);
  }
  return {
    x: c.xp - (c.f * num1) / den,
    y: c.yp - (c.f * num2) / den,
    depth: den,
    range: Math.sqrt(dX * dX + dY * dY + dZ * dZ),
  };
}

export interface GroundPoint {
  X: number;
  Y: number;
  /** Scale factor along the ray: ground vector = lambda * M^T (x - xp, y - yp, -f). */
  lambda: number;
}

/** Image point plus known ground elevation Z to ground X, Y (collinearity equations solved for X and Y). */
export function imageToGround(c: CameraPose, x: number, y: number, Z: number, label = "The point"): GroundPoint {
  const dZ = Z - c.Z0;
  if (Math.abs(dZ) < EPS_LEVEL) {
    throw new UserError(`${label} has a ground elevation equal to the camera height (Z0), so the ray never reaches the ground. Check the elevation.`);
  }
  const v = [x - c.xp, y - c.yp, -c.f];
  const M = c.M;
  // w = M^T v
  const w = [0, 1, 2].map((j) => M[0][j] * v[0] + M[1][j] * v[1] + M[2][j] * v[2]);
  const wn = Math.hypot(w[0], w[1], w[2]);
  if (Math.abs(w[2]) < 1e-12 * wn) {
    throw new UserError(`${label}: the image ray is parallel to the horizontal plane at that elevation, so it never meets it. Check the image coordinates and the attitude angles.`);
  }
  const lambda = dZ / w[2];
  if (!(lambda > 0)) {
    throw new UserError(`${label}: the ground elevation is on the wrong side of the camera (the point would be behind the camera). Check the elevation and the camera height Z0.`);
  }
  return { X: c.X0 + lambda * w[0], Y: c.Y0 + lambda * w[1], lambda };
}

/** Ground -> image -> ground at the same elevation. Returns the horizontal distance between start and end. */
export function roundTripError(c: CameraPose, X: number, Y: number, Z: number): number {
  const im = groundToImage(c, X, Y, Z);
  const g = imageToGround(c, im.x, im.y, Z);
  return Math.hypot(g.X - X, g.Y - Y);
}
