import { describe, expect, it } from "vitest";
import { UserError, formatAngle } from "../src/lib/angles";
import { PLUMB_CHECK_CALCULATORS } from "../src/calculators/plumb-check";
import type { Block, Ctx, Values } from "../src/calculators/types";
import {
  FT_TO_M,
  allowedOffset,
  lateralDisplacement,
  offsetFromAxis,
  offsetToAxis,
  plumbCheck,
  tiltErrorApprox,
  tiltErrorExact,
  toMetres,
} from "../src/lib/plumb-check";

describe("plumb-check maths: structure plumb check", () => {
  // Hand calculation (3-4-5 triangle, so every number is exact):
  //   H = 125.000 m, dx = +0.030 m (east), dy = -0.040 m (south)
  //   resultant = sqrt(0.030² + 0.040²) = sqrt(0.0009 + 0.0016) = sqrt(0.0025) = 0.050 m
  //   azimuth   = atan2(dx, dy) = atan2(0.030, -0.040) = 180° - atan(0.75) = 180° - 36.869897646° = 143.130102354°
  //   tilt      = atan(0.050 / 125) = atan(0.0004) = 0.0004 - 0.0004³/3 = 0.000399999978667 rad
  //   n         = 125 / 0.050 = 2500  (1 : 2500)
  it("solves the 3-4-5 hand example", () => {
    const r = plumbCheck(125, 0.03, -0.04, "ratio", 1000);
    expect(r.resultant).toBeCloseTo(0.05, 12);
    expect(r.azimuthDeg).toBeCloseTo(143.130102354, 8);
    expect(r.tiltRad).toBeCloseTo(0.000399999978667, 14);
    expect(r.ratioN).toBeCloseTo(2500, 8);
    expect(r.allowed).toBeCloseTo(0.125, 12); // 125 / 1000
    expect(r.pass).toBe(true);
    expect(r.utilisation).toBeCloseTo(0.4, 12);
  });

  it("fails when the offset is above the tolerance, passes exactly on the limit", () => {
    expect(plumbCheck(125, 0.03, -0.04, "distance", 0.04).pass).toBe(false);
    expect(plumbCheck(125, 0.03, -0.04, "distance", 0.05).pass).toBe(true);
    expect(plumbCheck(125, 0.03, -0.04, "ratio", 2500).pass).toBe(true); // allowed = 125/2500 = 0.05
    expect(plumbCheck(125, 0.03, -0.04, "ratio", 2501).pass).toBe(false); // allowed slightly below 0.05
  });

  it("gives the four compass directions", () => {
    expect(plumbCheck(10, 0, 0.01, "ratio", 500).azimuthDeg).toBeCloseTo(0, 10);
    expect(plumbCheck(10, 0.01, 0, "ratio", 500).azimuthDeg).toBeCloseTo(90, 10);
    expect(plumbCheck(10, 0, -0.01, "ratio", 500).azimuthDeg).toBeCloseTo(180, 10);
    expect(plumbCheck(10, -0.01, 0, "ratio", 500).azimuthDeg).toBeCloseTo(270, 10);
  });

  it("handles a perfectly plumb structure (zero offset)", () => {
    const r = plumbCheck(50, 0, 0, "ratio", 500);
    expect(r.resultant).toBe(0);
    expect(r.azimuthDeg).toBeNull();
    expect(r.ratioN).toBe(Infinity);
    expect(r.tiltRad).toBe(0);
    expect(r.pass).toBe(true);
  });

  it("is unchanged by the sign of the offsets (negative values)", () => {
    const a = plumbCheck(80, -0.02, -0.015, "ratio", 500);
    expect(a.resultant).toBeCloseTo(0.025, 12);
    expect(a.azimuthDeg).toBeCloseTo(180 + (Math.atan(0.02 / 0.015) * 180) / Math.PI, 9);
  });

  // Round trip: along/across -> dE/dN -> along/across, and the resultant does not depend on the axis.
  it("round-trips along/across offsets and keeps the resultant", () => {
    for (const az of [0, 33.3, 90, 143.13, 200, 359]) {
      const { dE, dN } = offsetFromAxis(0.021, -0.034, az);
      const back = offsetToAxis(dE, dN, az);
      expect(back.along).toBeCloseTo(0.021, 12);
      expect(back.across).toBeCloseTo(-0.034, 12);
      expect(Math.hypot(dE, dN)).toBeCloseTo(Math.hypot(0.021, 0.034), 12);
    }
  });

  it("puts 'along' on the axis and 'across' 90° clockwise from it", () => {
    const e = offsetFromAxis(1, 0, 90); // axis points east
    expect(e.dE).toBeCloseTo(1, 12);
    expect(e.dN).toBeCloseTo(0, 12);
    const n = offsetFromAxis(0, 1, 0); // axis points north, across is to the right = east
    expect(n.dE).toBeCloseTo(1, 12);
    expect(n.dN).toBeCloseTo(0, 12);
  });

  it("converts international feet exactly", () => {
    expect(FT_TO_M).toBe(0.3048);
    expect(toMetres(100, "ft")).toBeCloseTo(30.48, 12);
    expect(toMetres(12.5, "m")).toBe(12.5);
  });

  it("rejects bad numbers with plain sentences", () => {
    expect(() => plumbCheck(0, 0.01, 0.01, "ratio", 500)).toThrow(UserError);
    expect(() => plumbCheck(-5, 0.01, 0.01, "ratio", 500)).toThrow(/height must be greater than zero/);
    expect(() => allowedOffset(10, "ratio", 0)).toThrow(/greater than zero/);
    expect(() => allowedOffset(10, "distance", -1)).toThrow(/tolerance distance/);
    expect(() => plumbCheck(Number.NaN, 0, 0, "ratio", 500)).toThrow(/finite/);
  });
});

