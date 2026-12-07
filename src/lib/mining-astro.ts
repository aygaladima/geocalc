// Stage N-b: mining and geological orientation maths (Weisbach triangle, strike and dip).
// Pure functions. No DOM, no React. Angles are degrees at the edges and radians inside.
// Azimuths are whole-circle, clockwise from north.
import { DEG, RAD, UserError, norm360 } from "./angles";

// ───────────────────────── Weisbach triangle ─────────────────────────
//
// Names used everywhere (maths, screen, working):
//   A, B   the two plumb wires; c = AB is the wire separation.
//   C      the instrument, close to the line AB extended.
//   a = CB (distance from the instrument to wire B), opposite the angle α at A.
//   b = CA (distance from the instrument to wire A), opposite the angle β at B.
//   γ      the small angle at C between the two wires.
//   Sine rule: sin α = (a / c) sin γ and sin β = (b / c) sin γ.
// Because C is almost on the line AB, the angle opposite the SHORTER of a and b is small
// (acute) and the angle opposite the LONGER one is close to 180° (obtuse).

/** Largest |γ| accepted as a "Weisbach" angle. A sanity limit chosen for this tool (see DECISIONS). */
export const WEISBACH_MAX_GAMMA_DEG = 10;
/** Rule-of-thumb limits for γ (lecture notes, UNVERIFIED against a textbook; see sources_N_B.md). */
export const WEISBACH_GAMMA_7FIG_ARCMIN = 17;
export const WEISBACH_GAMMA_6FIG_ARCMIN = 45;

export interface WeisbachSetup {
  /** Signed γ in degrees: positive if wire B is seen clockwise (to the right) of wire A from C. */
  gammaDeg: number;
  /** a = CB */
  a: number;
  /** b = CA */
  b: number;
}

export interface WeisbachTriangle {
  sign: 1 | -1;
  gammaDeg: number; // |γ|
  alphaDeg: number; // interior angle at wire A
  betaDeg: number; // interior angle at wire B
  ratioA: number; // (a/c) sin γ
  ratioB: number; // (b/c) sin γ
  nearWire: "A" | "B";
  nearDist: number;
  nearOverC: number;
  /** α + β + γ − 180°, in arc-seconds. */
  closureSec: number;
  /** Perpendicular distance of the instrument from the line AB. */
  offset: number;
}

export function solveWeisbachTriangle(c: number, s: WeisbachSetup, label: string): WeisbachTriangle {
  if (![c, s.gammaDeg, s.a, s.b].every(Number.isFinite)) throw new UserError(`${label}: every value must be a finite number.`);
  if (c <= 0) throw new UserError("The wire separation c must be greater than zero.");
  if (s.a <= 0) throw new UserError(`${label}: the distance a (instrument to wire B) must be greater than zero.`);
  if (s.b <= 0) throw new UserError(`${label}: the distance b (instrument to wire A) must be greater than zero.`);
  const g = Math.abs(s.gammaDeg);
  if (g > WEISBACH_MAX_GAMMA_DEG)
    throw new UserError(
      `${label}: the angle γ between the wires is ${g.toFixed(4)}°, which is too large for a Weisbach triangle (limit ${WEISBACH_MAX_GAMMA_DEG}°, and it should be only a few minutes). Check that you typed the angle between the two wires, not an angle to the reference object.`,
    );
  if (Math.abs(s.a - s.b) < 1e-9 * Math.max(s.a, s.b))
    throw new UserError(
      `${label}: a and b are equal, so the instrument stands beside the wires instead of near the line through them. Move the instrument close to the line AB extended, so that one wire is clearly nearer than the other.`,
    );
  const sg = Math.sin(g * DEG);
  const ratioA = (s.a / c) * sg;
  const ratioB = (s.b / c) * sg;
  const tooBig = Math.max(ratioA, ratioB);
  if (tooBig > 1 + 1e-12)
    throw new UserError(
      `${label}: the sine ratio (distance / c) · sin γ comes to ${tooBig.toFixed(4)}, which is more than 1, so no triangle exists. Check that a, b and c are in the same unit, that c is the wire separation, and that γ is the angle between the wires.`,
    );
  const asA = Math.asin(Math.min(1, ratioA)) * RAD;
  const asB = Math.asin(Math.min(1, ratioB)) * RAD;
  const aShorter = s.a < s.b;
  const alphaDeg = aShorter ? asA : 180 - asA;
  const betaDeg = aShorter ? 180 - asB : asB;
  const nearWire = s.b < s.a ? "A" : "B";
  const nearDist = Math.min(s.a, s.b);
  return {
    sign: s.gammaDeg < 0 ? -1 : 1,
    gammaDeg: g,
    alphaDeg,
    betaDeg,
    ratioA,
    ratioB,
    nearWire,
    nearDist,
    nearOverC: nearDist / c,
    closureSec: (alphaDeg + betaDeg + g - 180) * 3600,
    offset: s.b * Math.sin(alphaDeg * DEG),
  };
}

