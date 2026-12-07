import { describe, expect, it } from "vitest";
import { UserError, formatAngle } from "../src/lib/angles";
import type { Ctx, Values } from "../src/calculators/types";
import { HYDRO_C_CALCULATORS } from "../src/calculators/hydro-c";
import {
  averageEndArea,
  bedDepthAt,
  cutArea,
  dredgeVolumes,
  makeTemplate,
  parseBedSections,
  parseChainage,
  positivePartArea,
  templateDepth,
  templateProfile,
} from "../src/lib/hydro-c";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const byId = (id: string) => {
  const c = HYDRO_C_CALCULATORS.find((x) => x.id === id);
  if (!c) throw new Error(`calculator ${id} not found`);
  return c;
};

// ---------------------------------------------------------------------------
// Generic smoke checks applied to every calculator of this stage
// ---------------------------------------------------------------------------
describe("smoke checks for every Stage M-c calculator", () => {
  for (const calc of HYDRO_C_CALCULATORS) {
    describe(calc.id, () => {
      it("has the contract fields", () => {
        expect(calc.group).toBe("Hydrographic surveying");
        expect(calc.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        for (const f of calc.fields) {
          expect(Object.prototype.hasOwnProperty.call(calc.example, f.key)).toBe(true);
          if (f.type === "select") {
            expect(f.options?.map((o) => o.value)).toContain(calc.example[f.key]);
          }
        }
      });

      it("example runs and gives kv or table blocks, no NaN/undefined/Infinity, non-empty working", () => {
        const r = calc.compute(calc.example, ctx);
        expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
        expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
        expect((r.working ?? []).length).toBeGreaterThan(0);
        expect(JSON.stringify(r.working)).not.toMatch(/NaN|undefined|Infinity/);
      });

      it("empty input throws a plain UserError or returns clean output", () => {
        const empty: Record<string, string | boolean> = {};
        for (const f of calc.fields) {
          if (f.type === "textarea" || f.type === "text") empty[f.key] = "";
          else if (f.type === "checkbox") empty[f.key] = false;
          else empty[f.key] = calc.example[f.key];
        }
        try {
          const r = calc.compute(empty, ctx);
          expect(JSON.stringify(r)).not.toMatch(/NaN|undefined/);
        } catch (e) {
          expect(e).toBeInstanceOf(UserError);
          expect((e as Error).message).not.toMatch(/NaN|undefined/);
          expect((e as Error).message.length).toBeGreaterThan(10);
        }
      });
    });
  }
});

// ---------------------------------------------------------------------------
// dredging-volume
// ---------------------------------------------------------------------------
describe("dredging-volume maths", () => {
  // Hand calculation (written out step by step).
  // Template: bottom width B = 40 m (half-width 20 m), side slope s = 2 (2H:1V),
  // design depth D = 10 m, allowable over-depth 0.5 m.
  //   T(x) = 10 for |x| <= 20, and T(x) = 10 - (|x| - 20)/2 outside.
  // Chainage 0: bed flat at 7 m. Cut thickness c = T - 7.
  //   Required: c = 3 for |x| <= 20; c reaches 0 where (|x|-20)/2 = 3, i.e. |x| = 26.
  //     One side: 20 x 3 + 1/2 x 6 x 3 = 60 + 9 = 69. Both sides 138 m².
  //   Payable (template + 0.5): c = 3.5; zero where (|x|-20)/2 = 3.5, |x| = 27.
  //     One side: 20 x 3.5 + 1/2 x 7 x 3.5 = 70 + 12.25 = 82.25. Both 164.5 m².
  // Chainage 100: bed flat at 8 m.
  //   Required: c = 2; zero at |x| = 24. One side 40 + 1/2 x 4 x 2 = 44. Both 88 m².
  //   Payable: c = 2.5; zero at |x| = 25. One side 50 + 1/2 x 5 x 2.5 = 56.25. Both 112.5 m².
  // Chainage 250: bed flat at 10 m (exactly at design depth).
  //   Required: c = 0 inside, negative outside, so 0.
  //   Payable: c = 0.5; zero at |x| = 21. One side 20 x 0.5 + 1/2 x 1 x 0.5 = 10.25. Both 20.5 m².
  // Volumes by average end area:
  //   0 to 100 (L = 100): required (138 + 88)/2 x 100 = 11300; payable (164.5 + 112.5)/2 x 100 = 13850.
  //   100 to 250 (L = 150): required (88 + 0)/2 x 150 = 6600; payable (112.5 + 20.5)/2 x 150 = 9975.
  //   Totals: required 17900, payable 23825, over-depth 5925 m³.
  const handText = [
    ...[-50, 0, 50].map((o) => `0, ${o}, 7`),
    ...[-50, 0, 50].map((o) => `100, ${o}, 8`),
    ...[-50, 0, 50].map((o) => `250, ${o}, 10`),
  ].join("\n");
  const hand = makeTemplate(40, 2, 10, 0.5);

  it("matches the hand-solved example", () => {
    const r = dredgeVolumes(parseBedSections(handText), hand);
    expect(r.sections[0].reqArea).toBeCloseTo(138, 9);
    expect(r.sections[1].reqArea).toBeCloseTo(88, 9);
    expect(r.sections[2].reqArea).toBeCloseTo(0, 9);
    expect(r.sections[0].payArea).toBeCloseTo(164.5, 9);
    expect(r.sections[1].payArea).toBeCloseTo(112.5, 9);
    expect(r.sections[2].payArea).toBeCloseTo(20.5, 9);
    expect(r.segments[0].reqVol).toBeCloseTo(11300, 8);
    expect(r.segments[1].reqVol).toBeCloseTo(6600, 8);
    expect(r.segments[0].payVol).toBeCloseTo(13850, 8);
    expect(r.segments[1].payVol).toBeCloseTo(9975, 8);
    expect(r.totalReq).toBeCloseTo(17900, 8);
    expect(r.totalPay).toBeCloseTo(23825, 8);
    expect(r.totalOd).toBeCloseTo(5925, 8);
    expect(r.sections[0].maxShoal).toBeCloseTo(3, 12);
    expect(r.sections[2].maxShoal).toBeCloseTo(0, 12);
  });

  it("the calculator reports the hand-solved numbers", () => {
    const calc = byId("dredging-volume");
    const res = calc.compute(
      { sections: handText, bottom_width: "40", side_slope: "2", design_depth: "10", over_depth: "0.5" },
      ctx
    );
    const summary = res.blocks[0];
    if (summary.kind !== "kv") throw new Error("first block should be kv");
    expect(summary.rows[0][1]).toBe("17900.000 m³");
    expect(summary.rows[1][1]).toBe("5925.000 m³");
    expect(summary.rows[2][1]).toBe("23825.000 m³");
  });

  it("agrees with brute-force numerical integration on a sloping, uneven bed", () => {
    // Independent route: sample the bed and template on a very fine grid (midpoint rule).
    const text = [
      "0, -80, 3.0", "0, -35, 7.5", "0, -10, 9.8", "0, 15, 11.2", "0, 40, 6.1", "0, 95, 2.4",
      "60, -70, 4.0", "60, -20, 10.4", "60, 30, 8.8", "60, 85, 3.3",
    ].join("\n");
    const sections = parseBedSections(text);
    const t = makeTemplate(50, 3, 10, 0.4);
    for (const s of sections) {
      for (const extra of [0, t.overDepth]) {
        const lo = s.pts[0].offset;
        const hi = s.pts[s.pts.length - 1].offset;
        const N = 400000;
        const h = (hi - lo) / N;
        let sum = 0;
        for (let i = 0; i < N; i++) {
          const x = lo + (i + 0.5) * h;
          sum += Math.max(0, templateDepth(t, x, extra) - bedDepthAt(s.pts, x)) * h;
        }
        expect(Math.abs(cutArea(s.pts, t, extra) - sum)).toBeLessThan(1e-3);
      }
    }
  });

  it("parts add up: required + over-depth = payable, segments add to the totals", () => {
    const r = dredgeVolumes(
      parseBedSections("0,-50,6\n0,0,5\n0,50,7\n40,-50,6.5\n40,0,4\n40,50,7.5\n90,-50,8\n90,0,6\n90,50,9"),
      makeTemplate(30, 2.5, 9, 0.3)
    );
    for (const s of r.sections) expect(s.reqArea + s.odArea).toBeCloseTo(s.payArea, 10);
    expect(r.totalReq + r.totalOd).toBeCloseTo(r.totalPay, 8);
    expect(r.segments.reduce((a, s) => a + s.payVol, 0)).toBeCloseTo(r.totalPay, 8);
    expect(r.segments.map((s) => s.length)).toEqual([40, 50]);
  });

  it("identical sections give area x length", () => {
    const rows = (ch: number) => [-30, 0, 30].map((o) => `${ch}, ${o}, 6`).join("\n");
    const t = makeTemplate(20, 2, 8, 0);
    const r = dredgeVolumes(parseBedSections(`${rows(0)}\n${rows(75)}`), t);
    // required area: 10 x 2 + 2 x 1/2 ... by hand: inside c = 2 over |x| <= 10; zero at |x| = 14
    // one side 10 x 2 + 1/2 x 4 x 2 = 24, both 48 m²; volume 48 x 75 = 3600.
    expect(r.sections[0].reqArea).toBeCloseTo(48, 10);
    expect(r.totalReq).toBeCloseTo(3600, 8);
    expect(r.totalOd).toBeCloseTo(0, 10); // over-depth zero
    expect(r.totalPay).toBeCloseTo(r.totalReq, 10);
  });

  it("is unchanged when design depth and all bed depths are shifted by the same amount", () => {
    const text = (d: number) => `0,-40,${5 + d}\n0,0,${6.2 + d}\n0,40,${4.1 + d}\n30,-40,${5.5 + d}\n30,0,${7 + d}\n30,40,${4.9 + d}`;
    const a = dredgeVolumes(parseBedSections(text(0)), makeTemplate(30, 3, 9, 0.2));
    const b = dredgeVolumes(parseBedSections(text(2.5)), makeTemplate(30, 3, 11.5, 0.2));
    expect(b.totalReq).toBeCloseTo(a.totalReq, 8);
    expect(b.totalPay).toBeCloseTo(a.totalPay, 8);
  });

  it("is mirror symmetric about the centreline", () => {
    const left = "0,-60,4\n0,-20,7\n0,0,8\n0,20,6\n0,60,5\n50,-60,4\n50,-20,7\n50,0,8\n50,20,6\n50,60,5";
    const right = "0,60,4\n0,20,7\n0,0,8\n0,-20,6\n0,-60,5\n50,60,4\n50,20,7\n50,0,8\n50,-20,6\n50,-60,5";
    const t = makeTemplate(30, 2, 9, 0.3);
    expect(dredgeVolumes(parseBedSections(right), t).totalPay).toBeCloseTo(dredgeVolumes(parseBedSections(left), t).totalPay, 9);
  });

  it("handles negative depths (drying bed above datum) and counts them as cut", () => {
    // Bed at -1 m (1 m above datum) everywhere; template bottom 5 m, wide, steep.
    // c = T - (-1) = T + 1: inside 6. Slope s = 1: zero where 5 - (|x|-5) = -1 i.e. |x| = 11.
    // One side 5 x 6 + 1/2 x 6 x 6 = 30 + 18 = 48; both 96 m². Survey spans +-20.
    const rows = (ch: number) => [-20, 0, 20].map((o) => `${ch}, ${o}, -1`).join("\n");
    const r = dredgeVolumes(parseBedSections(`${rows(0)}\n${rows(10)}`), makeTemplate(10, 1, 5, 0));
    expect(r.sections[0].reqArea).toBeCloseTo(96, 10);
    expect(r.totalReq).toBeCloseTo(960, 8);
  });

  it("returns zero when the bed is already deeper than the design everywhere", () => {
    const rows = (ch: number) => [-30, 0, 30].map((o) => `${ch}, ${o}, 12`).join("\n");
    const r = dredgeVolumes(parseBedSections(`${rows(0)}\n${rows(50)}`), makeTemplate(20, 3, 9, 0.5));
    expect(r.totalReq).toBe(0);
    expect(r.totalPay).toBe(0);
  });

  it("flags a survey that does not cover the full bottom width", () => {
    const rows = (ch: number) => [-5, 0, 5].map((o) => `${ch}, ${o}, 6`).join("\n");
    const r = dredgeVolumes(parseBedSections(`${rows(0)}\n${rows(50)}`), makeTemplate(40, 2, 9, 0));
    expect(r.sections.every((s) => !s.coversBottom)).toBe(true);
    const res = byId("dredging-volume").compute(
      { sections: `${rows(0)}\n${rows(50)}`, bottom_width: "40", side_slope: "2", design_depth: "9", over_depth: "0" },
      ctx
    );
    const checks = res.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items[0].pass).toBe(false);
    expect(res.blocks.some((b) => b.kind === "note" && b.tone === "warn")).toBe(true);
  });

  it("sorts unordered rows and accepts km+m chainage", () => {
    const s = parseBedSections("1+100, 10, 5\n1+000, 0, 6\n1+100, -10, 5\n1+000, 10, 6\n1+100, 0, 4\n1+000, -10, 6");
    expect(s.map((x) => x.chainage)).toEqual([1000, 1100]);
    expect(s[1].pts.map((p) => p.offset)).toEqual([-10, 0, 10]);
    expect(parseChainage("0+250.5")).toBeCloseTo(250.5, 12);
    expect(parseChainage("1250")).toBe(1250);
  });

  it("positivePartArea and averageEndArea behave", () => {
    expect(positivePartArea(10, 2, 4)).toBe(30);
    expect(positivePartArea(10, -2, -4)).toBe(0);
    expect(positivePartArea(10, 2, -2)).toBeCloseTo(5, 12); // triangle: base 10 x 2/(2+2) = 5, height 2, area 5
    expect(positivePartArea(10, -2, 2)).toBeCloseTo(5, 12);
    expect(averageEndArea(100, 50, 20)).toBe(1500);
  });

  it("templateProfile gives the outline for drawing", () => {
    const t = makeTemplate(40, 2, 10, 0);
    const p = templateProfile(t, -50, 50, 0, 0);
    // reaches datum (depth 0) at |x| = 20 + 10 x 2 = 40
    expect(p[0]).toEqual([-40, 0]);
    expect(p[p.length - 1]).toEqual([40, 0]);
    expect(p.map((q) => q[1])).toEqual([0, 10, 10, 0]);
    expect(templateProfile(t, 500, 600, 0, 0)).toEqual([]);
  });

  it("makeTemplate rejects impossible templates with plain sentences", () => {
    expect(() => makeTemplate(0, 3, 9, 0)).toThrow(/bottom width/i);
    expect(() => makeTemplate(30, 0, 9, 0)).toThrow(/side slope/i);
    expect(() => makeTemplate(30, 3, 0, 0)).toThrow(/design depth/i);
    expect(() => makeTemplate(30, 3, 9, -0.1)).toThrow(/over-depth/i);
  });
});

