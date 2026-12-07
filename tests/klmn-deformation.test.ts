import { describe, expect, it } from "vitest";
import { formatAngle, UserError } from "../src/lib/angles";
import type { Block, Ctx, Values } from "../src/calculators/types";
import { DEFORMATION_CALCULATORS } from "../src/calculators/deformation";
import { CHI2_95, FT_TO_M, autoVectorScale, compareEpochs, parseEpoch, vectorPolylines } from "../src/lib/deformation";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const calc = DEFORMATION_CALCULATORS[0];
const run = (over: Partial<Values> = {}) => calc.compute({ ...calc.example, ...over } as Values, ctx);
const table = (blocks: Block[], titlePart: string) => {
  const b = blocks.find((x) => x.kind === "table" && (x.title ?? "").includes(titlePart));
  if (!b || b.kind !== "table") throw new Error("table not found: " + titlePart);
  return b;
};
const msgOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError");
};

// Hand calculation (written out step by step), point P1, all sigma = 0.002 m in both epochs:
//   epoch 1: 1000.000, 2000.000, 100.000      epoch 2: 1000.006, 2000.008, 99.996
//   dE = +0.006, dN = +0.008, dH = -0.004
//   sd = sqrt(0.002^2 + 0.002^2) = 0.0028284271  ->  sd^2 = 8.0e-6
//   T horizontal = (0.006^2 + 0.008^2) / 8.0e-6 = 1.0e-4 / 8.0e-6 = 12.5      (> 5.991: significant)
//   T vertical   = 0.004^2 / 8.0e-6 = 1.6e-5 / 8.0e-6 = 2.0                   (< 3.841: not significant)
//   T 3D = 12.5 + 2.0 = 14.5 (> 7.815: significant)
//   horizontal distance = 0.010 m; direction = atan2(0.006, 0.008) = 36.8698976 deg from north
const E1 = "P1, 1000.000, 2000.000, 100.000, 0.002, 0.002, 0.002";
const E2 = "P1, 1000.006, 2000.008, 99.996, 0.002, 0.002, 0.002";

describe("chi-square limits", () => {
  it("are the NIST 95 % values", () => {
    expect(CHI2_95).toEqual({ 1: 3.841, 2: 5.991, 3: 7.815 });
  });
  // Independent route: integrate the chi-square density numerically (Simpson) and check P(X <= limit) = 0.95.
  const simpson = (g: (u: number) => number, b: number, n = 2000) => {
    const h = b / n;
    let s = g(0) + g(b);
    for (let i = 1; i < n; i++) s += g(i * h) * (i % 2 ? 4 : 2);
    return (s * h) / 3;
  };
  it("df 1 and df 3 integrate to 0.95; df 2 matches 1 - exp(-x/2)", () => {
    const c = (u: number) => Math.exp((-u * u) / 2) / Math.sqrt(2 * Math.PI);
    expect(2 * simpson(c, Math.sqrt(CHI2_95[1]))).toBeCloseTo(0.95, 4);
    expect(simpson((u) => 2 * u * u * c(u), Math.sqrt(CHI2_95[3]))).toBeCloseTo(0.95, 4);
    expect(1 - Math.exp(-CHI2_95[2] / 2)).toBeCloseTo(0.95, 4);
  });
});