export interface WeisbachInput {
  c: number;
  tolSec: number;
  surface: WeisbachSetup & { azRefDeg: number; angRefToADeg: number };
  under: WeisbachSetup & { angRefToADeg: number };
}

export interface WeisbachResult {
  c: number;
  tolSec: number;
  surfaceTri: WeisbachTriangle;
  underTri: WeisbachTriangle;
  azCA1: number; // surface, instrument → wire A
  azAB: number; // wire line A → B
  azCA2: number; // underground, instrument → wire A
  azRef2: number; // underground, instrument → reference object (the answer)
  surfaceClosureOk: boolean;
  underClosureOk: boolean;
  /** Local plan coordinates (E, N) with wire A at the origin. */
  coords: { A: [number, number]; B: [number, number]; C1: [number, number]; C2: [number, number] };
  gammaWarnings: string[];
}

export function weisbachTransfer(inp: WeisbachInput): WeisbachResult {
  if (!Number.isFinite(inp.tolSec) || inp.tolSec <= 0) throw new UserError("The closure tolerance must be a number of seconds greater than zero.");
  const t1 = solveWeisbachTriangle(inp.c, inp.surface, "Surface set-up");
  const t2 = solveWeisbachTriangle(inp.c, inp.under, "Underground set-up");
  // Surface: azimuth C→A = azimuth(C→RO) + angle (RO→A, clockwise).
  const azCA1 = norm360(inp.surface.azRefDeg + inp.surface.angRefToADeg);
  // At wire A the interior angle α lies between A→C and A→B:  az(A→B) = az(C→A) + 180° − s·α.
  const azAB = norm360(azCA1 + 180 - t1.sign * t1.alphaDeg);
  // Underground: same wire line, so  az(C2→A) = az(A→B) − 180° + s2·α2.
  const azCA2 = norm360(azAB - 180 + t2.sign * t2.alphaDeg);
  const azRef2 = norm360(azCA2 - inp.under.angRefToADeg);
  const u = [Math.sin(azAB * DEG), Math.cos(azAB * DEG)];
  const dir = (az: number): [number, number] => [Math.sin(az * DEG), Math.cos(az * DEG)];
  const d1 = dir(azCA1);
  const d2 = dir(azCA2);
  const gammaWarnings: string[] = [];
  for (const [lab, t] of [["Surface", t1], ["Underground", t2]] as const) {
    const arcmin = t.gammaDeg * 60;
    if (arcmin > WEISBACH_GAMMA_6FIG_ARCMIN) gammaWarnings.push(`${lab}: γ is above ${WEISBACH_GAMMA_6FIG_ARCMIN}′`);
    if (t.nearOverC > 1) gammaWarnings.push(`${lab}: the nearer wire is farther from the instrument than the wire separation c`);
  }
  return {
    c: inp.c,
    tolSec: inp.tolSec,
    surfaceTri: t1,
    underTri: t2,
    azCA1,
    azAB,
    azCA2,
    azRef2,
    surfaceClosureOk: Math.abs(t1.closureSec) <= inp.tolSec,
    underClosureOk: Math.abs(t2.closureSec) <= inp.tolSec,
    coords: {
      A: [0, 0],
      B: [inp.c * u[0], inp.c * u[1]],
      C1: [-inp.surface.b * d1[0], -inp.surface.b * d1[1]],
      C2: [-inp.under.b * d2[0], -inp.under.b * d2[1]],
    },
    gammaWarnings,
  };
}

// ───────────────────────── Strike and dip ─────────────────────────
//
// Strike: azimuth by the right-hand rule (dip direction = strike + 90°).
// Dip direction: azimuth of steepest descent. Dip: 0° to 90°.

export interface DipPoint {
  name: string;
  e: number;
  n: number;
  z: number;
}

export interface Plane {
  flat: boolean;
  dipDeg: number;
  /** null when the plane is horizontal. */
  dipDirDeg: number | null;
  strikeDeg: number | null;
  /** Descent slope vector (tan dip toward the dip direction): metres of fall per metre east / north. */
  descentE: number;
  descentN: number;
}

const FLAT_TOL = 1e-9; // slope (tan dip) below this is treated as horizontal (about 0.0002 arc-seconds)

function planeFromDescent(ge: number, gn: number): Plane {
  const slope = Math.hypot(ge, gn);
  if (slope < FLAT_TOL) return { flat: true, dipDeg: 0, dipDirDeg: null, strikeDeg: null, descentE: 0, descentN: 0 };
  const dipDir = norm360(Math.atan2(ge, gn) * RAD);
  return {
    flat: false,
    dipDeg: Math.atan(slope) * RAD,
    dipDirDeg: dipDir,
    strikeDeg: norm360(dipDir - 90),
    descentE: ge,
    descentN: gn,
  };
}

