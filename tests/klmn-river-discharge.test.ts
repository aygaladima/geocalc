import { describe, expect, it } from "vitest";
import { formatAngle, UserError } from "../src/lib/angles";
import type { Ctx, Block, Values } from "../src/calculators/types";
import { RIVER_DISCHARGE_CALCULATORS } from "../src/calculators/river-discharge";
import { CALCULATORS } from "../src/calculators/index";
import {
  computeDischarge,
  countSamplingVerticals,
  meanSection,
  midSection,
  minimumVerticals,
  plotExaggeration,
  verticalMeanVelocity,
} from "../src/lib/river-discharge";
import type { Vertical } from "../src/lib/river-discharge";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const calc = RIVER_DISCHARGE_CALCULATORS[0];

/** Build verticals from [x, depth, v] triples. */
const V = (rows: [number, number, number][]): Vertical[] => rows.map(([x, depth, v], i) => ({ line: i + 1, x, depth, v }));

const run = (over: Values = {}) => calc.compute({ ...calc.example, ...over }, ctx);
const kvOf = (blocks: Block[], key: string): string => {
  for (const b of blocks) if (b.kind === "kv") for (const [k, val] of b.rows) if (k === key) return val;
  throw new Error("kv row not found: " + key);
};
const errOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError but nothing was thrown");
};

describe("river-discharge: registration", () => {
  it("is in the right group with a unique kebab-case id", () => {
    expect(calc.id).toBe("river-discharge");
    expect(calc.group).toBe("Hydrographic surveying");
    expect(/^[a-z]+(-[a-z]+)*$/.test(calc.id)).toBe(true);
    expect(CALCULATORS.some((c) => c.id === "river-discharge")).toBe(true);
    expect(calc.keywords).toMatch(/discharge/);
    expect(calc.keywords).toMatch(/river/);
    expect(calc.keywords).toMatch(/flow/);
  });
  it("example has every field key, and select values are valid", () => {
    for (const fld of calc.fields) {
      expect(fld.key in calc.example).toBe(true);
      if (fld.type === "select") expect(fld.options!.some((o) => o.value === calc.example[fld.key])).toBe(true);
    }
  });
});

