// Astronomical latitude from a meridian altitude. Pure maths, no DOM, no React.
// Angles are RADIANS inside this file. Arc-second inputs are converted with ARCSEC.
//
// Conventions: altitude h is measured up from the horizon, zenith distance z = 90° - h,
// declination is positive north, latitude is positive north.
// The three meridian relations (see docs/sources_LAT.md for the sources):
//   upper culmination, body south of the zenith:  phi = delta + z
//   upper culmination, body north of the zenith:  phi = delta - z
//   lower culmination (northern observer):        phi = h + 90° - delta
// No almanac data and no ephemeris are used: declination is always typed by the user.

import { DEG, UserError } from "./angles";

/** Radians in one arc-second (pi / 648000). Exact definition, not a measured constant. */
export const ARCSEC = Math.PI / 648000;

/** Coefficient of the simple mean-refraction formula R = 58.3" * tan(z') for 760 mm Hg and 10 °C.
 *  Rounded from 58.294" (Smart). Checked only through secondary sources: UNVERIFIED against the
 *  primary textbook edition (see docs/sources_LAT.md). */
export const REFRACTION_COEFF_ARCSEC = 58.3;
export const REFRACTION_COEFF_STATUS = "UNVERIFIED against the primary textbook";

/** Above this apparent zenith distance (degrees) the simple formula is poor (secondary sources). */
export const REFRACTION_FORMULA_WARN_Z_DEG = 75;
/** Beyond this the formula is refused because tan(z) explodes. A software limit, not a physical constant. */
export const REFRACTION_FORMULA_REFUSE_Z_DEG = 85;

/** Sanity limits for typed corrections, in arc-seconds. Software guards only, not astronomical constants. */
export const MAX_CORRECTION_ARCSEC = 3600;

export type Body = "star" | "sun_lower" | "sun_upper";
export type Culmination = "upper_south" | "upper_north" | "lower";

export interface ReduceInput {
  /** Altitude read on the instrument (rad). */
  observedAlt: number;
  /** Index error (rad). Instrument reading minus true value; it is subtracted. */
  indexError: number;
  body: Body;
  /** Sun semi-diameter (rad). Ignored for stars. */
  semiDiameter: number;
  /** Typed refraction (rad, positive). Ignored when useFormula is true. */
  refraction: number;
  /** Compute refraction from R = 58.3" tan(z') instead. */
  useFormula: boolean;
}

export interface Reduced {
  /** Altitude after the index correction, before refraction and semi-diameter (rad). */
  apparentAlt: number;
  /** Refraction applied (rad). */
  refraction: number;
  /** Signed semi-diameter correction added to the altitude (rad): +SD lower limb, -SD upper limb, 0 star. */
  sdCorrection: number;
  /** Corrected altitude of the centre of the body (rad). */
  correctedAlt: number;
  /** Zenith distance of the corrected altitude (rad). */
  zenithDistance: number;
  refractionFromFormula: boolean;
  /** True when the formula was used with an apparent zenith distance above the warning limit. */
  formulaOutsideRange: boolean;
}

/** Mean refraction R = 58.3" * tan(z') in radians. z' is the apparent zenith distance (rad). */
export function meanRefraction(apparentZenithDistance: number): number {
  if (!Number.isFinite(apparentZenithDistance) || apparentZenithDistance < 0) {
    throw new UserError("The zenith distance for the refraction formula must be zero or more.");
  }
  if (apparentZenithDistance > REFRACTION_FORMULA_REFUSE_Z_DEG * DEG) {
    throw new UserError(
      `The body is only ${(90 - apparentZenithDistance / DEG).toFixed(2)}° above the horizon, which is too low for the refraction formula. Type the refraction from a table instead, or observe a higher body.`,
    );
  }
  return REFRACTION_COEFF_ARCSEC * ARCSEC * Math.tan(apparentZenithDistance);
}

function finite(x: number, what: string): void {
  if (!Number.isFinite(x)) throw new UserError(`${what} is not a usable number.`);
}

