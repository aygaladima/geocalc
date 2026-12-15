// Checks against published worked examples.
//
// Each block names the source, the page or equation, and the numbers that the
// source publishes. The expected values are the published ones; nothing here is
// taken from GeoCalc output. Where a source rounds its intermediate values, the
// test asserts the source's own rounded arithmetic and says so.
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

function compute(id: string, values: Record<string, unknown>): Result {
  return byId(id)!.compute({ ...byId(id)!.example, ...values }, ctx);
}

function num(s: string): number {
  const m = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) throw new Error(`no number in "${s}"`);
  return Number(m[0]);
}

function dms(s: string): number {
  const m = s.match(/(-?\d+)°(?:(\d+(?:\.\d+)?)′)?(?:(\d+(?:\.\d+)?)″)?/);
  if (!m) throw new Error(`no DMS in "${s}"`);
  const sign = m[1].trim().startsWith("-") ? -1 : 1;
  return sign * (Math.abs(Number(m[1])) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600);
}

function kv(r: Result, label: string): string {
  for (const b of r.blocks) {
    if (b.kind !== "kv") continue;
    const row = b.rows.find(([k]) => k.startsWith(label));
    if (row) return row[1];
  }
  throw new Error(`no key-value row starting "${label}"`);
}

function table(r: Result, title: string) {
  const b = r.blocks.find((x) => x.kind === "table" && x.title === title);
  if (!b || b.kind !== "table") throw new Error(`table not found: ${title}`);
  return b;
}

describe("traverse: WSDOT traversing computations worked example", () => {
  // Washington State Department of Transportation, "Traversing — Computations"
  // (wsdot.wa.gov, Design Webinar 5_2011), slide "Co-ordinate Computations".
  // Closed polygon A–E–D–C–B–A, interior angles and distances as published.
  const r = compute("traverse", {
    mode: "angles",
    start: "1043.870, 5492.910",
    end: "",
    firstBearing: "172 39 00",
    direction: "ccw",
    c: "30",
    method: "both",
    rows: "A, 101 28 00, 34.15\nE, 118 34 00, 50.30\nD, 113 05 00, 55.19\nC, 104 42 00, 41.81\nB, 102 11 00, 72.11",
  });

  it("reproduces the published bearings", () => {
    const t = table(r, "Angles and bearings");
    const expected = ["172°39′00.000″", "111°13′00.000″", "44°18′00.000″", "329°00′00.000″", "251°11′00.000″"];
    t.rows.forEach((row, i) => expect(row[4]).toBe(expected[i]));
  });

  it("reproduces the published ΔE and ΔN to the source's 0.01 m", () => {
    const t = table(r, "Bowditch adjusted traverse");
    // ΔN then ΔE, as printed in the source's coordinate table.
    const expected: [number, number][] = [[-33.87, 4.37], [-18.2, 46.89], [39.5, 38.54], [35.84, -21.53], [-23.26, -68.26]];
    // One unit in the source's last printed place. The source's printed
    // increments are rounded from more precise observations than it prints, so
    // they are not exactly reproducible: D→C prints 38.54 where the printed
    // azimuth and distance give 38.5455.
    t.rows.forEach((row, i) => {
      expect(Math.abs(num(row[3]) - expected[i][0])).toBeLessThan(0.01);
      expect(Math.abs(num(row[4]) - expected[i][1])).toBeLessThan(0.01);
    });
  });

  it("reproduces the published coordinates, which accumulate the rounded increments", () => {
    const t = table(r, "Bowditch adjusted traverse");
    const start = { e: 1043.87, n: 5492.91 };
    // The source's coordinates are the running sums of its 0.01 m increments.
    const increments: [number, number][] = [[-33.87, 4.37], [-18.2, 46.89], [39.5, 38.54], [35.84, -21.53]];
    const published: [number, number][] = [
      [1048.24, 5459.04],
      [1095.13, 5440.84],
      [1133.67, 5480.34],
      [1112.14, 5516.18],
    ];
    let e = start.e;
    let n = start.n;
    increments.forEach(([dn, de], i) => {
      e += de;
      n += dn;
      expect(e).toBeCloseTo(published[i][0], 2);
      expect(n).toBeCloseTo(published[i][1], 2);
      // GeoCalc's unrounded coordinate is within 0.01 m of the published one.
      expect(Math.abs(num(t.rows[i][10]) - published[i][0])).toBeLessThan(0.01);
      expect(Math.abs(num(t.rows[i][9]) - published[i][1])).toBeLessThan(0.01);
    });
  });

  it("reproduces the published 0.01 m closure in each axis", () => {
    // The source's closure figure is the sum of its own printed increments.
    const published: [number, number][] = [[-33.87, 4.37], [-18.2, 46.89], [39.5, 38.54], [35.84, -21.53], [-23.26, -68.26]];
    expect(published.reduce((s, x) => s + x[0], 0)).toBeCloseTo(0.01, 6);
    expect(published.reduce((s, x) => s + x[1], 0)).toBeCloseTo(0.01, 6);
    // GeoCalc's unrounded closure is of the same order, as the source's is a
    // rounding artefact of its two-decimal increments.
    const t = table(r, "Bowditch adjusted traverse");
    expect(Math.abs(t.rows.reduce((s, row) => s + num(row[3]), 0))).toBeLessThan(0.02);
    expect(Math.abs(t.rows.reduce((s, row) => s + num(row[4]), 0))).toBeLessThan(0.02);
  });
});

