// GNSS atmosphere maths: (1) Saastamoinen troposphere delay, (2) Klobuchar ionosphere delay.
// Pure functions, no DOM, no React. Double precision, nothing rounded in between.
// Conventions: heights positive upwards, distances in metres, angles in degrees at the edges
// and radians inside the troposphere maths. The Klobuchar algorithm works in "semicircles"
// (1 semicircle = 180 degrees) exactly as the GPS interface specification defines it.
//
// Sources (full list and verification status in docs/sources_ATMO.md):
//  [S72]  Saastamoinen J., 1972, "Atmospheric correction for the troposphere and stratosphere in radio
//         ranging of satellites", in The Use of Artificial Satellites for Geodesy, AGU Geophys. Monogr. 15.
//  [D85]  Davis J.L. et al., 1985, Radio Science 20(6), 1593-1607 (ZHD coefficient 0.0022768).
//  [WMO]  WMO Guide to Instruments and Methods of Observation (WMO-No. 8), Annex 4.B, Magnus form
//         e_w(t) = 6.112 exp(17.62 t / (243.12 + t)) hPa, t in deg C (Sonntag 1990 constants).
//  [K87]  Klobuchar J.A., 1987, IEEE Trans. Aerosp. Electron. Syst. AES-23(3), 325-331.
//  [IS200] IS-GPS-200 Navstar GPS Space Segment / User Segment Interfaces, section 20.3.3.5.2.5
//         "Ionospheric Model" (algorithm cross-checked with Navipedia "Klobuchar Ionospheric Model").

import { DEG, UserError } from "./angles";

/** Speed of light in vacuum, m/s (exact, SI definition). */
export const C_LIGHT = 299792458;
/** GPS L1 and L2 carrier frequencies in MHz (IS-GPS-200: 154 x 10.23 and 120 x 10.23). */
export const F_L1_MHZ = 1575.42;
export const F_L2_MHZ = 1227.6;

/** Water-vapour Magnus constants [WMO]. */
export const MAGNUS_A_HPA = 6.112;
export const MAGNUS_B = 17.62;
export const MAGNUS_C_C = 243.12;

/** Saastamoinen coefficients [S72, D85]. */
export const ZHD_COEF = 0.0022768;
export const ZWD_COEF = 0.002277;
export const ZWD_K1 = 1255;
export const ZWD_K2 = 0.05;

/** Klobuchar constants [IS200]. */
export const KLOB = {
  nightDelayS: 5e-9,
  peakLocalTimeS: 50400,
  minPeriodS: 72000,
  phaseLimitRad: 1.57,
  maxIppLatSc: 0.416,
} as const;

const need = (cond: boolean, msg: string): void => {
  if (!cond) throw new UserError(msg);
};
const fin = (x: number, what: string): void =>
  need(Number.isFinite(x), `${what} must be a number.`);

// ---------------------------------------------------------------------------------------------
// 1. Troposphere (Saastamoinen)
// ---------------------------------------------------------------------------------------------

export interface TropoInput {
  pressureHPa: number; // total pressure at the station
  tempC: number; // air temperature, deg C
  rhPercent: number; // relative humidity, 0..100
  latDeg: number; // station latitude, degrees
  heightM: number; // station height, metres (positive up)
  elevDeg: number; // satellite elevation, degrees
}

export interface TropoResult {
  tempK: number;
  esHPa: number; // saturation water-vapour pressure
  eHPa: number; // actual water-vapour pressure
  zhd: number;
  zwd: number;
  ztd: number;
  mapping: number; // 1 / sin(elevation)
  slantHydro: number;
  slantWet: number;
  slantTotal: number;
  denominator: number; // 1 - 0.00266 cos 2phi - 0.00028 H_km
}

/** Saturation vapour pressure over water (hPa), Magnus form [WMO]. */
export function saturationVapourPressure(tempC: number): number {
  return MAGNUS_A_HPA * Math.exp((MAGNUS_B * tempC) / (MAGNUS_C_C + tempC));
}

/** Partial water-vapour pressure (hPa) from relative humidity (%) and temperature (deg C). */
export function waterVapourPressure(tempC: number, rhPercent: number): number {
  return (rhPercent / 100) * saturationVapourPressure(tempC);
}

/** Hydrostatic zenith delay in metres. P in hPa, latitude in radians, height in metres. [S72, D85] */
export function zenithHydrostatic(pressureHPa: number, latRad: number, heightM: number): number {
  return (ZHD_COEF * pressureHPa) / (1 - 0.00266 * Math.cos(2 * latRad) - 0.00028 * (heightM / 1000));
}

/** Wet zenith delay in metres. T in kelvin, e in hPa. [S72] */
export function zenithWet(tempK: number, eHPa: number): number {
  return ZWD_COEF * (ZWD_K1 / tempK + ZWD_K2) * eHPa;
}

/** Simple mapping 1 / sin(elevation); elevation in radians. */
export function simpleMapping(elevRad: number): number {
  return 1 / Math.sin(elevRad);
}

