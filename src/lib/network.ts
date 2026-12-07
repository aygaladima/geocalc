// Network adjustments built on the shared least-squares engine.
import { UserError, DEG, RAD, norm360 } from "./angles";
import { errorEllipse, globalTest, solveLsq, K95_2D } from "./lsq";

// ---------- levelling network ----------
export interface HeightDiffObs { from: string; to: string; dh: number; dist: number }

/** sigmaPerRootKm: a-priori standard deviation of a 1 km height difference, in metres (default 10 mm). */
export function adjustLevelNetwork(obs: HeightDiffObs[], fixed: Record<string, number>, sigmaPerRootKm = 0.01) {
  if (!(sigmaPerRootKm > 0)) throw new UserError("the a-priori standard deviation per √km must be greater than zero");
  if (Object.keys(fixed).length < 1) throw new UserError("fix at least one benchmark height, otherwise the network has no datum");
  const names: string[] = [];
  const add = (s: string) => {
    if (!(s in fixed) && !names.includes(s)) names.push(s);
  };
  obs.forEach((o) => {
    add(o.from);
    add(o.to);
  });
  if (names.length === 0) throw new UserError("every point is fixed, so there is nothing to adjust");
  if (obs.length < names.length) throw new UserError(`${obs.length} observations are not enough for ${names.length} unknown heights`);
  const A: number[][] = [];
  const l: number[] = [];
  const w: number[] = [];
  obs.forEach((o, i) => {
    if (!(o.dist > 0)) throw new UserError(`observation ${i + 1} (${o.from}→${o.to}): the distance must be greater than zero (it sets the weight)`);
    const row = new Array(names.length).fill(0);
    let c = 0;
    if (o.to in fixed) c += fixed[o.to];
    else row[names.indexOf(o.to)] = 1;
    if (o.from in fixed) c -= fixed[o.from];
    else row[names.indexOf(o.from)] = -1;
    A.push(row);
    l.push(o.dh - c);
    w.push(1 / (sigmaPerRootKm * sigmaPerRootKm * (o.dist / 1000))); // weight = 1 / σ², σ² = σ_km² · length(km)
  });
  const r = solveLsq(A, l, w);
  return {
    names,
    heights: names.map((_, j) => r.dx[j]),
    sigma: r.sigmaX,
    residuals: r.v,
    stdRes: r.stdResiduals,
    redundancy: r.redundancy,
    dof: r.dof,
    s0: r.s0,
    vtPv: r.vtPv,
    test: globalTest(r),
  };
}

// ---------- 2D coordinate network (distances and azimuths) ----------
export interface Obs2D { from: string; to: string; type: "D" | "B"; value: number; sigma: number }

export function adjustNetwork2D(
  fixed: Record<string, { e: number; n: number }>,
  approx: Record<string, { e: number; n: number }>,
  obs: Obs2D[]
) {
  if (Object.keys(fixed).length < 1) throw new UserError("fix at least one point");
  const names = Object.keys(approx).filter((k) => !(k in fixed));
  if (names.length === 0) throw new UserError("there are no unknown points to compute");
  const pos: Record<string, { e: number; n: number }> = {};
  Object.entries(fixed).forEach(([k, v]) => (pos[k] = { ...v }));
  names.forEach((k) => (pos[k] = { ...approx[k] }));
  obs.forEach((o, i) => {
    if (!pos[o.from] || !pos[o.to]) throw new UserError(`observation ${i + 1} refers to a point without coordinates (${!pos[o.from] ? o.from : o.to})`);
    if (!(o.sigma > 0)) throw new UserError(`observation ${i + 1}: the standard deviation must be greater than zero`);
  });
  const nu = names.length * 2;
  if (obs.length < nu) throw new UserError(`${obs.length} observations are not enough for ${nu} unknown coordinates`);
  const idx = (k: string) => names.indexOf(k);
  let last: ReturnType<typeof solveLsq> | undefined;
  let iterations = 0;
  for (; iterations < 15; iterations++) {
    const A: number[][] = [];
    const l: number[] = [];
    const w: number[] = [];
    obs.forEach((o) => {
      const p = pos[o.from], q = pos[o.to];
      const dE = q.e - p.e, dN = q.n - p.n;
      const d = Math.hypot(dE, dN);
      if (d === 0) throw new UserError(`points ${o.from} and ${o.to} coincide in the approximate coordinates; give better starting values`);
      const row = new Array(nu).fill(0);
      let comp: number, obsv: number, sig: number;
      if (o.type === "D") {
        comp = d; obsv = o.value; sig = o.sigma;
        if (idx(o.to) >= 0) { row[2 * idx(o.to)] = dE / d; row[2 * idx(o.to) + 1] = dN / d; }
        if (idx(o.from) >= 0) { row[2 * idx(o.from)] = -dE / d; row[2 * idx(o.from) + 1] = -dN / d; }
        l.push(obsv - comp);
      } else {
        comp = Math.atan2(dE, dN);
        obsv = o.value * DEG;
        sig = (o.sigma / 3600) * DEG;
        const cE = dN / (d * d), cN = -dE / (d * d); // d(az)/dE_to, d(az)/dN_to
        if (idx(o.to) >= 0) { row[2 * idx(o.to)] = cE; row[2 * idx(o.to) + 1] = cN; }
        if (idx(o.from) >= 0) { row[2 * idx(o.from)] = -cE; row[2 * idx(o.from) + 1] = -cN; }
        let diff = obsv - comp;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        l.push(diff);
      }
      A.push(row);
      w.push(1 / (sig * sig));
    });
    last = solveLsq(A, l, w);
    let maxStep = 0;
    names.forEach((k, j) => {
      pos[k].e += last!.dx[2 * j];
      pos[k].n += last!.dx[2 * j + 1];
      maxStep = Math.max(maxStep, Math.abs(last!.dx[2 * j]), Math.abs(last!.dx[2 * j + 1]));
    });
    if (maxStep < 1e-9) {
      iterations++;
      break;
    }
  }
  const r = last!;
  const scale = r.dof > 0 ? r.s0sq : 1;
  const points = names.map((k, j) => {
    const vEE = r.Qxx[2 * j][2 * j] * scale, vNN = r.Qxx[2 * j + 1][2 * j + 1] * scale, vEN = r.Qxx[2 * j][2 * j + 1] * scale;
    return {
      name: k, e: pos[k].e, n: pos[k].n,
      sE: Math.sqrt(vEE), sN: Math.sqrt(vNN),
      ellipse: errorEllipse(vEE, vNN, vEN, K95_2D),
      ellipse1s: errorEllipse(vEE, vNN, vEN, 1),
    };
  });
  const res = obs.map((o, i) => ({
    ...o,
    residual: o.type === "D" ? r.v[i] : r.v[i] * RAD * 3600,
    stdRes: r.stdResiduals[i],
    redundancy: r.redundancy[i],
  }));
  return { points, residuals: res, dof: r.dof, s0: r.s0, vtPv: r.vtPv, test: globalTest(r), iterations, positions: pos };
}

export { norm360 };