describe("levelling: Open Access Surveying Library, level network adjustment", () => {
  // Jerry Mahun, Open Access Surveying Library, Chapter E "Level Network
  // Adjustment", page 3: Equation E-1 (misclosure), Equation E-3 (equal
  // distribution), Equation E-4 (proportional distribution), Table E-3.
  // BM Q = 820.12 ft; the line runs BM Q → A → TP1 → B → BM Q over
  // 75 + 300 + 175 + 550 = 1100 ft; the raw elevations are A 827.620,
  // TP1 818.070, B 815.730 and BM Q 820.030 ft, so M = −0.09 ft.
  const FT = 0.3048;
  const rows = [
    ["BM Q", 8.0, "", "", 0],
    ["A", 8.5, "", 0.5, 75],
    ["TP1", 6.0, "", 18.05, 300],
    ["B", 5.0, "", 8.34, 175],
    ["BM Q", "", "", 0.7, 550],
  ]
    .map(([n, bs, , fs, d]) => [n, bs === "" ? "" : (Number(bs) * FT).toFixed(6), "", fs === "" ? "" : (Number(fs) * FT).toFixed(6), (Number(d) * FT).toFixed(6)].join(", "))
    .join("\n");
  const cum = [75, 375, 550, 1100]; // cumulative distance in feet
  const points = ["A", "TP1", "B", "BM Q"];

  function cell(r: Result, point: string, column: string, last = false): string {
    for (const b of r.blocks) {
      if (b.kind !== "table") continue;
      const i = b.columns.indexOf(column);
      if (i < 0) continue;
      const found = b.rows.filter((x) => x[0] === point);
      const row = last ? found[found.length - 1] : found[0];
      if (row) return row[i];
    }
    throw new Error(`no ${column} for ${point}`);
  }

  it("reports the published misclosure", () => {
    const r = compute("level-book", {
      method: "riseFall",
      startRL: (820.12 * FT).toFixed(6),
      closeRL: (820.12 * FT).toFixed(6),
      c: "12",
      adjust: "setups",
      rows,
    });
    // M = 820.03 − 820.12 = −0.09 ft, printed to 0.1 mm.
    expect(Math.abs(num(kv(r, "Closing error")) - -0.09 * FT * 1000)).toBeLessThan(0.05);
  });

  it("distributes the error equally by Equation E-3", () => {
    const r = compute("level-book", {
      method: "riseFall",
      startRL: (820.12 * FT).toFixed(6),
      closeRL: (820.12 * FT).toFixed(6),
      c: "12",
      adjust: "setups",
      rows,
    });
    // Correction = −M × (number of set-ups completed) / n, n = 4.
    points.forEach((point, i) => {
      const expected = (0.09 * (i + 1)) / 4; // feet
      expect(Math.abs(num(cell(r, point, "Correction", point === "BM Q")) - expected * FT)).toBeLessThan(5e-5); // 0.1 mm
    });
    const adjusted = [827.642, 818.115, 815.798, 820.12]; // Table E-3, "Equal"
    points.forEach((point, i) => {
      expect(Math.abs(num(cell(r, point, "Adjusted RL", point === "BM Q")) - adjusted[i] * FT)).toBeLessThan(0.0005); // 0.001 ft
    });
  });

  it("distributes the error in proportion to distance by Equation E-4", () => {
    const r = compute("level-book", {
      method: "riseFall",
      startRL: (820.12 * FT).toFixed(6),
      closeRL: (820.12 * FT).toFixed(6),
      c: "12",
      adjust: "distance",
      rows,
    });
    // Correction = −M × cumulative distance / 1100 ft.
    points.forEach((point, i) => {
      const expected = (0.09 * cum[i]) / 1100; // feet
      expect(Math.abs(num(cell(r, point, "Correction", point === "BM Q")) - expected * FT)).toBeLessThan(5e-5);
    });
    const adjusted = [827.626, 818.101, 815.775, 820.12]; // Table E-3, "Proportional"
    points.forEach((point, i) => {
      expect(Math.abs(num(cell(r, point, "Adjusted RL", point === "BM Q")) - adjusted[i] * FT)).toBeLessThan(0.0005);
    });
  });
});

