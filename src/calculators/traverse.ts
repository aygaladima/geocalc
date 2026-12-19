import { UserError } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import { computeTraverse, type AdjustedSet, type TraverseLegInput } from "../lib/traverse";
import { kv, note, parseAng, parseEN, ratio, reqNum, str } from "./helpers";
import type { Block, Calculator, Ctx } from "./types";

function adjTable(r: ReturnType<typeof computeTraverse>, set: AdjustedSet, name: string, ctx: Ctx, start: { e: number; n: number }): Block {
  const f = ctx.f;
  const rows = r.legs.map((l, i) => [
    `${l.from} → ${l.to}`, ctx.ang(l.bearing), f(l.dist), f(l.dN, 4), f(l.dE, 4), f(set.corrN[i], 4), f(set.corrE[i], 4),
    f(set.adjDN[i], 4), f(set.adjDE[i], 4), f(set.coords[i].n), f(set.coords[i].e),
  ]);
  void start;
  const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
  return {
    kind: "table",
    title: `${name} adjusted traverse`,
    columns: ["Line", "Bearing", "Distance", "ΔN", "ΔE", "Corr N", "Corr E", "Adj ΔN", "Adj ΔE", "Northing (to)", "Easting (to)"],
    rows,
    totals: ["Σ", "", f(r.sumDist), f(r.sumDN, 4), f(r.sumDE, 4), f(sum(set.corrN), 4), f(sum(set.corrE), 4), f(sum(set.adjDN), 4), f(sum(set.adjDE), 4), "", ""],
    csvName: `traverse-${name.toLowerCase()}`,
  };
}

