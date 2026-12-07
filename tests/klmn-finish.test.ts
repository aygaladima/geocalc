import { describe, expect, it } from "vitest";
import { formatAngle, UserError } from "../src/lib/angles";
import type { Block, Calculator, Ctx, Result, Values } from "../src/calculators/types";
import { FINISH_CALCULATORS } from "../src/calculators/finish";
import {
  angleAtDeg,
  angleIntersection,
  bearingFromBaseline,
  circumcircle,
  dist,
  rangeRange,
  resectionAngles,
  resectionTienstra,
} from "../src/lib/finish";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

/** Small deterministic random generator (mulberry32) so the tests are repeatable. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getCalc(id: string): Calculator {
  const c = FINISH_CALCULATORS.find((x) => x.id === id);
  if (!c) throw new Error("calculator not found: " + id);
  return c;
}

function kvValue(r: Result, label: string): string {
  for (const b of r.blocks) {
    if (b.kind === "kv") {
      const row = b.rows.find((x) => x[0] === label);
      if (row) return row[1];
    }
  }
  throw new Error("kv row not found: " + label);
}

const kinds = (r: Result): Block["kind"][] => r.blocks.map((b) => b.kind);

function errorOf(fn: () => unknown): UserError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return e as UserError;
  }
  throw new Error("expected a UserError but nothing was thrown");
}

/* ================================================================== */
/* hydro-fix: range-range (maths)                                      */
/* ================================================================== */
describe("range-range maths", () => {
  // Hand calculation: S1 = (0,0), S2 = (6,0), r1 = r2 = 5.
  //   d = 6, a = (25 − 25 + 36)/(2·6) = 3, h = √(25 − 9) = 4. Foot = (3, 0).
  //   Looking from S1 to S2 (east), port = left = north → (3, 4); starboard = (3, −4).
  //   Cut angle at the fix: vectors to the stations are (−3,−4) and (3,−4);
  //   cos = (−9 + 16)/25 = 0.28, angle = 2·atan(3/4) = 73.7397953°.
  it("hand-solved 3-4-5 example, both sides", () => {
    const s1 = { e: 0, n: 0 }, s2 = { e: 6, n: 0 };
    const p = rangeRange(s1, s2, 5, 5, "port");
    expect(p.a).toBeCloseTo(3, 12);
    expect(p.h).toBeCloseTo(4, 12);
    expect(p.fix.e).toBeCloseTo(3, 12);
    expect(p.fix.n).toBeCloseTo(4, 12);
    expect(p.other.n).toBeCloseTo(-4, 12);
    expect(p.cutDeg).toBeCloseTo(2 * Math.atan(3 / 4) * (180 / Math.PI), 9);
    const s = rangeRange(s1, s2, 5, 5, "starboard");
    expect(s.fix.n).toBeCloseTo(-4, 12);
  });

  it("round trip: ranges computed from a known boat position give that position back", () => {
    const rand = rng(11);
    let used = 0;
    for (let i = 0; i < 300; i++) {
      const s1 = { e: rand() * 10000, n: rand() * 10000 };
      const s2 = { e: rand() * 10000, n: rand() * 10000 };
      const p = { e: rand() * 10000, n: rand() * 10000 };
      const cross = (s2.e - s1.e) * (p.n - s1.n) - (s2.n - s1.n) * (p.e - s1.e);
      const d = dist(s1, s2);
      if (d < 500 || Math.abs(cross) / d < 50) continue; // skip a very short baseline or a boat almost on the line
      const side = cross > 0 ? "port" : "starboard"; // left of 1→2 means cross > 0 in an E,N frame
      const r = rangeRange(s1, s2, dist(s1, p), dist(s2, p), side);
      expect(r.fix.e).toBeCloseTo(p.e, 6);
      expect(r.fix.n).toBeCloseTo(p.n, 6);
      expect(dist(r.fix, s1)).toBeCloseTo(dist(s1, p), 7);
      expect(dist(r.other, s2)).toBeCloseTo(dist(s2, p), 7);
      used++;
    }
    expect(used).toBeGreaterThan(100);
  });

  it("circles that do not touch are refused with a plain reason", () => {
    const s1 = { e: 0, n: 0 }, s2 = { e: 100, n: 0 };
    expect(errorOf(() => rangeRange(s1, s2, 30, 40, "port")).message).toMatch(/do not reach each other/);
    expect(errorOf(() => rangeRange(s1, s2, 10, 200, "port")).message).toMatch(/inside the other/);
  });

  it("edge cases: tangent circles, zero range, same station", () => {
    const s1 = { e: 0, n: 0 }, s2 = { e: 100, n: 0 };
    const t = rangeRange(s1, s2, 30, 70, "port");
    expect(t.tangent).toBe(true);
    expect(t.fix.e).toBeCloseTo(30, 9);
    expect(Math.abs(t.fix.n)).toBeLessThan(1e-6);
    expect(t.cutDeg).toBeGreaterThan(179.99);
    expect(errorOf(() => rangeRange(s1, s2, 0, 100, "port")).message).toMatch(/Range 1 must be greater than zero/);
    expect(errorOf(() => rangeRange(s1, s2, 50, -3, "port")).message).toMatch(/Range 2 must be greater than zero/);
    expect(errorOf(() => rangeRange(s1, s1, 50, 50, "port")).message).toMatch(/same position/);
  });
});

