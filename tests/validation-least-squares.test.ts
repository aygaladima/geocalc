// Independent validation of the two least-squares calculators.
// Expected values come from scripts/validation/lsq_reference.py, which solves the
// same examples with its own normal-equation solver in pure Python and does not
// import GeoCalc. Re-run that script to reproduce every number below.
import { describe, expect, it } from "vitest";
import { byId } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";
import type { Ctx, Result } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 9,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 9) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 9),
};

function num(s: string): number {
  const m = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) throw new Error(`no number in "${s}"`);
  return Number(m[0]);
}

/** Parse "63°51′47.774″" into decimal degrees. */
function dms(s: string): number {
  const m = s.match(/(-?\d+)°(?:(\d+(?:\.\d+)?)′)?(?:(\d+(?:\.\d+)?)″)?/);
  if (!m) throw new Error(`no DMS in "${s}"`);
  const sign = Number(m[1]) < 0 ? -1 : 1;
  return sign * (Math.abs(Number(m[1])) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600);
}

function kv(r: Result, label: string): string {
  for (const b of r.blocks) {
    if (b.kind === "kv") {
      const row = b.rows.find(([k]) => k.startsWith(label));
      if (row) return row[1];
    }
  }
  throw new Error(`kv row not found: ${label}`);
}

function table(r: Result, title: string): Result["blocks"][number] {
  const b = r.blocks.find((x) => x.kind === "table" && x.title === title);
  if (!b || b.kind !== "table") throw new Error(`table not found: ${title}`);
  return b;
}

function cells(r: Result, title: string, ...firstCells: string[]): string[] {
  const b = table(r, title);
  const row = b.rows.find((c) => firstCells.every((f, i) => c[i] === f));
  if (!row) throw new Error(`row ${firstCells.join("/")} not found in ${title}`);
  return row;
}

describe("lsq-levelling", () => {
  const r = byId("lsq-levelling")!.compute(byId("lsq-levelling")!.example, ctx);
  // Reference: scripts/validation/lsq_reference.py, pure-Python normal equations.
  const heights: [string, number, number][] = [
    ["A", 101.2487, 5.97],
    ["B", 100.7665, 7.37],
    ["C", 102.8692, 6.38],
  ];
  const residuals: [string, string, number, number, number, number][] = [
    // from, to, residual mm, adjusted dh, redundancy, standardised |w|
    ["BM1", "A", -5.26, 1.2487, 0.311, 1.06],
    ["A", "B", -0.21, -0.4822, 0.284, 0.05],
    ["B", "C", -0.29, 2.1027, 0.394, 0.05],
    ["C", "BM1", -7.24, -2.8692, 0.427, 1.06],
    ["A", "C", -7.5, 1.6205, 0.584, 0.9],
  ];

  it("reports the counts and the variance factor", () => {
    expect(kv(r, "Observations / unknowns")).toBe("5 / 3");
    expect(kv(r, "Degrees of freedom")).toBe("2");
    expect(Math.abs(num(kv(r, "A-posteriori variance factor")) - 0.646)).toBeLessThan(5e-4); // 3 dp
    expect(Math.abs(num(kv(r, "Implied σ per √km")) - 8.04)).toBeLessThan(0.005); // 2 dp
  });

  it("adjusts the heights with their standard deviations", () => {
    for (const [point, height, sigma] of heights) {
      const row = cells(r, "Adjusted heights", point);
      expect(Math.abs(num(row[1]) - height), `${point} height`).toBeLessThan(5e-5); // 4 dp
      expect(Math.abs(num(row[2]) - sigma), `${point} std dev`).toBeLessThan(0.005); // 2 dp
    }
  });

  it("computes the residuals, redundancies and standardised residuals", () => {
    for (const [from, to, residual, adjusted, redundancy, w] of residuals) {
      const row = cells(r, "Residuals", from, to);
      expect(Math.abs(num(row[3]) - residual), `${from}-${to} residual`).toBeLessThan(0.005); // 2 dp
      expect(Math.abs(num(row[4]) - adjusted), `${from}-${to} adjusted dh`).toBeLessThan(5e-5); // 4 dp
      expect(Math.abs(num(row[5]) - redundancy), `${from}-${to} redundancy`).toBeLessThan(5e-4); // 3 dp
      expect(Math.abs(num(row[6]) - w), `${from}-${to} standardised residual`).toBeLessThan(0.005); // 2 dp
    }
  });

  it("passes the global chi-square test and quotes the right bounds", () => {
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items.length).toBe(1);
    expect(check.items[0].pass).toBe(true);
    expect(check.items[0].detail).toBe("vᵀPv = 1.293 against 0.051 to 7.378 for 2 degrees of freedom");
  });
});

