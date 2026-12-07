// Geometry for the side-view levelling sketch, built from a reduced level book.
import type { LevelSketchData } from "../calculators/types";
import type { LevelResult, LevelRow } from "./levelling";

/** Chainage for the instrument of one set-up: halfway between its first and last point, nudged clear of any point in between. */
export function instrumentChainage(chs: number[]): number {
  const first = chs[0];
  const last = chs[chs.length - 1];
  const mid = (first + last) / 2;
  const span = last - first;
  if (!chs.some((c) => Math.abs(c - mid) < 0.18 * span)) return mid;
  let best = mid;
  let width = -1;
  for (let i = 0; i + 1 < chs.length; i++) {
    const w = chs[i + 1] - chs[i];
    if (w > width) {
      width = w;
      best = (chs[i] + chs[i + 1]) / 2;
    }
  }
  return best;
}

/** Uses the observed (unadjusted) levels, because the sketch shows what was read in the field. */
export function buildLevelSketch(rows: LevelRow[], res: LevelResult): LevelSketchData {
  const totalDist = rows.reduce((s, r, i) => s + (i === 0 ? 0 : r.dist ?? 0), 0);
  const evenSpacing = totalDist <= 0;
  const ch: number[] = [];
  rows.forEach((r, i) => {
    if (i === 0) ch.push(0);
    else ch.push(evenSpacing ? i * 10 : ch[i - 1] + (r.dist ?? 0));
  });
  const points = rows.map((r, i) => ({ name: r.name, ch: ch[i], rl: res.rows[i].rl }));
  const setups: LevelSketchData["setups"] = [];
  const staffs: LevelSketchData["staffs"] = [];
  let n = 0;
  for (let i0 = 0; i0 < rows.length; i0++) {
    if (rows[i0].bs === undefined) continue;
    let i1 = -1;
    for (let j = i0 + 1; j < rows.length; j++) {
      if (rows[j].fs !== undefined) {
        i1 = j;
        break;
      }
    }
    if (i1 < 0) continue;
    n++;
    setups.push({ n, hpc: points[i0].rl + rows[i0].bs!, instCh: instrumentChainage(ch.slice(i0, i1 + 1)), from: i0, to: i1 });
    staffs.push({ setup: n, kind: "BS", point: i0, reading: rows[i0].bs! });
    for (let j = i0 + 1; j < i1; j++) if (rows[j].is !== undefined) staffs.push({ setup: n, kind: "IS", point: j, reading: rows[j].is! });
    staffs.push({ setup: n, kind: "FS", point: i1, reading: rows[i1].fs! });
  }
  return { unit: "m", evenSpacing, points, setups, staffs };
}
