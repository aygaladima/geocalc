import { describe, expect, it } from "vitest";
import { DEG, RAD, UserError, formatAngle, norm180, norm360, parseAngle } from "../src/lib/angles";
import type { Ctx, Calculator } from "../src/calculators/types";
import { MINING_ASTRO_CALCULATORS } from "../src/calculators/mining-astro";
import {
  apparentDip,
  planeFromThreePoints,
  solveWeisbachTriangle,
  trueDipFromApparent,
  weisbachTransfer,
} from "../src/lib/mining-astro";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const byId = (id: string): Calculator => {
  const c = MINING_ASTRO_CALCULATORS.find((x) => x.id === id);
  if (!c) throw new Error("missing calculator " + id);
  return c;
};
const kvValue = (res: ReturnType<Calculator["compute"]>, label: string): string => {
  for (const b of res.blocks) if (b.kind === "kv") for (const [k, val] of b.rows) if (k.startsWith(label)) return val;
  throw new Error("no kv row " + label);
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

// ───────────── generic smoke checks (every calculator of this stage) ─────────────
describe("smoke checks", () => {
  const expected: Record<string, string> = {
    weisbach: "Cadastral, construction & mining",
    "dip-strike": "Cadastral, construction & mining",
  };
  it("registers the finished calculators with the right ids and groups", () => {
    const ids = MINING_ASTRO_CALCULATORS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of MINING_ASTRO_CALCULATORS) {
      expect(c.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      if (expected[c.id]) expect(c.group).toBe(expected[c.id]);
    }
    for (const id of Object.keys(expected)) expect(ids).toContain(id);
  });
  for (const calc of MINING_ASTRO_CALCULATORS) {
    describe(calc.id, () => {
      it("example has every field key and valid select values", () => {
        for (const f of calc.fields) {
          expect(Object.prototype.hasOwnProperty.call(calc.example, f.key)).toBe(true);
          if (f.type === "select") expect(f.options!.map((o) => o.value)).toContain(calc.example[f.key]);
        }
      });
      it("example runs, has a kv or table block, working, and no NaN/undefined/Infinity", () => {
        const res = calc.compute(calc.example, ctx);
        expect(res.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
        expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
        expect(res.working && res.working.length).toBeGreaterThan(0);
      });
      it("empty input throws a plain UserError (or returns clean output)", () => {
        const v: Record<string, string | boolean> = { ...calc.example };
        for (const f of calc.fields) {
          if (f.type === "textarea" || f.type === "text") v[f.key] = "";
          if (f.type === "checkbox") v[f.key] = false;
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
  }
});

// ───────────── weisbach ─────────────
const pol = (az: number, d: number): [number, number] => [d * Math.sin(az * DEG), d * Math.cos(az * DEG)];
const az2 = (p: [number, number], q: [number, number]) => norm360(Math.atan2(q[0] - p[0], q[1] - p[1]) * RAD);
const dist2 = (p: [number, number], q: [number, number]) => Math.hypot(q[0] - p[0], q[1] - p[1]);

/** Observations an instrument at C would make of wires A, B and a reference object RO (from coordinates only). */
function observe(C: [number, number], A: [number, number], B: [number, number], RO: [number, number]) {
  return {
    gammaDeg: norm180(az2(C, B) - az2(C, A)),
    a: dist2(C, B),
    b: dist2(C, A),
    azRefDeg: az2(C, RO),
    angRefToADeg: norm360(az2(C, A) - az2(C, RO)),
  };
}

describe("weisbach: lib", () => {
  it("matches the published lecture example (MINE 512 Lecture 5-6): γ = 7′34″, a = 5.77, b = 2.50 gives 5′47″", () => {
    // Source: MINE 512, Lecture 5/6, "Survey Control Methods in Mining", worked example (Scribd 749078036):
    // wires Y (2.50 m) and X (5.77 m) seen from B, Weisbach angle 7′34″, XY = 3.27 m, small angle = 5′47″.
    // Here a = CB = 5.77 (far wire), b = CA = 2.50 (near wire). c from the cosine rule (3.2700 m, shown as 3.27 in the notes).
    const gamma = (7 + 34 / 60) / 60;
    const a = 5.77, b = 2.5;
    const c = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(gamma * DEG));
    const t = solveWeisbachTriangle(c, { gammaDeg: gamma, a, b }, "Test");
    expect(t.betaDeg * 3600).toBeCloseTo(5 * 60 + 47, 0); // within 0.5″ of 347″ (computed 347.1″)
    expect(Math.abs(t.closureSec)).toBeLessThan(1e-6);
    expect(t.nearWire).toBe("A");
    // Hand check: sin β = (2.50 / 3.27) · sin 7′34″ = 0.76453 · 2.2010e-3 = 1.6827e-3 rad = 347.1″.
  });

  it("recovers the wire-line azimuth and the underground line to 1 arc-second from known coordinates", () => {
    let n = 0;
    for (let azAB = 5; azAB < 360; azAB += 41) {
      for (const sideSurface of [-1, 1]) {
        for (const lateral of [0.011, -0.016]) {
          const c = 3.25;
          const A: [number, number] = [1000, 2000];
          const dAB = pol(azAB, c);
          const B: [number, number] = [A[0] + dAB[0], A[1] + dAB[1]];
          const perp = pol(azAB + 90, lateral);
          // surface instrument behind A (nearer to A), underground instrument beyond B (nearer to B)
          const back = pol(azAB + 180, 2.8);
          const C1: [number, number] = [A[0] + back[0] + perp[0], A[1] + back[1] + perp[1]];
          const fwd = pol(azAB, c + 2.45);
          const C2: [number, number] = [A[0] + fwd[0] - perp[0], A[1] + fwd[1] - perp[1]];
          const RO1 = [C1[0] + pol(azAB + 80 * sideSurface, 90)[0], C1[1] + pol(azAB + 80 * sideSurface, 90)[1]] as [number, number];
          const RO2 = [C2[0] + pol(azAB - 100 * sideSurface, 40)[0], C2[1] + pol(azAB - 100 * sideSurface, 40)[1]] as [number, number];
          const o1 = observe(C1, A, B, RO1);
          const o2 = observe(C2, A, B, RO2);
          const r = weisbachTransfer({
            c,
            tolSec: 1,
            surface: o1,
            under: { gammaDeg: o2.gammaDeg, a: o2.a, b: o2.b, angRefToADeg: o2.angRefToADeg },
          });
          expect(Math.abs(norm180(r.azAB - azAB)) * 3600).toBeLessThan(0.001);
          expect(Math.abs(norm180(r.azRef2 - o2.azRefDeg)) * 3600).toBeLessThan(0.001);
          expect(r.surfaceClosureOk && r.underClosureOk).toBe(true);
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(20);
  });

  it("parts add up: α + β + γ = 180° for exact observations", () => {
    const t = solveWeisbachTriangle(3.25, { gammaDeg: 0.12, a: 6.05, b: 2.8 }, "Test");
    expect(t.alphaDeg + t.betaDeg + t.gammaDeg).toBeCloseTo(180, 5);
  });

  it("γ = 0 (wires exactly in line) gives the line azimuth without error", () => {
    const r = weisbachTransfer({
      c: 3,
      tolSec: 10,
      surface: { gammaDeg: 0, a: 5, b: 2, azRefDeg: 90, angRefToADeg: 30 },
      under: { gammaDeg: 0, a: 2, b: 5, angRefToADeg: 10 },
    });
    expect(r.azAB).toBeCloseTo(120, 9); // C→A = 120°, A is nearer, so the line continues to B in the same direction
    expect(r.azRef2).toBeCloseTo(norm360(120 - 180 - 10), 9);
  });

  it("flags a triangle that does not close", () => {
    const base = { gammaDeg: 0.12, a: 6.05, b: 2.8 };
    const t = solveWeisbachTriangle(3.25, { ...base, a: 6.2 }, "Test");
    expect(Math.abs(t.closureSec)).toBeGreaterThan(10);
  });

  it("refuses impossible or silly geometry with plain sentences", () => {
    expect(errMsg(() => solveWeisbachTriangle(1, { gammaDeg: 5, a: 50, b: 49 }, "Surface set-up"))).toMatch(/more than 1/);
    expect(errMsg(() => solveWeisbachTriangle(3, { gammaDeg: 20, a: 6, b: 3 }, "Surface set-up"))).toMatch(/too large/);
    expect(errMsg(() => solveWeisbachTriangle(3, { gammaDeg: 0.1, a: 4, b: 4 }, "Underground set-up"))).toMatch(/a and b are equal/);
    expect(errMsg(() => solveWeisbachTriangle(0, { gammaDeg: 0.1, a: 4, b: 3 }, "Surface set-up"))).toMatch(/greater than zero/);
    expect(errMsg(() => solveWeisbachTriangle(3, { gammaDeg: 0.1, a: -4, b: 3 }, "Surface set-up"))).toMatch(/Surface set-up/);
  });
});

describe("weisbach: calculator", () => {
  const calc = byId("weisbach");
  it("example gives the wire azimuth 123°27′24″ and underground line 300°36′00″ (to the rounding of the typed data)", () => {
    const e = calc.example as Record<string, string>;
    const r = weisbachTransfer({
      c: Number(e.c),
      tolSec: Number(e.tol),
      surface: { gammaDeg: parseAngle(e.sGamma), a: Number(e.sA), b: Number(e.sB), azRefDeg: parseAngle(e.sAzRef), angRefToADeg: parseAngle(e.sAng) },
      under: { gammaDeg: parseAngle(e.uGamma), a: Number(e.uA), b: Number(e.uB), angRefToADeg: parseAngle(e.uAng) },
    });
    expect(Math.abs(r.azAB - (123 + 27 / 60 + 24 / 3600)) * 3600).toBeLessThan(5);
    expect(Math.abs(r.azRef2 - (300 + 36 / 60)) * 3600).toBeLessThan(6);
    const res = calc.compute(calc.example, ctx);
    expect(kvValue(res, "Azimuth of wire line A")).toMatch(/^123°27′/);
    expect(res.blocks.some((b) => b.kind === "plot")).toBe(true);
    const checks = res.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items.slice(0, 2).every((i) => i.pass)).toBe(true);
  });
  it("shows a warning note when the triangle is poorly shaped", () => {
    const res = calc.compute({ ...calc.example, sGamma: "1 00 00", sA: "6.050", sB: "2.800" }, ctx);
    expect(res.blocks.some((b) => b.kind === "note" && b.tone === "warn")).toBe(true);
  });
  it("plain-sentence errors name the field", () => {
    expect(errMsg(() => calc.compute({ ...calc.example, c: "abc" }, ctx))).toMatch(/Wire separation c.*not a number/);
    expect(errMsg(() => calc.compute({ ...calc.example, uAng: "xx" }, ctx))).toMatch(/Underground angle reference object to wire A/);
    expect(errMsg(() => calc.compute({ ...calc.example, sA: "60", sB: "59", sGamma: "5" }, ctx))).toMatch(/Surface set-up.*more than 1/);
    expect(errMsg(() => calc.compute({ ...calc.example, tol: "0" }, ctx))).toMatch(/tolerance/);
  });
});

// ───────────── dip-strike ─────────────
/** Three points on the plane with the given strike (right-hand rule), dip, through (e0, n0, z0). */
function pointsOnPlane(strike: number, dip: number, e0 = 335000, n0 = 713000, z0 = 120) {
  const dd = strike + 90;
  const z = (e: number, n: number) => z0 - Math.tan(dip * DEG) * ((e - e0) * Math.sin(dd * DEG) + (n - n0) * Math.cos(dd * DEG));
  const xy: [number, number][] = [[e0, n0], [e0 + 310, n0 - 120], [e0 + 90, n0 + 280]];
  return xy.map(([e, n], i) => ({ name: `BH-${i + 1}`, e, n, z: z(e, n) }));
}

describe("dip-strike: lib", () => {
  it("hand calculation: (0,0,0), (100,0,0), (0,100,−10)", () => {
    // v1 = (100, 0, 0), v2 = (0, 100, −10). n = v1 × v2 = (0·(−10) − 0·100, 0·0 − 100·(−10), 100·100 − 0) = (0, 1000, 10000).
    // nz > 0 already. Fall per metre = (nx/nz, ny/nz) = (0, 0.1): bed falls northward, so dip direction 0°,
    // dip = atan(0.1) = 5.710593°, strike = 0° − 90° = 270° (facing west, the bed dips to the right = north).
    const p = planeFromThreePoints([
      { name: "A", e: 0, n: 0, z: 0 },
      { name: "B", e: 100, n: 0, z: 0 },
      { name: "C", e: 0, n: 100, z: -10 },
    ]);
    expect(p.flat).toBe(false);
    expect(p.dipDeg).toBeCloseTo(Math.atan(0.1) * RAD, 10);
    expect(p.dipDirDeg).toBeCloseTo(0, 9);
    expect(p.strikeDeg).toBeCloseTo(270, 9);
  });

  it("recovers a plane built from a known strike and dip, whatever the order of the points", () => {
    for (let strike = 0; strike < 360; strike += 23) {
      for (const dip of [0.5, 5, 30, 60, 89]) {
        const pts = pointsOnPlane(strike, dip);
        for (const order of [[0, 1, 2], [2, 0, 1], [1, 2, 0], [2, 1, 0]]) {
          const p = planeFromThreePoints(order.map((i) => pts[i]));
          expect(Math.abs(p.dipDeg - dip)).toBeLessThan(1e-7);
          expect(Math.abs(norm180(p.strikeDeg! - strike))).toBeLessThan(1e-7);
          expect(Math.abs(norm180(p.dipDirDeg! - (strike + 90)))).toBeLessThan(1e-7);
        }
      }
    }
  });

  it("horizontal plane: dip 0 and no strike", () => {
    const p = planeFromThreePoints([
      { name: "A", e: 0, n: 0, z: 50 },
      { name: "B", e: 100, n: 20, z: 50 },
      { name: "C", e: 30, n: 90, z: 50 },
    ]);
    expect(p.flat).toBe(true);
    expect(p.dipDeg).toBe(0);
    expect(p.strikeDeg).toBeNull();
    expect(p.dipDirDeg).toBeNull();
  });

  it("refuses collinear and coincident points", () => {
    expect(errMsg(() => planeFromThreePoints([
      { name: "A", e: 0, n: 0, z: 0 },
      { name: "B", e: 100, n: 100, z: -5 },
      { name: "C", e: 200, n: 200, z: -10 },
    ]))).toMatch(/straight line/);
    expect(errMsg(() => planeFromThreePoints([
      { name: "A", e: 0, n: 0, z: 0 },
      { name: "B", e: 0, n: 0, z: -5 },
      { name: "C", e: 200, n: 20, z: -10 },
    ]))).toMatch(/A and B have the same easting and northing/);
    expect(errMsg(() => planeFromThreePoints([{ name: "A", e: 0, n: 0, z: 0 }]))).toMatch(/exactly 3/);
  });

  it("apparent dip: 0 along the strike, true dip along the dip direction", () => {
    const along = apparentDip(37, 120, 120);
    expect(along.apparentDeg).toBeCloseTo(0, 12);
    expect(along.directionDeg).toBeNull();
    expect(apparentDip(37, 120, 300).apparentDeg).toBeCloseTo(0, 9);
    const down = apparentDip(37, 120, 210); // dip direction = strike + 90
    expect(down.apparentDeg).toBeCloseTo(37, 10);
    expect(down.directionDeg).toBeCloseTo(210, 9);
    const up = apparentDip(37, 120, 30); // opposite way: the bed descends toward 210°
    expect(up.apparentDeg).toBeCloseTo(37, 10);
    expect(up.directionDeg).toBeCloseTo(210, 9);
    expect(up.signedDeg).toBeCloseTo(-37, 10);
  });

  it("apparent dip: published and hand examples", () => {
    // S. Dutch, "Find the Apparent Dip of a Plane" (UW-Green Bay): true dip 36°, angle strike–section 53° → about 30°.
    // Same relation: Allmendinger, Cardozo & Fisher, Structural Geology Algorithms (CUP 2012), Eq. 1.1: tan δ sin β = tan α.
    // tan 36° · sin 53° = 0.72654 · 0.79864 = 0.58024; atan = 30.1°.
    expect(apparentDip(36, 0, 53).apparentDeg).toBeCloseTo(30.1, 1);
    // Hand: true dip 30°, section 50° from the strike: tan30 · sin50 = 0.57735 · 0.76604 = 0.44229; atan(0.44229) = 0.41643 rad = 23.86°.
    expect(apparentDip(30, 10, 60).apparentDeg).toBeCloseTo(23.86, 2);
    // A vertical bed looks vertical in any section across the strike.
    expect(apparentDip(90, 0, 90).apparentDeg).toBeCloseTo(90, 10);
  });

  it("apparent dip refuses a dip outside 0° to 90°", () => {
    expect(errMsg(() => apparentDip(95, 0, 10))).toMatch(/0° to 90°/);
    expect(errMsg(() => apparentDip(-5, 0, 10))).toMatch(/0° to 90°/);
  });

  it("two apparent dips recover the true dip and its direction (round trip)", () => {
    for (const [strike, dip, s1, s2] of [[37, 41, 100, 220], [200, 12, 10, 75], [300, 70, 20, 340], [15, 55, 100, 285]] as const) {
      const a1 = apparentDip(dip, strike, s1);
      const a2 = apparentDip(dip, strike, s2);
      const p = trueDipFromApparent({ dipDeg: a1.signedDeg, azDeg: s1 }, { dipDeg: a2.signedDeg, azDeg: s2 });
      expect(p.dipDeg).toBeCloseTo(dip, 8);
      expect(Math.abs(norm180(p.strikeDeg! - strike))).toBeLessThan(1e-7);
      // Using the positive apparent dip with its own direction works as well.
      const q = trueDipFromApparent({ dipDeg: a1.apparentDeg, azDeg: a1.directionDeg! }, { dipDeg: a2.apparentDeg, azDeg: a2.directionDeg! });
      expect(q.dipDeg).toBeCloseTo(dip, 8);
    }
  });

  it("two apparent dips: hand calculation", () => {
    // Dips of 10° toward 0° (north) and 10° toward 90° (east): fall = (tan10, tan10), true dip = atan(√2·tan10) = 14.0°, direction 045°.
    const p = trueDipFromApparent({ dipDeg: 10, azDeg: 0 }, { dipDeg: 10, azDeg: 90 });
    expect(p.dipDeg).toBeCloseTo(Math.atan(Math.SQRT2 * Math.tan(10 * DEG)) * RAD, 10);
    expect(p.dipDirDeg).toBeCloseTo(45, 9);
    expect(p.strikeDeg).toBeCloseTo(315, 9);
  });

  it("two apparent dips refuses parallel or opposite sections and dips of 90°", () => {
    expect(errMsg(() => trueDipFromApparent({ dipDeg: 10, azDeg: 40 }, { dipDeg: 12, azDeg: 40 }))).toMatch(/same \(or opposite\) direction/);
    expect(errMsg(() => trueDipFromApparent({ dipDeg: 10, azDeg: 40 }, { dipDeg: -10, azDeg: 220 }))).toMatch(/same \(or opposite\) direction/);
    expect(errMsg(() => trueDipFromApparent({ dipDeg: 90, azDeg: 40 }, { dipDeg: 12, azDeg: 100 }))).toMatch(/less than 90/);
    const flat = trueDipFromApparent({ dipDeg: 0, azDeg: 40 }, { dipDeg: 0, azDeg: 100 });
    expect(flat.flat).toBe(true);
  });
});

describe("dip-strike: calculator", () => {
  const calc = byId("dip-strike");
  it("three-point example recovers strike 28°, dip 7.5° (to the 1 cm rounding of the elevations)", () => {
    const res = calc.compute(calc.example, ctx);
    expect(kvValue(res, "Strike, azimuth")).toMatch(/^(27°59|28°00)/);
    expect(kvValue(res, "True dip")).toMatch(/^7°2|^7°3/);
    expect(kvValue(res, "Strike, quadrant")).toMatch(/^N (27°59|28°00).*E$/);
    expect(kvValue(res, "Dip direction, compass")).toBe("south-east");
    expect(res.blocks.some((b) => b.kind === "plot")).toBe(true);
    const e = calc.example as Record<string, string>;
    const pts = e.pts.split("\n").map((l) => l.split(",").map((s) => s.trim())).map((c) => ({ name: c[0], e: Number(c[1]), n: Number(c[2]), z: Number(c[3]) }));
    const p = planeFromThreePoints(pts);
    expect(Math.abs(p.strikeDeg! - 28)).toBeLessThan(0.05);
    expect(Math.abs(p.dipDeg - 7.5)).toBeLessThan(0.05);
  });

  it("apparent-dip mode: along the strike 0, and the example answer", () => {
    const along = calc.compute({ ...calc.example, mode: "apparent", trueDip: "40", strike: "N 20 E", section: "20" }, ctx);
    expect(kvValue(along, "Apparent dip in the section")).toMatch(/^0°00′00/);
    expect(along.blocks.some((b) => b.kind === "note")).toBe(true);
    const res = calc.compute({ ...calc.example, mode: "apparent" }, ctx);
    // tan(32°15′) · sin(45°) = 0.63048 · 0.70711 = 0.44582 → 24.0°
    const app = kvValue(res, "Apparent dip in the section");
    expect(app).toMatch(/^24°/);
    expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("two-apparent-dips mode runs, its check table matches the entered dips", () => {
    const res = calc.compute({ ...calc.example, mode: "two" }, ctx);
    const t = res.blocks.find((b) => b.kind === "table" && b.csvName === "dip-two-apparent-check");
    expect(t && t.kind === "table").toBe(true);
    if (t && t.kind === "table") for (const r of t.rows) expect(r[1]).toBe(r[2]);
    expect(kvValue(res, "True dip")).toMatch(/^2[45]°/);
    expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("horizontal bed gives dip 0 and a plain note", () => {
    const res = calc.compute({ ...calc.example, pts: "A, 100, 100, 50\nB, 200, 150, 50\nC, 130, 220, 50" }, ctx);
    expect(kvValue(res, "Strike")).toMatch(/not defined/);
    expect(res.blocks.some((b) => b.kind === "note")).toBe(true);
    expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("plain-sentence errors name the line or field", () => {
    expect(errMsg(() => calc.compute({ ...calc.example, pts: "BH-1, 1, 2, 3\nBH-2, abc, 5, 6\nBH-3, 7, 8, 9" }, ctx))).toMatch(/Line 2.*Easting.*not a number/);
    expect(errMsg(() => calc.compute({ ...calc.example, pts: "BH-1, 1, 2, 3\nBH-2, 4, 5, 6" }, ctx))).toMatch(/exactly 3/);
    expect(errMsg(() => calc.compute({ ...calc.example, pts: "BH-1, 1, 2, 3\nBH-2, 4, 5\nBH-3, 7, 8, 9" }, ctx))).toMatch(/Line 2/);
    expect(errMsg(() => calc.compute({ ...calc.example, pts: "A, 0, 0, 0\nB, 10, 10, 1\nC, 20, 20, 2" }, ctx))).toMatch(/straight line/);
    expect(errMsg(() => calc.compute({ ...calc.example, mode: "apparent", trueDip: "" }, ctx))).toMatch(/True dip/);
    expect(errMsg(() => calc.compute({ ...calc.example, mode: "apparent", trueDip: "120" }, ctx))).toMatch(/0° to 90°/);
    expect(errMsg(() => calc.compute({ ...calc.example, mode: "two", app: "10, 40\n12, 40" }, ctx))).toMatch(/same \(or opposite\) direction/);
    expect(errMsg(() => calc.compute({ ...calc.example, mode: "two", app: "10, 40" }, ctx))).toMatch(/Two apparent dips/);
    expect(errMsg(() => calc.compute({ ...calc.example, mode: "two", app: "10, 40\n12" }, ctx))).toMatch(/Line 2/);
    expect(errMsg(() => calc.compute({ ...calc.example, mode: "bogus" }, ctx))).toMatch(/Choose/);
  });

  it("empty input in every mode throws a plain error", () => {
    for (const mode of ["three", "apparent", "two"]) {
      const msg = errMsg(() => calc.compute({ mode, pts: "", trueDip: "", strike: "", section: "", app: "" }, ctx));
      expect(msg).not.toMatch(/NaN|undefined/);
    }
  });
});
