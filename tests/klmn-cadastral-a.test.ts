// Stage N-a tests. Every worked example is solved independently; the method is in the comment above it.
import { describe, expect, it } from "vitest";
import { UserError, formatAngle } from "../src/lib/angles";
import type { Ctx, Result, Values } from "../src/calculators/types";
import { CADASTRAL_A_CALCULATORS } from "../src/calculators/cadastral-a";
import {
  ACRE_M2,
  FT_TO_M,
  angularLimit,
  bearingDist,
  deedTraverse,
  isSimplePolygon,
  letterName,
  levellingLimit,
  polygonArea,
  subdivideQuad,
} from "../src/lib/cadastral-a";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const calc = (id: string) => {
  const c = CADASTRAL_A_CALCULATORS.find((x) => x.id === id);
  if (!c) throw new Error(`calculator ${id} is not registered`);
  return c;
};
const run = (id: string, over: Values = {}): Result => {
  const c = calc(id);
  return c.compute({ ...c.example, ...over }, ctx);
};
const kvValue = (r: Result, label: string): string => {
  for (const b of r.blocks) if (b.kind === "kv") for (const [k, val] of b.rows) if (k.startsWith(label)) return val;
  throw new Error(`no kv row starting with "${label}"`);
};
const tableOf = (r: Result, titleStart: string) => {
  const t = r.blocks.find((b) => b.kind === "table" && (b.title ?? "").startsWith(titleStart));
  if (!t || t.kind !== "table") throw new Error(`no table "${titleStart}"`);
  return t;
};
const errorOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError but nothing was thrown");
};

describe("registration and smoke checks", () => {
  it("has the Stage N-a1 calculators in the right group", () => {
    const ids = CADASTRAL_A_CALCULATORS.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["deed-closure", "beacon-subdivision", "tolerance-check"]));
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CADASTRAL_A_CALCULATORS) {
      expect(c.group).toBe("Cadastral, construction & mining");
      expect(c.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });
  it("is found by the search words deed and beacon", () => {
    const find = (w: string) => CADASTRAL_A_CALCULATORS.filter((c) => `${c.id} ${c.title} ${c.keywords}`.toLowerCase().includes(w)).map((c) => c.id);
    expect(find("deed")).toContain("deed-closure");
    expect(find("beacon")).toContain("beacon-subdivision");
  });
  for (const c of CADASTRAL_A_CALCULATORS) {
    describe(c.id, () => {
      it("example runs and has output, working and no NaN", () => {
        const r = c.compute(c.example, ctx);
        expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
        expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
        expect(r.working && r.working.length > 0).toBe(true);
      });
      it("every field is in the example and select values are valid", () => {
        for (const f of c.fields) {
          expect(c.example).toHaveProperty(f.key);
          if (f.type === "select") expect(f.options!.map((o) => o.value)).toContain(c.example[f.key]);
          if (f.type === "textarea") expect(f.label).toMatch(/:/);
        }
      });
      it("empty input gives a plain error, not NaN", () => {
        const v: Values = {};
        for (const f of c.fields) v[f.key] = f.type === "checkbox" ? false : f.type === "select" ? c.example[f.key] : "";
        try {
          const r = c.compute(v, ctx);
          expect(JSON.stringify(r)).not.toMatch(/NaN|undefined/);
        } catch (e) {
          expect(e).toBeInstanceOf(UserError);
          expect((e as Error).message).not.toMatch(/NaN|undefined/);
        }
      });
    });
  }
});

describe("constants (NIST SP 811 / Handbook 44 App. C)", () => {
  it("acre = 43 560 ft² built from the exact international foot", () => {
    expect(FT_TO_M).toBe(0.3048);
    expect(ACRE_M2).toBeCloseTo(43560 * FT_TO_M * FT_TO_M, 9);
  });
  it("beacon letters run A..Z, AA, AB", () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(letterName)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA"]);
  });
});

