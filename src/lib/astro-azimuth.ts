// Astronomical azimuth by the hour-angle method. Pure maths, no DOM, no React.
//
// Conventions: azimuths are measured clockwise from true north (0° to 360°).
// Hour angles are measured WESTWARD. Longitude is positive EAST. Angles are degrees at the
// edges of this file and radians inside the trigonometry. Nothing is rounded here.
//
// Formula (US Naval Observatory, "Computing Altitude and Azimuth from Greenwich Apparent
// Sidereal Time", aa.usno.navy.mil/faq/alt_az; same as Meeus, Astronomical Algorithms, 1991,
// p. 89, after turning his south-based azimuth into a north-based one by adding 180°):
//   tan A = −sin H / (tan δ · cos φ − sin φ · cos H)
// Here it is evaluated as atan2(−sin H · cos δ, sin δ · cos φ − cos δ · sin φ · cos H),
// which is the same thing multiplied top and bottom by cos δ (never negative), so it stays
// valid when δ = ±90° (tan δ would be infinite).
// There are no physical constants in this file. See docs/sources_AZIM.md.

import { DEG, RAD, UserError, norm180, norm360 } from "./angles";

/** Wrap to 0 ≤ a < 360. The shared norm360 can return exactly 360 for a tiny negative input
 *  (for example −1e-15 + 360 rounds to 360), so this guards that case and removes −0. */
function az360(a: number): number {
  const r = norm360(a);
  return r >= 360 ? 0 : r + 0;
}

/** Local hour angle H (west positive) in degrees, 0 ≤ H < 360. H = GHA + east longitude. */
export function localHourAngle(ghaDeg: number, lonEastDeg: number): number {
  return az360(ghaDeg + lonEastDeg);
}

/** The two arguments of atan2 for the azimuth: y = −sin H cos δ, x = sin δ cos φ − cos δ sin φ cos H. */
export function azimuthTerms(latDeg: number, lhaDeg: number, decDeg: number): { y: number; x: number } {
  const phi = latDeg * DEG;
  const h = lhaDeg * DEG;
  const d = decDeg * DEG;
  return {
    y: -Math.sin(h) * Math.cos(d),
    x: Math.sin(d) * Math.cos(phi) - Math.cos(d) * Math.sin(phi) * Math.cos(h),
  };
}

/** Azimuth of a celestial body from true north, clockwise, in degrees 0 ≤ A < 360.
 *  Throws UserError if the body is at the zenith or nadir (azimuth undefined). */
export function bodyAzimuth(latDeg: number, lhaDeg: number, decDeg: number): number {
  const { y, x } = azimuthTerms(latDeg, lhaDeg, decDeg);
  if (Math.hypot(x, y) < 1e-12) {
    throw new UserError(
      "The body is at the zenith (or nadir) for this latitude, hour angle and declination, so it has no azimuth. Check the latitude, GHA and declination you typed."
    );
  }
  return az360(Math.atan2(y, x) * RAD);
}

/** Altitude of the body above the horizon in degrees (negative = below horizon).
 *  sin a = sin φ sin δ + cos φ cos δ cos H. */
export function bodyAltitude(latDeg: number, lhaDeg: number, decDeg: number): number {
  const phi = latDeg * DEG;
  const h = lhaDeg * DEG;
  const d = decDeg * DEG;
  const s = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(h);
  return Math.asin(Math.max(-1, Math.min(1, s))) * RAD;
}

export interface AzimRowInput {
  id: string;
  /** 1-based line number in the user's text, for messages. */
  line: number;
  /** Greenwich hour angle, degrees, 0 to 360, west positive. */
  gha: number;
  /** Declination, degrees, −90 to +90. */
  dec: number;
  /** Horizontal angle measured clockwise from the body to the reference object, degrees. */
  horiz: number;
}

export interface AzimRowResult extends AzimRowInput {
  lha: number;
  bodyAz: number;
  altitude: number;
  /** Azimuth of the reference object from this row, degrees 0 ≤ az < 360. */
  refAz: number;
  /** refAz − mean azimuth, in degrees, wrapped to −180…+180. */
  residual: number;
  /** True when |residual| > 3 × sd (rule of thumb). Always false when sd is 0 or not defined. */
  flagged: boolean;
}

export interface AzimSolution {
  rows: AzimRowResult[];
  n: number;
  /** Mean azimuth of the reference object, degrees 0 ≤ az < 360 (wrap-around safe). */
  mean: number;
  /** Standard deviation of one observation, divisor n−1, in degrees. null when n = 1. */
  sd: number | null;
  /** Standard deviation of the mean, sd/√n, in degrees. null when n = 1. */
  sdMean: number | null;
  /** Largest minus smallest azimuth, degrees (wrap-around safe). */
  range: number;
}

export const SIGMA_LIMIT = 3; // rule of thumb, not a standard (see docs/sources_AZIM.md)

/** Solve all rows. lat in degrees (north positive), lonEast in degrees (east positive). */
export function solveAstroAzimuth(latDeg: number, lonEastDeg: number, input: AzimRowInput[]): AzimSolution {
  if (!Number.isFinite(latDeg) || Math.abs(latDeg) >= 90) {
    throw new UserError("Latitude must be between −90° and +90°, and not exactly at a pole (north is undefined there). Fix the latitude.");
  }
  if (!Number.isFinite(lonEastDeg) || lonEastDeg < -180 || lonEastDeg > 360) {
    throw new UserError("Longitude must be between −180° and +360° with east positive. Fix the longitude.");
  }
  if (input.length === 0) {
    throw new UserError("Enter at least one row: id, GHA, declination, horizontal angle (one per line).");
  }

  const base = input.map((r) => {
    const lha = localHourAngle(r.gha, lonEastDeg);
    let bodyAz: number;
    try {
      bodyAz = bodyAzimuth(latDeg, lha, r.dec);
    } catch (e) {
      throw new UserError(`Line ${r.line}: ${(e as Error).message}`);
    }
    return { ...r, lha, bodyAz, altitude: bodyAltitude(latDeg, lha, r.dec), refAz: az360(bodyAz + r.horiz) };
  });

  const n = base.length;
  // Wrap-around-safe mean: average the offsets from the first row, then add back.
  const first = base[0].refAz;
  const offs = base.map((r) => norm180(r.refAz - first));
  const mean = az360(first + offs.reduce((a, b) => a + b, 0) / n);
  const res = base.map((r) => norm180(r.refAz - mean));
  const sd = n > 1 ? Math.sqrt(res.reduce((a, d) => a + d * d, 0) / (n - 1)) : null;
  const sdMean = sd === null ? null : sd / Math.sqrt(n);
  const range = Math.max(...res) - Math.min(...res);
  const tol = 1e-9; // degrees (about 3.6 micro-arcseconds) so rounding dust never raises a flag
  const rows: AzimRowResult[] = base.map((r, i) => ({
    ...r,
    residual: res[i],
    flagged: sd !== null && Math.abs(res[i]) > SIGMA_LIMIT * sd + tol,
  }));
  return { rows, n, mean, sd, sdMean, range };
}
