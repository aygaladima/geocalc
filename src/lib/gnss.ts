// Module K maths: baselines, loop closure, DOP, site calibration, network adjustment, accuracy planning.
// Pure functions, no DOM, no React. Angles: degrees at the edges of this file, radians inside.
// Sources (see docs/sources.md, section "Modules K to N"; section and equation numbers were not checked and are UNVERIFIED):
// ECEF -> ENU rotation: standard topocentric rotation, e.g. Hofmann-Wellenhof, Lichtenegger & Wasle, "GNSS - Global Navigation
// Satellite Systems" (Springer 2008); DOP: same book and Kaplan & Hegarty, "Understanding GPS/GNSS" 3rd ed. (2017);
// least squares / error ellipse: Ghilani, "Adjustment Computations" 6th ed. (2017). 1.96 = two-sided 95 % normal quantile.
import { DEG, RAD, UserError, norm360 } from "./angles";
import { ELLIPSOIDS, ecefToGeodetic, geodeticToEcef } from "./geodesy";
import { chiSquareLimits95, errorEllipse, globalTest, K95_2D, solveLsq, type LsqResult } from "./lsq";
import { inverse, mul, qrLeastSquares, transpose, type Matrix } from "./matrix";

export const K95_1D = 1.96; // two-sided 95 % normal quantile (1.959964), the value requested for vertical 95 %

// ---------------------------------------------------------------- baselines
export function enuMatrix(latDeg: number, lonDeg: number): Matrix {
  const p = latDeg * DEG, l = lonDeg * DEG;
  const sp = Math.sin(p), cp = Math.cos(p), sl = Math.sin(l), cl = Math.cos(l);
  return [
    [-sl, cl, 0],
    [-sp * cl, -sp * sl, cp],
    [cp * cl, cp * sl, sp],
  ];
}

export function ecefDeltaToEnu(latDeg: number, lonDeg: number, d: [number, number, number]): { e: number; n: number; u: number } {
  const r = enuMatrix(latDeg, lonDeg);
  const [e, n, u] = r.map((row) => row[0] * d[0] + row[1] * d[1] + row[2] * d[2]);
  return { e, n, u };
}

export interface BaselineGeometry {
  e: number; n: number; u: number;
  slope: number; horizontal: number;
  azimuthDeg: number; verticalAngleDeg: number;
}

export function baselineGeometry(latDeg: number, lonDeg: number, dx: number, dy: number, dz: number): BaselineGeometry {
  if (latDeg < -90 || latDeg > 90) throw new UserError("Latitude must be between -90° and 90°.");
  if (lonDeg < -180 || lonDeg > 360) throw new UserError("Longitude must be between -180° and 360°.");
  const { e, n, u } = ecefDeltaToEnu(latDeg, lonDeg, [dx, dy, dz]);
  const horizontal = Math.hypot(e, n);
  const slope = Math.hypot(e, n, u);
  if (slope < 1e-9) throw new UserError("The baseline has zero length (ΔX, ΔY and ΔZ are all zero), so no azimuth or precision can be computed.");
  return { e, n, u, slope, horizontal, azimuthDeg: horizontal < 1e-12 ? 0 : norm360(Math.atan2(e, n) * RAD), verticalAngleDeg: Math.atan2(u, horizontal) * RAD };
}

/** ppm = sigma[mm] / length[km]. With a fixed part a (mm), b = sqrt(sigma^2 - a^2) / length[km] (0 if sigma <= a). */
export function baselinePrecision(sigmaMm: number, slopeM: number, fixedMm = 0): { ppm: number; b: number } {
  if (sigmaMm < 0) throw new UserError("A sigma cannot be negative.");
  const km = slopeM / 1000;
  const ppm = sigmaMm / km;
  const b = sigmaMm > fixedMm ? Math.sqrt(sigmaMm * sigmaMm - fixedMm * fixedMm) / km : 0;
  return { ppm, b };
}