describe("river-discharge: hand-solved examples", () => {
  // Hand calculation, one-point method (velocity at 0.6 depth = mean velocity).
  // x = 0, 2, 4, 6, 8 m; depth = 0, 0.5, 0.8, 0.6, 0 m; v = 0, 0.3, 0.5, 0.4, 0 m/s.
  // Mid-section widths: 1, 2, 2, 2, 1 m. q = v*d*w: 0, 0.3*0.5*2 = 0.30, 0.5*0.8*2 = 0.80,
  //   0.4*0.6*2 = 0.48, 0  ->  Q = 1.58 m3/s. Area = 0 + 1.0 + 1.6 + 1.2 + 0 = 3.8 m2. Mean v = 1.58/3.8.
  // Mean-section panels (width 2 m each): depth 0.25/0.65/0.70/0.30, velocity 0.15/0.40/0.45/0.20
  //   area 0.5/1.3/1.4/0.6 (sum 3.8), q = 0.075 + 0.52 + 0.63 + 0.12 = 1.345 m3/s.
  const one = V([
    [0, 0, 0],
    [2, 0.5, 0.3],
    [4, 0.8, 0.5],
    [6, 0.6, 0.4],
    [8, 0, 0],
  ]);
  it("one-point, mid-section", () => {
    const r = computeDischarge(one, "mid-section");
    expect(r.totalQ).toBeCloseTo(1.58, 12);
    expect(r.totalArea).toBeCloseTo(3.8, 12);
    expect(r.meanVelocity).toBeCloseTo(1.58 / 3.8, 12);
    expect(r.segments.map((s) => s.width)).toEqual([1, 2, 2, 2, 1]);
  });
  it("one-point, mean-section", () => {
    const r = computeDischarge(one, "mean-section");
    expect(r.totalQ).toBeCloseTo(1.345, 12);
    expect(r.totalArea).toBeCloseTo(3.8, 12);
    expect(r.segments[0].q).toBeCloseTo(0.075, 12);
    expect(r.segments[2].q).toBeCloseTo(0.63, 12);
  });

  // Hand calculation, two-point method. Rows: x, depth, v0.2, v0.8.
  // 0,0,0,0 | 5,2.0,0.9,0.5 | 10,3.0,1.1,0.7 | 15,0,0,0  -> mean v = 0, 0.7, 0.9, 0.
  // Mid-section widths 2.5, 5, 5, 2.5: q = 0.7*2*5 = 7 and 0.9*3*5 = 13.5 -> Q = 20.5; area 10 + 15 = 25.
  // Mean-section panels: (depth 1, area 5, v 0.35, q 1.75), (2.5, 12.5, 0.8, 10), (1.5, 7.5, 0.45, 3.375) -> Q = 15.125.
  const two = V([
    [0, 0, verticalMeanVelocity("two-point", 0, 0)],
    [5, 2, verticalMeanVelocity("two-point", 0.9, 0.5)],
    [10, 3, verticalMeanVelocity("two-point", 1.1, 0.7)],
    [15, 0, verticalMeanVelocity("two-point", 0, 0)],
  ]);
  it("two-point mean velocity is the average of v0.2 and v0.8", () => {
    expect(two[1].v).toBeCloseTo(0.7, 12);
    expect(two[2].v).toBeCloseTo(0.9, 12);
  });
  it("two-point, mid-section", () => {
    const r = computeDischarge(two, "mid-section");
    expect(r.totalQ).toBeCloseTo(20.5, 12);
    expect(r.totalArea).toBeCloseTo(25, 12);
    expect(r.meanVelocity).toBeCloseTo(0.82, 12);
  });
  it("two-point, mean-section", () => {
    const r = computeDischarge(two, "mean-section");
    expect(r.totalQ).toBeCloseTo(15.125, 12);
    expect(r.totalArea).toBeCloseTo(25, 12);
  });

  // Independent route for the worked River Benue example: rebuild each strip from its left and
  // right boundaries (mid-points between verticals) instead of the (x[i+1] - x[i-1]) / 2 formula.
  it("calculator example matches an independent strip-by-strip sum", () => {
    const rows = String(calc.example.rows)
      .split("\n")
      .map((l) => l.split(",").map(Number));
    const n = rows.length;
    let q = 0;
    let area = 0;
    rows.forEach((r, i) => {
      const left = i === 0 ? r[0] : (rows[i - 1][0] + r[0]) / 2;
      const right = i === n - 1 ? r[0] : (r[0] + rows[i + 1][0]) / 2;
      area += r[1] * (right - left);
      q += ((r[2] + r[3]) / 2) * r[1] * (right - left);
    });
    expect(q).toBeCloseTo(1988.49, 6);
    const res = run();
    expect(kvOf(res.blocks, "Total discharge Q")).toBe(`${q.toFixed(3)} m³/s`);
    expect(kvOf(res.blocks, "Total area")).toBe(`${area.toFixed(3)} m²`);
    expect(kvOf(res.blocks, "Mean velocity (Q / area)")).toBe(`${(q / area).toFixed(3)} m/s`);
  });
  it("calculator reproduces the hand-solved one-point mean-section case", () => {
    const res = run({ velMethod: "one-point", computation: "mean-section", rows: "0, 0, 0\n2, 0.5, 0.3\n4, 0.8, 0.5\n6, 0.6, 0.4\n8, 0, 0" });
    expect(kvOf(res.blocks, "Total discharge Q")).toBe("1.345 m³/s");
    expect(kvOf(res.blocks, "Total area")).toBe("3.800 m²");
  });
});