describe("polygon helpers", () => {
  it("shoelace area is exact and not harmed by large coordinates", () => {
    // 30 × 50 rectangle placed at Abuja-sized coordinates: area must still be 1500 to better than 1 mm²
    const o = { e: 321450, n: 1003210 };
    const pts = [o, { e: o.e, n: o.n + 50 }, { e: o.e + 30, n: o.n + 50 }, { e: o.e + 30, n: o.n }];
    expect(Math.abs(polygonArea(pts) - 1500)).toBeLessThan(1e-6);
  });
  it("detects crossed and simple shapes", () => {
    expect(isSimplePolygon([{ e: 0, n: 0 }, { e: 1, n: 1 }, { e: 1, n: 0 }, { e: 0, n: 1 }])).toBe(false);
    expect(isSimplePolygon([{ e: 0, n: 0 }, { e: 0, n: 1 }, { e: 1, n: 1 }, { e: 1, n: 0 }])).toBe(true);
    // a straight-through corner is allowed, a fold-back is not
    expect(isSimplePolygon([{ e: 0, n: 0 }, { e: 0, n: 5 }, { e: 0, n: 10 }, { e: 4, n: 10 }, { e: 4, n: 0 }])).toBe(true);
    expect(isSimplePolygon([{ e: 0, n: 0 }, { e: 0, n: 10 }, { e: 0, n: 4 }, { e: 5, n: 4 }])).toBe(false);
  });
  it("bearingDist gives whole-circle bearings clockwise from north", () => {
    expect(bearingDist({ e: 0, n: 0 }, { e: 0, n: 5 }).az).toBeCloseTo(0, 12);
    expect(bearingDist({ e: 0, n: 0 }, { e: 5, n: 0 }).az).toBeCloseTo(90, 12);
    expect(bearingDist({ e: 0, n: 0 }, { e: 0, n: -5 }).az).toBeCloseTo(180, 12);
    expect(bearingDist({ e: 0, n: 0 }, { e: -3, n: -4 }).az).toBeCloseTo(180 + (Math.atan(3 / 4) * 180) / Math.PI, 10);
    expect(bearingDist({ e: 0, n: 0 }, { e: -3, n: -4 }).dist).toBeCloseTo(5, 12);
  });
});