// ---------------------------------------------------------------- loop closure
export interface LoopRowIn { line: number; from: string; to: string; dx: number; dy: number; dz: number; flagR: boolean }
export interface LoopRowOut extends LoopRowIn { reversed: boolean; sx: number; sy: number; sz: number; length: number; start: string; end: string }
export interface LoopResult { rows: LoopRowOut[]; wx: number; wy: number; wz: number; linear: number; length: number; ppm: number }

export function loopClosure(rows: LoopRowIn[], honourReversal: boolean): LoopResult {
  if (rows.length < 3) throw new UserError("A loop needs at least 3 baselines (a triangle). Add more rows.");
  const out: LoopRowOut[] = [];
  const first = rows[0];
  let current = first.flagR && honourReversal ? first.to : first.from;
  const origin = current;
  for (const r of rows) {
    let reversed = false;
    if (honourReversal) {
      reversed = r.flagR || (r.to === current && r.from !== current);
    }
    const start = reversed ? r.to : r.from;
    const end = reversed ? r.from : r.to;
    if (start !== current) {
      throw new UserError(`Line ${r.line}: this baseline starts at ${start} but the previous one ended at ${current}. Put the rows in loop order${honourReversal ? "" : ", or tick the reversed-row option"}.`);
    }
    const k = reversed ? -1 : 1;
    out.push({ ...r, reversed, sx: k * r.dx, sy: k * r.dy, sz: k * r.dz, length: Math.hypot(r.dx, r.dy, r.dz), start, end });
    current = end;
  }
  if (current !== origin) throw new UserError(`The rows do not form a closed loop: the last baseline ends at ${current} but the loop started at ${origin}.`);
  const wx = out.reduce((s, r) => s + r.sx, 0);
  const wy = out.reduce((s, r) => s + r.sy, 0);
  const wz = out.reduce((s, r) => s + r.sz, 0);
  const length = out.reduce((s, r) => s + r.length, 0);
  if (length < 1e-9) throw new UserError("All baselines have zero length, so the loop has no size.");
  const linear = Math.hypot(wx, wy, wz);
  return { rows: out, wx, wy, wz, linear, length, ppm: (linear / length) * 1e6 };
}

// ---------------------------------------------------------------- DOP
export interface SatAzEl { name: string; azDeg: number; elDeg: number }
export interface DopResult { gdop: number; pdop: number; hdop: number; vdop: number; tdop: number; A: Matrix; Q: Matrix }

/** Rows of the design matrix in the local east-north-up frame: [-cos(el) sin(az), -cos(el) cos(az), -sin(el), 1]. */
export function dopDesignMatrix(sats: SatAzEl[]): Matrix {
  return sats.map((s) => {
    const az = s.azDeg * DEG, el = s.elDeg * DEG;
    return [-Math.cos(el) * Math.sin(az), -Math.cos(el) * Math.cos(az), -Math.sin(el), 1];
  });
}

export function dop(sats: SatAzEl[]): DopResult {
  if (sats.length < 4) throw new UserError(`At least 4 satellites are needed for DOP; only ${sats.length} are usable.`);
  const A = dopDesignMatrix(sats);
  let Q: Matrix;
  try {
    Q = inverse(mul(transpose(A), A));
  } catch {
    throw new UserError("These satellites have a degenerate geometry (for example all on one line in the sky), so DOP cannot be computed.");
  }
  const [qe, qn, qu, qt] = [Q[0][0], Q[1][1], Q[2][2], Q[3][3]];
  if (qe < 0 || qn < 0 || qu < 0 || qt < 0) throw new UserError("These satellites have a degenerate geometry, so DOP cannot be computed.");
  return { gdop: Math.sqrt(qe + qn + qu + qt), pdop: Math.sqrt(qe + qn + qu), hdop: Math.sqrt(qe + qn), vdop: Math.sqrt(qu), tdop: Math.sqrt(qt), A, Q };
}