export function validateTropo(i: TropoInput): void {
  fin(i.pressureHPa, "Pressure");
  fin(i.tempC, "Temperature");
  fin(i.rhPercent, "Relative humidity");
  fin(i.latDeg, "Latitude");
  fin(i.heightM, "Station height");
  fin(i.elevDeg, "Satellite elevation");
  need(i.pressureHPa >= 100 && i.pressureHPa <= 1100, `Pressure must be between 100 and 1100 hPa, but you entered ${i.pressureHPa}. Enter the total air pressure in hPa (about 1013 at sea level).`);
  need(i.tempC >= -90 && i.tempC <= 70, `Temperature must be between -90 and 70 °C, but you entered ${i.tempC}. Enter degrees Celsius, not Kelvin.`);
  need(i.rhPercent >= 0 && i.rhPercent <= 100, `Relative humidity must be between 0 and 100 %, but you entered ${i.rhPercent}.`);
  need(Math.abs(i.latDeg) <= 90, `Latitude must be between -90° and 90°, but you entered ${i.latDeg}°.`);
  need(i.heightM >= -500 && i.heightM <= 12000, `Station height must be between -500 and 12000 m, but you entered ${i.heightM} m. The model is for stations inside the troposphere.`);
  need(i.elevDeg > 0 && i.elevDeg <= 90, `Satellite elevation must be above 0° and at most 90°, but you entered ${i.elevDeg}°. A satellite on or below the horizon has no usable delay.`);
}

export function troposphereDelay(i: TropoInput): TropoResult {
  validateTropo(i);
  const latRad = i.latDeg * DEG;
  const elevRad = i.elevDeg * DEG;
  const tempK = i.tempC + 273.15;
  const esHPa = saturationVapourPressure(i.tempC);
  const eHPa = (i.rhPercent / 100) * esHPa;
  const denominator = 1 - 0.00266 * Math.cos(2 * latRad) - 0.00028 * (i.heightM / 1000);
  const zhd = zenithHydrostatic(i.pressureHPa, latRad, i.heightM);
  const zwd = zenithWet(tempK, eHPa);
  const mapping = simpleMapping(elevRad);
  return {
    tempK, esHPa, eHPa, zhd, zwd, ztd: zhd + zwd, mapping,
    slantHydro: zhd * mapping, slantWet: zwd * mapping, slantTotal: (zhd + zwd) * mapping,
    denominator,
  };
}

// ---------------------------------------------------------------------------------------------
// 2. Ionosphere (Klobuchar, IS-GPS-200 section 20.3.3.5.2.5)
// ---------------------------------------------------------------------------------------------

export interface KlobucharInput {
  alpha: number[]; // 4 values, s / semicircle^n
  beta: number[]; // 4 values, s / semicircle^n
  latDeg: number; // user latitude, degrees
  lonDeg: number; // user longitude, degrees east (-180..360)
  azDeg: number; // satellite azimuth, clockwise from north
  elDeg: number; // satellite elevation
  gpsTimeS: number; // GPS time, seconds (time of day or of week)
}

export interface KlobucharResult {
  elSc: number; // elevation, semicircles
  psi: number; // earth-centred angle, semicircles
  phiI: number; // IPP geodetic latitude, semicircles (after clamp)
  latClamped: boolean;
  lambdaI: number; // IPP longitude, semicircles
  phiM: number; // IPP geomagnetic latitude, semicircles
  localTimeS: number; // local time at the IPP, 0..86400
  amp: number; // amplitude, s (after clamp)
  ampClamped: boolean;
  per: number; // period, s (after clamp)
  perClamped: boolean;
  x: number; // phase, rad
  slantF: number; // obliquity factor
  night: boolean; // |x| >= 1.57: constant night-time value only
  delayS: number; // L1 slant delay, seconds
  delayM: number; // L1 slant delay, metres
  delayL2M: number; // same model scaled to L2, metres
}

/** Polynomial sum_{n=0..3} c_n * x^n. */
const poly3 = (c: number[], x: number): number => c[0] + c[1] * x + c[2] * x * x + c[3] * x * x * x;

const posMod = (a: number, m: number): number => {
  const r = a % m;
  return r < 0 ? r + m : r;
};

export function validateKlobuchar(i: KlobucharInput): void {
  need(i.alpha.length === 4 && i.alpha.every(Number.isFinite), "Enter exactly four alpha coefficients (α0 to α3).");
  need(i.beta.length === 4 && i.beta.every(Number.isFinite), "Enter exactly four beta coefficients (β0 to β3).");
  fin(i.latDeg, "Latitude");
  fin(i.lonDeg, "Longitude");
  fin(i.azDeg, "Satellite azimuth");
  fin(i.elDeg, "Satellite elevation");
  fin(i.gpsTimeS, "GPS time");
  need(Math.abs(i.latDeg) <= 90, `Latitude must be between -90° and 90°, but you entered ${i.latDeg}°.`);
  need(i.lonDeg >= -180 && i.lonDeg <= 360, `Longitude must be between -180° and 360° (east positive), but you entered ${i.lonDeg}°.`);
  need(i.azDeg >= 0 && i.azDeg <= 360, `Satellite azimuth must be between 0° and 360°, but you entered ${i.azDeg}°.`);
  need(i.elDeg >= 0 && i.elDeg <= 90, `Satellite elevation must be between 0° and 90°, but you entered ${i.elDeg}°.`);
  need(i.gpsTimeS >= 0 && i.gpsTimeS < 604800, `GPS time must be from 0 to under 604800 seconds (or 00:00:00 to 23:59:59), but you entered ${i.gpsTimeS}.`);
}