/* ================================================================== */
/* hydro-fix: angle intersection (maths)                               */
/* ================================================================== */
describe("angle intersection maths", () => {
  // Hand calculation: S1 = (0,0), S2 = (100,0), boat at (50,50).
  //   Bearing S1→boat = atan2(50,50) = 45°, bearing S2→boat = atan2(−50,50) = −45° = 315°.
  //   Fix = (50,50), range from S1 = 50√2 = 70.7107, angle of cut = |45 − 315| → 90°.
  const s1 = { e: 0, n: 0 }, s2 = { e: 100, n: 0 };
  it("hand-solved example", () => {
    const r = angleIntersection(s1, s2, 45, 315);
    expect(r.fix.e).toBeCloseTo(50, 9);
    expect(r.fix.n).toBeCloseTo(50, 9);
    expect(r.range1).toBeCloseTo(50 * Math.SQRT2, 9);
    expect(r.range2).toBeCloseTo(50 * Math.SQRT2, 9);
    expect(r.cutDeg).toBeCloseTo(90, 9);
  });

  it("baseline angles give the same bearings as direct bearings", () => {
    // bearing S1→S2 = 90°. Boat bearing 45° is 45° anticlockwise from it = clockwise 315°.
    expect(bearingFromBaseline(s1, s2, 315)).toBeCloseTo(45, 9);
    // bearing S2→S1 = 270°. Boat bearing 315° is clockwise 45° from it.
    expect(bearingFromBaseline(s2, s1, 45)).toBeCloseTo(315, 9);
  });

  it("round trip with random boats", () => {
    const rand = rng(5);
    let used = 0;
    for (let i = 0; i < 300; i++) {
      const a = { e: rand() * 5000, n: rand() * 5000 };
      const b = { e: rand() * 5000, n: rand() * 5000 };
      const p = { e: rand() * 5000, n: rand() * 5000 };
      if (dist(a, b) < 300 || dist(a, p) < 300 || dist(b, p) < 300) continue;
      const cut = angleAtDeg(p, a, b);
      if (cut < 2 || cut > 178) continue;
      const brg = (f: typeof a, t: typeof a) => ((Math.atan2(t.e - f.e, t.n - f.n) * 180) / Math.PI + 360) % 360;
      const r = angleIntersection(a, b, brg(a, p), brg(b, p));
      expect(r.fix.e).toBeCloseTo(p.e, 6);
      expect(r.fix.n).toBeCloseTo(p.n, 6);
      expect(r.cutDeg).toBeCloseTo(cut, 6);
      used++;
    }
    expect(used).toBeGreaterThan(100);
  });

  it("refuses parallel lines and lines that cross behind a station", () => {
    expect(errorOf(() => angleIntersection(s1, s2, 45, 45)).message).toMatch(/parallel/);
    expect(errorOf(() => angleIntersection(s1, s2, 45, 225)).message).toMatch(/parallel/);
    // From S1 along 225° (south-west) and from S2 along 315°: the lines meet at (50,50), behind S1.
    expect(errorOf(() => angleIntersection(s1, s2, 225, 315)).message).toMatch(/behind station 1/);
    expect(errorOf(() => angleIntersection(s1, s1, 45, 90)).message).toMatch(/same position/);
  });
});