describe("dredging-volume calculator: example and bad input", () => {
  const calc = byId("dredging-volume");
  const good = { ...calc.example };

  it("the example agrees with an independent brute-force integral", () => {
    const t = makeTemplate(120, 4, 9.5, 0.3);
    const sections = parseBedSections(String(good.sections));
    expect(sections).toHaveLength(4);
    const brute = (extra: number) => {
      const areas = sections.map((s) => {
        const lo = s.pts[0].offset;
        const hi = s.pts[s.pts.length - 1].offset;
        const N = 240000;
        const h = (hi - lo) / N;
        let sum = 0;
        for (let i = 0; i < N; i++) {
          const x = lo + (i + 0.5) * h;
          sum += Math.max(0, templateDepth(t, x, extra) - bedDepthAt(s.pts, x)) * h;
        }
        return sum;
      });
      let v = 0;
      for (let i = 1; i < areas.length; i++) v += ((areas[i - 1] + areas[i]) / 2) * (sections[i].chainage - sections[i - 1].chainage);
      return v;
    };
    const r = dredgeVolumes(sections, t);
    expect(Math.abs(r.totalReq - brute(0))).toBeLessThan(0.5);
    expect(Math.abs(r.totalPay - brute(0.3))).toBeLessThan(0.5);
    expect(r.totalReq).toBeGreaterThan(0);
    expect(r.totalPay).toBeGreaterThan(r.totalReq);
  });

  it("example has the expected blocks, including a plot and CSV tables", () => {
    const res = calc.compute(good, ctx);
    expect(res.blocks.some((b) => b.kind === "plot")).toBe(true);
    const tables = res.blocks.filter((b) => b.kind === "table");
    expect(tables).toHaveLength(2);
    for (const tb of tables) if (tb.kind === "table") expect(tb.csvName).toMatch(/\.csv$/);
    expect(res.working?.join("\n")).toContain("Total required");
  });

  const run = (over: Partial<typeof good>) => () => calc.compute({ ...good, ...over } as Values, ctx);

  it("names the line and the problem for a bad number", () => {
    expect(run({ sections: "0, -10, 5\n0, 0, 6\n0, abc, 7\n50, -10, 5" })).toThrow(/Line 3/);
    expect(run({ sections: "0, -10, 5\n0, 0, 6\n0, abc, 7\n50, -10, 5" })).toThrow(/not a number/);
    expect(run({ sections: "0, -10, 5\n0, 0, 6\n0, 10" })).toThrow(/Line 3.*three values/);
  });

  it("names the field for a bad template value", () => {
    expect(run({ bottom_width: "wide" })).toThrow(/Bottom width/);
    expect(run({ side_slope: "" })).toThrow(/Side slope/);
    expect(run({ design_depth: "0" })).toThrow(/design depth/i);
    expect(run({ over_depth: "-1" })).toThrow(/over-depth/i);
  });

  it("refuses too few chainages, too few offsets, duplicate offsets and empty input", () => {
    expect(run({ sections: "0, -10, 5\n0, 0, 6\n0, 10, 7" })).toThrow(/two chainages/);
    expect(run({ sections: "0, -10, 5\n0, 0, 6\n0, 10, 7\n50, -10, 5\n50, 10, 6" })).toThrow(/at least three offsets/);
    expect(run({ sections: "0, -10, 5\n0, 0, 6\n0, 0, 7\n50, -10, 5\n50, 0, 4\n50, 10, 6" })).toThrow(/Line 3.*line 2/);
    expect(run({ sections: "" })).toThrow(UserError);
    expect(run({ sections: "# only a comment" })).toThrow(/Enter the bed sections/);
  });

  it("rejects numbers too large to use", () => {
    expect(run({ bottom_width: "1e999" })).toThrow(/too large/);
  });

  it("no error message contains NaN or undefined", () => {
    const bad = [{ sections: "" }, { bottom_width: "" }, { side_slope: "x" }, { sections: "1,2" }, { design_depth: "-3" }];
    for (const b of bad) {
      try {
        calc.compute({ ...good, ...b } as unknown as Values, ctx);
        throw new Error("should have thrown");
      } catch (e) {
        expect(e).toBeInstanceOf(UserError);
        expect((e as Error).message).not.toMatch(/NaN|undefined/);
      }
    }
  });
});