describe("river-discharge: consistency", () => {
  // Rectangular channel, uniform velocity: both methods must give width * depth * velocity.
  // Width 20 m, depth 2 m, v 0.5 m/s -> Q = 20 m3/s. Uneven spacing on purpose.
  it("rectangular channel with uniform velocity, both methods", () => {
    for (const xs of [[0, 5, 10, 15, 20], [0, 3, 8, 9, 20]]) {
      const verts = V(xs.map((x) => [x, 2, 0.5] as [number, number, number]));
      expect(computeDischarge(verts, "mid-section").totalQ).toBeCloseTo(20, 12);
      expect(computeDischarge(verts, "mean-section").totalQ).toBeCloseTo(20, 12);
      expect(computeDischarge(verts, "mid-section").totalArea).toBeCloseTo(40, 12);
    }
  });
  it("rectangular channel through the calculator", () => {
    const rows = "0, 2, 0.5\n3, 2, 0.5\n8, 2, 0.5\n9, 2, 0.5\n20, 2, 0.5";
    for (const computation of ["mid-section", "mean-section"]) {
      const res = run({ velMethod: "one-point", computation, rows });
      expect(kvOf(res.blocks, "Total discharge Q")).toBe("20.000 m³/s");
    }
  });
  it("triangular bank (linear depth): both methods give the exact area", () => {
    const verts = V([0, 5, 10, 15, 20].map((x) => [x, x / 5, 1] as [number, number, number]));
    expect(computeDischarge(verts, "mean-section").totalArea).toBeCloseTo(40, 12);
    expect(computeDischarge(verts, "mid-section").totalArea).toBeCloseTo(40, 12);
  });
  it("parts add up to the whole, shares add up to 100 %", () => {
    const verts = V([[0, 0, 0], [3, 1.2, 0.4], [7, 2.2, 0.9], [12, 1.8, 0.7], [15, 0.4, 0.2], [16, 0, 0]]);
    for (const m of ["mid-section", "mean-section"] as const) {
      const r = computeDischarge(verts, m);
      expect(r.segments.reduce((s, x) => s + x.q, 0)).toBeCloseTo(r.totalQ, 12);
      expect(r.segments.reduce((s, x) => s + x.pct, 0)).toBeCloseTo(100, 10);
      expect(r.segments.reduce((s, x) => s + x.width, 0)).toBeCloseTo(16, 12);
      expect(r.meanVelocity).toBeCloseTo(r.totalQ / r.totalArea, 12);
    }
  });
  it("scaling all velocities scales Q by the same factor", () => {
    const a = V([[0, 0, 0], [4, 1, 0.5], [9, 2, 0.8], [12, 0, 0]]);
    const b = a.map((p) => ({ ...p, v: p.v * 3 }));
    for (const m of ["mid-section", "mean-section"] as const) {
      expect(computeDischarge(b, m).totalQ).toBeCloseTo(3 * computeDischarge(a, m).totalQ, 12);
    }
  });
  it("helpers behave", () => {
    expect(minimumVerticals(0.3)).toBe(15);
    expect(minimumVerticals(3)).toBe(20);
    expect(minimumVerticals(360)).toBe(22);
    expect(countSamplingVerticals(V([[0, 0, 0], [1, 1, 1], [2, 0, 0]]))).toBe(1);
    expect(plotExaggeration(360, 9)).toBe(10);
    expect(plotExaggeration(10, 9)).toBe(1);
    expect(plotExaggeration(0, 0)).toBe(1);
    expect(midSection(V([[0, 0, 0], [1, 1, 1], [2, 0, 0]])).length).toBe(3);
    expect(meanSection(V([[0, 0, 0], [1, 1, 1], [2, 0, 0]])).length).toBe(2);
  });
});