// ---------------------------------------------------------------- site calibration
export interface CalPoint { line: number; name: string; eg: number; ng: number; hg: number; el: number; nl: number; hl: number }
export type HeightModel = "constant" | "plane" | "quadratic";
export interface CalResult {
  a: number; b: number; scale: number; rotationDeg: number; tE: number; tN: number;
  centreG: { e: number; n: number }; centreL: { e: number; n: number };
  heightModel: HeightModel; heightParams: { name: string; value: number }[]; heightCentre: { e: number; n: number }; heightScale: number;
  residuals: { name: string; vE: number; vN: number; vH: number; vHoriz: number }[];
  rmsE: number; rmsN: number; rmsH: number; rmsHoriz: number;
  worstHoriz: number; worstH: number;
  warnings: string[];
}

/** Largest perpendicular spread of the points about the line through the two most distant points, divided by their distance. */
export function collinearity(xs: number[], ys: number[]): number {
  let best = 0, bi = 0, bj = 1;
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
    const d = Math.hypot(xs[i] - xs[j], ys[i] - ys[j]);
    if (d > best) { best = d; bi = i; bj = j; }
  }
  if (best === 0) return 0;
  let maxPerp = 0;
  for (let k = 0; k < xs.length; k++) {
    const perp = Math.abs(((xs[bj] - xs[bi]) * (ys[bi] - ys[k]) - (xs[bi] - xs[k]) * (ys[bj] - ys[bi])) / best);
    maxPerp = Math.max(maxPerp, perp);
  }
  return maxPerp / best;
}

export function siteCalibration(pts: CalPoint[], model: HeightModel): CalResult {
  const n = pts.length;
  if (n < 2) throw new UserError("Site calibration needs at least 2 points (4 or more is recommended).");
  const warnings: string[] = [];
  const cge = pts.reduce((s, p) => s + p.eg, 0) / n, cgn = pts.reduce((s, p) => s + p.ng, 0) / n;
  const cle = pts.reduce((s, p) => s + p.el, 0) / n, cln = pts.reduce((s, p) => s + p.nl, 0) / n;
  const A: Matrix = [], l: number[] = [];
  for (const p of pts) {
    const x = p.eg - cge, y = p.ng - cgn;
    A.push([x, -y]); l.push(p.el - cle);
    A.push([y, x]); l.push(p.nl - cln);
  }
  let sol: number[];
  try {
    sol = qrLeastSquares(A, l);
  } catch {
    throw new UserError("The GNSS points are all at the same place (or nearly), so the 2D fit cannot be solved. Check the E and N columns.");
  }
  const [a, b] = sol;
  const scale = Math.hypot(a, b);
  const rotationDeg = Math.atan2(b, a) * RAD;
  const tE = cle - a * cge + b * cgn;
  const tN = cln - b * cge - a * cgn;
  const col = collinearity(pts.map((p) => p.eg), pts.map((p) => p.ng));
  if (n < 4) warnings.push(`Only ${n} points: with fewer than 4 the residuals say little about the quality of the fit. Add control points that surround the site.`);
  if (col < 0.01) warnings.push("The points are nearly on one straight line, so rotation and scale are weak across the line. Add points on both sides.");
  if (Math.abs(scale - 1) > 0.001) warnings.push(`The scale is ${scale.toFixed(6)}, more than 1000 ppm from 1. This probably means a unit mismatch, a different projection or scale factor, or a wrongly paired point.`);

  // heights
  const hs = Math.max(...pts.map((p) => Math.hypot(p.eg - cge, p.ng - cgn)), 1e-9);
  let heightParams: { name: string; value: number }[] = [];
  let heightFit: (p: CalPoint) => number;
  const dH = pts.map((p) => p.hl - p.hg);
  if (model === "constant") {
    const m = dH.reduce((s, v) => s + v, 0) / n;
    heightParams = [{ name: "Constant shift (local H − GNSS h)", value: m }];
    heightFit = () => m;
  } else {
    const need = model === "plane" ? 3 : 6;
    if (n < need) throw new UserError(`The ${model === "plane" ? "tilted plane" : "quadratic surface"} height model needs at least ${need} points; you have ${n}.`);
    if (col < 1e-6) throw new UserError("The points are on a straight line, so a tilted plane or surface cannot be fitted. Use the constant shift or add points off the line.");
    const row = (p: CalPoint): number[] => {
      const x = (p.eg - cge) / hs, y = (p.ng - cgn) / hs;
      return model === "plane" ? [1, x, y] : [1, x, y, x * x, y * y, x * y];
    };
    let c: number[];
    try {
      c = qrLeastSquares(pts.map(row), dH);
    } catch {
      throw new UserError("The height model cannot be solved because the point geometry is degenerate. Add points that do not lie on a line or a conic.");
    }
    const names = model === "plane" ? ["a (shift at centre)", "b (slope in E, per unit of scaled E)", "c (slope in N, per unit of scaled N)"] : ["a (shift at centre)", "b (E)", "c (N)", "d (E²)", "e (N²)", "f (E·N)"];
    heightParams = c.map((v, i) => ({ name: names[i], value: v }));
    heightFit = (p) => row(p).reduce((s, v, i) => s + v * c[i], 0);
  }
  const residuals = pts.map((p) => {
    const x = p.eg - cge, y = p.ng - cgn;
    const fe = a * x - b * y + cle, fn = b * x + a * y + cln;
    const vE = p.el - fe, vN = p.nl - fn, vH = p.hl - (p.hg + heightFit(p));
    return { name: p.name, vE, vN, vH, vHoriz: Math.hypot(vE, vN) };
  });
  const rms = (f: (r: (typeof residuals)[number]) => number) => Math.sqrt(residuals.reduce((s, r) => s + f(r) ** 2, 0) / n);
  return {
    a, b, scale, rotationDeg, tE, tN, centreG: { e: cge, n: cgn }, centreL: { e: cle, n: cln },
    heightModel: model, heightParams, heightCentre: { e: cge, n: cgn }, heightScale: hs, residuals,
    rmsE: rms((r) => r.vE), rmsN: rms((r) => r.vN), rmsH: rms((r) => r.vH), rmsHoriz: Math.sqrt(residuals.reduce((s, r) => s + r.vHoriz ** 2, 0) / n),
    worstHoriz: residuals.reduce((bi, r, i) => (r.vHoriz > residuals[bi].vHoriz ? i : bi), 0),
    worstH: residuals.reduce((bi, r, i) => (Math.abs(r.vH) > Math.abs(residuals[bi].vH) ? i : bi), 0),
    warnings,
  };
}