/** Correct an observed altitude: index error, refraction, Sun semi-diameter. */
export function reduceAltitude(inp: ReduceInput): Reduced {
  finite(inp.observedAlt, "The observed altitude");
  finite(inp.indexError, "The index error");
  finite(inp.semiDiameter, "The semi-diameter");
  finite(inp.refraction, "The refraction");
  if (inp.observedAlt > Math.PI / 2 + 1e-12) {
    throw new UserError("The observed altitude is above 90°. An altitude cannot be more than 90°; check the reading.");
  }
  if (Math.abs(inp.indexError) > MAX_CORRECTION_ARCSEC * ARCSEC) {
    throw new UserError("The index error is more than 1° (3600″). Enter it in arc-seconds and check the value.");
  }
  const sun = inp.body !== "star";
  if (sun && (inp.semiDiameter <= 0 || inp.semiDiameter > MAX_CORRECTION_ARCSEC * ARCSEC)) {
    throw new UserError("The Sun's semi-diameter must be more than 0″ and not more than 3600″. Type it in arc-seconds from the almanac (for example 16′ 02″ = 962).");
  }
  if (!inp.useFormula && (inp.refraction < 0 || inp.refraction > MAX_CORRECTION_ARCSEC * ARCSEC)) {
    throw new UserError("The refraction must be from 0″ to 3600″ (arc-seconds, entered as a positive number).");
  }

  const apparentAlt = inp.observedAlt - inp.indexError;
  if (apparentAlt > Math.PI / 2 + 1e-12) {
    throw new UserError("After the index error the altitude is above 90°. Check the reading and the index error.");
  }
  // Max(…, 0) only matters inside the 1e-12 tolerance above: treat as exactly 90°.
  const z = Math.max(Math.PI / 2 - apparentAlt, 0);

  const refraction = inp.useFormula ? meanRefraction(z) : inp.refraction;
  const sdCorrection = inp.body === "sun_lower" ? inp.semiDiameter : inp.body === "sun_upper" ? -inp.semiDiameter : 0;
  const correctedAlt = apparentAlt - refraction + sdCorrection;

  if (correctedAlt < 0) {
    throw new UserError(
      `The corrected altitude is ${(correctedAlt / DEG).toFixed(4)}°, which is below the horizon (0°). Check the altitude and the corrections.`,
    );
  }
  if (correctedAlt > Math.PI / 2 + 1e-12) {
    throw new UserError(
      `The corrected altitude is ${(correctedAlt / DEG).toFixed(4)}°, which is above 90°. Check the altitude and the corrections.`,
    );
  }
  const ca = Math.min(correctedAlt, Math.PI / 2);
  return {
    apparentAlt,
    refraction,
    sdCorrection,
    correctedAlt: ca,
    zenithDistance: Math.PI / 2 - ca,
    refractionFromFormula: inp.useFormula,
    formulaOutsideRange: inp.useFormula && z > REFRACTION_FORMULA_WARN_Z_DEG * DEG,
  };
}

/** Latitude (rad, north positive) from the corrected meridian altitude h and the declination (rad). */
export function latitudeFromMeridian(h: number, dec: number, culm: Culmination): number {
  finite(h, "The corrected altitude");
  finite(dec, "The declination");
  if (h < 0 || h > Math.PI / 2 + 1e-12) {
    throw new UserError("The corrected altitude must be from 0° to 90°.");
  }
  if (Math.abs(dec) > Math.PI / 2 + 1e-12) {
    throw new UserError("The declination must be from -90° to +90°.");
  }
  const z = Math.PI / 2 - h;
  let phi: number;
  if (culm === "upper_south") phi = dec + z;
  else if (culm === "upper_north") phi = dec - z;
  else phi = h + Math.PI / 2 - dec;
  if (Math.abs(phi) > Math.PI / 2 + 1e-12) {
    throw new UserError(
      `With this case the latitude comes out as ${(phi / DEG).toFixed(4)}°, which is outside -90° to +90°. Check the declination and the choice of case (south of zenith, north of zenith, or lower culmination).`,
    );
  }
  return Math.max(-Math.PI / 2, Math.min(Math.PI / 2, phi));
}

/** Forward direction, used for tests and round trips: the meridian altitude (rad) of a body of
 *  declination dec seen from latitude phi at the stated culmination. */
export function meridianAltitude(phi: number, dec: number, culm: Culmination): number {
  if (culm === "upper_south") return Math.PI / 2 - (phi - dec);
  if (culm === "upper_north") return Math.PI / 2 - (dec - phi);
  return phi + dec - Math.PI / 2;
}

/** Hour-angle-free general altitude formula sin h = sin(phi) sin(dec) + cos(phi) cos(dec) cos(H).
 *  An independent route: H = 0 gives the upper culmination, H = 180° the lower culmination. */
export function altitudeFromHourAngle(phi: number, dec: number, hourAngle: number): number {
  return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(hourAngle));
}

/** Which side of the zenith an upper-culmination body crosses, from phi and dec (for tests and notes). */
export function sideOfZenith(phi: number, dec: number): "south" | "north" | "zenith" {
  const d = phi - dec;
  return d > 0 ? "south" : d < 0 ? "north" : "zenith";
}