describe("deed-closure", () => {
  const sq = "N 00 00 E, 100\nN 90 00 00 E, 100\nS 00 00 E, 100\nS 90 00 W, 100";
  const start = "SC 1, 1000.000, 2000.000";

  it("a square deed closes exactly (hand calc: 100 m square, closes, perimeter 400, area 10 000 m²)", () => {
    const r = run("deed-closure", { start, calls: sq, unit: "m", bowditch: false });
    expect(kvValue(r, "Closing error")).toMatch(/exact closure/);
    expect(kvValue(r, "Precision")).toBe("exact closure");
    expect(kvValue(r, "Perimeter")).toBe("400.000 m");
    expect(kvValue(r, "Area (m²)")).toBe("10000.000");
    expect(kvValue(r, "Area (hectares)")).toBe("1.0000");
    expect(kvValue(r, "Bearing of closing line")).toMatch(/none/);
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
    // beacon table lists A–D only (no extra computed-end row) and A has the typed coordinates
    const t = tableOf(r, "Beacon coordinates");
    expect(t.rows.map((x) => x[0])).toEqual(["A", "B", "C", "D"]);
    expect(t.rows[0].slice(5)).toEqual(["1000.000", "2000.000"]);
    expect(t.rows[2].slice(5)).toEqual(["1100.000", "2100.000"]);
  });

  it("a deed with a known misclosure (hand calc below)", () => {
    // Start (0,0). Calls: N 100 → (0,100); E 100 → (100,100); S 100 → (100,0); W 99.5 → (0.5,0).
    // End − start: dE = +0.5, dN = 0. Closing error 0.5. Perimeter 399.5. Precision 399.5/0.5 = 799.
    // Closing line runs from (0.5,0) back to (0,0): bearing 270°. The closing line lies along the bottom edge, so area = 100 × 100 = 10 000.
    const calls = [
      { az: 0, dist: 100 },
      { az: 90, dist: 100 },
      { az: 180, dist: 100 },
      { az: 270, dist: 99.5 },
    ];
    const r = deedTraverse({ e: 0, n: 0 }, calls);
    expect(r.misE).toBeCloseTo(0.5, 9);
    expect(r.misN).toBeCloseTo(0, 9);
    expect(r.closingError).toBeCloseTo(0.5, 9);
    expect(r.closingAz).toBeCloseTo(270, 8);
    expect(r.perimeter).toBeCloseTo(399.5, 12);
    expect(r.precision).toBeCloseTo(799, 6);
    expect(r.area).toBeCloseTo(10000, 8);
    expect(r.exact).toBe(false);
    // Bowditch: call 1 correction to E = −0.5 × 100 / 399.5; to N = 0
    expect(r.bowditch.corrE[0]).toBeCloseTo((-0.5 * 100) / 399.5, 12);
    expect(r.bowditch.corrN[0]).toBeCloseTo(0, 12);
    // after Bowditch the figure closes to under 1 µm (1e-6 m)
    expect(Math.abs(r.bowditch.residualE)).toBeLessThan(1e-6);
    expect(Math.abs(r.bowditch.residualN)).toBeLessThan(1e-6);
    // the correction shares add up to minus the misclosure
    expect(r.bowditch.corrE.reduce((a, b) => a + b, 0)).toBeCloseTo(-0.5, 12);
  });

  it("calculator shows the misclosure, the 1 : n precision and the Bowditch table", () => {
    const r = run("deed-closure", { start: "X, 0, 0", unit: "m", calls: "0, 100\n90, 100\n180, 100\n270, 99.5", bowditch: true });
    expect(kvValue(r, "Misclosure in easting")).toBe("+0.500 m");
    expect(kvValue(r, "Closing error")).toBe("0.500 m");
    expect(kvValue(r, "Precision")).toBe("1 : 799");
    expect(kvValue(r, "Bearing of closing line")).toBe("270°00′00.0″");
    const bt = tableOf(r, "Bowditch");
    expect(bt.rows).toHaveLength(4);
    expect(bt.rows[3][0]).toBe("D → A");
    // precision 1 : 799 is worse than 1 : 1000, so the rule-of-thumb warning must be shown and labelled as not a standard
    const warn = r.blocks.find((b) => b.kind === "note" && b.tone === "warn");
    expect(warn && warn.kind === "note" && warn.text).toMatch(/not a standard/);
  });

  it("corrected figure of the example closes to under 1 µm and its area is the shoelace area of the corrected beacons", () => {
    const c = calc("deed-closure");
    const r = c.compute(c.example, ctx);
    const left = kvValue(r, "Closure left after correction").match(/(-?[\d.]+e[+-]\d+) m, (-?[\d.]+e[+-]\d+) m/)!;
    expect(Math.abs(Number(left[1]))).toBeLessThan(1e-6);
    expect(Math.abs(Number(left[2]))).toBeLessThan(1e-6);
    const bt = tableOf(r, "Bowditch");
    // independent shoelace on the printed corrected beacons (A is the typed start, then the table rows B, C, D, A)
    const pts = [{ e: 321450, n: 1003210 }, ...bt.rows.slice(0, 3).map((x) => ({ e: Number(x[5]), n: Number(x[6]) }))];
    const corrected = Number(kvValue(r, "Corrected area (m²)"));
    expect(Math.abs(polygonArea(pts) - corrected)).toBeLessThan(0.01); // table is rounded to 1 mm
    const last = bt.rows[3];
    expect(Math.abs(Number(last[5]) - 321450)).toBeLessThan(0.0006);
    expect(Math.abs(Number(last[6]) - 1003210)).toBeLessThan(0.0006);
  });

  it("area of a rectangle: 50 m north, 30 m east, 50 m south, 30 m west = 1500 m² = 0.15 ha", () => {
    const r = run("deed-closure", { start, unit: "m", calls: "N 00 E, 50\nN 90 E, 30\nS 00 E, 50\nS 90 W, 30", bowditch: false });
    expect(kvValue(r, "Area (m²)")).toBe("1500.000");
    expect(kvValue(r, "Area (hectares)")).toBe("0.1500");
    expect(Number(kvValue(r, "Area (acres)"))).toBeCloseTo(1500 / 4046.8564224, 4);
  });

  it("distances in international feet are converted with 0.3048 and shown in metres (100 ft square)", () => {
    // 100 ft = 30.48 m. Square area = 30.48² = 929.0304 m². Acres = 10 000 ft² / 43 560 = 0.229568…
    const r = run("deed-closure", { start, unit: "ft", calls: sq, bowditch: false });
    expect(kvValue(r, "Perimeter")).toBe("121.920 m");
    expect(kvValue(r, "Area (m²)")).toBe("929.030");
    expect(Number(kvValue(r, "Area (acres)"))).toBeCloseTo(10000 / 43560, 4);
  });

  it("3-4-5 triangle with two calls: the area uses the closing line (hand calc)", () => {
    // Start (0,0); call 1 north 3 → (0,3); call 2 to (4,0): bearing = 180° − atan(4/3) = 126.8699°, distance 5.
    // End (4,0). Closing line from (4,0) back to (0,0) has length 4, bearing 270°. Triangle area = ½ × 4 × 3 = 6.
    const az2 = 180 - (Math.atan(4 / 3) * 180) / Math.PI;
    const r = deedTraverse({ e: 0, n: 0 }, [{ az: 0, dist: 3 }, { az: az2, dist: 5 }]);
    expect(r.area).toBeCloseTo(6, 10);
    expect(r.closingError).toBeCloseTo(4, 10);
    expect(r.closingAz).toBeCloseTo(270, 8);
  });

  it("round trip: calls cut from known points rebuild the same points and area", () => {
    const poly = [
      { e: 500, n: 700 },
      { e: 561.3, n: 742.9 },
      { e: 590.2, n: 701.4 },
      { e: 551.7, n: 655.1 },
      { e: 512.2, n: 660.8 },
    ];
    const calls = poly.map((p, i) => bearingDist(p, poly[(i + 1) % poly.length]));
    const r = deedTraverse(poly[0], calls);
    expect(r.exact).toBe(true);
    expect(r.closingError).toBeLessThan(1e-9);
    r.pts.slice(0, -1).forEach((p, i) => {
      expect(p.e).toBeCloseTo(poly[i].e, 8);
      expect(p.n).toBeCloseTo(poly[i].n, 8);
    });
    expect(r.area).toBeCloseTo(polygonArea(poly), 8);
  });

  it("warns when the deed lines cross (bow-tie)", () => {
    // N 100, then SE-ish line, N again… (0,0) → (0,100) → (100,0) → (100,100) closes back by a crossing line
    const calls = [
      { az: 0, dist: 100 },
      { az: bearingDist({ e: 0, n: 100 }, { e: 100, n: 0 }).az, dist: bearingDist({ e: 0, n: 100 }, { e: 100, n: 0 }).dist },
      { az: 0, dist: 100 },
    ];
    expect(deedTraverse({ e: 0, n: 0 }, calls).simple).toBe(false);
  });

  it("edge cases: one call, negative or zero distance, empty calls", () => {
    expect(errorOf(() => run("deed-closure", { calls: "N 10 E, 50" }))).toMatch(/at least 2 calls/);
    expect(errorOf(() => run("deed-closure", { calls: "N 10 E, 50\nS 80 E, 0" }))).toMatch(/Line 2.*more than zero/);
    expect(errorOf(() => run("deed-closure", { calls: "N 10 E, 50\nS 80 E, -4" }))).toMatch(/Line 2.*more than zero/);
    expect(errorOf(() => run("deed-closure", { calls: "" }))).toMatch(/Deed calls/);
    expect(errorOf(() => run("deed-closure", { start: "" }))).toMatch(/Start point/);
  });

  it("bad input gives plain sentences that name the line", () => {
    expect(errorOf(() => run("deed-closure", { calls: "N 45 E, 100\nabc, 50" }))).toMatch(/Line 2 bearing/);
    // comment lines still count towards the line number
    expect(errorOf(() => run("deed-closure", { calls: "# header\nN 45 E, 100\nN 10 E, x12" }))).toMatch(/Line 3.*not a number/);
    expect(errorOf(() => run("deed-closure", { calls: "N 45 E, 100\n, 50" }))).toMatch(/Line 2: this call has no bearing/);
    expect(errorOf(() => run("deed-closure", { calls: "N 45 E, 100\nN 10 E," }))).toMatch(/Line 2: this call has no distance/);
    expect(errorOf(() => run("deed-closure", { calls: "N 45 30 E 100\nN 10 E, 5" }))).toMatch(/Line 1: a call needs exactly a bearing and a distance/);
    expect(errorOf(() => run("deed-closure", { start: "A, 1000, abc" }))).toMatch(/Line 1.*Northing/);
    for (const calls of ["N 45 E, 100\nabc, 50", "N 45 E,"]) {
      expect(errorOf(() => run("deed-closure", { calls }))).not.toMatch(/NaN|undefined/);
    }
  });
});

