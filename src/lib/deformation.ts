// Deformation monitoring: comparison of two observation epochs. Pure maths, no DOM, no React.
// Coordinates are plane grid coordinates in metres (E, N) and a height H in metres.
// Bearings are clockwise from north. Angles returned in degrees.
//
// Model (independent epochs, uncorrelated components):
//   d  = X2 - X1                       (per component)
//   sd = sqrt(s1^2 + s2^2)             (error propagation, independent epochs)
//   T1 = (dH/sdH)^2                    -> chi-square, 1 degree of freedom (vertical)
//   T2 = (dE/sdE)^2 + (dN/sdN)^2       -> chi-square, 2 degrees of freedom (horizontal)
//   T3 = T2 + T1                       -> chi-square, 3 degrees of freedom (3D)
// A test is "significant" when T is greater than the 95 % chi-square limit.

import { UserError, norm360, RAD } from "./angles";
import { num, splitRows } from "./parse";

/** Upper-tail chi-square critical values for alpha = 0.05 (95 % confidence).
 *  Source: NIST/SEMATECH e-Handbook of Statistical Methods, section 1.3.6.7.4
 *  (table of upper-tail critical values, column 0.05). Verified. */
export const CHI2_95: Record<1 | 2 | 3, number> = { 1: 3.841, 2: 5.991, 3: 7.815 };

/** International foot in metres, exact by definition (1959 agreement). */
export const FT_TO_M = 0.3048;

export interface EpochPoint {
  name: string;
  line: number;
  e: number;
  n: number;
  h: number;
  sE: number;
  sN: number;
  sH: number;
}

export interface PointResult {
  name: string;
  dE: number;
  dN: number;
  dH: number;
  /** horizontal displacement length */
  dh: number;
  /** horizontal direction, degrees clockwise from north; null when dh is zero */
  az: number | null;
  /** 3D displacement length */
  d3: number;
  sdE: number;
  sdN: number;
  sdH: number;
  tH: number;
  tV: number;
  t3: number;
  sigH: boolean;
  sigV: boolean;
  sig3: boolean;
  /** coordinates in epoch 1 (for plotting) */
  e1: number;
  n1: number;
  h1: number;
  e2: number;
  n2: number;
  h2: number;
  sE1: number;
  sN1: number;
  sH1: number;
  sE2: number;
  sN2: number;
  sH2: number;
}

export interface Comparison {
  points: PointResult[];
  onlyA: string[];
  onlyB: string[];
}

export const COLUMN_HELP = "name, E, N, H, sigmaE, sigmaN, sigmaH";

/** Parse one epoch. Each line: name, E, N, H, σE, σN, σH  (σ columns may be left out
 *  when a default σ is supplied). All values are converted to metres with `toMetres`. */
export function parseEpoch(text: string, label: string, defaultSigma: number | undefined, toMetres: number): EpochPoint[] {
  const rows = splitRows(text);
  if (rows.length === 0) {
    throw new UserError(`${label} is empty. Enter one point per line: ${COLUMN_HELP} (for example: CP1, 675246.881, 1090402.119, 152.3865, 0.002, 0.002, 0.003)`);
  }
  const out: EpochPoint[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const lbl = `${label}, line ${r.line}`;
    const c = r.cells;
    if (c.length !== 4 && c.length !== 7) {
      throw new UserError(`${lbl}: found ${c.length} column${c.length === 1 ? "" : "s"}, but each point needs 4 (name, E, N, H) or 7 (${COLUMN_HELP}) separated by commas`);
    }
    const name = c[0].trim();
    if (!name) throw new UserError(`${lbl}: the point name is empty`);
    if (seen.has(name)) throw new UserError(`${lbl}: the point name "${name}" appears twice in ${label}. Each point may appear only once per epoch`);
    seen.add(name);
    const e = num(c[1], "Easting", lbl) * toMetres;
    const n = num(c[2], "Northing", lbl) * toMetres;
    const h = num(c[3], "Height", lbl) * toMetres;
    const sig = (cell: string | undefined, what: string): number => {
      const t = (cell ?? "").trim();
      let s: number;
      if (t === "" || t === "-" || t === "–") {
        if (defaultSigma === undefined) {
          throw new UserError(`${lbl}: ${what} is missing. Type it in the row, or type a default σ in the "Default σ" box`);
        }
        s = defaultSigma;
      } else {
        s = num(t, what, lbl);
      }
      if (s < 0) throw new UserError(`${lbl}: ${what} must not be negative`);
      return s * toMetres;
    };
    let sE: number, sN: number, sH: number;
    if (c.length === 7) {
      sE = sig(c[4], "σE");
      sN = sig(c[5], "σN");
      sH = sig(c[6], "σH");
    } else {
      sE = sig(undefined, "σ");
      sN = sE;
      sH = sE;
    }
    if (![e, n, h, sE, sN, sH].every(Number.isFinite)) throw new UserError(`${lbl}: a value is too large to use`);
    out.push({ name, line: r.line, e, n, h, sE, sN, sH });
  }
  return out;
}

