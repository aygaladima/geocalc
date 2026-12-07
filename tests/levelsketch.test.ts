import { describe, expect, it } from "vitest";
import { levelBook } from "../src/calculators/levelling";
import { formatAngle } from "../src/lib/angles";
import type { Block, Ctx, LevelSketchData } from "../src/calculators/types";
import { buildLevelSketch, instrumentChainage } from "../src/lib/levelsketch";
import { reduceLevels, type LevelRow } from "../src/lib/levelling";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

// The worked example of the level book (a closed loop starting and ending on BM1, RL 100.000).
const rows: LevelRow[] = [
  { name: "BM1", bs: 1.524, dist: 0 },
  { name: "A", is: 1.8, dist: 40 },
  { name: "TP1", bs: 1.35, fs: 0.915, dist: 35 },
  { name: "B", is: 0.98, dist: 30 },
  { name: "TP2", bs: 1.62, fs: 2.105, dist: 45 },
  { name: "C", is: 1.455, dist: 50 },
  { name: "BM1", fs: 1.469, dist: 60 },
];

function sketchOf(): LevelSketchData {
  const res = reduceLevels(rows, "riseFall", 100, 100, 12);
  return buildLevelSketch(rows, res);
}

describe("levelling sketch geometry", () => {
  it("finds three set-ups with the heights of collimation worked out by hand", () => {
    const s = sketchOf();
    // Set-up 1: HPC = 100.000 + 1.524 = 101.524
    // TP1 = 101.524 − 0.915 = 100.609 → set-up 2: HPC = 100.609 + 1.350 = 101.959
    // TP2 = 101.959 − 2.105 = 99.854 → set-up 3: HPC = 99.854 + 1.620 = 101.474
    expect(s.setups).toHaveLength(3);
    expect(s.setups[0].hpc).toBeCloseTo(101.524, 9);
    expect(s.setups[1].hpc).toBeCloseTo(101.959, 9);
    expect(s.setups[2].hpc).toBeCloseTo(101.474, 9);
  });

  it("gives every point its reduced level and cumulative distance", () => {
    const s = sketchOf();
    const rl = s.points.map((p) => p.rl);
    [100, 99.724, 100.609, 100.979, 99.854, 100.019, 100.005].forEach((v, i) => expect(rl[i]).toBeCloseTo(v, 9));
    expect(s.points.map((p) => p.ch)).toEqual([0, 40, 75, 105, 150, 200, 260]);
    expect(s.evenSpacing).toBe(false);
  });

  it("puts a BS, the IS readings and an FS on each set-up, and both readings on a change point", () => {
    const s = sketchOf();
    expect(s.staffs).toHaveLength(9);
    const kinds = (n: number) => s.staffs.filter((x) => x.setup === n).map((x) => `${x.kind}@${s.points[x.point].name}`);
    expect(kinds(1)).toEqual(["BS@BM1", "IS@A", "FS@TP1"]);
    expect(kinds(2)).toEqual(["BS@TP1", "IS@B", "FS@TP2"]);
    expect(kinds(3)).toEqual(["BS@TP2", "IS@C", "FS@BM1"]);
  });

  it("every staff top is exactly on the line of sight of its set-up", () => {
    const s = sketchOf();
    for (const st of s.staffs) {
      const set = s.setups.find((x) => x.n === st.setup)!;
      expect(s.points[st.point].rl + st.reading).toBeCloseTo(set.hpc, 9);
    }
  });

  it("keeps each instrument between its backsight and foresight and clear of the other points", () => {
    const s = sketchOf();
    for (const set of s.setups) {
      const a = s.points[set.from].ch;
      const b = s.points[set.to].ch;
      expect(set.instCh).toBeGreaterThan(a);
      expect(set.instCh).toBeLessThan(b);
      for (let i = set.from; i <= set.to; i++) expect(Math.abs(s.points[i].ch - set.instCh)).toBeGreaterThan(1);
    }
  });

  it("places the instruments of the worked example where they are clear of every staff", () => {
    const s = sketchOf();
    // Set-up 1: the middle (37.5) is too close to A (40), so use the middle of the widest gap, 0 to 40.
    // Set-up 2: the middle (112.5) is too close to B (105), so use 105 to 150.
    // Set-up 3: the middle (205) is too close to C (200), so use 200 to 260.
    expect(s.setups.map((x) => x.instCh)).toEqual([20, 127.5, 230]);
  });

  it("draws evenly spaced points when no distances are given", () => {
    const noDist = rows.map((r) => ({ ...r, dist: undefined }));
    const res = reduceLevels(noDist, "riseFall", 100, undefined, 12);
    const s = buildLevelSketch(noDist, res);
    expect(s.evenSpacing).toBe(true);
    expect(s.points.map((p) => p.ch)).toEqual([0, 10, 20, 30, 40, 50, 60]);
  });

  it("instrumentChainage: halfway when clear, else the middle of the widest gap", () => {
    expect(instrumentChainage([0, 100])).toBe(50);
    expect(instrumentChainage([0, 50, 100])).toBe(25); // an intermediate point sits exactly at the middle
    expect(instrumentChainage([0, 45, 60, 100])).toBe(22.5); // 45 is too close to the middle (50); the widest gap is 0 to 45
  });
});

describe("level book result includes the sketch", () => {
  it("adds a sketch block and the set-up heights to the working, and the numbers are finite", () => {
    const r = levelBook.compute(levelBook.example, ctx);
    const sk = r.blocks.find((b: Block) => b.kind === "levelsketch");
    expect(sk).toBeDefined();
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
    expect(r.working!.some((w) => w.includes("Set-up 2: HPC") && w.includes("101.959"))).toBe(true);
  });

  it("still reports a mistake in the booking in plain words", () => {
    expect(() => levelBook.compute({ ...levelBook.example, rows: "BM1, 1.524, , , 0\nA, , 1.800, , 40" }, ctx)).toThrow(/last row/);
  });
});