/** Three-point problem: the plane through three points (E, N, elevation). */
export function planeFromThreePoints(p: DipPoint[]): Plane {
  if (p.length !== 3) throw new UserError(`The three-point problem needs exactly 3 points, but ${p.length} were entered.`);
  for (const q of p) if (![q.e, q.n, q.z].every(Number.isFinite)) throw new UserError(`Point ${q.name}: easting, northing and elevation must all be numbers.`);
  let scale = 0;
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++) {
      const d = Math.hypot(p[j].e - p[i].e, p[j].n - p[i].n);
      scale = Math.max(scale, d);
      if (d < 1e-9) throw new UserError(`Points ${p[i].name} and ${p[j].name} have the same easting and northing, so they cannot both be used. Enter three different positions.`);
    }
  const v1 = [p[1].e - p[0].e, p[1].n - p[0].n, p[1].z - p[0].z];
  const v2 = [p[2].e - p[0].e, p[2].n - p[0].n, p[2].z - p[0].z];
  // normal = v1 × v2
  let nx = v1[1] * v2[2] - v1[2] * v2[1];
  let ny = v1[2] * v2[0] - v1[0] * v2[2];
  let nz = v1[0] * v2[1] - v1[1] * v2[0];
  if (Math.abs(nz) < 1e-9 * scale * scale)
    throw new UserError("The three points lie on one straight line in plan, so they do not fix a dip. Move one point off the line (use a different borehole).");
  if (nz < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  // Plane z = z0 − (nx/nz)·E − (ny/nz)·N + const, so the descent vector is (nx/nz, ny/nz).
  return planeFromDescent(nx / nz, ny / nz);
}

export interface ApparentDip {
  /** Positive apparent dip, 0 to 90°. */
  apparentDeg: number;
  /** Azimuth in which the plane descends along the section (null when the section is along the strike). */
  directionDeg: number | null;
  /** Signed: positive if the plane descends toward the section azimuth, negative if it rises toward it. */
  signedDeg: number;
  /** Acute-or-obtuse angle between the strike and the section azimuth, 0 to 360. */
  betweenDeg: number;
}

/** tan(apparent) = tan(true) · sin(angle between strike and section). */
export function apparentDip(trueDipDeg: number, strikeDeg: number, sectionAzDeg: number): ApparentDip {
  if (![trueDipDeg, strikeDeg, sectionAzDeg].every(Number.isFinite)) throw new UserError("The dip, strike and section azimuth must all be numbers.");
  if (trueDipDeg < 0 || trueDipDeg > 90) throw new UserError(`The true dip is ${trueDipDeg}°, but a dip must be from 0° to 90°.`);
  const between = norm360(sectionAzDeg - strikeDeg);
  const sb = Math.sin(between * DEG);
  const T = trueDipDeg * DEG;
  const signed = Math.atan2(sb * Math.sin(T), Math.cos(T)) * RAD;
  const small = Math.abs(sb) * Math.sin(T) < 1e-15;
  return {
    apparentDeg: Math.abs(signed),
    directionDeg: small ? null : norm360(signed >= 0 ? sectionAzDeg : sectionAzDeg + 180),
    signedDeg: signed,
    betweenDeg: between,
  };
}

export interface ApparentObs {
  /** Apparent dip in degrees, from −90 to 90 (exclusive); negative means the bed rises along that azimuth. */
  dipDeg: number;
  /** Azimuth of the vertical section (the direction in which the apparent dip is measured). */
  azDeg: number;
}

/** True dip and dip direction from two apparent dips (solve a 2 × 2 system for the descent vector). */
export function trueDipFromApparent(o1: ApparentObs, o2: ApparentObs): Plane {
  for (const [i, o] of [o1, o2].entries()) {
    if (!Number.isFinite(o.dipDeg) || !Number.isFinite(o.azDeg)) throw new UserError(`Apparent dip ${i + 1}: the dip and the section azimuth must be numbers.`);
    if (Math.abs(o.dipDeg) >= 90) throw new UserError(`Apparent dip ${i + 1} is ${o.dipDeg}°, but an apparent dip must be less than 90° (use a negative value if the bed rises along that azimuth).`);
  }
  // descent·d_i = tan(app_i),  d_i = (sin az_i, cos az_i)
  const s1 = Math.sin(o1.azDeg * DEG), c1 = Math.cos(o1.azDeg * DEG);
  const s2 = Math.sin(o2.azDeg * DEG), c2 = Math.cos(o2.azDeg * DEG);
  const det = s1 * c2 - c1 * s2; // = sin(az1 − az2)
  if (Math.abs(det) < 1e-6)
    throw new UserError("The two sections run in the same (or opposite) direction, so they cannot fix the dip. Use two sections that differ in azimuth, ideally by 60° to 120°.");
  const t1 = Math.tan(o1.dipDeg * DEG);
  const t2 = Math.tan(o2.dipDeg * DEG);
  const ge = (t1 * c2 - c1 * t2) / det;
  const gn = (s1 * t2 - t1 * s2) / det;
  return planeFromDescent(ge, gn);
}

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
/** Eight-point compass name for an azimuth. */
export function compass8(azDeg: number): string {
  return COMPASS[Math.round(norm360(azDeg) / 45) % 8];
}
