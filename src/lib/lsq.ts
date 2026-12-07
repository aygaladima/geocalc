// General weighted least-squares engine (observation equations): v = A·dx − l,  P = diag(w).
// Reused by network adjustments and transformations. Pure functions.
import { inverse, mul, mulVec, transpose, type Matrix } from "./matrix";

export interface LsqResult {
  dx: number[];
  Qxx: Matrix; // cofactor matrix of the unknowns (N⁻¹)
  v: number[]; // residuals (computed − observed convention: A·dx − l)
  vtPv: number;
  dof: number;
  s0sq: number; // a-posteriori variance factor (vᵀPv / dof); NaN when dof = 0
  s0: number;
  sigmaX: number[]; // standard deviations of unknowns = s0·√Qii
  redundancy: number[]; // redundancy numbers r_i
  stdResiduals: number[]; // |v_i| / (σ_i √r_i) with a-priori σ_i = 1/√w_i, σ0 = 1
}

export function solveLsq(A: Matrix, l: number[], w: number[]): LsqResult {
  const m = A.length;
  const n = A[0].length;
  if (m < n) throw new Error(`under-determined: ${m} observations for ${n} unknowns`);
  const At = transpose(A);
  const AtP = At.map((row) => row.map((x, j) => x * w[j]));
  const N = mul(AtP, A);
  let Qxx: Matrix;
  try {
    Qxx = inverse(N);
  } catch {
    throw new Error("the network is not solvable: it has a datum defect (not enough fixed points) or a singular geometry");
  }
  const dx = mulVec(Qxx, mulVec(AtP, l));
  const Adx = mulVec(A, dx);
  const v = Adx.map((x, i) => x - l[i]);
  const vtPv = v.reduce((s, x, i) => s + x * x * w[i], 0);
  const dof = m - n;
  const s0sq = dof > 0 ? vtPv / dof : NaN;
  // diag of A Qxx Aᵀ
  const AQ = mul(A, Qxx);
  const redundancy = A.map((row, i) => {
    let h = 0;
    for (let j = 0; j < n; j++) h += AQ[i][j] * row[j];
    return 1 - w[i] * h;
  });
  const stdResiduals = v.map((x, i) => {
    const sig = 1 / Math.sqrt(w[i]);
    const r = redundancy[i];
    return r > 1e-9 ? Math.abs(x) / (sig * Math.sqrt(r)) : NaN;
  });
  return {
    dx, Qxx, v, vtPv, dof, s0sq, s0: Math.sqrt(s0sq),
    sigmaX: Qxx.map((row, i) => Math.sqrt(Math.max(row[i], 0) * (dof > 0 ? s0sq : 1))),
    redundancy, stdResiduals,
  };
}

// Two-sided chi-square limits at 95 % (2.5 % in each tail). Exact table for ν ≤ 10 (standard tables),
// Wilson–Hilferty approximation beyond (error < 0.5 % for ν > 10).
const CHI_LO = [0.000982, 0.0506, 0.216, 0.484, 0.831, 1.237, 1.69, 2.18, 2.7, 3.247];
const CHI_HI = [5.024, 7.378, 9.348, 11.143, 12.833, 14.449, 16.013, 17.535, 19.023, 20.483];

export function chiSquareLimits95(dof: number): { lo: number; hi: number } {
  if (dof < 1) return { lo: NaN, hi: NaN };
  if (dof <= 10) return { lo: CHI_LO[dof - 1], hi: CHI_HI[dof - 1] };
  const wh = (z: number) => dof * Math.pow(1 - 2 / (9 * dof) + z * Math.sqrt(2 / (9 * dof)), 3);
  return { lo: wh(-1.959964), hi: wh(1.959964) };
}

/** Global chi-square test of the variance factor against an a-priori σ0² = 1. */
export function globalTest(res: LsqResult) {
  if (res.dof < 1) return { applicable: false, pass: true, lo: NaN, hi: NaN, statistic: NaN };
  const { lo, hi } = chiSquareLimits95(res.dof);
  return { applicable: true, pass: res.vtPv >= lo && res.vtPv <= hi, lo, hi, statistic: res.vtPv };
}

/** Error ellipse from a 2×2 covariance block. k is the scale (use 2.4477 for 95 % with known σ0). */
export function errorEllipse(vEE: number, vNN: number, vEN: number, k = 1) {
  const t = Math.sqrt(((vEE - vNN) / 2) ** 2 + vEN ** 2);
  const mean = (vEE + vNN) / 2;
  const l1 = mean + t;
  const l2 = Math.max(mean - t, 0);
  const azimuth = ((0.5 * Math.atan2(2 * vEN, vNN - vEE) * 180) / Math.PI + 180) % 180;
  return { a: k * Math.sqrt(l1), b: k * Math.sqrt(l2), azimuth };
}

export const K95_2D = 2.447746830680816; // √(χ²₂, 0.95) = √5.991464547