describe("plumb-check maths: effect of instrument tilt", () => {
  // Hand calculation: i = 30″, α = 40°, β = 60°
  //   tan 40° = 0.8390996312, sin 60° = 0.8660254038
  //   error = 30 × 0.8390996312 × 0.8660254038 = 30 × 0.7266816 = 21.80045″
  it("matches the hand calculation i·tanα·sinβ", () => {
    expect(tiltErrorApprox(30, 40, 60)).toBeCloseTo(21.8005, 3);
  });

  it("is largest when the tilt is across the sight (β = 90°) and zero along it (β = 0° or 180°)", () => {
    expect(tiltErrorApprox(20, 35, 90)).toBeCloseTo(20 * Math.tan((35 * Math.PI) / 180), 10);
    expect(Math.abs(tiltErrorApprox(20, 35, 0))).toBeLessThan(1e-12);
    expect(Math.abs(tiltErrorApprox(20, 35, 180))).toBeLessThan(1e-9);
    expect(Math.abs(tiltErrorApprox(20, 0, 90))).toBeLessThan(1e-12); // level sight: no effect
  });

  // Consistency: the rigorous vector solution (an independent route, no small-angle step)
  // agrees with the formula when i is small.
  it("agrees with the rigorous vector solution for small tilts", () => {
    for (const [i, a, b] of [
      [10, 30, 90],
      [20, 60, 45],
      [30, 40, 60],
      [5, -25, 130],
      [15, 75, 250],
    ]) {
      const approx = tiltErrorApprox(i, a, b);
      const exact = tiltErrorExact(i, a, b);
      // the neglected terms are of order (i·tanα) ≈ 1e-4 relative for these inputs
      expect(Math.abs(exact - approx)).toBeLessThan(1e-3 * Math.abs(approx));
      // and they vanish as the tilt shrinks: at i = 0.001″ the two agree to 1e-7 relative
      const small = tiltErrorApprox(0.001, a, b);
      expect(Math.abs(tiltErrorExact(0.001, a, b) - small)).toBeLessThan(1e-7 * Math.abs(small));
    }
  });

  it("shows the small-angle formula drifting for a large tilt", () => {
    const approx = tiltErrorApprox(3600, 60, 90); // 1° of tilt
    const exact = tiltErrorExact(3600, 60, 90);
    expect(Math.abs(exact - approx) / approx).toBeGreaterThan(1e-4);
  });

  it("flips sign for a point below the horizon and for the opposite tilt side", () => {
    expect(tiltErrorApprox(20, -30, 90)).toBeCloseTo(-tiltErrorApprox(20, 30, 90), 12);
    expect(tiltErrorApprox(20, 30, 270)).toBeCloseTo(-tiltErrorApprox(20, 30, 90), 12);
  });

  it("converts an angular error to a sideways displacement", () => {
    // 206264.806″ = 1 rad, so 1″ at 206264.806 m is 1 m
    expect(lateralDisplacement(1, 206264.80624709636)).toBeCloseTo(1, 9);
    expect(lateralDisplacement(0, 100)).toBe(0);
  });

  it("handles zero tilt and rejects impossible input", () => {
    expect(tiltErrorApprox(0, 45, 90)).toBe(0);
    expect(tiltErrorExact(0, 45, 90)).toBeCloseTo(0, 12);
    expect(() => tiltErrorApprox(-1, 45, 90)).toThrow(/cannot be negative/);
    expect(() => tiltErrorApprox(10, 90, 90)).toThrow(/between -90° and \+90°/);
    expect(() => tiltErrorApprox(10, 120, 90)).toThrow(UserError);
    expect(() => tiltErrorApprox(Number.NaN, 10, 90)).toThrow(/finite/);
  });
});

