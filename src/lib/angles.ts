// Pure angle maths. Internally degrees are used for whole-circle bearings (user-facing),
// radians for trigonometry. No DOM access.

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

export class UserError extends Error {}

export function norm360(d: number): number {
  const r = d % 360;
  return r < 0 ? r + 360 : r === 360 ? 0 : r;
}

export function norm180(d: number): number {
  const r = norm360(d);
  return r > 180 ? r - 360 : r;
}

/** Parse "45 30 15", "45°30′15″", "45:30:15", "45.5042", "-12 30" or quadrant "N 45 30 E".
 *  Returns decimal degrees (whole-circle for quadrant form). */
export function parseAngle(input: string): number {
  const s = String(input ?? "").trim();
  if (!s) throw new UserError("an angle is empty");
  const q = s.match(/^([NS])\s*(.*?)\s*([EW])$/i);
  if (q) {
    const a = parseDMS(q[2]);
    if (a < 0 || a > 90) throw new UserError(`quadrant bearing "${s}" must have an angle between 0 and 90`);
    const ns = q[1].toUpperCase();
    const ew = q[3].toUpperCase();
    if (ns === "N") return ew === "E" ? a : norm360(360 - a);
    return ew === "E" ? 180 - a : 180 + a;
  }
  if (/^[NSEW]/i.test(s) || /[NSEW]$/i.test(s)) {
    throw new UserError(`"${s}" is not a valid quadrant bearing (use e.g. N 45 30 E)`);
  }
  return parseDMS(s);
}

function parseDMS(s: string): number {
  const cleaned = s
    .replace(/[°º˚'′’"″”:dms]/gi, " ")
    .replace(/,/g, " ")
    .trim();
  if (!cleaned) throw new UserError(`"${s}" is not a valid angle`);
  const tokens = cleaned.split(/\s+/);
  if (tokens.length > 3) throw new UserError(`"${s}" has too many parts (use degrees minutes seconds)`);
  const nums = tokens.map((t) => {
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) throw new UserError(`"${s}" is not a valid angle`);
    return parseFloat(t);
  });
  const neg = tokens[0].startsWith("-");
  const [d, m = 0, sec = 0] = nums.map((x, i) => (i === 0 ? Math.abs(x) : x));
  if (m < 0 || m >= 60) throw new UserError(`minutes must be from 0 to under 60 in "${s}"`);
  if (sec < 0 || sec >= 60) throw new UserError(`seconds must be from 0 to under 60 in "${s}"`);
  const val = d + m / 60 + sec / 3600;
  return neg ? -val : val;
}

export function toDMSParts(deg: number, secDecimals = 0) {
  const neg = deg < 0;
  let a = Math.abs(deg);
  let d = Math.floor(a);
  let m = Math.floor((a - d) * 60);
  let s = (a - d - m / 60) * 3600;
  const p = Math.pow(10, secDecimals);
  s = Math.round(s * p) / p;
  if (s >= 60) {
    s -= 60;
    m += 1;
  }
  if (m >= 60) {
    m -= 60;
    d += 1;
  }
  a = d;
  return { neg, d, m, s };
}

export function formatDMS(deg: number, secDecimals = 0): string {
  if (!Number.isFinite(deg)) return "–";
  const { neg, d, m, s } = toDMSParts(deg, secDecimals);
  const ss = s.toFixed(secDecimals).padStart(secDecimals ? 3 + secDecimals : 2, "0");
  return `${neg && (d || m || s) ? "-" : ""}${d}°${String(m).padStart(2, "0")}′${ss}″`;
}

export type AngleFormat = "dms" | "deg" | "gon";

export function formatAngle(deg: number, fmt: AngleFormat, decimals: number): string {
  if (!Number.isFinite(deg)) return "–";
  if (fmt === "deg") return deg.toFixed(Math.max(decimals, 4)) + "°";
  if (fmt === "gon") return (deg * (400 / 360)).toFixed(Math.max(decimals, 4)) + " gon";
  return formatDMS(deg, Math.min(Math.max(decimals - 2, 0), 3));
}

/** Quadrant bearing text for a whole-circle azimuth (degrees). */
export function toQuadrant(az: number, secDecimals = 0): string {
  const a = norm360(az);
  let ns: string, ew: string, ang: number;
  if (a <= 90) [ns, ew, ang] = ["N", "E", a];
  else if (a <= 180) [ns, ew, ang] = ["S", "E", 180 - a];
  else if (a < 270) [ns, ew, ang] = ["S", "W", a - 180];
  else [ns, ew, ang] = ["N", "W", 360 - a];
  return `${ns} ${formatDMS(ang, secDecimals)} ${ew}`;
}

export function backBearing(az: number): number {
  return norm360(az + 180);
}

/** Mean of angles on the circle (degrees), handling wrap-around. */
export function circularMean(angles: number[]): number {
  const s = angles.reduce((a, x) => a + Math.sin(x * DEG), 0);
  const c = angles.reduce((a, x) => a + Math.cos(x * DEG), 0);
  return norm360(Math.atan2(s, c) * RAD);
}

export const degToGon = (d: number) => d * (400 / 360);
export const gonToDeg = (g: number) => g * (360 / 400);
export const degToMil = (d: number) => d * (6400 / 360); // NATO mil
