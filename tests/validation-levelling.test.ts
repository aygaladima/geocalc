// Independent validation of the levelling calculators.
// Rise-and-fall and height-of-collimation reductions are recomputed here by hand,
// and the curvature and refraction corrections from d²/2R and k·d²/2R.
import { describe, expect, it } from "vitest";
import { byId } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";
import type { Ctx, Result, Values } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 9,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 9) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 9),
};

function compute(id: string, values: Values = byId(id)!.example): Result {
  return byId(id)!.compute(values, ctx);
}

function num(s: string): number {
  const m = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) throw new Error(`no number in "${s}"`);
  return Number(m[0]);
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

function col(r: Result, firstCell: string, column: string, last = false): string {
  for (const b of r.blocks) {
    if (b.kind !== "table") continue;
    const index = b.columns.indexOf(column);
    if (index < 0) continue;
    const rows = b.rows.filter((cells) => cells[0] === firstCell);
    const row = last ? rows[rows.length - 1] : rows[0];
    if (row) return row[index];
  }
  throw new Error(`column "${column}" for "${firstCell}" not found`);
}

describe("level-book (rise and fall)", () => {
  // Independent reduction of the example booking, from a start RL of 100.000.
  const expected: [string, number][] = [
    ["A", 99.724],
    ["TP1", 100.609],
    ["B", 100.979],
    ["TP2", 99.854],
    ["C", 100.019],
    ["BM1", 100.005],
  ];

  it("reduces the booking to the same reduced levels", () => {
    const r = compute("level-book");
    for (const [point, rl] of expected) {
      const value = num(col(r, point, "Reduced level", point === "BM1"));
      expect(Math.abs(value - rl), `${point} RL`).toBeLessThan(5e-4);
    }
  });

  it("reports the closing error and the allowable tolerance", () => {
    const r = compute("level-book");
    // Final RL 100.005 against a known 100.000 gives +5 mm.
    expect(Math.abs(num(kv(r, "Closing error")) - 5.0)).toBeLessThan(0.05);
    // K = 0.260 km, so ±12·√0.260 = ±6.12 mm.
    expect(Math.abs(num(kv(r, "Allowable")) - 12 * Math.sqrt(0.26))).toBeLessThan(0.05);
  });

  it("distributes the closing error in proportion to distance", () => {
    const r = compute("level-book");
    // Total correction -5 mm over 260 m, cumulative distances 40, 75, 105, 150, 200, 260.
    const cumulative = [40, 75, 105, 150, 200, 260];
    const points = ["A", "TP1", "B", "TP2", "C", "BM1"];
    for (let i = 0; i < points.length; i++) {
      const correction = (-5 * cumulative[i]) / 260 / 1000; // metres
      expect(Math.abs(num(col(r, points[i], "Correction", points[i] === "BM1")) - correction), `${points[i]} correction`).toBeLessThan(5e-5);
    }
  });

  it("gives the same reduced levels by height of collimation", () => {
    // The instrument (height of collimation) reduction is a separate code path:
    // it replaces the Rise and Fall columns with the height of instrument (HI).
    const r = compute("level-book", { ...byId("level-book")!.example, method: "collimation" });
    for (const [point, rl] of expected) {
      const value = num(col(r, point, "Reduced level", point === "BM1"));
      expect(Math.abs(value - rl), `${point} RL (HOC)`).toBeLessThan(5e-4);
    }
    // Independent HI values: HI = RL of the point + BS, set at each change point.
    const his: [string, number][] = [
      ["BM1", 100.0 + 1.524],
      ["TP1", 100.609 + 1.35],
      ["TP2", 99.854 + 1.62],
    ];
    for (const [point, hi] of his) {
      expect(Math.abs(num(col(r, point, "HI")) - hi), `${point} HI`).toBeLessThan(5e-4);
    }
    const book = r.blocks.find((b) => b.kind === "table" && b.title === "Level book")!;
    if (book.kind !== "table") throw new Error("no level book");
    expect(book.columns).toContain("HI");
    expect(book.columns).not.toContain("Rise");
    expect(book.columns).not.toContain("Fall");
  });
});

describe("curvature and refraction", () => {
  // Source: d²/2R with mean Earth radius R = 6 371 000 m; refraction k × curvature.
  const R = 6371000;
  const d = 200;
  const k = 0.14;

  it("computes curvature, refraction and the combined correction", () => {
    const r = compute("curvature-refraction");
    const curvature = (d * d) / (2 * R) * 1000; // mm
    expect(Math.abs(num(kv(r, "Curvature")) - curvature)).toBeLessThan(0.005);
    expect(Math.abs(num(kv(r, "Refraction")) - k * curvature)).toBeLessThan(0.005);
    expect(Math.abs(num(kv(r, "Combined")) - (1 - k) * curvature)).toBeLessThan(0.005);
  });

  it("computes the refracted distance to the horizon", () => {
    // The horizon distance including refraction is √(2Rh/(1−k)).
    const r = compute("curvature-refraction");
    const horizon = Math.sqrt((2 * R * 1.7) / (1 - k)) / 1000; // km
    expect(Math.abs(num(kv(r, "Distance to horizon")) - horizon)).toBeLessThan(5e-4);
  });
});

