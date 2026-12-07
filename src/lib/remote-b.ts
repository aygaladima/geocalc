// Stage L-b maths: world files and georeferencing from control points.
// Pure functions, no DOM, no React. Double precision, no intermediate rounding.
//
// World-file convention (Esri world file, as documented by Esri and summarised in Wikipedia "World file"):
//   line 1 A  x-component of the pixel width (x pixel size)
//   line 2 D  y-component of the pixel width (rotation term)
//   line 3 B  x-component of the pixel height (rotation term)
//   line 4 E  y-component of the pixel height (y pixel size, NEGATIVE for a north-up image)
//   line 5 C  x map coordinate of the CENTRE of the upper-left pixel
//   line 6 F  y map coordinate of the CENTRE of the upper-left pixel
//   x' = A·col + B·row + C ;  y' = D·col + E·row + F ;  col, row counted from 0 at the centre of the upper-left pixel.

import { RAD, UserError } from "./angles";
import { qrLeastSquares } from "./matrix";

/* ------------------------------------------------------------------ world file */

export interface WorldParams {
  A: number;
  D: number;
  B: number;
  E: number;
  C: number;
  F: number;
}

export type Origin = "centre" | "corner";

/** The six values in file order: A, D, B, E, C, F. */
export const worldFileLines = (p: WorldParams): number[] => [p.A, p.D, p.B, p.E, p.C, p.F];

export const worldDet = (p: WorldParams): number => p.A * p.E - p.D * p.B;

function checkParams(p: WorldParams): void {
  const vals = [p.A, p.D, p.B, p.E, p.C, p.F];
  if (vals.some((x) => !Number.isFinite(x))) throw new UserError("All six world-file values must be numbers.");
  const scale = Math.hypot(p.A, p.D) * Math.hypot(p.B, p.E);
  if (scale === 0 || Math.abs(worldDet(p)) <= 1e-12 * scale) {
    throw new UserError(
      "The pixel sizes and rotation terms give a pixel with no area (A·E − D·B is zero), so the image cannot be placed. Check that the x and y pixel sizes are not zero and that the two axes are not parallel.",
    );
  }
}

/** Build world-file parameters from the forward inputs.
 *  origin "centre": (x0,y0) is the centre of the upper-left pixel (what the file stores).
 *  origin "corner": (x0,y0) is the outer upper-left corner of the image; it is moved half a pixel to the centre. */
export function buildWorld(A: number, E: number, D: number, B: number, x0: number, y0: number, origin: Origin): WorldParams {
  const half = origin === "corner" ? 0.5 : 0;
  const p: WorldParams = { A, D, B, E, C: x0 + half * (A + B), F: y0 + half * (D + E) };
  checkParams(p);
  return p;
}

/** Six numbers in file order (A, D, B, E, C, F) to parameters. */
export function worldFromLines(v: number[]): WorldParams {
  if (v.length !== 6) throw new UserError(`A world file has exactly six numbers (found ${v.length}). Enter one number per line in the order A, D, B, E, C, F.`);
  const p: WorldParams = { A: v[0], D: v[1], B: v[2], E: v[3], C: v[4], F: v[5] };
  checkParams(p);
  return p;
}

export function pixelToMap(p: WorldParams, col: number, row: number): [number, number] {
  return [p.A * col + p.B * row + p.C, p.D * col + p.E * row + p.F];
}

export function mapToPixel(p: WorldParams, x: number, y: number): [number, number] {
  const det = worldDet(p);
  if (det === 0 || !Number.isFinite(det)) throw new UserError("This transformation cannot be inverted because the pixel has no area.");
  const dx = x - p.C;
  const dy = y - p.F;
  return [(p.E * dx - p.B * dy) / det, (-p.D * dx + p.A * dy) / det];
}

export interface WorldDescription {
  pixelWidth: number;
  pixelHeight: number;
  /** Direction of the image x-axis (rows of pixels), degrees counter-clockwise from East. */
  rotationDeg: number;
  /** Departure of the two image axes from a right angle, degrees (0 for a normal image). */
  skewDeg: number;
  pixelArea: number;
  /** true when the image is stored upside down or mirrored (A·E − D·B > 0). */
  flipped: boolean;
}

