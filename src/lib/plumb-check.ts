// plumb-check: pure maths for verticality checks and for the effect of instrument tilt.
// No DOM, no React. Angles are radians inside the maths unless a name ends in "Deg".
// Conventions: plane grid coordinates E then N (metres); azimuths clockwise from north.

import { DEG, RAD, UserError, norm360 } from "./angles";

/** International foot in metres, exact by definition (1959 agreement; see docs/sources_PLUMB.md). */
export const FT_TO_M = 0.3048;
/** One arc-second in radians. */
export const ARCSEC = Math.PI / (180 * 3600);

export type LengthUnit = "m" | "ft";
export type ToleranceKind = "ratio" | "distance";

function finite(x: number, what: string): void {
  if (!Number.isFinite(x)) throw new UserError(`${what} must be a finite number.`);
}

/** Convert a typed length to metres. */
export function toMetres(value: number, unit: LengthUnit): number {
  finite(value, "A length");
  return unit === "ft" ? value * FT_TO_M : value;
}

// ───────────────────────── Task 1: structure plumb check ─────────────────────────

/** Along/across offsets (axis azimuth clockwise from north) to dE/dN.
 *  "Along" points in the direction of the axis; "across" points 90° clockwise from it. */
export function offsetFromAxis(along: number, across: number, axisAzDeg: number): { dE: number; dN: number } {
  const a = axisAzDeg * DEG;
  return {
    dE: along * Math.sin(a) + across * Math.cos(a),
    dN: along * Math.cos(a) - across * Math.sin(a),
  };
}

/** Inverse of offsetFromAxis. */
export function offsetToAxis(dE: number, dN: number, axisAzDeg: number): { along: number; across: number } {
  const a = axisAzDeg * DEG;
  return {
    along: dE * Math.sin(a) + dN * Math.cos(a),
    across: dE * Math.cos(a) - dN * Math.sin(a),
  };
}

/** Largest permitted offset of the top relative to the base, in metres.
 *  "ratio": the user's n of a 1 : n tolerance, allowed = H / n.  "distance": the distance itself (metres). */
export function allowedOffset(height: number, kind: ToleranceKind, value: number): number {
  if (!(height > 0)) throw new UserError("The structure height must be greater than zero.");
  if (!(value > 0) || !Number.isFinite(value)) {
    throw new UserError(
      kind === "ratio"
        ? "The tolerance ratio n (as in 1 : n) must be greater than zero."
        : "The tolerance distance must be greater than zero.",
    );
  }
  return kind === "ratio" ? height / value : value;
}

export interface PlumbResult {
  height: number;
  dE: number;
  dN: number;
  /** √(dE² + dN²), metres */
  resultant: number;
  /** direction in which the top leans, degrees clockwise from north; null when there is no offset */
  azimuthDeg: number | null;
  /** atan(resultant / height), radians */
  tiltRad: number;
  /** n of 1 : n, n = height / resultant; Infinity when perfectly plumb */
  ratioN: number;
  allowed: number;
  /** resultant / allowed */
  utilisation: number;
  pass: boolean;
}

/** Plumb check of a structure. All lengths in metres. */
export function plumbCheck(height: number, dE: number, dN: number, kind: ToleranceKind, tolValue: number): PlumbResult {
  finite(height, "The structure height");
  finite(dE, "The east offset");
  finite(dN, "The north offset");
  const allowed = allowedOffset(height, kind, tolValue);
  const resultant = Math.hypot(dE, dN);
  const azimuthDeg = resultant === 0 ? null : norm360(Math.atan2(dE, dN) * RAD);
  const tiltRad = Math.atan(resultant / height);
  const ratioN = resultant === 0 ? Infinity : height / resultant;
  const utilisation = resultant / allowed;
  // 1e-12 relative slack so that a value exactly on the limit is not failed by rounding noise
  const pass = resultant <= allowed * (1 + 1e-12);
  return { height, dE, dN, resultant, azimuthDeg, tiltRad, ratioN, allowed, utilisation, pass };
}

// ───────────────────────── Task 2: effect of instrument tilt ─────────────────────────

function checkTiltInputs(iArcsec: number, alphaDeg: number, betaDeg: number): void {
  finite(iArcsec, "The tilt i");
  finite(alphaDeg, "The vertical angle α");
  finite(betaDeg, "The angle β");
  if (iArcsec < 0) throw new UserError("The tilt i is a size, so it cannot be negative. Enter it as a positive number of arc-seconds.");
  if (Math.abs(alphaDeg) >= 90) {
    throw new UserError("The vertical angle α must be between -90° and +90° (it is measured up from the horizon, not from the zenith).");
  }
}

/** Approximate error in the horizontal angle, arc-seconds: i · tan α · sin β (small-angle formula). */
export function tiltErrorApprox(iArcsec: number, alphaDeg: number, betaDeg: number): number {
  checkTiltInputs(iArcsec, alphaDeg, betaDeg);
  return iArcsec * Math.tan(alphaDeg * DEG) * Math.sin(betaDeg * DEG);
}

/** Rigorous error for the same geometry, arc-seconds, with the same sign convention as the formula.
 *
 *  Model: the sight has azimuth 0 and elevation α, so s = (0, cos α, sin α) in (E, N, Up).
 *  The standing axis is tilted by i towards the horizontal direction t = (sin β, cos β, 0), i.e. at angle β
 *  from the sight direction: V = (sin i · sin β, sin i · cos β, cos i).
 *  The line L = (cos β, −sin β, 0) is horizontal AND lies in the tilted horizontal plane, so it is a common
 *  reference. The horizontal-circle angle of s is measured from L about the true vertical (Z) when the
 *  instrument is plumb, and about V when it is tilted. The error is the difference of the two angles. */
export function tiltErrorExact(iArcsec: number, alphaDeg: number, betaDeg: number): number {
  checkTiltInputs(iArcsec, alphaDeg, betaDeg);
  const i = iArcsec * ARCSEC;
  const al = alphaDeg * DEG;
  const be = betaDeg * DEG;
  const s = [0, Math.cos(al), Math.sin(al)];
  const L = [Math.cos(be), -Math.sin(be), 0];
  const Z = [0, 0, 1];
  const V = [Math.sin(i) * Math.sin(be), Math.sin(i) * Math.cos(be), Math.cos(i)];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: number[], b: number[]) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const thetaTrue = Math.atan2(dot(s, cross(Z, L)), dot(s, L));
  const thetaTilt = Math.atan2(dot(s, cross(V, L)), dot(s, L));
  let d = thetaTilt - thetaTrue;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d / ARCSEC;
}

/** Sideways displacement (same unit as distance) of a point at horizontal distance D caused by an angular error in arc-seconds. */
export function lateralDisplacement(errorArcsec: number, distance: number): number {
  return distance * errorArcsec * ARCSEC;
}