describe("transform-2d: error paths", () => {
  const base = byId("transform-2d")!.example;

  it("refuses duplicate common points instead of overstating the redundancy", () => {
    // The same source point twice adds no information: with three rows the fit
    // would claim two degrees of freedom it does not have.
    expect(() =>
      byId("transform-2d")!.compute({ ...base, kind: "conformal", common: "A, 0, 0, 0, 0\nA, 0, 0, 0, 0\nB, 1, 1, 1, 1", pts: "" }, ctx),
    ).toThrow(/duplicate/i);
    expect(() =>
      byId("transform-2d")!.compute({ ...base, kind: "affine", common: "A, 0, 0, 0, 0\nA, 0, 0, 0, 0\nB, 1, 1, 1, 1", pts: "" }, ctx),
    ).toThrow(/duplicate|collinear/i);
  });

  it("refuses collinear common points for the affine transformation", () => {
    expect(() =>
      byId("transform-2d")!.compute({ ...base, kind: "affine", common: "A, 0, 0, 0, 0\nB, 1, 1, 1, 1\nC, 2, 2, 2, 2", pts: "" }, ctx),
    ).toThrow(/collinear|duplicate/i);
  });

  it("says plainly when a conformal fit has no redundancy", () => {
    const r = byId("transform-2d")!.compute({ ...base, kind: "conformal", common: "A, 0, 0, 0, 0\nB, 1, 1, 1, 1", pts: "" }, ctx);
    const kv = r.blocks.find((b) => b.kind === "kv");
    if (!kv || kv.kind !== "kv") throw new Error("no result");
    expect(kv.rows.find(([k]) => k.startsWith("Degrees of freedom"))![1]).toBe("0");
    expect(r.blocks.some((b) => b.kind === "note" && /no redundancy/i.test(b.text))).toBe(true);
  });
});

describe("lsq-network2d", () => {
  const r = byId("lsq-network2d")!.compute(byId("lsq-network2d")!.example, ctx);
  const coords: [string, number, number, number, number, number, number, number][] = [
    // point, E, N, σE, σN, ellipse a, ellipse b, azimuth of a
    ["P", 1100.004555186, 1150.000582211, 0.0011, 0.001, 0.0029, 0.0022, 63.863271],
    ["Q", 1280.001942768, 1160.002830336, 0.0017, 0.0012, 0.0042, 0.0027, 108.867988],
  ];
  const residuals: [string, string, string, number, number, number][] = [
    // from, to, type, residual, redundancy, |w|
    ["A", "P", "D", -0.43, 0.377, 0.14],
    ["B", "P", "D", 1.52, 0.581, 0.4],
    ["B", "Q", "D", -0.16, 0.371, 0.05],
    ["P", "Q", "D", 0.08, 0.091, 0.05],
    ["A", "P", "B", 1.21, 0.366, 0.4],
    ["P", "Q", "B", -0.12, 0.214, 0.05],
  ];

  it("reports the counts, iterations and the a-posteriori standard error", () => {
    expect(kv(r, "Observations / unknowns")).toBe("6 / 4");
    expect(kv(r, "Degrees of freedom")).toBe("2");
    expect(kv(r, "Iterations")).toBe("4");
    expect(Math.abs(num(kv(r, "A-posteriori s₀")) - 0.283)).toBeLessThan(5e-4); // 3 dp
  });

  it("adjusts the coordinates with their standard deviations and error ellipses", () => {
    for (const [point, e, n, se, sn, a, b, azimuth] of coords) {
      const row = cells(r, "Adjusted coordinates", point);
      expect(Math.abs(num(row[1]) - e), `${point} easting`).toBeLessThan(1e-9); // 9 dp
      expect(Math.abs(num(row[2]) - n), `${point} northing`).toBeLessThan(1e-9); // 9 dp
      expect(Math.abs(num(row[3]) - se), `${point} sigma E`).toBeLessThan(5e-5); // 4 dp
      expect(Math.abs(num(row[4]) - sn), `${point} sigma N`).toBeLessThan(5e-5); // 4 dp
      expect(Math.abs(num(row[5]) - a), `${point} ellipse a`).toBeLessThan(5e-5); // 4 dp
      expect(Math.abs(num(row[6]) - b), `${point} ellipse b`).toBeLessThan(5e-5); // 4 dp
      expect(Math.abs(dms(row[7]) - azimuth), `${point} ellipse azimuth`).toBeLessThan(1e-6); // reference printed to 1e-6°
    }
  });

  it("computes the residuals, redundancies and standardised residuals", () => {
    for (const [from, to, type, residual, redundancy, w] of residuals) {
      const row = cells(r, "Residuals", from, to, type);
      expect(Math.abs(num(row[4]) - residual), `${from}-${to} ${type} residual`).toBeLessThan(0.005); // 2 dp
      expect(Math.abs(num(row[5]) - redundancy), `${from}-${to} redundancy`).toBeLessThan(5e-4); // 3 dp
      expect(Math.abs(num(row[6]) - w), `${from}-${to} standardised residual`).toBeLessThan(0.005); // 2 dp
    }
  });

  it("passes the global chi-square test and quotes the right bounds", () => {
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items.length).toBe(1);
    expect(check.items[0].pass).toBe(true);
    expect(check.items[0].detail).toBe("vᵀPv = 0.160 against 0.051 to 7.378 for 2 degrees of freedom");
  });
});