export function describeWorld(p: WorldParams): WorldDescription {
  const pixelWidth = Math.hypot(p.A, p.D);
  const pixelHeight = Math.hypot(p.B, p.E);
  const cosAngle = Math.max(-1, Math.min(1, (p.A * p.B + p.D * p.E) / (pixelWidth * pixelHeight)));
  return {
    pixelWidth,
    pixelHeight,
    rotationDeg: Math.atan2(p.D, p.A) * RAD,
    skewDeg: Math.acos(cosAngle) * RAD - 90,
    pixelArea: Math.abs(worldDet(p)),
    flipped: worldDet(p) > 0,
  };
}

export interface ImageCorner {
  name: string;
  /** pixel coordinate, 0,0 = centre of upper-left pixel, so the outer corner is at -0.5,-0.5 */
  col: number;
  row: number;
  e: number;
  n: number;
}

export interface WorldGeometry {
  corners: ImageCorner[]; // UL, UR, LR, LL (outer corners of the image)
  centre: [number, number];
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
  area: number;
}

export function imageGeometry(p: WorldParams, width: number, height: number): WorldGeometry {
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
    throw new UserError("The image width and height must be whole numbers of pixels, 1 or more.");
  }
  const defs: [string, number, number][] = [
    ["Upper-left", -0.5, -0.5],
    ["Upper-right", width - 0.5, -0.5],
    ["Lower-right", width - 0.5, height - 0.5],
    ["Lower-left", -0.5, height - 0.5],
  ];
  const corners = defs.map(([name, col, row]) => {
    const [e, n] = pixelToMap(p, col, row);
    return { name, col, row, e, n };
  });
  const es = corners.map((c) => c.e);
  const ns = corners.map((c) => c.n);
  return {
    corners,
    centre: pixelToMap(p, (width - 1) / 2, (height - 1) / 2),
    minE: Math.min(...es),
    maxE: Math.max(...es),
    minN: Math.min(...ns),
    maxN: Math.max(...ns),
    area: Math.abs(worldDet(p)) * width * height,
  };
}

/* ------------------------------------------------------------------ polynomial georeferencing */

export type PolyOrder = 1 | 2 | 3;

export interface GcpPoint {
  name: string;
  col: number;
  row: number;
  e: number;
  n: number;
  line: number;
}

/** Exponent pairs [i, j] meaning col^i · row^j, ordered by total degree: 1, col, row, col², col·row, row², … */
export function polyTerms(order: PolyOrder): [number, number][] {
  const t: [number, number][] = [];
  for (let d = 0; d <= order; d++) for (let j = 0; j <= d; j++) t.push([d - j, j]);
  return t;
}

export const minPoints = (order: PolyOrder): number => ((order + 1) * (order + 2)) / 2;

export function termName(i: number, j: number): string {
  const sup = ["", "", "²", "³"];
  const parts: string[] = [];
  if (i > 0) parts.push("col" + sup[i]);
  if (j > 0) parts.push("row" + sup[j]);
  return parts.length ? parts.join("·") : "1";
}

const binom = (n: number, k: number): number => {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
};

export interface PolyFit {
  order: PolyOrder;
  terms: [number, number][];
  centreCol: number;
  centreRow: number;
  scale: number;
  /** coefficients for the centred and scaled coordinates u=(col−centreCol)/scale, v=(row−centreRow)/scale */
  scaledE: number[];
  scaledN: number[];
  /** coefficients for the original col, row (same order as terms) */
  coefE: number[];
  coefN: number[];
  fitted: { e: number; n: number }[];
  /** residual = computed − given */
  residuals: { vE: number; vN: number; vR: number }[];
  rmseE: number;
  rmseN: number;
  rmseR: number;
  /** standard error of unit weight, only when there is redundancy */
  sigma0: number | undefined;
  dof: number;
  worst: number;
}

/** Evaluate the fitted polynomial using the well-conditioned centred and scaled form. */
export function evalPoly(fit: PolyFit, col: number, row: number): [number, number] {
  const u = (col - fit.centreCol) / fit.scale;
  const v = (row - fit.centreRow) / fit.scale;
  let e = 0;
  let n = 0;
  fit.terms.forEach(([i, j], k) => {
    const b = Math.pow(u, i) * Math.pow(v, j);
    e += fit.scaledE[k] * b;
    n += fit.scaledN[k] * b;
  });
  return [e, n];
}

const DEGENERATE_MSG =
  "The control points are in a straight line or too regularly placed, so the fit cannot be solved. Add control points that are spread over the image and not all on one line.";

