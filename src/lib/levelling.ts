import { UserError } from "./angles";

export interface LevelRow {
  name: string;
  bs?: number;
  is?: number;
  fs?: number;
  /** Distance from the previous row (same length unit as the user's data, metres by default). */
  dist?: number;
}

export type LevelMethod = "riseFall" | "collimation";

export interface LevelOut {
  name: string;
  bs?: number;
  is?: number;
  fs?: number;
  dist: number;
  rise?: number;
  fall?: number;
  hi?: number;
  rl: number;
  setup: number;
  adjRL?: number;
  correction?: number;
}

export interface LevelResult {
  rows: LevelOut[];
  sumBS: number;
  sumFS: number;
  sumRise: number;
  sumFall: number;
  firstRL: number;
  lastRL: number;
  checkRiseFall: boolean;
  checkBsFs: boolean;
  checkDiff: number; // (ΣBS − ΣFS) − (last − first)
  setups: number;
  totalDist: number;
  misclosure?: number; // computed last RL − known RL
  toleranceMm?: number;
  withinTolerance?: boolean;
}

const EPS = 1e-9;

export function reduceLevels(
  rows: LevelRow[],
  method: LevelMethod,
  startRL: number,
  closeRL: number | undefined,
  c: number,
  distanceUnitsPerKm = 1000
): LevelResult {
  const n = rows.length;
  if (n < 2) throw new UserError("a level book needs at least 2 rows (a start and an end)");
  rows.forEach((r, i) => {
    const k = i + 1;
    const has = (x?: number) => x !== undefined;
    if (i === 0) {
      if (!has(r.bs) || has(r.fs) || has(r.is)) throw new UserError(`row ${k} (${r.name}): the first row must have a backsight (BS) only`);
    } else if (i === n - 1) {
      if (!has(r.fs) || has(r.is)) throw new UserError(`row ${k} (${r.name}): the last row must have a foresight (FS) and no intermediate sight`);
      if (has(r.bs)) throw new UserError(`row ${k} (${r.name}): the last row must not have a backsight`);
    } else {
      const isIS = has(r.is) && !has(r.bs) && !has(r.fs);
      const isCP = has(r.fs) && has(r.bs) && !has(r.is);
      if (!isIS && !isCP) throw new UserError(`row ${k} (${r.name}): a middle row needs either one intermediate sight (IS) or a foresight and backsight together (change point)`);
    }
  });

  const out: LevelOut[] = [];
  let setup = 1;
  let prevReading = rows[0].bs!;
  let prevRL = startRL;
  let hi = startRL + rows[0].bs!;
  out.push({ name: rows[0].name, bs: rows[0].bs, dist: 0, hi: method === "collimation" ? hi : undefined, rl: startRL, setup: 1 });
  let sumRise = 0, sumFall = 0;
  for (let i = 1; i < n; i++) {
    const r = rows[i];
    const reading = (r.is ?? r.fs)!;
    let rl: number, rise: number | undefined, fall: number | undefined;
    if (method === "riseFall") {
      const d = prevReading - reading;
      if (d >= 0) {
        rise = d;
        sumRise += d;
      } else {
        fall = -d;
        sumFall += -d;
      }
      rl = prevRL + d;
    } else {
      rl = hi - reading;
    }
    const isCP = r.fs !== undefined && r.bs !== undefined;
    if (isCP) {
      prevReading = r.bs!;
      hi = rl + r.bs!;
    } else prevReading = reading;
    prevRL = rl;
    out.push({
      name: r.name, bs: r.bs, is: r.is, fs: r.fs, dist: r.dist ?? 0, rise, fall,
      hi: method === "collimation" && isCP ? hi : undefined,
      rl, setup,
    });
    if (isCP) setup++;
  }
  // setup index assigned: readings of row i belong to the setup in use when they were taken
  const sumBS = rows.reduce((s, r) => s + (r.bs ?? 0), 0);
  const sumFS = rows.reduce((s, r) => s + (r.fs ?? 0), 0);
  const firstRL = out[0].rl;
  const lastRL = out[n - 1].rl;
  const checkDiff = sumBS - sumFS - (lastRL - firstRL);
  const checkRiseFall = method === "riseFall" ? Math.abs(sumRise - sumFall - (lastRL - firstRL)) < EPS * 1e3 : true;
  const checkBsFs = Math.abs(checkDiff) < EPS * 1e3;
  const totalDist = out.reduce((s, r) => s + r.dist, 0);
  const setups = rows.filter((r) => r.bs !== undefined).length;

  const res: LevelResult = { rows: out, sumBS, sumFS, sumRise, sumFall, firstRL, lastRL, checkRiseFall, checkBsFs, checkDiff, setups, totalDist };
  if (closeRL !== undefined) {
    res.misclosure = lastRL - closeRL;
    if (totalDist > 0) {
      const K = totalDist / distanceUnitsPerKm;
      res.toleranceMm = c * Math.sqrt(K);
      res.withinTolerance = Math.abs(res.misclosure) * 1000 <= res.toleranceMm;
    }
  }
  return res;
}

/** Distribute the closing error. by "distance" (cumulative) or "setups" (per instrument set-up). */
export function adjustLevels(res: LevelResult, by: "distance" | "setups"): LevelResult {
  if (res.misclosure === undefined) return res;
  const mis = res.misclosure;
  let cum = 0;
  let seenBS = 0;
  const rows = res.rows.map((r, i) => {
    let frac: number;
    if (by === "distance") {
      cum += r.dist;
      frac = res.totalDist > 0 ? cum / res.totalDist : i / (res.rows.length - 1);
    } else {
      // number of set-ups completed before this reading was taken (the row's own BS starts the next one)
      frac = i === 0 ? 0 : seenBS / res.setups;
    }
    if (r.bs !== undefined) seenBS++;
    const correction = -mis * frac;
    return { ...r, correction, adjRL: r.rl + correction };
  });
  return { ...res, rows };
}