/* ================================================================== */
/* hydro-fix: three-point resection (maths)                            */
/* ================================================================== */
describe("three-point resection (Tienstra)", () => {
  // Hand calculation. A = (−100,100), B = (0,150), C = (100,100), boat P = (0,0).
  //   Bearings from P: A 315°, B 0°, C 45°.  α (A→B) = 45°, β (B→C) = 45°, γ = 360 − 90 = 270°.
  //   Interior angles: A = C = atan(50/100) = 26.565°, B = 126.870°. A→B→C runs clockwise (sign +1).
  //   cot A = cot C = 2, cot B = −0.75, cot 45° = 1, cot 270° = 0.
  //   K_A = 1/(cot A − cot β) = 1/(2 − 1) = 1
  //   K_B = 1/(cot B − cot γ) = 1/(−0.75 − 0) = −4/3
  //   K_C = 1/(cot C − cot α) = 1/(2 − 1) = 1.   ΣK = 2/3.
  //   E = (−100·1 + 0 + 100·1)/(2/3) = 0;  N = (100 − 150·4/3 + 100)/(2/3) = 0.
  //   Danger circle through A, B, C: centre (0, c) with 100² + (100 − c)² = (150 − c)² → c = 25, R = 125.
  const A = { e: -100, n: 100 }, B = { e: 0, n: 150 }, C = { e: 100, n: 100 };

  it("hand-solved example (boat outside the triangle, γ is a reflex angle)", () => {
    const r = resectionTienstra(A, B, C, 45, 45);
    expect(r.fix.e).toBeCloseTo(0, 9);
    expect(r.fix.n).toBeCloseTo(0, 9);
    expect(r.gamma).toBeCloseTo(270, 12);
    expect(r.K.A).toBeCloseTo(1, 9);
    expect(r.K.B).toBeCloseTo(-4 / 3, 9);
    expect(r.K.C).toBeCloseTo(1, 9);
    expect(r.interior.A).toBeCloseTo(Math.atan(0.5) * (180 / Math.PI), 9);
    expect(r.interior.B).toBeCloseTo(180 - 2 * Math.atan(0.5) * (180 / Math.PI), 9);
    expect(r.orientation).toBe(1);
    expect(r.circle.centre.e).toBeCloseTo(0, 9);
    expect(r.circle.centre.n).toBeCloseTo(25, 9);
    expect(r.circle.radius).toBeCloseTo(125, 9);
    expect(r.dangerDistance).toBeCloseTo(Math.abs(25 - 125), 9); // the boat is 100 m from the centre, R = 125 → 25 m from the circle
    expect(Math.abs(r.residual.alpha)).toBeLessThan(1e-9);
  });

  it("round trip: angles computed from a known boat position recover it (both triangle orientations, inside and outside)", () => {
    const rand = rng(2024);
    let used = 0, cw = 0, ccw = 0;
    for (let i = 0; i < 1500; i++) {
      const pts = [0, 1, 2].map(() => ({ e: (rand() - 0.5) * 10000, n: (rand() - 0.5) * 10000 }));
      const p = { e: (rand() - 0.5) * 16000, n: (rand() - 0.5) * 16000 };
      const [a, b, c] = pts;
      let circ;
      try {
        circ = circumcircle(a, b, c);
      } catch {
        continue;
      }
      const cross = (b.e - a.e) * (c.n - a.n) - (b.n - a.n) * (c.e - a.e);
      if (Math.abs(cross) < 2e6) continue; // thin triangle
      if (Math.abs(dist(p, circ.centre) - circ.radius) < 0.1 * circ.radius) continue; // too close to the danger circle
      if ([a, b, c].some((s) => dist(p, s) < 300)) continue;
      const ang = resectionAngles(p, a, b, c);
      if (ang.alpha + ang.beta >= 360 - 1e-6) continue; // not seen left-to-right (clockwise): outside the stated convention
      if ([ang.alpha, ang.beta, ang.gamma].some((x) => Math.abs(Math.sin((x * Math.PI) / 180)) < 1e-3)) continue;
      const r = resectionTienstra(a, b, c, ang.alpha, ang.beta);
      expect(r.fix.e).toBeCloseTo(p.e, 4);
      expect(r.fix.n).toBeCloseTo(p.n, 4);
      expect(r.gamma).toBeCloseTo(ang.gamma, 9);
      if (r.orientation === 1) cw++;
      else ccw++;
      used++;
    }
    expect(used).toBeGreaterThan(150);
    expect(cw).toBeGreaterThan(30);
    expect(ccw).toBeGreaterThan(30);
  });

  it("a boat exactly on the danger circle is refused; one just off the circle is solved and flagged as close", () => {
    const on = { e: 0, n: -100 }; // |(0,−100) − (0,25)| = 125 = R
    const angOn = resectionAngles(on, A, B, C);
    const err = errorOf(() => resectionTienstra(A, B, C, angOn.alpha, angOn.beta));
    expect(err.message).toMatch(/danger circle/);

    const off = { e: 0, n: -98 }; // 2 m inside the circle
    const angOff = resectionAngles(off, A, B, C);
    const r = resectionTienstra(A, B, C, angOff.alpha, angOff.beta);
    expect(r.dangerDistance).toBeCloseTo(2, 4);
    expect(r.dangerDistance).toBeLessThan(0.1 * r.circle.radius);
    expect(r.fix.n).toBeCloseTo(-98, 4);
    expect(r.fix.e).toBeCloseTo(0, 4);
  });

  it("edge cases: stations in a straight line, bad angles", () => {
    const line = [{ e: 0, n: 0 }, { e: 100, n: 100 }, { e: 200, n: 200 }];
    expect(errorOf(() => resectionTienstra(line[0], line[1], line[2], 30, 30)).message).toMatch(/straight line/);
    expect(errorOf(() => resectionTienstra(A, B, C, 0, 30)).message).toMatch(/Angle α/);
    expect(errorOf(() => resectionTienstra(A, B, C, 30, -5)).message).toMatch(/Angle β/);
    expect(errorOf(() => resectionTienstra(A, B, C, 200, 160)).message).toMatch(/add up to 360/);
    expect(errorOf(() => resectionTienstra(A, B, C, 180, 30)).message).toMatch(/180/);
  });
});