describe("level-book (set-up adjustment and arithmetic checks)", () => {
  it("distributes the closing error in proportion to the number of set-ups", () => {
    const r = compute("level-book", { ...byId("level-book")!.example, adjust: "setups" });
    // Rule stated by the calculator: correction = −error × (set-ups completed / total set-ups).
    // Set-up 1 serves BM1→TP1, set-up 2 TP1→TP2, set-up 3 TP2→BM1.
    const completed = [1, 1, 2, 2, 3, 3];
    const points = ["A", "TP1", "B", "TP2", "C", "BM1"];
    for (let i = 0; i < points.length; i++) {
      const correction = (-5 * completed[i]) / 3 / 1000; // metres
      expect(Math.abs(num(col(r, points[i], "Correction", points[i] === "BM1")) - correction), `${points[i]} correction`).toBeLessThan(5e-5);
    }
  });

  it("adjusts the closing benchmark to the known level", () => {
    const r = compute("level-book");
    expect(Math.abs(num(col(r, "BM1", "Adjusted RL", true)) - 100.0)).toBeLessThan(5e-4);
  });

  it("passes the arithmetic checks ΣBS − ΣFS and ΣRise − ΣFall", () => {
    const r = compute("level-book");
    const checks = r.blocks.filter((b) => b.kind === "checks").flatMap((b) => (b.kind === "checks" ? b.items : []));
    expect(checks.length).toBe(3); // two arithmetic checks plus the closing-error check
    for (const c of checks) expect(c.pass, c.label).toBe(true);
  });
});

describe("level-book (open line and sketch)", () => {
  it("reduces an open line without adjustment columns", () => {
    const r = compute("level-book", { ...byId("level-book")!.example, closeRL: "" });
    const table = r.blocks.find((b) => b.kind === "table")!;
    if (table.kind !== "table") throw new Error("no table");
    expect(table.columns).not.toContain("Correction");
    expect(table.columns).not.toContain("Adjusted RL");
    expect(r.blocks.some((b) => b.kind === "kv")).toBe(false);
    for (const b of r.blocks) {
      if (b.kind === "checks") for (const c of b.items) expect(c.pass, c.label).toBe(true);
    }
  });

  it("draws the sketch with the height of collimation of each set-up", () => {
    const r = compute("level-book");
    const sketch = r.blocks.find((b) => b.kind === "levelsketch");
    if (!sketch || sketch.kind !== "levelsketch") throw new Error("no sketch");
    const data = sketch.data as { points: { name: string; rl: number }[]; setups: { n: number; hpc: number }[] };
    // HPC = RL of the backsight point + BS.
    const expectedHpc = [101.524, 101.959, 101.474];
    expect(data.setups.length).toBe(3);
    for (let i = 0; i < expectedHpc.length; i++) {
      expect(Math.abs(data.setups[i].hpc - expectedHpc[i]), `set-up ${i + 1} HPC`).toBeLessThan(5e-4);
    }
    const expectedRl: [string, number][] = [
      ["BM1", 100.0], ["A", 99.724], ["TP1", 100.609], ["B", 100.979],
      ["TP2", 99.854], ["C", 100.019], ["BM1", 100.005],
    ];
    expect(data.points.length).toBe(expectedRl.length);
    for (let i = 0; i < expectedRl.length; i++) {
      expect(data.points[i].name).toBe(expectedRl[i][0]);
      expect(Math.abs(data.points[i].rl - expectedRl[i][1]), `${expectedRl[i][0]} sketch RL`).toBeLessThan(5e-4);
    }
  });
});

describe("curvature and refraction (working and note)", () => {
  it("states the substitution and the combined correction in the working", () => {
    const r = compute("curvature-refraction");
    expect(r.working).toEqual([
      "curvature = d² / 2R = 200² / (2 × 6 371 000) = 0.003139 m",
      "combined = (1 − 0.14) × curvature = 0.002700 m",
      "horizon = √(2Rh / (1 − k))",
    ]);
  });

  it("states the Earth radius and the cancellation of equal sights", () => {
    const r = compute("curvature-refraction");
    const note = r.blocks.find((b) => b.kind === "note");
    if (!note || note.kind !== "note") throw new Error("no note");
    expect(note.text).toBe("Mean Earth radius 6 371 000 m is used. Over equal backsight and foresight lengths this error cancels.");
  });
});