export const traverse: Calculator = {
  id: "traverse",
  group: "Traverse",
  title: "Traverse computation & adjustment",
  hint: "Angular and linear misclosure, Bowditch and Transit adjustment, adjusted coordinates.",
  keywords: "traverse bowditch transit adjustment misclosure closed loop link angular linear precision coordinates",
  fields: [
    { key: "mode", label: "Observations are", type: "select", group: "Traverse", options: [{ value: "angles", label: "Interior angles (closed loop)" }, { value: "bearings", label: "Whole-circle bearings (loop or link)" }] },
    { key: "start", label: "Start station: Easting, Northing", type: "text", half: true },
    { key: "end", label: "Closing point for a link traverse: Easting, Northing (blank for a closed loop)", type: "text", half: true },
    { key: "firstBearing", label: "Bearing of the first line", type: "text", half: true, showIf: (v) => v.mode === "angles" },
    { key: "direction", label: "Direction of travel", type: "select", options: [{ value: "cw", label: "Clockwise" }, { value: "ccw", label: "Anticlockwise" }], half: true, showIf: (v) => v.mode === "angles" },
    { key: "c", label: "Angular tolerance c in ±c√n (seconds)", type: "text", half: true, group: "Tolerance and method" },
    { key: "method", label: "Show adjustment", type: "select", options: [{ value: "both", label: "Bowditch and Transit" }, { value: "bowditch", label: "Bowditch only" }, { value: "transit", label: "Transit only" }], half: true },
    {
      key: "rows",
      group: "Observations",
      label: "Rows: station, angle or bearing, distance to next station",
      type: "textarea",
      rows: 7,
      importColumns: ["Station", "Angle / bearing", "Distance"],
      columns: [
        { name: "Station", kind: "text" },
        { name: "Angle / bearing", unit: "°", kind: "angle" },
        { name: "Distance", unit: "m", kind: "number" },
      ],
    },
  ],
  example: {
    mode: "angles", start: "1000.000, 1000.000", end: "", firstBearing: "45 00 00", direction: "cw", c: "30", method: "both",
    rows: "A, 90 00 20, 120.000\nB, 89 59 40, 80.020\nC, 90 00 30, 120.050\nD, 90 00 00, 79.985",
  },
  compute(v, ctx) {
    const f = ctx.f;
    const start = parseEN(str(v, "start"), "Start station");
    const endTxt = str(v, "end");
    const end = endTxt ? parseEN(endTxt, "Closing point") : undefined;
    const rows = splitRows(str(v, "rows"));
    if (rows.length < 3) throw new UserError("enter at least 3 rows: station, angle or bearing, distance");
    const mode = v.mode === "angles" ? "angles" : "bearings";
    const legs: TraverseLegInput[] = rows.map((r) => {
      if (r.cells.length < 3) throw new UserError(`Line ${r.line}: each row needs station, ${mode === "angles" ? "angle" : "bearing"} and distance separated by commas`);
      return { name: r.cells[0], value: parseAng(r.cells[1], `Line ${r.line}`), dist: num(r.cells[2], "distance", `Line ${r.line}`) };
    });
    const r = computeTraverse({
      mode, start, end, c: reqNum(v, "c", "Angular tolerance c"), legs,
      firstBearing: mode === "angles" ? parseAng(str(v, "firstBearing"), "First bearing") : undefined,
      clockwise: v.direction !== "ccw",
    });
    const blocks: Block[] = [];
    const checks: { label: string; pass: boolean; detail?: string }[] = [];
    const working: string[] = [];
    if (r.angular) {
      const a = r.angular;
      const sec = (d: number) => `${(d * 3600).toFixed(1)}″`;
      blocks.push(kv([
        ["Σ observed angles", ctx.ang(a.sumObserved)],
        [`Expected (n − 2)·180°, n = ${r.n}`, ctx.ang(a.sumExpected)],
        ["Angular misclosure", sec(a.misclosure)],
        [`Tolerance ±${v.c}″·√${r.n}`, `±${sec(a.tolerance)}`],
        ["Correction to each angle", sec(a.correctionEach)],
      ], "Angular check"));
      checks.push({ label: "Angular misclosure within ±c√n", pass: a.ok, detail: `${sec(Math.abs(a.misclosure))} against ${sec(a.tolerance)}` });
      working.push(`Angular misclosure = Σobserved − (n−2)·180° = ${ctx.ang(a.sumObserved)} − ${ctx.ang(a.sumExpected)} = ${sec(a.misclosure)}`, `Tolerance = ±c√n = ±${v.c}″ × √${r.n} = ±${sec(a.tolerance)}`, `Correction per angle = −misclosure / n = ${sec(a.correctionEach)}`, `Forward bearing = back bearing of previous line ${v.direction === "ccw" ? "+" : "−"} corrected interior angle (travelling ${v.direction === "ccw" ? "anticlockwise" : "clockwise"})`);
      blocks.push({
        kind: "table", title: "Angles and bearings", columns: ["Station", "Observed angle", "Corrected angle", "Line", "Bearing"],
        rows: r.legs.map((l) => [l.from, ctx.ang(l.observed), ctx.ang(l.correctedAngle!), `${l.from} → ${l.to}`, ctx.ang(l.bearing)]), csvName: "traverse-angles",
      });
    }
    blocks.push(kv([
      ["Σ distances (perimeter)", f(r.sumDist)],
      ["ΣΔN − required", f(r.misN, 4)],
      ["ΣΔE − required", f(r.misE, 4)],
      ["Linear misclosure (closing error)", f(r.closingError, 4)],
      ["Relative precision", ratio(r.precision)],
    ], "Linear check"));
    checks.push({ label: "Relative precision at least 1 : 5 000 (adjustable, a common rule of thumb; check your own specification)", pass: r.precision >= 5000, detail: ratio(r.precision) });
    working.push(
      "ΔN = D cos(bearing),  ΔE = D sin(bearing)",
      `Misclosure in N = ΣΔN − required = ${f(r.sumDN, 4)} − ${f(end ? end.n - start.n : 0, 4)} = ${f(r.misN, 4)}; in E = ${f(r.misE, 4)}`,
      `Closing error = √(${f(r.misN, 4)}² + ${f(r.misE, 4)}²) = ${f(r.closingError, 4)};  precision = ΣD / error = ${ratio(r.precision)}`,
      "Bowditch: correction to ΔN (or ΔE) of a line = −(misclosure) × (line length / ΣD)",
      "Transit: correction to ΔN = −(misclosure in N) × |ΔN| / Σ|ΔN|; likewise for ΔE",
    );
    blocks.push({ kind: "checks", items: checks });
    if (v.method !== "transit") blocks.push(adjTable(r, r.bowditch, "Bowditch", ctx, start));
    if (v.method !== "bowditch") blocks.push(adjTable(r, r.transit, "Transit", ctx, start));
    const set = v.method === "transit" ? r.transit : r.bowditch;
    const raw: [number, number][] = [[start.e, start.n]];
    let e = start.e, n = start.n;
    r.legs.forEach((l) => { e += l.dE; n += l.dN; raw.push([e, n]); });
    blocks.push({
      kind: "plot", title: "Traverse (dashed = unadjusted, solid = adjusted)",
      data: {
        polys: [{ pts: raw, dashed: true }, { pts: [[start.e, start.n], ...set.coords.map((c) => [c.e, c.n] as [number, number])] }],
        points: [{ ...start, label: r.legs[0].from, fixed: true }, ...set.coords.map((c, i) => ({ e: c.e, n: c.n, label: r.legs[i].to === r.legs[0].from ? undefined : r.legs[i].to }))],
      },
    });
    if (!end) blocks.push(note("Crandall and least-squares traverse adjustments are not included yet; use the least-squares network tools for a rigorous solution.", "info"));
    return { blocks, working };
  },
};
