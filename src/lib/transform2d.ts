// 2D conformal (4-parameter) and affine (6-parameter) transformations estimated from common points.
import { UserError } from "./angles";
import type { Pt } from "./cogo";
import { solveLsq } from "./lsq";

export interface Common { from: Pt; to: Pt; name: string }

export interface Transform2D {
  kind: "conformal" | "affine";
  /** E' = a·E + b·N + c ; N' = d·E + e·N + f */
  m: [number, number, number, number, number, number];
  apply: (p: Pt) => Pt;
  residuals: { name: string; vE: number; vN: number }[];
  rmse: number; // sqrt(Σv² / dof) over the 2n equations, NaN if dof = 0
  dof: number;
  // derived (conformal)
  scale?: number;
  rotationDeg?: number;
}

export function fitTransform(kind: "conformal" | "affine", pts: Common[]): Transform2D {
  const n = pts.length;
  const need = kind === "conformal" ? 2 : 3;
  if (n < need) throw new UserError(`a ${kind} transformation needs at least ${need} common points (you gave ${n})`);
  // A repeated common point adds no information but would be counted as
  // redundancy, so the fit would look better checked than it is.
  const seen = new Map<string, string>();
  for (const p of pts) {
    const key = `${p.from.e},${p.from.n}`;
    const previous = seen.get(key);
    if (previous !== undefined) {
      throw new UserError(
        `common points ${previous} and ${p.name} have the same source coordinates (${p.from.e}, ${p.from.n}). Remove the duplicate: it adds no information and would overstate the redundancy.`,
      );
    }
    seen.set(key, p.name);
  }
  const cf = { e: pts.reduce((s, p) => s + p.from.e, 0) / n, n: pts.reduce((s, p) => s + p.from.n, 0) / n };
  const ct = { e: pts.reduce((s, p) => s + p.to.e, 0) / n, n: pts.reduce((s, p) => s + p.to.n, 0) / n };
  const x = pts.map((p) => ({ e: p.from.e - cf.e, n: p.from.n - cf.n }));
  const y = pts.map((p) => ({ e: p.to.e - ct.e, n: p.to.n - ct.n }));
  const A: number[][] = [];
  const l: number[] = [];
  let m: Transform2D["m"];
  let scale: number | undefined, rot: number | undefined;
  try {
    if (kind === "conformal") {
      // unknowns a, b: E' = aE − bN ; N' = bE + aN
      x.forEach((p, i) => {
        A.push([p.e, -p.n]); l.push(y[i].e);
        A.push([p.n, p.e]); l.push(y[i].n);
      });
      const r = solveLsq(A, l, l.map(() => 1));
      const [a, b] = r.dx;
      m = [a, -b, ct.e - (a * cf.e - b * cf.n), b, a, ct.n - (b * cf.e + a * cf.n)];
      scale = Math.hypot(a, b);
      rot = (Math.atan2(b, a) * 180) / Math.PI;
    } else {
      x.forEach((p, i) => {
        A.push([p.e, p.n, 0, 0]); l.push(y[i].e);
        A.push([0, 0, p.e, p.n]); l.push(y[i].n);
      });
      const r = solveLsq(A, l, l.map(() => 1));
      const [a, b, d, e] = r.dx;
      m = [a, b, ct.e - (a * cf.e + b * cf.n), d, e, ct.n - (d * cf.e + e * cf.n)];
    }
  } catch (err) {
    throw new UserError("the common points are collinear or duplicated, so the transformation cannot be solved");
  }
  const apply = (p: Pt): Pt => ({ e: m[0] * p.e + m[1] * p.n + m[2], n: m[3] * p.e + m[4] * p.n + m[5] });
  const residuals = pts.map((p) => {
    const q = apply(p.from);
    return { name: p.name, vE: p.to.e - q.e, vN: p.to.n - q.n };
  });
  const dof = 2 * n - (kind === "conformal" ? 4 : 6);
  const ss = residuals.reduce((s, r) => s + r.vE * r.vE + r.vN * r.vN, 0);
  return { kind, m, apply, residuals, rmse: dof > 0 ? Math.sqrt(ss / dof) : NaN, dof, scale, rotationDeg: rot };
}