describe("beacon-subdivision", () => {
  const rect = "C1, 0, 0\nC2, 100, 0\nC3, 100, 40\nC4, 0, 40";

  it("a rectangle divided into 4 gives four equal rectangles (hand calc: 100 × 40 → 25 × 40 = 1000 m² each)", () => {
    const s = subdivideQuad(
      [{ e: 0, n: 0 }, { e: 100, n: 0 }, { e: 100, n: 40 }, { e: 0, n: 40 }],
      4,
      0
    );
    expect(s.plots).toHaveLength(4);
    s.plots.forEach((p) => {
      expect(p.area).toBeCloseTo(1000, 9);
      expect(p.lenFirst).toBeCloseTo(25, 9);
      expect(p.lenSecond).toBeCloseTo(25, 9);
    });
    expect(s.parcelArea).toBeCloseTo(4000, 9);
    expect(Math.abs(s.difference)).toBeLessThan(1e-6);
    // 4 corners + 3 + 3 division points, numbered round the perimeter from corner 1
    expect(s.beacons.map((b) => b.name)).toEqual(["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9", "B10"]);
    const at = (name: string) => s.beacons.find((b) => b.name === name)!;
    expect([at("B2").e, at("B2").n]).toEqual([25, 0]);
    expect([at("B4").e, at("B4").n]).toEqual([75, 0]);
    expect([at("B5").e, at("B5").n]).toEqual([100, 0]); // corner 2
    expect([at("B7").e, at("B7").n]).toEqual([75, 40]);
    expect([at("B9").e, at("B9").n]).toEqual([25, 40]);
    expect([at("B10").e, at("B10").n]).toEqual([0, 40]); // corner 4
    // new boundaries run due north (bearing 0), 40 m long: B2–B9, B3–B8, B4–B7
    expect(s.boundaries.map((b) => `${b.from}-${b.to}`)).toEqual(["B2-B9", "B3-B8", "B4-B7"]);
    s.boundaries.forEach((b) => {
      expect(b.az).toBeCloseTo(0, 9);
      expect(b.dist).toBeCloseTo(40, 9);
    });
  });

  it("the calculator reports the same for the rectangle, with a passing area check", () => {
    const r = run("beacon-subdivision", { corners: rect, plots: "4", pair: "12" });
    const t = tableOf(r, "Plot areas");
    expect(t.rows.map((x) => x[2])).toEqual(["1000.000", "1000.000", "1000.000", "1000.000"]);
    expect(t.totals?.[2]).toBe("4000.000");
    const checks = r.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items.every((i) => i.pass)).toBe(true);
    const bt = tableOf(r, "Beacon list");
    expect(bt.csvName).toBe("beacons");
    expect(bt.rows[0]).toEqual(["B1", "Corner (C1)", "0.000", "0.000"]);
    expect(bt.rows[1][1]).toBe("New division point");
  });

  it("dividing the other pair of sides (2–3 and 4–1) into 3 gives 100 × 13.333 plots", () => {
    // Sides P2P3 (x = 100, y 0→40) and P4P1 (x = 0) are cut: strips 100 m long and 40/3 m wide, area 4000/3 each
    const s = subdivideQuad(
      [{ e: 0, n: 0 }, { e: 100, n: 0 }, { e: 100, n: 40 }, { e: 0, n: 40 }],
      3,
      1
    );
    s.plots.forEach((p) => expect(p.area).toBeCloseTo(4000 / 3, 9));
    s.boundaries.forEach((b) => expect(b.dist).toBeCloseTo(100, 9));
    expect(s.beacons).toHaveLength(8);
  });

  it("irregular quadrilateral: plot areas add up to the parcel, which also equals ½|AC × BD| (independent formula)", () => {
    // For any simple quadrilateral ABCD the area is half the cross product of its diagonals.
    const P = [
      { e: 447210.0, n: 1327850.0 },
      { e: 447330.0, n: 1327846.0 },
      { e: 447336.0, n: 1327946.0 },
      { e: 447214.0, n: 1327950.0 },
    ];
    const diag = (q: typeof P) => Math.abs((q[2].e - q[0].e) * (q[3].n - q[1].n) - (q[2].n - q[0].n) * (q[3].e - q[1].e)) / 2;
    for (const pair of [0, 1] as const) {
      for (const n of [2, 5, 7]) {
        const s = subdivideQuad(P, n, pair);
        expect(Math.abs(s.parcelArea - diag(P))).toBeLessThan(1e-6);
        expect(Math.abs(s.sumAreas - s.parcelArea)).toBeLessThan(1e-6); // 1 mm²
        s.plots.forEach((p) => expect(Math.abs(p.area - diag(p.pts as typeof P))).toBeLessThan(1e-6));
      }
    }
  });

  it("works for a clockwise or an anticlockwise corner order", () => {
    const cw = [{ e: 0, n: 0 }, { e: 0, n: 40 }, { e: 100, n: 40 }, { e: 100, n: 0 }];
    const s = subdivideQuad(cw, 4, 0);
    expect(s.sumAreas).toBeCloseTo(4000, 9);
    s.plots.forEach((p) => expect(p.area).toBeGreaterThan(0));
  });

  it("refuses a self-intersecting quadrilateral with a plain sentence", () => {
    const msg = errorOf(() => run("beacon-subdivision", { corners: "A, 0, 0\nB, 100, 100\nC, 100, 0\nD, 0, 100", plots: "3" }));
    expect(msg).toMatch(/self-intersecting/);
    expect(msg).not.toMatch(/NaN|undefined/);
  });

  it("edge cases: collinear corners, wrong number of corners, bad plot count, empty", () => {
    expect(errorOf(() => run("beacon-subdivision", { corners: "A, 0, 0\nB, 10, 0\nC, 20, 0\nD, 30, 0", plots: "3" }))).toMatch(/self-intersecting|no area/);
    expect(errorOf(() => run("beacon-subdivision", { corners: "A, 0, 0\nB, 10, 0\nC, 10, 10", plots: "3" }))).toMatch(/exactly 4 corners.*entered 3/);
    expect(errorOf(() => run("beacon-subdivision", { corners: "", plots: "3" }))).toMatch(/exactly 4 corners/);
    expect(errorOf(() => run("beacon-subdivision", { corners: rect, plots: "1" }))).toMatch(/2 or more/);
    expect(errorOf(() => run("beacon-subdivision", { corners: rect, plots: "2.5" }))).toMatch(/whole number/);
    expect(errorOf(() => run("beacon-subdivision", { corners: rect, plots: "-4" }))).toMatch(/2 or more/);
    expect(errorOf(() => run("beacon-subdivision", { corners: rect, plots: "" }))).toMatch(/Number of plots/);
  });

  it("bad input names the line", () => {
    expect(errorOf(() => run("beacon-subdivision", { corners: "A, 0, 0\nB, 100, x\nC, 100, 40\nD, 0, 40", plots: "3" }))).toMatch(/Line 2.*Northing.*not a number/);
  });
});