// ---------------------------------------------------------------- network adjustment
export interface NetFixed { line: number; name: string; latDeg: number; lonDeg: number; h: number }
export interface NetBaseline { line: number; from: string; to: string; dx: number; dy: number; dz: number; sigmaMm: number }
export interface NetStationOut {
  name: string; fixed: boolean; x: number; y: number; z: number; latDeg: number; lonDeg: number; h: number;
  sE: number; sN: number; sU: number; ellipse: { a: number; b: number; az: number }; vert95: number; localE: number; localN: number;
  diffFromGiven?: { e: number; n: number; u: number };
}
export interface NetResult {
  stations: NetStationOut[];
  residuals: { baseline: string; vx: number; vy: number; vz: number; nx: number; ny: number; nz: number }[];
  s02: number; dof: number; nObs: number; nUnknown: number;
  test: { chi2: number; dof: number; lo: number; hi: number; pass: boolean };
  scaled: boolean;
}

/** The ONLY place that reads the solveLsq result (adapts the project's real least-squares engine). */
function adjust(A: Matrix, l: number[], w: number[]): { x: number[]; v: number[]; qxx: Matrix; s02: number; dof: number; res: LsqResult } {
  let res: LsqResult;
  try {
    res = solveLsq(A, l, w);
  } catch (e) {
    if (e instanceof UserError) throw e;
    const msg = e instanceof Error ? e.message : "";
    if (/under-determined/.test(msg)) throw new UserError("There are fewer observations than unknowns. Add baselines or fix more stations.");
    throw new UserError("The network cannot be solved: it has a datum defect (not enough fixed stations) or the geometry is singular. Fix at least one station and connect every station to the network.");
  }
  // The real engine reports NaN for the variance factor when there is no redundancy; the GNSS tools use 1 in that case.
  return { x: res.dx, v: res.v, qxx: res.Qxx, s02: res.dof > 0 ? res.s0sq : 1, dof: res.dof, res };
}

