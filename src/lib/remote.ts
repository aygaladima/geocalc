// Remote-sensing maths (Module L). Pure functions, no DOM, no React.
import { DEG, UserError } from "./angles";

const need = (cond: boolean, msg: string): void => {
  if (!cond) throw new UserError(msg);
};

// ---------------------------------------------------------------------------
// Spectral indices. Each returns null when its denominator is zero (never Infinity).
// ---------------------------------------------------------------------------

const ratioOrNull = (num: number, den: number): number | null => (den === 0 ? null : num / den);

/** NDVI = (NIR - Red) / (NIR + Red). Rouse et al. (1974); Tucker (1979). */
export const ndvi = (nir: number, red: number): number | null => ratioOrNull(nir - red, nir + red);

/** NDWI = (Green - NIR) / (Green + NIR). McFeeters (1996). */
export const ndwi = (green: number, nir: number): number | null => ratioOrNull(green - nir, green + nir);

/** EVI coefficients, Huete et al. (2002), MODIS. */
export const EVI_G = 2.5;
export const EVI_C1 = 6;
export const EVI_C2 = 7.5;
export const EVI_L = 1;

/** EVI = G (NIR - Red) / (NIR + C1 Red - C2 Blue + L). Huete et al. (2002). */
export const evi = (nir: number, red: number, blue: number): number | null =>
  ratioOrNull(EVI_G * (nir - red), nir + EVI_C1 * red - EVI_C2 * blue + EVI_L);

/** SAVI = (1 + L)(NIR - Red) / (NIR + Red + L). Huete (1988). */
export const savi = (nir: number, red: number, L: number): number | null => ratioOrNull((1 + L) * (nir - red), nir + red + L);

// ---------------------------------------------------------------------------
// DN -> radiance -> top-of-atmosphere reflectance
// ---------------------------------------------------------------------------

/** Earth-Sun distance in astronomical units from the day of year:
 *  d = 1 - 0.01672 cos(0.9856 (D - 4)), argument in degrees (approximate; see docs/sources_L.md). */
export function earthSunDistance(dayOfYear: number): number {
  need(Number.isFinite(dayOfYear) && Number.isInteger(dayOfYear) && dayOfYear >= 1 && dayOfYear <= 366, "Day of year must be a whole number from 1 to 366.");
  return 1 - 0.01672 * Math.cos(0.9856 * (dayOfYear - 4) * DEG);
}

/** Radiance = gain x DN + offset. */
export const dnToRadiance = (dn: number, gain: number, offset: number): number => gain * dn + offset;

/** Top-of-atmosphere reflectance rho = pi L d^2 / (ESUN cos(zenith)), zenith = 90 deg - sun elevation. */
export function toaReflectance(radiance: number, dAu: number, esun: number, sunElevDeg: number): number {
  need(sunElevDeg > 0 && sunElevDeg <= 90, "Sun elevation must be above 0° and not more than 90°.");
  need(esun > 0, "ESUN must be greater than 0.");
  need(dAu > 0, "The Earth-Sun distance must be greater than 0 AU.");
  const cosZ = Math.cos((90 - sunElevDeg) * DEG);
  return (Math.PI * radiance * dAu * dAu) / (esun * cosZ);
}

// ---------------------------------------------------------------------------
// Classification accuracy (confusion matrix)
// ---------------------------------------------------------------------------

export interface ConfusionStats {
  n: number;
  k: number;
  /** Canonical matrix: rows = map (classified) classes, columns = reference classes. */
  m: number[][];
  mapTotals: number[]; // row totals
  refTotals: number[]; // column totals
  correct: number[];
  overall: number;
  kappa: number | null;
  kappaVar: number | null;
  producers: (number | null)[]; // n_ii / reference total
  users: (number | null)[]; // n_ii / map total
}

/** `rowsAre` says what the rows of the supplied matrix mean. */
export function confusionStats(matrix: number[][], rowsAre: "map" | "reference"): ConfusionStats {
  const k = matrix.length;
  need(k >= 2, "The confusion matrix needs at least 2 classes (2 rows of 2 numbers).");
  for (let i = 0; i < k; i++) {
    need(matrix[i].length === k, `The matrix must be square: row ${i + 1} has ${matrix[i].length} numbers but there are ${k} rows.`);
    for (const x of matrix[i]) {
      need(Number.isInteger(x) && x >= 0, "Counts in a confusion matrix must be whole numbers that are not negative.");
    }
  }
  const m = rowsAre === "map" ? matrix.map((r) => [...r]) : matrix[0].map((_, j) => matrix.map((r) => r[j]));
  const mapTotals = m.map((r) => r.reduce((a, b) => a + b, 0));
  const refTotals = m[0].map((_, j) => m.reduce((a, r) => a + r[j], 0));
  const n = mapTotals.reduce((a, b) => a + b, 0);
  need(n > 0, "The confusion matrix contains no samples (all counts are 0).");
  const correct = m.map((r, i) => r[i]);
  const diag = correct.reduce((a, b) => a + b, 0);

  // Kappa and large-sample variance: Bishop, Fienberg & Holland (1975), Hudson & Ramm (1987),
  // as given by Congalton & Green (2009), Assessing the Accuracy of Remotely Sensed Data, 2nd ed.
  const t1 = diag / n;
  let t2 = 0,
    t3 = 0,
    t4 = 0;
  for (let i = 0; i < k; i++) {
    t2 += (mapTotals[i] * refTotals[i]) / (n * n);
    t3 += (m[i][i] * (mapTotals[i] + refTotals[i])) / (n * n);
    for (let j = 0; j < k; j++) t4 += (m[i][j] * (mapTotals[j] + refTotals[i]) ** 2) / n ** 3;
  }
  let kappa: number | null = null;
  let kappaVar: number | null = null;
  if (1 - t2 > 1e-12) {
    kappa = (t1 - t2) / (1 - t2);
    kappaVar =
      (1 / n) *
      ((t1 * (1 - t1)) / (1 - t2) ** 2 +
        (2 * (1 - t1) * (2 * t1 * t2 - t3)) / (1 - t2) ** 3 +
        ((1 - t1) ** 2 * (t4 - 4 * t2 * t2)) / (1 - t2) ** 4);
  }
  return {
    n,
    k,
    m,
    mapTotals,
    refTotals,
    correct,
    overall: t1,
    kappa,
    kappaVar,
    producers: correct.map((c, i) => (refTotals[i] > 0 ? c / refTotals[i] : null)),
    users: correct.map((c, i) => (mapTotals[i] > 0 ? c / mapTotals[i] : null)),
  };
}