/* ================================================================== */
/* hydro-fix: calculator                                               */
/* ================================================================== */
describe("hydro-fix calculator", () => {
  const calc = getCalc("hydro-fix");
  const boat = { e: 541800, n: 708300 };
  const withV = (o: Values): Values => ({ ...calc.example, ...o });

  it("is registered in the right group with search keywords", () => {
    expect(calc.group).toBe("Hydrographic surveying");
    expect(calc.keywords).toMatch(/fix/);
    expect(calc.keywords).toMatch(/resection/);
    for (const f of calc.fields) expect(calc.example).toHaveProperty(f.key);
    for (const f of calc.fields.filter((x) => x.type === "select")) {
      expect(f.options!.map((o) => o.value)).toContain(String(calc.example[f.key]));
    }
  });

  it("range-range example (Lagos Lagoon) finds the boat built from the ranges", () => {
    // The ranges in the example are the true ranges to (541800, 708300) rounded to 0.01 m.
    const r = calc.compute(calc.example, ctx);
    expect(Math.abs(parseFloat(kvValue(r, "Fix Easting")) - boat.e)).toBeLessThan(0.05);
    expect(Math.abs(parseFloat(kvValue(r, "Fix Northing")) - boat.n)).toBeLessThan(0.05);
    expect(kinds(r)).toContain("plot");
    expect(kinds(r)).toContain("table");
  });

  it("range-range: choosing the other side gives the mirror-image point and the same cut angle", () => {
    const a = calc.compute(calc.example, ctx);
    const b = calc.compute(withV({ rrSide: "port" }), ctx);
    expect(kvValue(a, "Angle of cut at the fix")).toBe(kvValue(b, "Angle of cut at the fix"));
    expect(kvValue(a, "Fix Northing")).not.toBe(kvValue(b, "Fix Northing"));
  });

  it("range-range: a shallow angle of cut gives a warning note and a failed check", () => {
    // Boat 5 km east of two stations that are 1 km apart on a north-south line: the cut is only about 11°.
    const r = calc.compute(
      withV({ rrStations: "S1, 0, 0, 5000.0\nS2, 0, 1000, 5099.020" }),
      ctx,
    );
    const notes = r.blocks.filter((b) => b.kind === "note");
    expect(notes.some((n) => n.kind === "note" && /rule of thumb/.test(n.text) && n.tone === "warn")).toBe(true);
    const checks = r.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items[0].pass).toBe(false);
  });

  it("range-range: plain-sentence errors that name the line", () => {
    const e1 = errorOf(() => calc.compute(withV({ rrStations: "A, 100, 200, 50\nB, abc, 200, 50" }), ctx));
    expect(e1.message).toMatch(/Line 2/);
    expect(e1.message).toMatch(/not a number/);
    const e2 = errorOf(() => calc.compute(withV({ rrStations: "A, 100, 200, 50" }), ctx));
    expect(e2.message).toMatch(/exactly two/);
    const e3 = errorOf(() => calc.compute(withV({ rrStations: "A, 0, 0, 30\nB, 100, 0, 40" }), ctx));
    expect(e3.message).toMatch(/do not reach each other/);
    const e4 = errorOf(() => calc.compute(withV({ rrStations: "A, 0, 0, 30\nB, 100, 0" }), ctx));
    expect(e4.message).toMatch(/Line 2/);
    const e5 = errorOf(() => calc.compute(withV({ rrStations: "A, 0, 0, -30\nB, 100, 0, 80" }), ctx));
    expect(e5.message).toMatch(/Line 1: Range must be greater than zero/);
  });

  it("angle intersection example (bearings) finds the boat to within the rounding of the seconds", () => {
    const r = calc.compute(withV({ method: "ai" }), ctx);
    expect(Math.abs(parseFloat(kvValue(r, "Fix Easting")) - boat.e)).toBeLessThan(0.1);
    expect(Math.abs(parseFloat(kvValue(r, "Fix Northing")) - boat.n)).toBeLessThan(0.1);
  });

  it("angle intersection: baseline angles give the same fix as bearings", () => {
    const a = calc.compute(withV({ method: "ai" }), ctx);
    const b = calc.compute(
      withV({
        method: "ai",
        aiMode: "baseline",
        aiStations: "Apapa Beacon, 539600.00, 711200.00, 41 53 33\nTarkwa Bay Light, 545300.00, 710100.00, 321 51 40",
      }),
      ctx,
    );
    expect(Math.abs(parseFloat(kvValue(a, "Fix Easting")) - parseFloat(kvValue(b, "Fix Easting")))).toBeLessThan(0.1);
    expect(Math.abs(parseFloat(kvValue(a, "Fix Northing")) - parseFloat(kvValue(b, "Fix Northing")))).toBeLessThan(0.1);
  });

  it("angle intersection: errors", () => {
    const par = errorOf(() => calc.compute(withV({ method: "ai", aiStations: "A, 0, 0, 45\nB, 100, 0, 45" }), ctx));
    expect(par.message).toMatch(/parallel/);
    const bad = errorOf(() => calc.compute(withV({ method: "ai", aiStations: "A, 0, 0, 45\nB, 100, 0, north-ish" }), ctx));
    expect(bad.message).toMatch(/Line 2: Bearing/);
    expect(bad.message).not.toMatch(/NaN|undefined/);
    const behind = errorOf(() => calc.compute(withV({ method: "ai", aiStations: "A, 0, 0, 225\nB, 100, 0, 315" }), ctx));
    expect(behind.message).toMatch(/behind/);
  });

  it("resection example (Escravos channel) recovers the boat to within the rounding of the angles", () => {
    // Angles were computed from a boat at (743500, 618900) and rounded to 1″.
    const r = calc.compute(withV({ method: "res" }), ctx);
    expect(Math.abs(parseFloat(kvValue(r, "Fix Easting")) - 743500)).toBeLessThan(0.1);
    expect(Math.abs(parseFloat(kvValue(r, "Fix Northing")) - 618900)).toBeLessThan(0.1);
    expect(kvValue(r, "Third angle γ (C to A) = 360° − α − β")).toMatch(/°/);
    expect(kinds(r)).toContain("plot");
    expect(r.working!.some((l) => /Tienstra/.test(l))).toBe(true);
  });

  it("resection: boat on the danger circle is refused, boat near it is warned", () => {
    const stations = "A, -100, 100\nB, 0, 150\nC, 100, 100";
    const A = { e: -100, n: 100 }, B = { e: 0, n: 150 }, C = { e: 100, n: 100 };
    const on = resectionAngles({ e: 0, n: -100 }, A, B, C);
    const err = errorOf(() =>
      calc.compute(withV({ method: "res", resStations: stations, resAlpha: on.alpha.toFixed(12), resBeta: on.beta.toFixed(12) }), ctx),
    );
    expect(err.message).toMatch(/danger circle/);
    const near = resectionAngles({ e: 0, n: -98 }, A, B, C);
    const r = calc.compute(withV({ method: "res", resStations: stations, resAlpha: near.alpha.toFixed(12), resBeta: near.beta.toFixed(12) }), ctx);
    expect(r.blocks.some((b) => b.kind === "note" && b.tone === "warn" && /Danger circle/.test(b.text))).toBe(true);
    const checks = r.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items[0].pass).toBe(false);
    // a boat well away from the circle gets no warning
    const far = resectionAngles({ e: 0, n: 0 }, A, B, C);
    const r2 = calc.compute(withV({ method: "res", resStations: stations, resAlpha: far.alpha.toFixed(12), resBeta: far.beta.toFixed(12) }), ctx);
    expect(r2.blocks.some((b) => b.kind === "note")).toBe(false);
  });

  it("resection: plain-sentence errors", () => {
    const e1 = errorOf(() => calc.compute(withV({ method: "res", resAlpha: "abc" }), ctx));
    expect(e1.message).toMatch(/Angle α/);
    const e2 = errorOf(() => calc.compute(withV({ method: "res", resStations: "A, 0, 0\nB, 100, 100" }), ctx));
    expect(e2.message).toMatch(/exactly three/);
    const e3 = errorOf(() => calc.compute(withV({ method: "res", resStations: "A, 0, 0\nB, 100, 100\nC, 200, 200" }), ctx));
    expect(e3.message).toMatch(/straight line/);
    const e4 = errorOf(() => calc.compute(withV({ method: "res", resDanger: "-3" }), ctx));
    expect(e4.message).toMatch(/warning distance/);
    const e5 = errorOf(() => calc.compute(withV({ method: "res", resStations: "A, 0, 0\nB, 100, x\nC, 200, 50" }), ctx));
    expect(e5.message).toMatch(/Line 2/);
  });
});

