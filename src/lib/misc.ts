import { DEG, UserError } from "./angles";

export const EARTH_R = 6371000; // mean radius, m (IUGG mean R1 = 6371.0088 km, rounded)

/** Combined curvature and refraction correction to a staff reading (m): c = (1 − k) d² / (2R). */
export function curvatureRefraction(distM: number, k = 1 / 7, R = EARTH_R) {
  const curvature = (distM * distM) / (2 * R);
  const refraction = k * curvature;
  return { curvature, refraction, combined: curvature - refraction };
}

/** Distance to the visible horizon (m) for an observer height h (m), refraction coefficient k. */
export function horizonDistance(h: number, k = 0.13, R = EARTH_R) {
  if (h < 0) throw new UserError("height must not be negative");
  return Math.sqrt((2 * R * h) / (1 - k));
}

export interface TapeInput {
  measured: number; // m
  tempC: number; stdTempC: number; alpha: number; // per °C
  tension: number; stdTension: number; // N
  area: number; // cross-section, mm²
  youngs: number; // N/mm² (e.g. 200000 for steel)
  weightPerM: number; // N/m, tape weight (0 if supported throughout)
  spans: number; // number of unsupported spans
  heightDiff: number; // m between ends (0 if level)
  heightMSL: number; // mean height above sea level (m), 0 to skip
}

export function tapeCorrections(t: TapeInput) {
  if (!(t.measured > 0)) throw new UserError("the measured length must be greater than zero");
  const L = t.measured;
  const temperature = t.alpha * (t.tempC - t.stdTempC) * L;
  const tension = t.area > 0 && t.youngs > 0 ? ((t.tension - t.stdTension) * L) / (t.area * t.youngs) : 0;
  const spanLen = L / Math.max(t.spans, 1);
  const sag = t.tension > 0 ? -(t.spans > 0 ? t.spans : 0) * (t.weightPerM ** 2 * spanLen ** 3) / (24 * t.tension ** 2) : 0;
  if (Math.abs(t.heightDiff) > L) throw new UserError("the height difference cannot exceed the measured length");
  const slope = -(L - Math.sqrt(L * L - t.heightDiff * t.heightDiff));
  const subtotal = L + temperature + tension + sag + slope;
  const sea = -(subtotal * t.heightMSL) / (6378000 + t.heightMSL);
  return { temperature, tension, sag, slope, sea, corrected: subtotal + sea };
}

/** Stadia tacheometry (inclined sight). s = staff intercept, θ = vertical angle (elevation +). */
export function stadia(K: number, C: number, s: number, thetaDeg: number, hi: number, mid: number, stationRL: number) {
  const th = thetaDeg * DEG;
  const H = K * s * Math.cos(th) ** 2 + C * Math.cos(th);
  const V = 0.5 * K * s * Math.sin(2 * th) + C * Math.sin(th);
  return { H, V, rl: stationRL + hi + V - mid };
}

/** Weighted mean and its standard error. */
export function weightedMean(values: number[], sigmas: number[]) {
  if (values.length < 1) throw new UserError("enter at least one observation");
  const w = sigmas.map((s) => 1 / (s * s));
  const sw = w.reduce((a, b) => a + b, 0);
  const mean = values.reduce((s, v, i) => s + v * w[i], 0) / sw;
  const sigma = Math.sqrt(1 / sw);
  const n = values.length;
  const v = values.map((x) => x - mean);
  const chi = v.reduce((s, r, i) => s + r * r * w[i], 0);
  const s0 = n > 1 ? Math.sqrt(chi / (n - 1)) : NaN;
  return { mean, sigma, residuals: v, s0, sigmaPosterior: n > 1 ? sigma * s0 : NaN };
}

/** Volumes from cross-section areas at equal or unequal chainages (average end area) and prismoidal (equal spacing, odd count). */
export function volumesFromSections(chainages: number[], areas: number[]) {
  const n = chainages.length;
  if (n < 2) throw new UserError("at least 2 cross-sections are needed");
  let endArea = 0;
  const parts: { from: number; to: number; vol: number }[] = [];
  for (let i = 0; i < n - 1; i++) {
    const d = chainages[i + 1] - chainages[i];
    if (!(d > 0)) throw new UserError("chainages must increase down the list");
    const v = ((areas[i] + areas[i + 1]) / 2) * d;
    endArea += v;
    parts.push({ from: chainages[i], to: chainages[i + 1], vol: v });
  }
  let prismoidal: number | undefined;
  if (n >= 3 && n % 2 === 1) {
    const h = chainages[1] - chainages[0];
    const equal = chainages.every((c, i) => Math.abs(c - chainages[0] - i * h) < 1e-9);
    if (equal) {
      let s = areas[0] + areas[n - 1];
      for (let i = 1; i < n - 1; i++) s += (i % 2 ? 4 : 2) * areas[i];
      prismoidal = (s * h) / 3;
    }
  }
  return { endArea, prismoidal, parts };
}