/** Global chi-square test of vᵀPv against the 95 % limits (σ0² = 1 a priori). */
function globalTestForNet(res: LsqResult): { chi2: number; dof: number; lo: number; hi: number; pass: boolean } {
  const g = globalTest(res);
  return { chi2: res.vtPv, dof: res.dof, lo: g.lo, hi: g.hi, pass: g.pass };
}

export function adjustNetwork(fixedList: NetFixed[], baselines: NetBaseline[], constrained: boolean, scaleBySigma0: boolean): NetResult {
  const el = ELLIPSOIDS.wgs84;
  if (fixedList.length < 1) throw new UserError("Enter at least one fixed station (name, latitude, longitude, ellipsoidal height).");
  if (constrained && fixedList.length < 2) throw new UserError("Constrained mode needs two or more fixed stations. Add another, or choose minimally constrained.");
  if (baselines.length < 1) throw new UserError("Enter at least one baseline (from, to, ΔX, ΔY, ΔZ, σ mm).");
  const used = constrained ? fixedList : fixedList.slice(0, 1);
  const given = new Map<string, [number, number, number]>();
  for (const f of fixedList) {
    if (given.has(f.name)) throw new UserError(`Line ${f.line}: station ${f.name} is listed twice in the fixed stations.`);
    const c = geodeticToEcef(el, f.latDeg, f.lonDeg, f.h);
    given.set(f.name, [c.x, c.y, c.z]);
  }
  const names: string[] = [];
  const addName = (n: string) => { if (!names.includes(n)) names.push(n); };
  for (const b of baselines) {
    if (b.from === b.to) throw new UserError(`Line ${b.line}: baseline from ${b.from} to ${b.to} starts and ends at the same station.`);
    if (!(b.sigmaMm > 0)) throw new UserError(`Line ${b.line}: σ must be greater than 0 mm.`);
    addName(b.from); addName(b.to);
  }
  for (const f of used) if (!names.includes(f.name)) throw new UserError(`Fixed station ${f.name} does not appear in any baseline.`);
  const fixedSet = new Set(used.map((f) => f.name));
  const approx = new Map<string, [number, number, number]>();
  for (const f of used) approx.set(f.name, given.get(f.name)!);
  let progress = true;
  while (progress) {
    progress = false;
    for (const b of baselines) {
      const a = approx.get(b.from), c = approx.get(b.to);
      if (a && !c) { approx.set(b.to, [a[0] + b.dx, a[1] + b.dy, a[2] + b.dz]); progress = true; }
      else if (c && !a) { approx.set(b.from, [c[0] - b.dx, c[1] - b.dy, c[2] - b.dz]); progress = true; }
    }
  }
  const lost = names.filter((n) => !approx.has(n));
  if (lost.length) throw new UserError(`Station ${lost[0]} is not connected to the fixed station(s) by any chain of baselines.`);
  const unknown = names.filter((n) => !fixedSet.has(n));
  if (unknown.length === 0) throw new UserError("Every station in the baselines is fixed, so there is nothing to adjust. Leave at least one station free.");
  const col = new Map(unknown.map((n, i) => [n, i * 3]));
  const nUnknown = unknown.length * 3;
  const nObs = baselines.length * 3;
  if (nObs - nUnknown <= 0) {
    throw new UserError(`No redundancy: ${nObs} observations for ${nUnknown} unknowns. Add a baseline that closes a loop or repeat a baseline, then try again.`);
  }
  const A: Matrix = [], l: number[] = [], w: number[] = [];
  for (const b of baselines) {
    const a0 = approx.get(b.from)!, c0 = approx.get(b.to)!;
    const obs = [b.dx, b.dy, b.dz];
    for (let k = 0; k < 3; k++) {
      const row = new Array<number>(nUnknown).fill(0);
      const ci = col.get(b.to), cf = col.get(b.from);
      if (ci !== undefined) row[ci + k] += 1;
      if (cf !== undefined) row[cf + k] -= 1;
      A.push(row);
      l.push(obs[k] - (c0[k] - a0[k]));
      w.push(1 / (b.sigmaMm / 1000) ** 2);
    }
  }
  const { x, v, qxx, s02, dof, res } = adjust(A, l, w);
  const factor = scaleBySigma0 ? s02 : 1;
  const out: NetStationOut[] = [];
  const origin = approx.get(used[0].name)!;
  const og = ecefToGeodetic(el, { x: origin[0], y: origin[1], z: origin[2] });
  for (const n of names) {
    const c0 = approx.get(n)!;
    const k = col.get(n);
    const adj: [number, number, number] = k === undefined ? c0 : [c0[0] + x[k], c0[1] + x[k + 1], c0[2] + x[k + 2]];
    const g = ecefToGeodetic(el, { x: adj[0], y: adj[1], z: adj[2] });
    const R = enuMatrix(g.lat, g.lon);
    let cEnu: Matrix = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    if (k !== undefined) {
      const cx = [0, 1, 2].map((i) => [0, 1, 2].map((j) => qxx[k + i][k + j] * factor));
      cEnu = mul(mul(R, cx), transpose(R));
    }
    const e95 = errorEllipse(Math.max(cEnu[0][0], 0), Math.max(cEnu[1][1], 0), cEnu[0][1], K95_2D);
    const ell = { a: e95.a, b: e95.b, az: e95.azimuth };
    const d = ecefDeltaToEnu(og.lat, og.lon, [adj[0] - origin[0], adj[1] - origin[1], adj[2] - origin[2]]);
    const gv = given.get(n);
    out.push({
      name: n, fixed: k === undefined, x: adj[0], y: adj[1], z: adj[2], latDeg: g.lat, lonDeg: g.lon, h: g.h,
      sE: Math.sqrt(Math.max(cEnu[0][0], 0)), sN: Math.sqrt(Math.max(cEnu[1][1], 0)), sU: Math.sqrt(Math.max(cEnu[2][2], 0)),
      ellipse: ell, vert95: K95_1D * Math.sqrt(Math.max(cEnu[2][2], 0)), localE: d.e, localN: d.n,
      diffFromGiven: !fixedSet.has(n) && gv ? (() => { const dd = ecefDeltaToEnu(g.lat, g.lon, [adj[0] - gv[0], adj[1] - gv[1], adj[2] - gv[2]]); return { e: dd.e, n: dd.n, u: dd.u }; })() : undefined,
    });
  }
  const residuals = baselines.map((b, i) => {
    const s = b.sigmaMm / 1000;
    const [vx, vy, vz] = [v[3 * i], v[3 * i + 1], v[3 * i + 2]];
    return { baseline: `${b.from} → ${b.to}`, vx, vy, vz, nx: vx / s, ny: vy / s, nz: vz / s };
  });
  return { stations: out, residuals, s02, dof, nObs, nUnknown, test: globalTestForNet(res), scaled: scaleBySigma0 };
}

export { chiSquareLimits95 };

// ---------------------------------------------------------------- accuracy planning
export interface AccuracyMode { name: string; ah: number; bh: number; av: number; bv: number; t0: number; k: number }
export interface AccuracyOut { sh: number; sv: number; h95: number; v95: number; minTime: number }

/** sigma = sqrt(a² + (b·L)²), a in mm, b in ppm, L in km (so b·L is in mm). */
export function modeAccuracy(m: AccuracyMode, lengthKm: number): AccuracyOut {
  if (lengthKm < 0) throw new UserError("The baseline length cannot be negative.");
  const sh = Math.sqrt(m.ah ** 2 + (m.bh * lengthKm) ** 2);
  const sv = Math.sqrt(m.av ** 2 + (m.bv * lengthKm) ** 2);
  return { sh, sv, h95: K95_2D * sh, v95: K95_1D * sv, minTime: m.t0 + m.k * lengthKm };
}
