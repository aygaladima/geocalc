import { UserError } from "../lib/angles";
import { adjustLevels, reduceLevels, type LevelRow } from "../lib/levelling";
import { buildLevelSketch } from "../lib/levelsketch";
import { curvatureRefraction, horizonDistance } from "../lib/misc";
import { num, numOpt, splitRows } from "../lib/parse";
import { kv, note, optNum, reqNum, str } from "./helpers";
import type { Block, Calculator } from "./types";

export const levelBook: Calculator = {
  id: "level-book",
  group: "Levelling & heights",
  title: "Levelling: rise & fall / height of collimation",
  hint: "Reduced levels with arithmetic checks, closing error against ±c√K, and adjusted levels.",
  keywords: "levelling rise fall collimation height of instrument reduced level booking misclosure adjust benchmark",
  fields: [
    { key: "method", label: "Method", type: "select", options: [{ value: "riseFall", label: "Rise and fall" }, { value: "collimation", label: "Height of collimation (instrument)" }], half: true },
    { key: "startRL", label: "Reduced level of the first point", type: "text", half: true },
    { key: "closeRL", label: "Known level of the last point (blank for an open line)", type: "text", half: true },
    { key: "c", label: "Tolerance c in ±c√K mm (K in km)", type: "text", half: true },
    { key: "adjust", label: "Distribute the closing error", type: "select", options: [{ value: "distance", label: "In proportion to distance" }, { value: "setups", label: "In proportion to number of set-ups" }], half: true },
    { key: "rows", label: "Rows: point, BS, IS, FS, distance from previous point (leave blank or use - when absent)", type: "textarea", rows: 8, importColumns: ["Point", "BS", "IS", "FS", "Distance"] },
  ],
  example: {
    method: "riseFall", startRL: "100.000", closeRL: "100.000", c: "12", adjust: "distance",
    rows: "BM1, 1.524, , , 0\nA, , 1.800, , 40\nTP1, 1.350, , 0.915, 35\nB, , 0.980, , 30\nTP2, 1.620, , 2.105, 45\nC, , 1.455, , 50\nBM1, , , 1.469, 60",
  },
  compute(v, ctx) {
    const f = ctx.f;
    const rows: LevelRow[] = splitRows(str(v, "rows")).map((r) => {
      const c = r.cells;
      const lbl = `Line ${r.line}`;
      const g = (i: number, what: string) => {
        const t = (c[i] ?? "").trim();
        if (t === "" || t === "-") return undefined;
        return num(t, what, lbl);
      };
      if (c.length < 2) throw new UserError(`${lbl}: give the point name and the readings separated by commas`);
      return { name: c[0], bs: g(1, "BS"), is: g(2, "IS"), fs: g(3, "FS"), dist: numOpt(c[4]) };
    });
    const startRL = reqNum(v, "startRL", "First level");
    const closeRL = optNum(v, "closeRL");
    const method = v.method === "collimation" ? "collimation" : "riseFall";
    let res = reduceLevels(rows, method, startRL, closeRL, reqNum(v, "c", "Tolerance c"));
    const blocks: Block[] = [];
    const rf = method === "riseFall";
    const hasAdj = res.misclosure !== undefined;
    if (hasAdj) res = adjustLevels(res, v.adjust === "setups" ? "setups" : "distance");
    const cols = ["Point", "BS", "IS", "FS", ...(rf ? ["Rise", "Fall"] : ["HI"]), "Reduced level", ...(res.totalDist > 0 ? ["Dist."] : []), ...(hasAdj ? ["Correction", "Adjusted RL"] : [])];
    const d = (n?: number) => (n === undefined ? "" : f(n, 3));
    const table = res.rows.map((r) => [
      r.name, d(r.bs), d(r.is), d(r.fs), ...(rf ? [d(r.rise), d(r.fall)] : [d(r.hi)]), f(r.rl, 3),
      ...(res.totalDist > 0 ? [r.dist ? f(r.dist, 1) : ""] : []), ...(hasAdj ? [f(r.correction!, 4), f(r.adjRL!, 3)] : []),
    ]);
    const tot = ["Σ", f(res.sumBS, 3), "", f(res.sumFS, 3), ...(rf ? [f(res.sumRise, 3), f(res.sumFall, 3)] : [""]), "", ...(res.totalDist > 0 ? [f(res.totalDist, 1)] : []), ...(hasAdj ? ["", ""] : [])];
    blocks.push({ kind: "table", title: "Level book", columns: cols, rows: table, totals: tot, csvName: "levelling" });
    const checks = [
      { label: "ΣBS − ΣFS = last RL − first RL", pass: res.checkBsFs, detail: `${f(res.sumBS - res.sumFS, 3)} vs ${f(res.lastRL - res.firstRL, 3)}` },
    ];
    if (rf) checks.push({ label: "ΣRise − ΣFall = last RL − first RL", pass: res.checkRiseFall, detail: `${f(res.sumRise - res.sumFall, 3)} vs ${f(res.lastRL - res.firstRL, 3)}` });
    blocks.push({ kind: "checks", items: checks });
    const sketch = buildLevelSketch(rows, res);
    blocks.push({ kind: "levelsketch", title: "Sketch: the ground, the instrument and the staff", data: sketch });
    const working = [
      ...sketch.setups.map((s) => {
        const bs = sketch.staffs.find((x) => x.setup === s.n && x.kind === "BS")!.reading;
        return `Set-up ${s.n}: HPC = RL of ${sketch.points[s.from].name} + BS = ${f(sketch.points[s.from].rl, 3)} + ${f(bs, 3)} = ${f(s.hpc, 3)} m (the sketch's line of sight).`;
      }),
      rf ? "Rise/fall = previous reading − this reading (positive = rise);  RL = previous RL + rise − fall" : "HI = RL + BS;  RL = HI − IS (or FS); a new HI is set at each change point",
      `Arithmetic check: ΣBS − ΣFS = ${f(res.sumBS, 3)} − ${f(res.sumFS, 3)} = ${f(res.sumBS - res.sumFS, 3)}; last RL − first RL = ${f(res.lastRL, 3)} − ${f(res.firstRL, 3)} = ${f(res.lastRL - res.firstRL, 3)}`,
    ];
    if (hasAdj) {
      const mis = res.misclosure!;
      blocks.push(kv([
        ["Closing error (computed − known)", `${f(mis * 1000, 1)} mm`],
        ...(res.toleranceMm !== undefined ? [["Allowable ±c√K", `±${f(res.toleranceMm, 1)} mm (K = ${f(res.totalDist / 1000, 3)} km)`] as [string, string]] : []),
        ["Set-ups", String(res.setups)],
      ], "Closing error"));
      if (res.withinTolerance !== undefined)
        blocks.push({ kind: "checks", items: [{ label: "Closing error within ±c√K", pass: res.withinTolerance, detail: `${f(Math.abs(mis) * 1000, 1)} mm against ${f(res.toleranceMm!, 1)} mm` }] });
      else blocks.push(note("Add distances to check the closing error against ±c√K.", "info"));
      working.push(
        `Closing error = computed last RL − known RL = ${f(res.lastRL, 3)} − ${f(closeRL!, 3)} = ${f(mis, 4)} m`,
        v.adjust === "setups" ? "Correction at a point = −error × (set-ups completed / total set-ups)" : "Correction at a point = −error × (cumulative distance / total distance)",
      );
    }
    working.push("The sketch is not to scale: heights are exaggerated, and each instrument is drawn roughly between its backsight and foresight because a level book does not record where the instrument stood. This does not affect any level.");
    return { blocks, working };
  },
};