/** Compare epoch B (later) against epoch A (earlier): displacement = B - A. */
export function compareEpochs(a: EpochPoint[], b: EpochPoint[]): Comparison {
  const mapB = new Map(b.map((p) => [p.name, p]));
  const namesA = new Set(a.map((p) => p.name));
  const points: PointResult[] = [];
  const onlyA: string[] = [];
  for (const p of a) {
    const q = mapB.get(p.name);
    if (!q) {
      onlyA.push(p.name);
      continue;
    }
    const sdE = Math.sqrt(p.sE * p.sE + q.sE * q.sE);
    const sdN = Math.sqrt(p.sN * p.sN + q.sN * q.sN);
    const sdH = Math.sqrt(p.sH * p.sH + q.sH * q.sH);
    const bad = sdE === 0 ? "σE" : sdN === 0 ? "σN" : sdH === 0 ? "σH" : "";
    if (bad) {
      throw new UserError(`Point ${p.name}: ${bad} is zero in both epochs, so the displacement cannot be tested. Give at least one epoch a σ greater than zero`);
    }
    const dE = q.e - p.e;
    const dN = q.n - p.n;
    const dH = q.h - p.h;
    const dh = Math.hypot(dE, dN);
    const tV = (dH / sdH) ** 2;
    const tH = (dE / sdE) ** 2 + (dN / sdN) ** 2;
    const t3 = tH + tV;
    points.push({
      name: p.name,
      dE,
      dN,
      dH,
      dh,
      az: dh > 0 ? norm360(Math.atan2(dE, dN) * RAD) : null,
      d3: Math.hypot(dE, dN, dH),
      sdE,
      sdN,
      sdH,
      tH,
      tV,
      t3,
      sigH: tH > CHI2_95[2],
      sigV: tV > CHI2_95[1],
      sig3: t3 > CHI2_95[3],
      e1: p.e,
      n1: p.n,
      h1: p.h,
      e2: q.e,
      n2: q.n,
      h2: q.h,
      sE1: p.sE,
      sN1: p.sN,
      sH1: p.sH,
      sE2: q.sE,
      sN2: q.sN,
      sH2: q.sH,
    });
  }
  const onlyB = b.filter((p) => !namesA.has(p.name)).map((p) => p.name);
  if (points.length === 0) {
    throw new UserError("No point name appears in both epochs, so nothing can be compared. Check that the point names are spelled the same way in epoch 1 and epoch 2");
  }
  return { points, onlyA, onlyB };
}

/** Plot geometry: displacement vectors (with arrow heads) multiplied by `scale`,
 *  drawn from the epoch-1 position. Returns polylines in the E/N plane. */
export function vectorPolylines(points: PointResult[], scale: number): { pts: [number, number][]; dashed: boolean }[] {
  const out: { pts: [number, number][]; dashed: boolean }[] = [];
  for (const p of points) {
    if (p.dh === 0) continue;
    const x0 = p.e1;
    const y0 = p.n1;
    const x1 = x0 + p.dE * scale;
    const y1 = y0 + p.dN * scale;
    const dashed = !p.sigH;
    out.push({ pts: [[x0, y0], [x1, y1]], dashed });
    const L = p.dh * scale;
    const back = Math.atan2(-p.dN, -p.dE); // direction pointing back along the vector (math angle)
    const hl = 0.25 * L;
    for (const s of [-1, 1]) {
      const ang = back + s * (25 * Math.PI) / 180;
      out.push({ pts: [[x1, y1], [x1 + hl * Math.cos(ang), y1 + hl * Math.sin(ang)]], dashed });
    }
  }
  return out;
}

/** Automatic plot scale: the longest vector becomes about 12 % of the plot extent. */
export function autoVectorScale(points: PointResult[]): number {
  const maxDh = Math.max(...points.map((p) => p.dh));
  if (!(maxDh > 0)) return 1;
  const es = points.map((p) => p.e1);
  const ns = points.map((p) => p.n1);
  const extent = Math.max(Math.max(...es) - Math.min(...es), Math.max(...ns) - Math.min(...ns));
  if (!(extent > 0)) return 1;
  const raw = (0.12 * extent) / maxDh;
  // round down to 1, 2 or 5 x 10^k so the scale is easy to quote
  const k = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / k;
  return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * k;
}