describe("deformation maths", () => {
  it("matches the hand calculation for a known shift", () => {
    const r = compareEpochs(parseEpoch(E1, "Epoch 1", undefined, 1), parseEpoch(E2, "Epoch 2", undefined, 1)).points[0];
    expect(r.dE).toBeCloseTo(0.006, 9);
    expect(r.dN).toBeCloseTo(0.008, 9);
    expect(r.dH).toBeCloseTo(-0.004, 9);
    expect(r.dh).toBeCloseTo(0.01, 9);
    expect(r.az!).toBeCloseTo(36.8698976, 6);
    expect(r.sdE).toBeCloseTo(0.0028284271, 9);
    expect(r.tH).toBeCloseTo(12.5, 6);
    expect(r.tV).toBeCloseTo(2.0, 6);
    expect(r.t3).toBeCloseTo(14.5, 6);
    expect(r.sigH).toBe(true);
    expect(r.sigV).toBe(false);
    expect(r.sig3).toBe(true);
  });

  it("identical epochs give zero displacement and no significant points", () => {
    const res = run({ epoch2: calc.example.epoch1 });
    const t = table(res.blocks, "Displacements");
    for (const row of t.rows) {
      expect(Number(row[1])).toBeCloseTo(0, 9);
      expect(Number(row[2])).toBeCloseTo(0, 9);
      expect(Number(row[3])).toBeCloseTo(0, 9);
      expect(row[4]).toBe(ctx.f(0));
      expect(row[5]).toBe("–");
    }
    const tests = table(res.blocks, "Significance");
    for (const row of tests.rows) expect(row.slice(4)).toEqual(["Not significant", "Not significant", "Not significant"]);
    const checks = res.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items.every((i) => i.pass)).toBe(true);
  });

  it("swapping the epochs reverses displacements but keeps the statistics (consistency)", () => {
    const a = compareEpochs(parseEpoch(String(calc.example.epoch1), "A", 0.002, 1), parseEpoch(String(calc.example.epoch2), "B", 0.002, 1));
    const b = compareEpochs(parseEpoch(String(calc.example.epoch2), "B", 0.002, 1), parseEpoch(String(calc.example.epoch1), "A", 0.002, 1));
    for (const p of a.points) {
      const q = b.points.find((x) => x.name === p.name)!;
      expect(q.dE).toBeCloseTo(-p.dE, 9);
      expect(q.dN).toBeCloseTo(-p.dN, 9);
      expect(q.dH).toBeCloseTo(-p.dH, 9);
      expect(q.t3).toBeCloseTo(p.t3, 9);
      expect(q.sig3).toBe(p.sig3);
    }
  });

  it("T 3D equals T horizontal + T vertical, and d3 = sqrt(dh^2 + dH^2)", () => {
    const { points } = compareEpochs(parseEpoch(String(calc.example.epoch1), "A", 0.002, 1), parseEpoch(String(calc.example.epoch2), "B", 0.002, 1));
    for (const p of points) {
      expect(p.t3).toBeCloseTo(p.tH + p.tV, 12);
      expect(p.d3).toBeCloseTo(Math.hypot(p.dh, p.dH), 12);
    }
  });

  it("threshold: T just below the limit is not significant, just above is", () => {
    // vertical only, sigma_d = 0.002*sqrt(2); dH = sqrt(limit) * sigma_d
    const sd = 0.002 * Math.SQRT2;
    const mk = (dH: number) => {
      const e2 = `P1, 1000, 2000, ${(100 + dH).toFixed(10)}, 0.002, 0.002, 0.002`;
      return compareEpochs(parseEpoch(E1, "A", undefined, 1), parseEpoch(e2, "B", undefined, 1)).points[0];
    };
    expect(mk(Math.sqrt(3.84) * sd).sigV).toBe(false);
    expect(mk(Math.sqrt(3.85) * sd).sigV).toBe(true);
    expect(mk(-Math.sqrt(3.85) * sd).sigV).toBe(true);
  });

  it("direction is a whole-circle bearing clockwise from north", () => {
    const dir = (dE: number, dN: number) =>
      compareEpochs(
        parseEpoch(E1, "A", undefined, 1),
        parseEpoch(`P1, ${1000 + dE}, ${2000 + dN}, 100, 0.002, 0.002, 0.002`, "B", undefined, 1),
      ).points[0].az!;
    expect(dir(0, 0.01)).toBeCloseTo(0, 9);
    expect(dir(0.01, 0)).toBeCloseTo(90, 9);
    expect(dir(0, -0.01)).toBeCloseTo(180, 9);
    expect(dir(-0.01, 0)).toBeCloseTo(270, 9);
    expect(dir(-0.01, 0.01)).toBeCloseTo(315, 9);
  });

  it("feet are converted with 1 ft = 0.3048 m exactly, results in metres", () => {
    expect(FT_TO_M).toBe(0.3048);
    const res = run({
      units: "ft",
      sigma: "0.01",
      epoch1: "A, 1000, 2000, 50",
      epoch2: "A, 1001, 2000, 50",
    });
    const t = table(res.blocks, "Displacements");
    expect(t.rows[0][1]).toBe("+0.305"); // 1 ft = 0.3048 m
    const r = compareEpochs(parseEpoch("A, 1000, 2000, 50", "A", 0.01, FT_TO_M), parseEpoch("A, 1001, 2000, 50", "B", 0.01, FT_TO_M)).points[0];
    expect(r.dE).toBeCloseTo(0.3048, 9);
    expect(r.sdE).toBeCloseTo(Math.SQRT2 * 0.01 * 0.3048, 12);
  });

  it("works with zero and negative coordinates and heights", () => {
    const r = compareEpochs(
      parseEpoch("Z, 0, -5, -2.5, 0.01, 0.01, 0.01", "A", undefined, 1),
      parseEpoch("Z, -0.03, -5.04, -2.58, 0.01, 0.01, 0.01", "B", undefined, 1),
    ).points[0];
    expect(r.dE).toBeCloseTo(-0.03, 12);
    expect(r.dN).toBeCloseTo(-0.04, 12);
    expect(r.dH).toBeCloseTo(-0.08, 12);
    expect(r.dh).toBeCloseTo(0.05, 12);
    expect(r.az!).toBeCloseTo(180 + Math.atan(0.75) * (180 / Math.PI), 9);
  });

  it("builds vectors with arrow heads and skips points that did not move", () => {
    const { points } = compareEpochs(parseEpoch(E1 + "\nQ, 5, 5, 5, 0.002, 0.002, 0.002", "A", undefined, 1), parseEpoch(E2 + "\nQ, 5, 5, 5, 0.002, 0.002, 0.002", "B", undefined, 1));
    const polys = vectorPolylines(points, 1000);
    expect(polys.length).toBe(3); // one shaft + two arrow-head strokes, none for Q
    expect(polys[0].pts[1][0]).toBeCloseTo(1000 + 6, 6);
    expect(polys[0].pts[1][1]).toBeCloseTo(2000 + 8, 6);
    expect(polys[0].dashed).toBe(false);
    expect(autoVectorScale(points)).toBeGreaterThan(0);
  });
});