/* ================================================================== */
/* generic smoke checks applied to every Stage F calculator             */
/* ================================================================== */
describe("smoke checks for all Stage F calculators", () => {
  for (const calc of FINISH_CALCULATORS) {
    describe(calc.id, () => {
      it("metadata follows the contract", () => {
        expect(calc.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(["Hydrographic surveying", "GNSS & positioning"]).toContain(calc.group);
        for (const f of calc.fields) expect(calc.example).toHaveProperty(f.key);
      });

      // every method of a calculator with a "method" select
      const methods = calc.fields.find((f) => f.key === "method")?.options?.map((o) => o.value) ?? [undefined];
      for (const m of methods) {
        const base: Values = m === undefined ? calc.example : { ...calc.example, method: m };

        it(`example runs and gives a clean result${m ? " (" + m + ")" : ""}`, () => {
          const r = calc.compute(base, ctx);
          expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
          expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
          expect(r.working && r.working.length).toBeGreaterThan(0);
        });

        it(`empty input throws or returns without NaN or undefined${m ? " (" + m + ")" : ""}`, () => {
          const empty: Values = { ...base };
          for (const f of calc.fields) {
            if (f.type === "textarea" || f.type === "text") empty[f.key] = "";
            else if (f.type === "checkbox") empty[f.key] = false;
          }
          try {
            const r = calc.compute(empty, ctx);
            expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
          } catch (e) {
            expect(e).toBeInstanceOf(UserError);
            expect((e as Error).message).not.toMatch(/NaN|undefined/);
            expect((e as Error).message.length).toBeGreaterThan(10);
          }
        });
      }
    });
  }
});