/** Klobuchar L1 delay following IS-GPS-200 step by step (all angles in semicircles). */
export function klobuchar(i: KlobucharInput): KlobucharResult {
  validateKlobuchar(i);
  const phiU = i.latDeg / 180; // semicircles
  const lamU = i.lonDeg / 180;
  const A = (i.azDeg * DEG); // radians, only used in cos/sin
  const E = i.elDeg / 180; // semicircles

  // 1. earth-centred angle (semicircles)
  const psi = 0.0137 / (E + 0.11) - 0.022;
  // 2. sub-ionospheric latitude, clamped to +-0.416
  let phiI = phiU + psi * Math.cos(A);
  let latClamped = false;
  if (phiI > KLOB.maxIppLatSc) { phiI = KLOB.maxIppLatSc; latClamped = true; }
  else if (phiI < -KLOB.maxIppLatSc) { phiI = -KLOB.maxIppLatSc; latClamped = true; }
  // 3. sub-ionospheric longitude (trig functions need radians: semicircles x pi)
  const lambdaI = lamU + (psi * Math.sin(A)) / Math.cos(phiI * Math.PI);
  // 4. geomagnetic latitude
  const phiM = phiI + 0.064 * Math.cos((lambdaI - 1.617) * Math.PI);
  // 5. local time at the IPP
  const localTimeS = posMod(43200 * lambdaI + i.gpsTimeS, 86400);
  // 6. amplitude, 7. period
  let amp = poly3(i.alpha, phiM);
  let ampClamped = false;
  if (amp < 0) { amp = 0; ampClamped = true; }
  let per = poly3(i.beta, phiM);
  let perClamped = false;
  if (per < KLOB.minPeriodS) { per = KLOB.minPeriodS; perClamped = true; }
  // 8. phase
  const x = (2 * Math.PI * (localTimeS - KLOB.peakLocalTimeS)) / per;
  // 9. slant (obliquity) factor
  const slantF = 1 + 16 * Math.pow(0.53 - E, 3);
  // 10. delay
  const night = Math.abs(x) >= KLOB.phaseLimitRad;
  const delayS = night
    ? slantF * KLOB.nightDelayS
    : slantF * (KLOB.nightDelayS + amp * (1 - (x * x) / 2 + (x * x * x * x) / 24));
  const delayM = delayS * C_LIGHT;
  const delayL2M = delayM * (F_L1_MHZ / F_L2_MHZ) ** 2;
  return { elSc: E, psi, phiI, latClamped, lambdaI, phiM, localTimeS, amp, ampClamped, per, perClamped, x, slantF, night, delayS, delayM, delayL2M };
}

/** Slant delay over a whole day at fixed geometry, for the diurnal curve. stepS in seconds. */
export function klobucharDay(i: KlobucharInput, stepS: number): { timeS: number; delayM: number }[] {
  need(stepS > 0 && 86400 % stepS === 0, "The time step must divide a day evenly.");
  const out: { timeS: number; delayM: number }[] = [];
  const base = Math.floor(i.gpsTimeS / 86400) * 86400;
  for (let t = 0; t <= 86400; t += stepS) {
    const tt = base + (t % 86400);
    out.push({ timeS: t, delayM: klobuchar({ ...i, gpsTimeS: tt }).delayM });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Input helpers that are pure maths on text (no React): time and coefficient parsing
// ---------------------------------------------------------------------------------------------

/** Parse "46800" (seconds) or "13:00:00" / "13:00" (hh:mm:ss) into seconds. */
export function parseGpsTime(text: string): number {
  const s = String(text ?? "").trim();
  if (!s) throw new UserError("GPS time is empty. Enter seconds (for example 46800) or hh:mm:ss (for example 13:00:00).");
  if (s.includes(":")) {
    const p = s.split(":").map((t) => t.trim());
    if (p.length < 2 || p.length > 3 || p.some((t) => !/^\d+(\.\d+)?$/.test(t))) {
      throw new UserError(`GPS time "${s}" is not valid. Use hh:mm:ss, for example 13:00:00.`);
    }
    const [h, m, sec = 0] = p.map(Number);
    need(h < 24 && m < 60 && sec < 60, `GPS time "${s}" is not valid. Hours must be under 24, minutes and seconds under 60.`);
    return h * 3600 + m * 60 + sec;
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) {
    throw new UserError(`GPS time "${s}" is not a number. Enter seconds (for example 46800) or hh:mm:ss (for example 13:00:00).`);
  }
  return parseFloat(s);
}

/** Seconds of day to "hh:mm:ss" (rounded to the nearest second, wraps at 24 h). */
export function secondsToHms(sec: number): string {
  const t = Math.round(posMod(sec, 86400)) % 86400;
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(h)}:${p(m)}:${p(s)}`;
}