describe("deformation calculator", () => {
  it("example runs and shows the expected flags", () => {
    const res = run();
    expect(res.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
    const tests = table(res.blocks, "Significance");
    expect(tests.rows.map((r) => r[0])).toEqual(["REF1", "CP1", "CP2", "CP3", "CP4", "CP5"]);
    const flags = Object.fromEntries(tests.rows.map((r) => [r[0], r[6]]));
    expect(flags.CP3).toBe("Significant");
    expect(flags.CP4).toBe("Significant");
    expect(flags.REF1).toBe("Not significant");
    expect(flags.CP1).toBe("Not significant");
    expect(flags.CP5).toBe("Not significant");
  });

  it("matches an independent hand calculation for CP3 in the example", () => {
    // CP3: dE = 675335.9131 - 675335.9060 = +0.0071; dN = 1090441.4978 - 1090441.5030 = -0.0052;
    // dH = 152.3574 - 152.3712 = -0.0138; sd(E,N) = 0.002*sqrt(2) = 0.0028284, sd(H) = 0.003*sqrt(2) = 0.0042426
    // T_h = (0.0071^2 + 0.0052^2)/8e-6 = (5.041e-5 + 2.704e-5)/8e-6 = 9.68125
    // T_v = 0.0138^2 / 1.8e-5 = 1.9044e-4 / 1.8e-5 = 10.58
    const t = table(run().blocks, "Significance").rows.find((r) => r[0] === "CP3")!;
    expect(Number(t[2])).toBeCloseTo(9.68, 2);
    expect(Number(t[1])).toBeCloseTo(10.58, 2);
    expect(Number(t[3])).toBeCloseTo(20.26, 2);
    const d = table(run().blocks, "Displacements").rows.find((r) => r[0] === "CP3")!;
    expect(d[1]).toBe("+0.007");
    expect(d[2]).toBe("-0.005");
    expect(d[3]).toBe("-0.014");
  });

  it("lists points in only one epoch and skips them", () => {
    const res = run();
    const sk = table(res.blocks, "only one epoch");
    expect(sk.rows).toEqual([["CP6", "Epoch 1 only"], ["CP7", "Epoch 2 only"]]);
    const d = table(res.blocks, "Displacements");
    expect(d.rows.map((r) => r[0])).not.toContain("CP6");
    expect(d.rows.map((r) => r[0])).not.toContain("CP7");
  });

  it("uses the default sigma for rows without sigma columns", () => {
    const res = run({ epoch1: "A, 0, 0, 0", epoch2: "A, 0.006, 0.008, -0.004", sigma: "0.002" });
    const t = table(res.blocks, "Significance").rows[0];
    expect(Number(t[2])).toBeCloseTo(12.5, 2);
    expect(Number(t[1])).toBeCloseTo(2.0, 2);
  });

  it("uses the typed vector scale, or an automatic one when blank", () => {
    const titleOf = (r: ReturnType<typeof run>) => {
      const p = r.blocks.find((b) => b.kind === "plot");
      return p && p.kind === "plot" ? p.title ?? "" : "";
    };
    expect(titleOf(run({ scale: "500" }))).toContain("×500");
    expect(titleOf(run({ scale: "" }))).toContain("automatic");
  });

  it("has a non-empty working with the user's numbers", () => {
    const w = run().working!;
    expect(w.length).toBeGreaterThan(5);
    expect(w.join("\n")).toContain("675335.9131");
    expect(w.join("\n")).toContain("7.815");
  });

  it("registers in the right group with search keywords", () => {
    expect(calc.group).toBe("Cadastral, construction & mining");
    for (const w of ["deformation", "monitoring", "displacement"]) expect(calc.keywords).toContain(w);
    for (const f of calc.fields) expect(calc.example).toHaveProperty(f.key);
    expect(["m", "ft"]).toContain(calc.example.units);
  });
});

describe("deformation bad input gives plain sentences", () => {
  it("names the epoch and the line for a bad number", () => {
    const m = msgOf(() => run({ epoch2: "A, 1, 2, 3\nB, 1, abc, 3" }));
    expect(m).toContain("Epoch 2");
    expect(m).toContain("line 2");
    expect(m).toMatch(/not a number/);
  });
  it("complains about the wrong number of columns", () => {
    const m = msgOf(() => run({ epoch1: "A, 1, 2" }));
    expect(m).toContain("Epoch 1, line 1");
    expect(m).toMatch(/4 \(name, E, N, H\) or 7/);
  });
  it("complains about a missing sigma when there is no default", () => {
    const m = msgOf(() => run({ epoch1: "A, 1, 2, 3", sigma: "" }));
    expect(m).toMatch(/σ/);
    expect(m).toContain("Default σ");
  });
  it("rejects negative sigma, duplicate names and zero sigma in both epochs", () => {
    expect(msgOf(() => run({ epoch1: "A, 1, 2, 3, -0.1, 0.1, 0.1" }))).toMatch(/must not be negative/);
    expect(msgOf(() => run({ epoch1: "A, 1, 2, 3\nA, 1, 2, 3" }))).toMatch(/appears twice/);
    expect(msgOf(() => run({ epoch1: "A, 1, 2, 3, 0, 0.1, 0.1", epoch2: "A, 1, 2, 3, 0, 0.1, 0.1" }))).toMatch(/Point A: σE is zero/);
  });
  it("rejects a bad default sigma and a bad scale", () => {
    expect(msgOf(() => run({ sigma: "0" }))).toMatch(/greater than zero/);
    expect(msgOf(() => run({ sigma: "x" }))).toMatch(/not a number/);
    expect(msgOf(() => run({ scale: "-5" }))).toMatch(/greater than zero/);
  });
  it("rejects too few records: empty epoch, and no common point", () => {
    expect(msgOf(() => run({ epoch1: "" }))).toMatch(/Epoch 1 is empty/);
    expect(msgOf(() => run({ epoch2: "# only a comment" }))).toMatch(/Epoch 2 is empty/);
    expect(msgOf(() => run({ epoch2: "ZZ, 1, 2, 3" }))).toMatch(/No point name appears in both epochs/);
  });
  it("a single common point is enough (no collinearity problem: no fit is used)", () => {
    const res = run({ epoch1: E1, epoch2: E2 });
    expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe("deformation smoke checks", () => {
  it("example result has no NaN/undefined/Infinity", () => {
    const res = run();
    expect(res.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
    expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
    expect(res.working && res.working.length).toBeGreaterThan(0);
  });
  it("empty input throws or returns without NaN/undefined", () => {
    const v: Values = {};
    for (const f of calc.fields) {
      if (f.type === "textarea" || f.type === "text") v[f.key] = "";
      else if (f.type === "checkbox") v[f.key] = false;
      else v[f.key] = calc.example[f.key];
    }
    try {
      const res = calc.compute(v, ctx);
      expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
    } catch (e) {
      expect(e).toBeInstanceOf(UserError);
      expect((e as Error).message).not.toMatch(/NaN|undefined/);
    }
  });
});