export function fitPolynomial(pts: GcpPoint[], order: PolyOrder): PolyFit {
  const terms = polyTerms(order);
  const p = terms.length;
  const n = pts.length;
  if (n < p) {
    throw new UserError(
      `This model needs at least ${p} control points but only ${n} ${n === 1 ? "was" : "were"} given. Add ${p - n} more or choose a lower-order model.`,
    );
  }
  const cc = pts.reduce((s, q) => s + q.col, 0) / n;
  const cr = pts.reduce((s, q) => s + q.row, 0) / n;
  const scale = Math.max(...pts.map((q) => Math.max(Math.abs(q.col - cc), Math.abs(q.row - cr))));
  if (!(scale > 0)) throw new UserError("All control points have the same pixel position. Enter the column and row of each point.");

  const us = pts.map((q) => (q.col - cc) / scale);
  const vs = pts.map((q) => (q.row - cr) / scale);

  // collinearity test on the 2x2 covariance of the scaled pixel coordinates
  let sxx = 0, syy = 0, sxy = 0;
  for (let k = 0; k < n; k++) {
    sxx += us[k] * us[k];
    syy += vs[k] * vs[k];
    sxy += us[k] * vs[k];
  }
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const lmax = tr / 2 + disc;
  const lmin = tr / 2 - disc;
  if (lmin <= 1e-12 * lmax) throw new UserError(DEGENERATE_MSG);

  const A = us.map((u, k) => terms.map(([i, j]) => Math.pow(u, i) * Math.pow(vs[k], j)));
  let scaledE: number[];
  let scaledN: number[];
  try {
    scaledE = qrLeastSquares(A, pts.map((q) => q.e));
    scaledN = qrLeastSquares(A, pts.map((q) => q.n));
  } catch {
    throw new UserError(DEGENERATE_MSG);
  }

  // back-transform the coefficients to the original col, row
  const index = (i: number, j: number) => terms.findIndex(([a, b]) => a === i && b === j);
  const unscale = (c: number[]): number[] => {
    const out = new Array(p).fill(0);
    terms.forEach(([i, j], k) => {
      for (let a = 0; a <= i; a++)
        for (let b = 0; b <= j; b++) {
          out[index(a, b)] +=
            (c[k] * binom(i, a) * Math.pow(-cc, i - a) * binom(j, b) * Math.pow(-cr, j - b)) / Math.pow(scale, i + j);
        }
    });
    return out;
  };

  const fit: PolyFit = {
    order,
    terms,
    centreCol: cc,
    centreRow: cr,
    scale,
    scaledE,
    scaledN,
    coefE: unscale(scaledE),
    coefN: unscale(scaledN),
    fitted: [],
    residuals: [],
    rmseE: 0,
    rmseN: 0,
    rmseR: 0,
    sigma0: undefined,
    dof: 0,
    worst: 0,
  };

  let sE = 0, sN = 0, worstR = -1;
  pts.forEach((q, k) => {
    const [e, nn] = evalPoly(fit, q.col, q.row);
    fit.fitted.push({ e, n: nn });
    const vE = e - q.e;
    const vN = nn - q.n;
    const vR = Math.hypot(vE, vN);
    fit.residuals.push({ vE, vN, vR });
    sE += vE * vE;
    sN += vN * vN;
    if (vR > worstR) {
      worstR = vR;
      fit.worst = k;
    }
  });
  fit.rmseE = Math.sqrt(sE / n);
  fit.rmseN = Math.sqrt(sN / n);
  fit.rmseR = Math.sqrt((sE + sN) / n);
  fit.dof = 2 * (n - p);
  fit.sigma0 = fit.dof > 0 ? Math.sqrt((sE + sN) / fit.dof) : undefined;
  return fit;
}

/** World-file parameters of a first-order fit. pixelRef says what col,row = 0,0 means for the user's pixel coordinates. */
export function affineWorld(fit: PolyFit, pixelRef: "centre" | "corner"): WorldParams {
  if (fit.order !== 1) throw new UserError("A world file can only be made from an affine (first-order) fit.");
  const [a0, a1, a2] = fit.coefE;
  const [b0, b1, b2] = fit.coefN;
  const half = pixelRef === "corner" ? 0.5 : 0;
  const p: WorldParams = { A: a1, D: b1, B: a2, E: b2, C: a0 + half * (a1 + a2), F: b0 + half * (b1 + b2) };
  checkParams(p);
  return p;
}
