import { describe, expect, it } from "vitest";
import { formatAngle, UserError } from "../src/lib/angles";
import type { Block, Calculator, Ctx, Result, Values } from "../src/calculators/types";
import { HYDRO_A_CALCULATORS } from "../src/calculators/hydro-a";
import {
  S44_ORDERS, barCheck, convertDatum, correctDepth, crossLineStats, interpSeries, mackenzie, mackenzieWarnings,
  parseClock, reduceSounding, s44Thu, s44Tvu, sdSample, soundProfile, tideAtPoint,
} from "../src/lib/hydro-a";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const calc = (id: string): Calculator => {
  const c = HYDRO_A_CALCULATORS.find((x) => x.id === id);
  if (!c) throw new Error("missing calculator " + id);
  return c;
};
const run = (id: string, over: Values = {}): Result => {
  const c = calc(id);
  return c.compute({ ...c.example, ...over }, ctx);
};
const table = (r: Result, titlePart: string) =>
  r.blocks.find((b): b is Extract<Block, { kind: "table" }> => b.kind === "table" && (b.title ?? "").includes(titlePart))!;
const kvOf = (r: Result, key: string) => {
  for (const b of r.blocks) if (b.kind === "kv") for (const [k, v] of b.rows) if (k.startsWith(key)) return v;
  throw new Error("no kv " + key);
};
const errMsg = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError");
};
const near = (a: number, b: number, tol = 1e-9) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);