describe("river-discharge: edge cases and warnings", () => {
  it("refuses verticals that are not in increasing distance", () => {
    const m = errOf(() => run({ velMethod: "one-point", rows: "0, 0, 0\n5, 1, 0.5\n3, 1, 0.5\n9, 0, 0" }));
    expect(m).toMatch(/Line 3/);
    expect(m).toMatch(/order of distance/);
    expect(errOf(() => midSection(V([[0, 0, 0], [5, 1, 1], [5, 1, 1], [9, 0, 0]])))).toMatch(/Line 3/);
    expect(errOf(() => meanSection(V([[0, 0, 0], [5, 1, 1], [4, 1, 1], [9, 0, 0]])))).toMatch(/Line 3/);
  });
  it("refuses too few verticals", () => {
    expect(errOf(() => run({ velMethod: "one-point", rows: "0, 0, 0\n5, 0, 0" }))).toMatch(/At least 3 verticals/);
    expect(errOf(() => run({ velMethod: "one-point", rows: "0, 1, 1" }))).toMatch(/At least 3 verticals/);
  });
  it("refuses empty input with a plain sentence", () => {
    const m = errOf(() => run({ rows: "" }));
    expect(m).toMatch(/Enter the verticals/);
    expect(m).not.toMatch(/NaN|undefined/);
  });
  it("refuses negative depth, negative velocity and all-zero depth", () => {
    expect(errOf(() => run({ velMethod: "one-point", rows: "0, 0, 0\n5, -1, 0.5\n9, 0, 0" }))).toMatch(/Line 2: the depth is negative/);
    expect(errOf(() => run({ velMethod: "one-point", rows: "0, 0, 0\n5, 1, -0.5\n9, 0, 0" }))).toMatch(/Line 2: the velocity is negative/);
    expect(errOf(() => run({ velMethod: "two-point", rows: "0, 0, 0, 0\n5, 1, 0.5, -0.1\n9, 0, 0, 0" }))).toMatch(/Line 2: the velocity is negative/);
    expect(errOf(() => run({ velMethod: "one-point", rows: "0, 0, 0\n5, 0, 0.5\n9, 0, 0" }))).toMatch(/All depths are zero/);
  });
  it("bad input names the line and says what is wrong", () => {
    const m = errOf(() => run({ velMethod: "one-point", rows: "0, 0, 0\n5, abc, 0.5\n9, 0, 0" }));
    expect(m).toMatch(/Line 2/);
    expect(m).toMatch(/not a number/);
    const m2 = errOf(() => run({ velMethod: "two-point", rows: "0, 0, 0\n5, 1, 0.5\n9, 0, 0" }));
    expect(m2).toMatch(/Line 1/);
    expect(m2).toMatch(/needs 4 values/);
    expect(errOf(() => run({ velMethod: "one-point" }))).toMatch(/needs 3 values/);
    expect(errOf(() => run({ velMethod: "sideways" }))).toMatch(/Choose the velocity method/);
    expect(errOf(() => run({ computation: "other" }))).toMatch(/Choose the computation/);
  });
  it("warns when one segment carries more than 10 % of the total", () => {
    const rows = "0, 0, 0\n10, 1, 0.05\n20, 1, 0.05\n30, 1, 4\n40, 0, 0";
    const res = run({ velMethod: "one-point", computation: "mid-section", rows });
    const text = JSON.stringify(res.blocks);
    expect(text).toMatch(/more than 10 %/);
    const checks = res.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items[0].pass).toBe(false);
  });
  it("no 10 % warning when shares are even", () => {
    const verts = V(Array.from({ length: 25 }, (_, i) => [i, 1, 1] as [number, number, number]));
    const r = computeDischarge(verts, "mean-section");
    expect(r.over10.length).toBe(0);
    const rows = verts.map((p) => `${p.x}, ${p.depth}, ${p.v}`).join("\n");
    const res = run({ velMethod: "one-point", rows });
    const checks = res.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items[0].pass).toBe(true);
  });
  it("warns about few verticals, and the example (23 sampling verticals, 360 m) does not", () => {
    const few = run({ velMethod: "one-point", rows: "0, 0, 0\n2, 0.5, 0.3\n4, 0.8, 0.5\n6, 0.6, 0.4\n8, 0, 0" });
    expect(JSON.stringify(few.blocks)).toMatch(/only 3 sampling verticals/);
    const ok = run();
    expect(JSON.stringify(ok.blocks)).not.toMatch(/only \d+ sampling verticals/);
  });
  it("zero velocity everywhere gives zero discharge without NaN", () => {
    const res = run({ velMethod: "one-point", rows: "0, 0, 0\n5, 1, 0\n10, 0, 0" });
    expect(kvOf(res.blocks, "Total discharge Q")).toBe("0.000 m³/s");
    expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
  });
  it("accepts comments, blank lines, semicolons and tabs", () => {
    const res = run({ velMethod: "one-point", rows: "# Kaduna\n0;0;0\n\n5\t1\t0.5\n// edge\n10, 0, 0" });
    expect(kvOf(res.blocks, "Total discharge Q")).toBe("2.500 m³/s");
  });
});

describe("river-discharge: generic smoke checks", () => {
  it("the example runs and has kv and table blocks", () => {
    const res = calc.compute(calc.example, ctx);
    expect(res.blocks.some((b) => b.kind === "kv")).toBe(true);
    const table = res.blocks.find((b) => b.kind === "table");
    expect(table && table.kind === "table" && table.csvName).toBeTruthy();
    expect(res.blocks.some((b) => b.kind === "plot")).toBe(true);
    expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
    expect(res.working && res.working.length).toBeGreaterThan(0);
  });
  it("both velocity methods and both computations run on the example data shape", () => {
    for (const computation of ["mid-section", "mean-section"]) {
      const res = run({ computation });
      expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
      const table = res.blocks.find((b) => b.kind === "table");
      expect(table && table.kind === "table" && table.rows.length).toBe(computation === "mid-section" ? 25 : 24);
    }
  });
  it("working shows the user's numbers", () => {
    const res = run();
    const w = (res.working ?? []).join("\n");
    expect(w).toContain("(0.59 + 0.45) / 2 = 0.520");
    expect(w).toContain("1988.490");
  });
  it("empty input throws or returns without NaN or undefined", () => {
    const empty: Values = {};
    for (const fld of calc.fields) {
      if (fld.type === "textarea" || fld.type === "text") empty[fld.key] = "";
      else if (fld.type === "checkbox") empty[fld.key] = false;
      else empty[fld.key] = calc.example[fld.key];
    }
    try {
      const res = calc.compute(empty, ctx);
      expect(JSON.stringify(res)).not.toMatch(/NaN|undefined/);
    } catch (e) {
      expect(e).toBeInstanceOf(UserError);
      expect((e as Error).message).not.toMatch(/NaN|undefined/);
    }
  });
});