describe("least squares: levelling network with independent expected values", () => {
  // No published source is claimed for this network. The expected values are
  // computed independently by scripts/validation/lsq_reference.py (case 2),
  // which solves the normal equations in pure Python and does not import
  // GeoCalc. Fixed A = 124.180 m; observations dh = +6.14 (A→B), +8.34 (B→C),
  // −14.48 (C→A), −8.35 (C→B), −6.16 (B→A), each over 1000 m.
  const r = compute("lsq-levelling", {
    fixed: "A, 124.180",
    sig: "1",
    obs: "A, B, 6.14, 1000\nB, C, 8.34, 1000\nC, A, -14.48, 1000\nC, B, -8.35, 1000\nB, A, -6.16, 1000",
  });

  it("adjusts to the independently computed heights", () => {
    const t = table(r, "Adjusted heights");
    // The independent solution is B = 130.32625 m and C = 138.66750 m. B lies
    // exactly on the 4-dp rounding boundary, so the printed value may differ
    // by one unit in the last printed place; that is the tolerance used here.
    expect(Math.abs(num(t.rows[0][1]) - 130.32625)).toBeLessThanOrEqual(1e-4);
    expect(Math.abs(num(t.rows[1][1]) - 138.6675)).toBeLessThan(5e-5);
  });

  it("reports the independently computed redundancy factors", () => {
    const t = table(r, "Residuals");
    const expected = [0.625, 0.625, 0.5, 0.625, 0.625];
    t.rows.forEach((row, i) => expect(Math.abs(num(row[5]) - expected[i])).toBeLessThan(5e-4));
  });

  it("reports the independently computed residuals", () => {
    // scripts/validation/lsq_reference.py, case 2: +6.25, +1.25, −7.50,
    // +8.75, +13.75 mm.
    const t = table(r, "Residuals");
    const expected = [6.25, 1.25, -7.5, 8.75, 13.75];
    t.rows.forEach((row, i) => expect(Math.abs(num(row[3]) - expected[i])).toBeLessThan(0.005));
  });
});