// ───────────────────────── The calculator object ─────────────────────────

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const calc = PLUMB_CHECK_CALCULATORS[0];

function kvValue(blocks: Block[], label: string): string {
  for (const b of blocks) {
    if (b.kind === "kv") {
      const row = b.rows.find((r) => r[0] === label);
      if (row) return row[1];
    }
  }
  throw new Error(`row "${label}" not found`);
}

const run = (over: Values) => calc.compute({ ...calc.example, ...over }, ctx);
const message = (over: Values): string => {
  try {
    run(over);
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError");
};

describe("plumb-check calculator: registration and contract", () => {
  it("is one calculator in the right group, findable by plumb / vertical / tilt", () => {
    expect(PLUMB_CHECK_CALCULATORS).toHaveLength(1);
    expect(calc.id).toBe("plumb-check");
    expect(calc.group).toBe("Cadastral, construction & mining");
    for (const w of ["plumb", "vertical", "tilt"]) expect(calc.keywords).toContain(w);
  });

  it("has an example for every field and valid select values", () => {
    for (const f of calc.fields) {
      expect(calc.example).toHaveProperty(f.key);
      if (f.type === "select") expect(f.options!.map((o) => o.value)).toContain(calc.example[f.key]);
    }
  });
});

describe("plumb-check calculator: structure plumb check", () => {
  // Same 3-4-5 hand calculation as above: H = 125 m, dx = +0.030, dy = -0.040 gives
  // d = 0.050 m, azimuth 180° - atan(0.75), 1 : 2500, allowed 125/1000 = 0.125 m.
  it("solves the worked example", () => {
    const r = calc.compute(calc.example, ctx);
    expect(kvValue(r.blocks, "Resultant out of plumb d (m)")).toBe("0.0500");
    expect(kvValue(r.blocks, "Resultant out of plumb d (mm)")).toBe("50.0");
    expect(kvValue(r.blocks, "Direction of lean (azimuth)")).toBe(ctx.ang(180 - (Math.atan(0.75) * 180) / Math.PI));
    expect(kvValue(r.blocks, "Ratio 1 : n (n = H / d)")).toBe("1 : 2500");
    expect(kvValue(r.blocks, "Allowed offset (m)")).toBe("0.1250");
    expect(kvValue(r.blocks, "Tolerance used")).toBe("40.0 %");
    expect(kvValue(r.blocks, "Result")).toBe("Passes");
    const checks = r.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items[0].pass).toBe(true);
    expect(JSON.stringify(r.blocks)).toContain("UNVERIFIED"); // the default tolerance is flagged on screen
  });

  it("fails against a tighter distance tolerance", () => {
    const r = run({ tolKind: "distance", tolValue: "0.04" });
    expect(kvValue(r.blocks, "Result")).toBe("Fails");
  });

  // Hand calculation in feet: H = 100 ft = 30.48 m; dx = 3 ft, dy = -4 ft gives d = 5 ft = 1.524 m; n = 100/5 = 20.
  it("converts international feet to metres", () => {
    const r = run({ unit: "ft", height: "100", dx: "3", dy: "-4", tolKind: "ratio", tolValue: "1000" });
    expect(kvValue(r.blocks, "Height H (m)")).toBe("30.480");
    expect(kvValue(r.blocks, "Resultant out of plumb d (m)")).toBe("1.5240");
    expect(kvValue(r.blocks, "Ratio 1 : n (n = H / d)")).toBe("1 : 20.0");
    expect(kvValue(r.blocks, "Result")).toBe("Fails");
  });

  // Axis azimuth 0 (north): along = north, across = to the right = east.
  it("accepts along/across offsets on an axis", () => {
    const r = run({ offsetMode: "axis", axisAz: "0 00 00", along: "0.030", across: "0.040" });
    expect(kvValue(r.blocks, "Offset of top, east dx (m)")).toBe("0.0400");
    expect(kvValue(r.blocks, "Offset of top, north dy (m)")).toBe("0.0300");
    expect(kvValue(r.blocks, "Resultant out of plumb d (m)")).toBe("0.0500");
    // the same lean on an axis rotated to 90°: along = east, across = south
    const r2 = run({ offsetMode: "axis", axisAz: "90", along: "0.040", across: "0.030" });
    expect(kvValue(r2.blocks, "Offset of top, east dx (m)")).toBe("0.0400");
    expect(kvValue(r2.blocks, "Offset of top, north dy (m)")).toBe("-0.0300");
  });

  it("copes with a perfectly plumb structure", () => {
    const r = run({ dx: "0", dy: "0" });
    expect(kvValue(r.blocks, "Direction of lean (azimuth)")).toContain("none");
    expect(kvValue(r.blocks, "Ratio 1 : n (n = H / d)")).toContain("perfectly plumb");
    expect(kvValue(r.blocks, "Result")).toBe("Passes");
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("warns about a huge lean", () => {
    const r = run({ dx: "20", dy: "0" });
    expect(r.blocks.some((b) => b.kind === "note" && /more than 10 %/.test(b.text))).toBe(true);
  });

  it("gives plain-sentence errors naming the field", () => {
    expect(message({ height: "abc" })).toMatch(/[Ss]tructure height.*not a number/);
    expect(message({ height: "" })).toBe("Enter the structure height.");
    expect(message({ height: "0" })).toMatch(/height must be greater than zero/);
    expect(message({ height: "-12" })).toMatch(/height must be greater than zero/);
    expect(message({ dx: "" })).toBe("Enter the east offset dx.");
    expect(message({ dy: "1,5x" })).toMatch(/north offset dy.*not a number/i);
    expect(message({ tolValue: "0" })).toMatch(/greater than zero/);
    expect(message({ offsetMode: "axis", axisAz: "north" })).toMatch(/^Axis azimuth:/);
    expect(message({ offsetMode: "axis", along: "" })).toBe("Enter the offset along the axis.");
  });
});

describe("plumb-check calculator: effect of instrument tilt", () => {
  // Hand calculation: i = 30″, α = 40°, β = 60° gives 30 × 0.8390996 × 0.8660254 = 21.80045″.
  // Sideways shift at 85 m: 85 × 21.80045″ × 4.848137e-6 rad/″ = 8.984 mm.
  it("solves the worked example", () => {
    const r = run({ task: "tilt" });
    expect(kvValue(r.blocks, "Error in horizontal angle, i·tanα·sinβ (″)")).toBe("21.80");
    expect(kvValue(r.blocks, "Largest possible error for this i and α (β = 90°) (″)")).toBe("25.17"); // 30 × tan 40° = 25.1730
    expect(kvValue(r.blocks, "Sideways shift of the pointing at that distance (mm)")).toBe("8.98");
    expect(kvValue(r.blocks, "Rigorous (no small-angle step) error (″)")).toBe("21.80");
    const table = r.blocks.find((b) => b.kind === "table");
    expect(table && table.kind === "table" && table.rows).toHaveLength(9);
    expect(table && table.kind === "table" && table.csvName).toBeTruthy();
    expect(JSON.stringify(r.blocks)).toContain("small-angle");
    expect(JSON.stringify(r.blocks)).toContain("Schofield");
    expect(JSON.stringify(r.blocks)).toContain("UNVERIFIED");
    expect(r.working!.some((l) => l.includes("i · tan α · sin β"))).toBe(true);
  });

  it("gives zero error for a level sight or a tilt along the sight", () => {
    expect(kvValue(run({ task: "tilt", tiltAlpha: "0" }).blocks, "Error in horizontal angle, i·tanα·sinβ (″)")).toBe("0.00");
    expect(kvValue(run({ task: "tilt", tiltBeta: "0" }).blocks, "Error in horizontal angle, i·tanα·sinβ (″)")).toBe("0.00");
  });

  it("warns when the small-angle formula is no longer good", () => {
    // 5° of tilt (18000″) on an 80° sight: the formula is several per cent away from the rigorous value
    const r = run({ task: "tilt", tiltI: "18000", tiltAlpha: "80", tiltBeta: "90" });
    expect(r.blocks.some((b) => b.kind === "note" && /rigorous value/.test(b.text))).toBe(true);
  });

  it("works with the distance left blank and with feet", () => {
    const blank = run({ task: "tilt", tiltDist: "" });
    expect(JSON.stringify(blank.blocks)).not.toContain("Sideways shift");
    const ft = run({ task: "tilt", unit: "ft", tiltDist: "100" }); // 100 ft = 30.48 m
    expect(kvValue(ft.blocks, "Horizontal distance to the point (m)")).toBe("30.480");
  });

  it("gives plain-sentence errors naming the field", () => {
    expect(message({ task: "tilt", tiltI: "" })).toBe("Enter the standing-axis tilt i (arc-seconds).");
    expect(message({ task: "tilt", tiltI: "-5" })).toMatch(/cannot be negative/);
    expect(message({ task: "tilt", tiltI: "ten" })).toMatch(/not a number/);
    expect(message({ task: "tilt", tiltAlpha: "95" })).toMatch(/between -90° and \+90°/);
    expect(message({ task: "tilt", tiltAlpha: "" })).toMatch(/^Vertical angle α:/);
    expect(message({ task: "tilt", tiltBeta: "x" })).toMatch(/^Angle β:/);
    expect(message({ task: "tilt", tiltDist: "-3" })).toMatch(/cannot be negative/);
    expect(message({ task: "other" })).toMatch(/Choose a task/);
  });
});

describe("plumb-check calculator: generic smoke checks", () => {
  for (const task of ["plumb", "tilt"]) {
    it(`example runs cleanly (${task})`, () => {
      const r = run({ task });
      expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
      expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
      expect(r.working && r.working.length > 0).toBe(true);
    });

    it(`empty input throws a clean message (${task})`, () => {
      const empty: Values = {};
      for (const f of calc.fields) {
        if (f.type === "textarea" || f.type === "text") empty[f.key] = "";
        else if (f.type === "checkbox") empty[f.key] = false;
        else empty[f.key] = calc.example[f.key];
      }
      empty.task = task;
      let text = "";
      try {
        text = JSON.stringify(calc.compute(empty, ctx));
      } catch (e) {
        expect(e).toBeInstanceOf(UserError);
        text = (e as Error).message;
      }
      expect(text).not.toMatch(/NaN|undefined|Infinity/);
    });
  }
});