export const curvRef: Calculator = {
  id: "curvature-refraction",
  group: "Levelling & heights",
  title: "Curvature, refraction & horizon distance",
  hint: "Staff-reading correction over long sights and the distance to the visible horizon.",
  keywords: "curvature refraction horizon earth sight",
  fields: [
    { key: "d", label: "Sight length (m)", type: "text", half: true },
    { key: "k", label: "Refraction coefficient k (usually 0.13–0.14)", type: "text", half: true },
    { key: "h", label: "Observer height for horizon distance (m)", type: "text", half: true },
  ],
  example: { d: "200", k: "0.14", h: "1.7" },
  compute(v, ctx) {
    const d = reqNum(v, "d", "Sight length"), k = reqNum(v, "k", "k"), h = reqNum(v, "h", "Observer height");
    if (d < 0) throw new UserError("the sight length cannot be negative");
    const r = curvatureRefraction(d, k);
    return {
      blocks: [
        kv([
          ["Curvature d²/2R", `${ctx.f(r.curvature * 1000, 2)} mm`],
          ["Refraction (k × curvature)", `${ctx.f(r.refraction * 1000, 2)} mm`],
          ["Combined (1 − k) d²/2R", `${ctx.f(r.combined * 1000, 2)} mm`],
          ["Distance to horizon", `${ctx.f(horizonDistance(h, k) / 1000, 3)} km`],
        ]),
        note("Mean Earth radius 6 371 000 m is used. Over equal backsight and foresight lengths this error cancels.", "info"),
      ],
      working: [`curvature = d² / 2R = ${d}² / (2 × 6 371 000) = ${r.curvature.toFixed(6)} m`, `combined = (1 − ${k}) × curvature = ${r.combined.toFixed(6)} m`, `horizon = √(2Rh / (1 − k))`],
    };
  },
};