describe("generic smoke checks", () => {
  it("registers the five calculators in the right group", () => {
    expect(HYDRO_A_CALCULATORS.map((c) => c.id)).toEqual(["sounding-reduction", "tide-datum", "sound-velocity", "iho-s44", "cross-line"]);
    HYDRO_A_CALCULATORS.forEach((c) => {
      expect(c.group).toBe("Hydrographic surveying");
      expect(c.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      c.fields.forEach((f) => {
        expect(c.example).toHaveProperty(f.key);
        if (f.type === "select") expect(f.options!.map((o) => o.value)).toContain(c.example[f.key]);
      });
    });
  });

  // every select mode of every calculator is run with its example inputs
  const modeCases: [string, Values][] = [
    ["sounding-reduction", {}],
    ["tide-datum", { task: "tide" }],
    ["tide-datum", { task: "datum" }],
    ["tide-datum", { task: "tide", posMode: "distance" }],
    ["sound-velocity", { mode: "profile" }],
    ["sound-velocity", { mode: "mackenzie" }],
    ["sound-velocity", { mode: "bar" }],
    ["sound-velocity", { mode: "depth" }],
    ["iho-s44", {}],
    ["cross-line", {}],
    ["cross-line", { root2: true }],
  ];
  modeCases.forEach(([id, over]) => {
    it(`${id} ${JSON.stringify(over)}: example runs cleanly`, () => {
      const r = run(id, over);
      expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
      expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
      expect(r.working && r.working.length).toBeGreaterThan(0);
    });
    it(`${id} ${JSON.stringify(over)}: empty input gives a clean message`, () => {
      const c = calc(id);
      const v: Values = { ...c.example, ...over };
      c.fields.forEach((f) => {
        if (f.type === "textarea" || f.type === "text") v[f.key] = "";
        if (f.type === "checkbox") v[f.key] = false;
      });
      try {
        const r = c.compute(v, ctx);
        expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
      } catch (e) {
        expect(e).toBeInstanceOf(UserError);
        expect((e as Error).message).not.toMatch(/NaN|undefined/);
        expect((e as Error).message.length).toBeGreaterThan(10);
      }
    });
  });
});

describe("sounding-reduction", () => {
  // Hand calculation. draft 0.45, squat 0.10, settlement 0.05, reading 5.20, tide 1.30, heave +0.10:
  //   depth below surface = 5.20 + 0.45 + 0.10 + 0.05 − 0.10 = 5.70
  //   reduced depth = 5.70 − 1.30 = 4.40 ; seabed height = −4.40
  // Drying case: reading 3.00, tide 4.00, no heave: 3.00 + 0.60 = 3.60 ; 3.60 − 4.00 = −0.40 ; height +0.40
  it("matches the hand calculation", () => {
    const a = reduceSounding({ draft: 0.45, squat: 0.1, settlement: 0.05, reading: 5.2, tide: 1.3, heave: 0.1 });
    near(a.depthBelowSurface, 5.7);
    near(a.reducedDepth!, 4.4);
    near(a.seabedHeight!, -4.4);
    const b = reduceSounding({ draft: 0.45, squat: 0.1, settlement: 0.05, reading: 3.0, tide: 4.0, heave: 0 });
    near(b.reducedDepth!, -0.4);
    expect(b.drying).toBe(true);
    near(b.seabedHeight!, 0.4);
  });

  it("calculator table shows the same numbers and warns about drying and a missing tide", () => {
    const r = run("sounding-reduction", { rows: "A, 5.20, 1.30, 0.10\nB, 3.00, 4.00\nC, 4.00" });
    const t = table(r, "Reduced soundings");
    expect(t.rows[0][8]).toBe("4.400");
    expect(t.rows[0][9]).toBe("-4.400");
    expect(t.rows[1][8]).toBe("-0.400");
    expect(t.rows[2][7]).toBe("missing");
    expect(t.rows[2][8]).toBe("–");
    const notes = r.blocks.filter((b) => b.kind === "note").map((b) => (b as { text: string }).text).join(" ");
    expect(notes).toMatch(/Tide is missing/);
    expect(notes).toMatch(/dries above chart datum/);
  });

  it("consistency: reduced depth + tide − constants + heave returns the reading", () => {
    const i = { draft: 0.3, squat: 0.2, settlement: 0.1, reading: 7.77, tide: 2.2, heave: -0.15 };
    const r = reduceSounding(i);
    near(r.reducedDepth! + i.tide - i.draft - i.squat - i.settlement + i.heave, i.reading, 1e-12);
  });

  it("edge cases and plain errors", () => {
    expect(errMsg(() => run("sounding-reduction", { squat: "-0.1" }))).toMatch(/Squat.*zero or more/);
    expect(errMsg(() => run("sounding-reduction", { draft: "abc" }))).toMatch(/Transducer draft.*not a number/);
    expect(errMsg(() => run("sounding-reduction", { rows: "" }))).toMatch(/empty/);
    expect(errMsg(() => run("sounding-reduction", { rows: "A, 5.2, 1.3\nB, 4x, 1.3" }))).toMatch(/Line 2.*not a number/);
    expect(errMsg(() => run("sounding-reduction", { rows: "A" }))).toMatch(/Line 1/);
    expect(errMsg(() => run("sounding-reduction", { rows: "A, -3, 1" }))).toMatch(/Line 1.*zero or more/);
    const zero = run("sounding-reduction", { draft: "0", squat: "0", settlement: "0", rows: "Z, 0, 0" });
    expect(table(zero, "Reduced").rows[0][8]).toBe("0.000");
  });
});

describe("tide-datum", () => {
  const g = [
    { t: parseClock("06:00", "x"), a: 1.0, b: 1.4 },
    { t: parseClock("07:00", "x"), a: 1.6, b: 2.0 },
  ];
  // Hand calculation. At 06:30 gauge A = 1.00 + 0.5 × 0.60 = 1.30, gauge B = 1.40 + 0.5 × 0.60 = 1.70.
  // Fraction 0.25 from A: h = 1.30 + 0.25 × (1.70 − 1.30) = 1.40.
  it("interpolates in time and space (hand calculation)", () => {
    const r = tideAtPoint(g, parseClock("06:30", "x"), 0.25, 0, false)!;
    near(r.hA, 1.3);
    near(r.hB, 1.7);
    near(r.h, 1.4);
  });

  // Lag 20 min, f = 0.5, t = 06:30: A is read at 06:20 (1.00 + 0.6 × 20/60 = 1.20),
  // B is read at 06:40 (1.40 + 0.6 × 40/60 = 1.80); h = 0.5 × 1.20 + 0.5 × 1.80 = 1.50.
  it("applies a co-tidal lag", () => {
    near(tideAtPoint(g, parseClock("06:30", "x"), 0.5, 20, false)!.h, 1.5);
  });

  it("refuses times outside the record unless extrapolation is allowed", () => {
    const t = parseClock("07:30", "x");
    expect(tideAtPoint(g, t, 0.25, 0, false)).toBeNull();
    // extrapolated: A = 1.60 + 0.3 = 1.90, B = 2.00 + 0.3 = 2.30, h = 1.90 + 0.25 × 0.40 = 2.00
    const e = tideAtPoint(g, t, 0.25, 0, true)!;
    near(e.h, 2.0);
    expect(e.extrapolated).toBe(true);
    expect(interpSeries([0, 1], [0, 2], 0.5, false)!.value).toBe(1);
  });

  it("calculator: error names the line; extrapolation produces a warning", () => {
    const m = errMsg(() => run("tide-datum", { times: "06:20\n09:30" }));
    expect(m).toMatch(/Line 2/);
    expect(m).toMatch(/allow extrapolation/);
    const r = run("tide-datum", { times: "06:20\n09:30", extrap: true });
    expect(JSON.stringify(r)).toMatch(/extrapolated/);
    // at fraction 0.35 and 06:20 the example gauges give A = 0.62 + (0.23/3) = 0.696667, B = 0.70 + 0.23/3 = 0.776667
    const first = table(run("tide-datum"), "Tide at each").rows[0];
    expect(first[0]).toBe("06:20");
    near(Number(first[3]), 0.65 * (0.62 + 0.23 / 3) + 0.35 * (0.7 + 0.23 / 3), 1e-3);
  });

  it("distances give the same fraction as the equivalent fraction", () => {
    const a = table(run("tide-datum", { posMode: "fraction", fraction: "0.35" }), "Tide at each").rows;
    const b = table(run("tide-datum", { posMode: "distance", distA: "3500", distB: "6500" }), "Tide at each").rows;
    expect(b).toEqual(a);
  });

  it("datum conversion round trip and sign convention", () => {
    // new = old + offset. CD→MSL offset −0.76, MSL→local +3.214: 1.45 above CD = 0.69 above MSL = 3.904 above local.
    near(convertDatum(1.45, "cd", "msl", -0.76, 3.214), 0.69);
    near(convertDatum(1.45, "cd", "local", -0.76, 3.214), 3.904);
    near(convertDatum(3.904, "local", "cd", -0.76, 3.214), 1.45);
    for (const a of ["cd", "msl", "local"] as const)
      for (const b of ["cd", "msl", "local"] as const)
        near(convertDatum(convertDatum(2.5, a, b, 0.31, -1.2), b, a, 0.31, -1.2), 2.5, 1e-12);
    const r = run("tide-datum", { task: "datum" });
    expect(table(r, "Converted").rows[0][2]).toBe("3.904");
  });

  it("bad input: line numbers, times, position, too few records", () => {
    expect(errMsg(() => run("tide-datum", { gauge: "06:00, 1, 2" }))).toMatch(/at least two lines/);
    expect(errMsg(() => run("tide-datum", { gauge: "06:00, 1, 2\n05:00, 1, 2" }))).toMatch(/Line 2.*increase/);
    expect(errMsg(() => run("tide-datum", { gauge: "06:00, 1, 2\n6h, 1, 2" }))).toMatch(/Line 2.*hh:mm/);
    expect(errMsg(() => run("tide-datum", { gauge: "06:00, 1\n07:00, 1, 2" }))).toMatch(/Line 1/);
    expect(errMsg(() => run("tide-datum", { fraction: "1.5" }))).toMatch(/between 0/);
    expect(errMsg(() => run("tide-datum", { fraction: "" }))).toMatch(/Position fraction/);
    expect(errMsg(() => run("tide-datum", { posMode: "distance", distA: "0", distB: "0" }))).toMatch(/cannot both be zero/);
    expect(errMsg(() => run("tide-datum", { times: "25:00" }))).toMatch(/Line 1.*24-hour/);
    expect(errMsg(() => run("tide-datum", { task: "datum", heights: "A, x" }))).toMatch(/Line 1.*not a number/);
    expect(errMsg(() => run("tide-datum", { task: "datum", off1: "" }))).toMatch(/Offset CD/);
  });
});

describe("sound-velocity", () => {
  // Profile 0 m 1500, 10 m 1510, 20 m 1520. Layer speeds 1505 and 1515.
  // t1 = 10/1505, t2 = 10/1515, c = 20 / (t1 + t2); 1/1505 = 6.64452e-4, 1/1515 = 6.60066e-4, sum × 10 = 0.0132452, c = 1509.983
  it("harmonic mean from a profile (hand calculation)", () => {
    const p = soundProfile([0, 10, 20], [1500, 1510, 1520]);
    const t = 10 / 1505 + 10 / 1515;
    near(p.totalTime, t, 1e-15);
    near(p.meanSpeed, 20 / t, 1e-9);
    near(p.meanSpeed, 1509.9834, 1e-3);
    near(p.layers[0].cumTime, 10 / 1505, 1e-15);
  });

  it("constant-speed profile returns that speed; added surface point when profile starts below 0", () => {
    const p = soundProfile([2, 5, 9], [1480, 1480, 1480]);
    near(p.meanSpeed, 1480, 1e-9);
    expect(p.addedSurfacePoint).toBe(true);
    near(p.totalDepth, 9);
    near(p.totalTime, 9 / 1480, 1e-15);
  });

  // Published check value for Mackenzie (1981): T = 25 °C, S = 35, D = 1000 m gives 1550.744 m/s
  // (quoted in a university lecture note reproducing the equation). Independent route: written out term by term:
  // 1448.96 + 114.775 − 33.15 + 3.709375 + 0 + 16.30 + 0.1675 − 0 − 0.0178475 = 1550.7440275
  it("Mackenzie reproduces the published check value", () => {
    near(mackenzie(25, 35, 1000), 1550.744, 5e-4);
    near(mackenzie(25, 35, 1000), 1550.7440275, 1e-9);
    // T = 0, S = 35, D = 0 leaves only the constant term
    near(mackenzie(0, 35, 0), 1448.96, 1e-12);
    // salinity term at T = 0, D = 0: +1.340 per ppt
    near(mackenzie(0, 36, 0) - mackenzie(0, 35, 0), 1.34, 1e-12);
  });

  it("Mackenzie warns outside the paper's range", () => {
    expect(mackenzieWarnings(25, 35, 1000)).toEqual([]);
    expect(mackenzieWarnings(35, 5, 9000).length).toBe(3);
    const r = run("sound-velocity", { mode: "mackenzie", samples: "Lagoon, 29, 2, 1" });
    expect(JSON.stringify(r)).toMatch(/Outside the stated range/);
    expect(JSON.stringify(r)).toMatch(/UNVERIFIED/);
  });

  // Bar check by hand: 1500 × 10.00 / 9.80 = 1530.6122449; factor = 1.0204082; +2.0408 %
  it("bar check (hand calculation) and round trip with depth correction", () => {
    const b = barCheck(10, 1500, 9.8);
    near(b.cTrue, 1530.6122449, 1e-6);
    near(b.factor, 1.0204081633, 1e-9);
    near(b.percent, 2.0408163, 1e-6);
    // the corrected sounder reading on the bar must equal the bar depth
    near(correctDepth(9.8, 1500, b.cTrue), 10, 1e-12);
    // forward and back
    near(correctDepth(correctDepth(7.5, 1500, 1522.4), 1522.4, 1500), 7.5, 1e-12);
    // 7.5 × 1522.4 / 1500 = 7.612
    near(correctDepth(7.5, 1500, 1522.4), 7.612, 1e-9);
    const r = run("sound-velocity", { mode: "bar", barDepth: "10", barAssumed: "1500", barMeasured: "9.8" });
    expect(kvOf(r, "True sound speed")).toBe("1530.612 m/s");
    expect(kvOf(r, "Percentage correction")).toBe("+2.041 %");
  });

  it("calculator errors name the line or field", () => {
    expect(errMsg(() => run("sound-velocity", { mode: "profile", profile: "0, 1500\n5, 1500\n4, 1500" }))).toMatch(/Line 3.*increase/);
    expect(errMsg(() => run("sound-velocity", { mode: "profile", profile: "0, 1500" }))).toMatch(/at least two/);
    expect(errMsg(() => run("sound-velocity", { mode: "profile", profile: "0, 1500\n5, abc" }))).toMatch(/Line 2.*not a number/);
    expect(errMsg(() => run("sound-velocity", { mode: "profile", profile: "0, 0\n5, 1500" }))).toMatch(/Line 1.*greater than zero/);
    expect(errMsg(() => run("sound-velocity", { mode: "mackenzie", samples: "20, 35" }))).toMatch(/Line 1/);
    expect(errMsg(() => run("sound-velocity", { mode: "bar", barMeasured: "0" }))).toMatch(/Measured depth.*greater than zero/);
    expect(errMsg(() => run("sound-velocity", { mode: "depth", dcTrue: "-5" }))).toMatch(/True sound speed/);
    expect(errMsg(() => run("sound-velocity", { mode: "depth", dcDepths: "A, -2" }))).toMatch(/Line 1/);
  });
});

describe("iho-s44", () => {
  // Hand calculations from the S-44 formula TVU = √(a² + (b d)²):
  //   Special, d = 20: √(0.0625 + 0.15²) = √0.085 = 0.2915476
  //   Exclusive, d = 50: √(0.0225 + 0.375²) = √0.163125 = 0.4038873
  //   Order 2, d = 5: √(1 + 0.115²) = 1.0065982
  // (These also agree with a published table of limits: 0.29 m, 0.40 m, 1.01 m.)
  it("TVU matches hand calculations", () => {
    near(s44Tvu("special", 20), Math.sqrt(0.085), 1e-12);
    near(s44Tvu("exclusive", 50), Math.sqrt(0.163125), 1e-12);
    near(s44Tvu("2", 5), Math.sqrt(1 + 0.115 * 0.115), 1e-12);
    near(s44Tvu("1a1b", 0), 0.5, 1e-12);
  });

  it("THU is fixed or fixed + percentage of depth", () => {
    near(s44Thu("exclusive", 80), 1);
    near(s44Thu("special", 80), 2);
    near(s44Thu("1a1b", 20), 6);
    near(s44Thu("2", 50), 25);
  });

  it("holds the four orders with the expected parameters", () => {
    expect(S44_ORDERS.map((o) => [o.a, o.b])).toEqual([[0.15, 0.0075], [0.25, 0.0075], [0.5, 0.013], [1.0, 0.023]]);
  });

  it("calculator: pass/fail and tables", () => {
    const r = run("iho-s44");
    const lim = Math.sqrt(0.0625 + (0.0075 * 12.5) ** 2);
    expect(kvOf(r, "Maximum allowable TVU")).toBe(`${lim.toFixed(3)} m`);
    expect(kvOf(r, "Maximum allowable THU")).toBe("2.000 m");
    const checks = r.blocks.find((b) => b.kind === "checks") as Extract<Block, { kind: "checks" }>;
    expect(checks.items.map((i) => i.pass)).toEqual([false, true]); // 0.31 > 0.2937, 1.4 <= 2
    expect(table(r, "All orders").rows.length).toBe(4);
    expect(table(r, "your depths").rows.length).toBe(6);
    const ok = run("iho-s44", { achTvu: "0.20", achThu: "" });
    expect((ok.blocks.find((b) => b.kind === "checks") as Extract<Block, { kind: "checks" }>).items.map((i) => i.pass)).toEqual([true]);
    expect(JSON.stringify(run("iho-s44", { achTvu: "", achThu: "" }))).toMatch(/Type an achieved TVU/);
  });

  it("round trip: a TVU equal to the limit passes, just above fails", () => {
    const lim = s44Tvu("1a1b", 30);
    const p = run("iho-s44", { depth: "30", order: "1a1b", achTvu: String(lim), achThu: "" });
    expect((p.blocks.find((b) => b.kind === "checks") as Extract<Block, { kind: "checks" }>).items[0].pass).toBe(true);
    const f = run("iho-s44", { depth: "30", order: "1a1b", achTvu: String(lim + 0.01), achThu: "" });
    expect((f.blocks.find((b) => b.kind === "checks") as Extract<Block, { kind: "checks" }>).items[0].pass).toBe(false);
  });

  it("plain errors", () => {
    expect(errMsg(() => run("iho-s44", { depth: "-3" }))).toMatch(/Depth.*zero or more/);
    expect(errMsg(() => run("iho-s44", { depth: "" }))).toMatch(/Depth/);
    expect(errMsg(() => run("iho-s44", { achTvu: "abc" }))).toMatch(/Achieved TVU.*not a number/);
    expect(errMsg(() => run("iho-s44", { depths: "5\n10\nx" }))).toMatch(/Line 3.*not a number/);
    expect(errMsg(() => s44Tvu("special", -1))).toMatch(/Depth/);
    expect(errMsg(() => s44Tvu("nope", 1))).toMatch(/Unknown IHO order/);
  });
});

describe("cross-line", () => {
  // Hand calculation, main 10, 20, 30, 40 and cross 10.1, 19.8, 30.3, 39.6:
  //   differences −0.1, +0.2, −0.3, +0.4 ; mean = 0.2/4 = 0.05
  //   Σ(d − mean)² = 0.0225 + 0.0225 + 0.1225 + 0.1225 = 0.29 ; SD = √(0.29/3) = 0.3109126
  //   RMS = √((0.01 + 0.04 + 0.09 + 0.16)/4) = √0.075 = 0.2738613 ; max |d| = 0.4
  //   Special limits at the mean depth: 40 m crossing has mean depth 39.8, limit √(0.0625 + 0.2985²) = 0.38937 < 0.4 → fails
  const main = [10, 20, 30, 40], cross = [10.1, 19.8, 30.3, 39.6];
  it("statistics match the hand calculation", () => {
    const s = crossLineStats(main, cross, "special", false);
    near(s.mean, 0.05, 1e-12);
    near(s.sd, Math.sqrt(0.29 / 3), 1e-12);
    near(s.rms, Math.sqrt(0.075), 1e-12);
    near(s.maxAbs, 0.4, 1e-12);
    expect(s.rows.map((r) => r.pass)).toEqual([true, true, true, false]);
    near(s.percentWithin, 75);
    near(s.rows[3].limit, Math.sqrt(0.0625 + (0.0075 * 39.8) ** 2), 1e-12);
  });

  it("√2 allowance multiplies the limit and changes the verdict", () => {
    const s = crossLineStats(main, cross, "special", true);
    near(s.rows[3].limit, Math.SQRT2 * Math.sqrt(0.0625 + (0.0075 * 39.8) ** 2), 1e-12);
    near(s.percentWithin, 100);
    const r = run("cross-line", { root2: true });
    expect(kvOf(r, "Rule applied")).toMatch(/√2/);
    expect(run("cross-line", { root2: false }).working!.join(" ")).toMatch(/no √2 allowance/);
  });

  it("consistency: identical depths give zero statistics; swapping main and cross flips the bias sign", () => {
    const z = crossLineStats([5, 6, 7], [5, 6, 7], "2", false);
    expect([z.mean, z.sd, z.rms, z.maxAbs, z.percentWithin]).toEqual([0, 0, 0, 0, 100]);
    const a = crossLineStats(main, cross, "special", false), b = crossLineStats(cross, main, "special", false);
    near(a.mean, -b.mean, 1e-12);
    near(a.sd, b.sd, 1e-12);
    near(sdSample([1, 2, 3, 4]), Math.sqrt(5 / 3), 1e-12);
  });

  it("uses the same S-44 function as iho-s44 and flags failing crossings", () => {
    const r = run("cross-line");
    const t = table(r, "Crossings");
    expect(t.rows.length).toBe(8);
    const failIds = t.rows.filter((x) => x[6] === "FAIL").map((x) => x[0]);
    expect(failIds).toEqual(["X4", "X6"]);
    expect(JSON.stringify(r)).toMatch(/Crossings outside the limit: X4/);
    // the limit shown for X1 is exactly s44Tvu("special", mean depth)
    expect(t.rows[0][5]).toBe(s44Tvu("special", (8.42 + 8.35) / 2).toFixed(3));
    expect(kvOf(r, "Within the limit")).toBe("75.0 % (6 of 8)");
  });

  it("plain errors", () => {
    expect(errMsg(() => run("cross-line", { rows: "8.4, 8.3" }))).toMatch(/at least two crossings/);
    expect(errMsg(() => run("cross-line", { rows: "8.4, 8.3\n9" }))).toMatch(/Line 2/);
    expect(errMsg(() => run("cross-line", { rows: "8.4, 8.3\n9, x" }))).toMatch(/Line 2.*not a number/);
    expect(errMsg(() => run("cross-line", { rows: "8.4, 8.3\n-9, 9" }))).toMatch(/Line 2.*zero or more/);
    expect(errMsg(() => run("cross-line", { rows: "" }))).toMatch(/empty/);
    expect(errMsg(() => crossLineStats([1], [1], "special", false))).toMatch(/at least two/i);
  });
});