describe("tolerance-check", () => {
  const base = { profile: "My spec", cAng: "10", minRatio: "5000", cLev: "12", stations: "", angMis: "", linPrec: "", levK: "", levMis: "" };
  const items = (r: Result) => {
    const b = r.blocks.find((x) => x.kind === "checks");
    if (!b || b.kind !== "checks") throw new Error("no checks block");
    return b.items;
  };

  it("limits follow c√n and c√K (hand calc: 10″·√4 = 20″, 12 mm·√4 = 24 mm, 12·√0.25 = 6 mm)", () => {
    expect(angularLimit(10, 4)).toBeCloseTo(20, 12);
    expect(angularLimit(10, 6)).toBeCloseTo(10 * Math.sqrt(6), 12);
    expect(levellingLimit(12, 4)).toBeCloseTo(24, 12);
    expect(levellingLimit(12, 0.25)).toBeCloseTo(6, 12);
  });

  it("the worked example: angular passes, linear passes, levelling fails", () => {
    // c√n = 10·√6 = 24.49″ ≥ 18″ passes; 1:7400 is better than 1:5000 passes; 12·√6.2 = 29.88 mm < 31 mm fails
    const r = run("tolerance-check");
    expect(items(r).map((i) => i.pass)).toEqual([true, true, false]);
    const t = tableOf(r, "Limits and results");
    expect(t.rows[0][1]).toBe("c√n = 10.00″ × √6 = 24.49″");
    expect(t.rows[2][1]).toBe("c√K = 12.00 mm × √6.20 = 29.88 mm");
    expect(t.rows.map((x) => x[4])).toEqual(["Passes", "Passes", "Fails"]);
  });

  it("the example profile is labelled as an unofficial example and the warning is always shown", () => {
    const r = run("tolerance-check");
    const text = JSON.stringify(r);
    expect(text).toContain("EXAMPLE, NOT AN OFFICIAL NIGERIAN LIMIT (UNVERIFIED)");
    expect(r.blocks[0].kind).toBe("note");
    expect(calc("tolerance-check").example.profile).toBe("EXAMPLE, NOT AN OFFICIAL NIGERIAN LIMIT (UNVERIFIED)");
  });

  it("the limit itself passes and just above fails (boundary), and the sign is ignored", () => {
    const at = (m: string) => items(run("tolerance-check", { ...base, stations: "4", angMis: m }))[0].pass;
    expect(at("20")).toBe(true);
    expect(at("-20")).toBe(true);
    expect(at("20.01")).toBe(false);
    expect(at("-20.01")).toBe(false);
    expect(items(run("tolerance-check", { ...base, levK: "4", levMis: "24" }))[0].pass).toBe(true);
    expect(items(run("tolerance-check", { ...base, levK: "4", levMis: "-24.5" }))[0].pass).toBe(false);
  });

  it("linear precision compares the n of 1 : n (a larger n is better)", () => {
    const at = (p: string) => items(run("tolerance-check", { ...base, linPrec: p }))[0].pass;
    expect(at("5000")).toBe(true);
    expect(at("1:5000")).toBe(true);
    expect(at("1 : 12000")).toBe(true);
    expect(at("4999")).toBe(false);
    expect(at("1:300")).toBe(false);
  });

  it("each test is optional, but at least one is needed", () => {
    const r = run("tolerance-check", { ...base, linPrec: "6000" });
    expect(items(r)).toHaveLength(1);
    expect(errorOf(() => run("tolerance-check", base))).toMatch(/at least one survey test/);
  });

  it("bad input gives plain sentences naming the field", () => {
    expect(errorOf(() => run("tolerance-check", { ...base, stations: "6" }))).toMatch(/Angular misclosure.*not a number/);
    expect(errorOf(() => run("tolerance-check", { ...base, angMis: "12" }))).toMatch(/Number of stations.*not a number/);
    expect(errorOf(() => run("tolerance-check", { ...base, stations: "2.5", angMis: "12" }))).toMatch(/whole number/);
    expect(errorOf(() => run("tolerance-check", { ...base, stations: "0", angMis: "12" }))).toMatch(/whole number of 1 or more/);
    expect(errorOf(() => run("tolerance-check", { ...base, cAng: "0", stations: "4", angMis: "12" }))).toMatch(/Angular constant c must be more than zero/);
    expect(errorOf(() => run("tolerance-check", { ...base, levK: "0", levMis: "5" }))).toMatch(/Levelled distance K must be more than zero/);
    expect(errorOf(() => run("tolerance-check", { ...base, levK: "-3", levMis: "5" }))).toMatch(/Levelled distance K must be more than zero/);
    expect(errorOf(() => run("tolerance-check", { ...base, cLev: "", levK: "3", levMis: "5" }))).toMatch(/Levelling constant c/);
    expect(errorOf(() => run("tolerance-check", { ...base, minRatio: "abc", linPrec: "5000" }))).toMatch(/Minimum linear precision n.*not a number/);
  });
});
