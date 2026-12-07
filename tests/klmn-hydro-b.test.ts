// Module M, Stage M-b tests. Checkpoint M-b1: sounding-position, hydro-planning.
import { describe, expect, it } from "vitest";
import { formatAngle, UserError } from "../src/lib/angles";
import type { Ctx, Calculator, Values } from "../src/calculators/types";
import { HYDRO_B_CALCULATORS } from "../src/calculators/hydro-b";
import {
  bodyToNed,
  leverNed,
  lineCount,
  mat3T,
  mat3Vec,
  planMultibeam,
  planSingleBeam,
  reducedDepth,
  swathWidth,
  transducerFix,
  type Attitude,
  type Vec3,
} from "../src/lib/hydro-b";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const D = Math.PI / 180;
const calc = (id: string): Calculator => {
  const c = HYDRO_B_CALCULATORS.find((x) => x.id === id);
  if (!c) throw new Error(`calculator ${id} missing`);
  return c;
};
const att = (h: number, r: number, p: number, heave = 0): Attitude => ({ heading: h * D, roll: r * D, pitch: p * D, heave });

/** Message of the UserError thrown by fn (fails the test if nothing or another error is thrown). */
function userMessage(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError but nothing was thrown");
}

// Independent route for rotations: Rodrigues' formula about fixed axes, no shared code with hydro-b.ts.
// Frame: forward = (1,0,0), starboard = (0,1,0), down = (0,0,1) (right-handed), then body → NED
// for a vector v means: rotate by roll about forward, then by pitch about starboard (stored as
// a rotation of +pitch), then by heading about down, all about fixed axes (= Rz·Ry·Rx).
function rodrigues(v: Vec3, axis: Vec3, a: number): Vec3 {
  const [kx, ky, kz] = axis;
  const c = Math.cos(a), s = Math.sin(a);
  const dot = kx * v[0] + ky * v[1] + kz * v[2];
  const cross: Vec3 = [ky * v[2] - kz * v[1], kz * v[0] - kx * v[2], kx * v[1] - ky * v[0]];
  return [v[0] * c + cross[0] * s + kx * dot * (1 - c), v[1] * c + cross[1] * s + ky * dot * (1 - c), v[2] * c + cross[2] * s + kz * dot * (1 - c)];
}
function independentOffset(headingDeg: number, rollDeg: number, pitchDeg: number, x: number, y: number, z: number): Vec3 {
  let v: Vec3 = [y, x, z]; // body: forward, starboard, down
  v = rodrigues(v, [1, 0, 0], rollDeg * D);
  v = rodrigues(v, [0, 1, 0], pitchDeg * D);
  v = rodrigues(v, [0, 0, 1], headingDeg * D);
  return v; // north, east, down
}

describe("sounding-position: maths", () => {
  it("zero roll/pitch reduces to a plain heading rotation (hand calc: heading 30°, lever 2 stbd, 3 fwd, 4 down)", () => {
    // north = y·cos(ψ) − x·sin(ψ) = 3·0.8660254 − 2·0.5 = 1.5980762
    // east  = y·sin(ψ) + x·cos(ψ) = 3·0.5 + 2·0.8660254 = 3.2320508 ; down = 4
    const o = leverNed(att(30, 0, 0), { x: 2, y: 3, z: 4 });
    expect(o.north).toBeCloseTo(1.5980762, 6);
    expect(o.east).toBeCloseTo(3.2320508, 6);
    expect(o.down).toBeCloseTo(4, 12);
  });

  it("matches the plain 2-D rotation formula for many headings", () => {
    for (let h = -180; h <= 360; h += 37) {
      const o = leverNed(att(h, 0, 0), { x: -1.7, y: 4.2, z: 0.9 });
      expect(o.north).toBeCloseTo(4.2 * Math.cos(h * D) - -1.7 * Math.sin(h * D), 10);
      expect(o.east).toBeCloseTo(4.2 * Math.sin(h * D) + -1.7 * Math.cos(h * D), 10);
    }
  });

  it("heading 90° maps forward to east; heading 0° maps forward to north; starboard at heading 0 is east", () => {
    const a = leverNed(att(90, 0, 0), { x: 0, y: 2, z: 0 });
    expect(a.east).toBeCloseTo(2, 12);
    expect(a.north).toBeCloseTo(0, 12);
    const b = leverNed(att(0, 0, 0), { x: 0, y: 2, z: 0 });
    expect(b.north).toBeCloseTo(2, 12);
    const c = leverNed(att(0, 0, 0), { x: 1.5, y: 0, z: 0 });
    expect(c.east).toBeCloseTo(1.5, 12);
    const d = leverNed(att(90, 0, 0), { x: 1.5, y: 0, z: 0 });
    expect(d.north).toBeCloseTo(-1.5, 12); // starboard of an east-going vessel is south
  });

  it("pure roll φ: a transducer z below the antenna moves sideways by z·sin φ, to PORT for starboard-down roll", () => {
    const phi = 10;
    const z = 5;
    const o = leverNed(att(0, phi, 0), { x: 0, y: 0, z });
    expect(o.east).toBeCloseTo(-z * Math.sin(phi * D), 12); // heading north: port is west (−east)
    expect(o.north).toBeCloseTo(0, 12);
    expect(o.down).toBeCloseTo(z * Math.cos(phi * D), 12);
    const o2 = leverNed(att(90, phi, 0), { x: 0, y: 0, z });
    expect(o2.north).toBeCloseTo(z * Math.sin(phi * D), 12); // heading east: port is north
    // negative roll (port down) moves it to starboard
    expect(leverNed(att(0, -phi, 0), { x: 0, y: 0, z }).east).toBeCloseTo(z * Math.sin(phi * D), 12);
  });

  it("pure pitch θ (bow up): a point z below the antenna moves FORWARD by z·sin θ; a point ahead rises by y·sin θ", () => {
    const th = 8;
    const o = leverNed(att(0, 0, th), { x: 0, y: 0, z: 5 });
    expect(o.north).toBeCloseTo(5 * Math.sin(th * D), 12);
    expect(o.down).toBeCloseTo(5 * Math.cos(th * D), 12);
    const p = leverNed(att(0, 0, th), { x: 0, y: 6, z: 0 });
    expect(p.down).toBeCloseTo(-6 * Math.sin(th * D), 12); // up = negative down
    expect(p.north).toBeCloseTo(6 * Math.cos(th * D), 12);
  });

  it("agrees with an independent Rodrigues-formula route for a general attitude", () => {
    const cases: [number, number, number, number, number, number][] = [
      [132.5, 2.25, -1.1667, 0.6, 3.5, 5.1],
      [10, -20, 15, -2, 4, 1],
      [271, 35, -12, 1.2, -3.3, 2.8],
    ];
    for (const [h, r, p, x, y, z] of cases) {
      const o = leverNed(att(h, r, p), { x, y, z });
      const ind = independentOffset(h, r, p, x, y, z);
      expect(o.north).toBeCloseTo(ind[0], 10);
      expect(o.east).toBeCloseTo(ind[1], 10);
      expect(o.down).toBeCloseTo(ind[2], 10);
    }
  });

  it("round trip: the transpose of the matrix returns the lever arm; the matrix is orthonormal", () => {
    const C = bodyToNed(132.5 * D, 3 * D, -4 * D);
    const body: Vec3 = [3.5, 0.6, 5.1];
    const back = mat3Vec(mat3T(C), mat3Vec(C, body));
    back.forEach((x, i) => expect(x).toBeCloseTo(body[i], 12));
    const o = mat3Vec(C, body);
    expect(Math.hypot(...o)).toBeCloseTo(Math.hypot(...body), 12);
  });

  it("transducer position and height (hand calc, zero attitude)", () => {
    // heading 0: E = 1000 + 0.6 = 1000.6 ; N = 2000 + 3.5 = 2003.5
    // height = 4.30 + 0.12 (heave) − 5.10 = −0.68 ; with heave already in the antenna height: 4.30 − 5.10 = −0.80
    const base = { e: 1000, n: 2000, h: 4.3, att: att(0, 0, 0, 0.12), lever: { x: 0.6, y: 3.5, z: 5.1 } };
    const a = transducerFix({ ...base, heaveInHeight: false });
    expect(a.e).toBeCloseTo(1000.6, 12);
    expect(a.n).toBeCloseTo(2003.5, 12);
    expect(a.h).toBeCloseTo(-0.68, 12);
    expect(a.dropBelowAntenna).toBeCloseTo(5.1, 12);
    const b = transducerFix({ ...base, heaveInHeight: true });
    expect(b.h).toBeCloseTo(-0.8, 12);
    expect(b.heaveAdded).toBe(0);
  });

  it("reduced depth: seabed height = transducer height − measured depth, depth is positive down", () => {
    // transducer at −0.68 m (below CD) and 9.35 m of water under it: seabed at −10.03 m, depth 10.03 m
    expect(reducedDepth(-0.68, 9.35)).toBeCloseTo(10.03, 12);
    expect(reducedDepth(1.2, 5)).toBeCloseTo(3.8, 12);
  });

  it("refuses impossible attitude and non-finite numbers with plain sentences", () => {
    const lever = { x: 0, y: 0, z: 1 };
    expect(userMessage(() => transducerFix({ e: 0, n: 0, h: 0, att: att(0, 120, 0), lever, heaveInHeight: false }))).toMatch(/roll must be between/);
    expect(userMessage(() => transducerFix({ e: 0, n: 0, h: 0, att: att(0, 0, -100), lever, heaveInHeight: false }))).toMatch(/pitch must be between/);
    expect(userMessage(() => transducerFix({ e: NaN, n: 0, h: 0, att: att(0, 0, 0), lever, heaveInHeight: false }))).toMatch(/antenna/);
  });
});

describe("sounding-position: calculator", () => {
  const c = () => calc("sounding-position");

  it("example matches the independent Rodrigues route", () => {
    const r = c().compute(c().example, ctx);
    const kvBlock = r.blocks.find((b) => b.kind === "kv");
    expect(kvBlock?.kind).toBe("kv");
    const rows = kvBlock && kvBlock.kind === "kv" ? Object.fromEntries(kvBlock.rows) : {};
    // heading 132°30′, roll 2°15′, pitch −1°10′, lever 0.60 / 3.50 / 5.10, antenna 543210.45, 712845.90, 4.30, heave 0.12
    const ind = independentOffset(132.5, 2.25, -(1 + 10 / 60), 0.6, 3.5, 5.1);
    expect(rows["Transducer Easting"]).toBe((543210.45 + ind[1]).toFixed(3));
    expect(rows["Transducer Northing"]).toBe((712845.9 + ind[0]).toFixed(3));
    expect(rows["Transducer height above chart datum"]).toBe((4.3 + 0.12 - ind[2]).toFixed(3));
    expect(rows["Depth below chart datum (positive down)"]).toBe((9.35 - (4.3 + 0.12 - ind[2])).toFixed(3));
  });

  it("produces an epoch table with CSV name and five rows, and a plot", () => {
    const r = c().compute(c().example, ctx);
    const t = r.blocks.find((b) => b.kind === "table");
    expect(t && t.kind === "table" ? t.rows.length : 0).toBe(5);
    expect(t && t.kind === "table" ? t.csvName : "").toBeTruthy();
    expect(r.blocks.some((b) => b.kind === "plot")).toBe(true);
    expect(r.blocks.some((b) => b.kind === "checks")).toBe(true);
  });

  it("with zero attitude the table is the plain heading rotation (consistency)", () => {
    const v: Values = {
      ...c().example,
      heading: "90",
      roll: "0",
      pitch: "0",
      heave: "0",
      depth: "",
      epochs: "t1, 1000, 2000, 3, 90, 0, 0, 0",
    };
    const r = c().compute(v, ctx);
    const t = r.blocks.find((b) => b.kind === "table");
    // lever 0.60 stbd, 3.50 fwd at heading 90: east += 3.50, north −= 0.60
    expect(t && t.kind === "table" ? t.rows[0].slice(5, 7) : []).toEqual(["1003.500", "1999.400"]);
  });

  it("heave tick box removes the heave from the height", () => {
    const base: Values = { ...c().example, roll: "0", pitch: "0", heading: "0", epochs: "", depth: "" };
    const heightOf = (v: Values) => {
      const b = c().compute(v, ctx).blocks.find((x) => x.kind === "kv");
      return b && b.kind === "kv" ? b.rows.find((r) => r[0] === "Transducer height above chart datum")?.[1] : "";
    };
    expect(heightOf({ ...base, heaveIncluded: false })).toBe("-0.680");
    expect(heightOf({ ...base, heaveIncluded: true })).toBe("-0.800");
  });

  it("names the bad line and field in plain sentences", () => {
    const badLine = userMessage(() => c().compute({ ...c().example, epochs: "t1, 1000, 2000, 3, 90, 0, 0, 0\nt2, 1000, abc, 3, 90, 0, 0, 0" }, ctx));
    expect(badLine).toMatch(/Line 2/);
    expect(badLine).toMatch(/not a number/);
    const short = userMessage(() => c().compute({ ...c().example, epochs: "# header\nt1, 1000, 2000" }, ctx));
    expect(short).toMatch(/Line 2/);
    expect(short).toMatch(/8 values/);
    expect(userMessage(() => c().compute({ ...c().example, antenna: "" }, ctx))).toMatch(/Antenna position/);
    expect(userMessage(() => c().compute({ ...c().example, lever: "1, 2" }, ctx))).toMatch(/Lever arm/);
    expect(userMessage(() => c().compute({ ...c().example, roll: "95" }, ctx))).toMatch(/roll must be between/);
    expect(userMessage(() => c().compute({ ...c().example, heading: "abc" }, ctx))).toMatch(/Heading/);
  });
});

describe("hydro-planning: maths", () => {
  it("swath width 2·d·tan(θ/2): 90° at 10 m is exactly 20 m", () => {
    expect(swathWidth(10, 90 * D)).toBeCloseTo(20, 12);
    expect(swathWidth(12, 120 * D)).toBeCloseTo(24 * Math.sqrt(3), 12);
  });

  it("multibeam worked example by hand", () => {
    // depth 10 m, θ = 90°  → swath = 2·10·tan 45° = 20 m (usable 100 % → effective 20 m)
    // spacing = 20·(1 − 0.25) = 15 m ; width 100 m → lines = ceil((100 − 20)/15) + 1 = ceil(5.333) + 1 = 7
    // length 500 m → total 7·500 = 3500 m ; speed 2.5 m/s → 1400 s ; 6 turns · 120 s = 720 s ; total 2120 s
    const p = planMultibeam({ depth: 10, openingAngle: 90 * D, overlapPct: 25, usablePct: 100, length: 500, width: 100, speed: 2.5, turnTime: 120 });
    expect(p.swath).toBeCloseTo(20, 12);
    expect(p.effectiveSwath).toBeCloseTo(20, 12);
    expect(p.spacing).toBeCloseTo(15, 12);
    expect(p.count).toBe(7);
    expect(p.totalLength).toBeCloseTo(3500, 9);
    expect(p.timeOnLine).toBeCloseTo(1400, 9);
    expect(p.turns).toBe(6);
    expect(p.turnTime).toBeCloseTo(720, 9);
    expect(p.totalTime).toBeCloseTo(2120, 9);
  });

  it("usable % shrinks the effective swath: 80 % of 20 m = 16 m, spacing 16·0.75 = 12 m", () => {
    const p = planMultibeam({ depth: 10, openingAngle: 90 * D, overlapPct: 25, usablePct: 80, length: 500, width: 100, speed: 2.5, turnTime: 0 });
    expect(p.effectiveSwath).toBeCloseTo(16, 12);
    expect(p.spacing).toBeCloseTo(12, 12);
    expect(p.count).toBe(Math.ceil((100 - 16) / 12) + 1); // 7 + 1 = 8
    expect(p.count).toBe(8);
  });

  it("line count edge cases: one swath covers the width; exact fit is not rounded up", () => {
    expect(lineCount(18, 20, 15)).toBe(1);
    expect(lineCount(20, 20, 15)).toBe(1);
    expect(lineCount(80, 20, 15)).toBe(5); // (80−20)/15 = 4 exactly
    expect(lineCount(80.0001, 20, 15)).toBe(6);
    const exact = planMultibeam({ depth: 10, openingAngle: 90 * D, overlapPct: 25, usablePct: 100, length: 100, width: 80, speed: 1, turnTime: 0 });
    expect(exact.count).toBe(5);
  });

  it("consistency: lines cover the width, parts add to the whole, line positions are evenly spread inside the area", () => {
    for (const width of [35, 100, 250.7, 899.9]) {
      const p = planMultibeam({ depth: 12, openingAngle: 120 * D, overlapPct: 20, usablePct: 90, length: 1000, width, speed: 2.6, turnTime: 90 });
      expect(p.coveredWidth).toBeGreaterThanOrEqual(width - 1e-9);
      expect(p.totalTime).toBeCloseTo(p.timeOnLine + p.turnTime, 9);
      expect(p.totalLength).toBeCloseTo(p.count * 1000, 9);
      expect(p.positions.length).toBe(p.count);
      if (p.count > 1) {
        expect(p.positions[0]).toBeCloseTo(p.effectiveSwath / 2, 9);
        expect(p.positions[p.count - 1]).toBeCloseTo(width - p.effectiveSwath / 2, 9);
        expect(p.evenSpacing).toBeLessThanOrEqual(p.spacing + 1e-9); // even spacing is never wider than the nominal one
      }
    }
  });

  it("single-beam worked example by hand", () => {
    // 10 mm on a 1:5000 map = 10·5000/1000 = 50 m ; cross ratio 10 → 500 m
    // area 4000 m (length) × 900 m (width): main lines = ceil(900/50) + 1 = 19, cross = ceil(4000/500) + 1 = 9
    // lengths: 19·4000 = 76000 ; 9·900 = 8100 ; total 84100 m ; speed 2.5 m/s ; turn 60 s
    // main time = 30400 + 18·60 = 31480 ; cross time = 3240 + 8·60 = 3720 ; changeover 60 ; total 35260 s
    const p = planSingleBeam({ mapSpacingMm: 10, scale: 5000, crossRatio: 10, length: 4000, width: 900, speed: 2.5, turnTime: 60 });
    expect(p.main.spacing).toBeCloseTo(50, 12);
    expect(p.cross.spacing).toBeCloseTo(500, 12);
    expect(p.main.count).toBe(19);
    expect(p.cross.count).toBe(9);
    expect(p.totalLength).toBeCloseTo(84100, 9);
    expect(p.main.totalTime).toBeCloseTo(31480, 9);
    expect(p.cross.totalTime).toBeCloseTo(3720, 9);
    expect(p.totalTime).toBeCloseTo(35260, 9);
    // evenly spread lines run edge to edge
    expect(p.main.positions[0]).toBeCloseTo(0, 12);
    expect(p.main.positions[18]).toBeCloseTo(900, 9);
  });

  it("refuses zero, negative and impossible inputs with plain sentences", () => {
    const ok = { depth: 10, openingAngle: 90 * D, overlapPct: 25, usablePct: 100, length: 500, width: 100, speed: 2.5, turnTime: 60 };
    expect(userMessage(() => planMultibeam({ ...ok, depth: 0 }))).toMatch(/depth/i);
    expect(userMessage(() => planMultibeam({ ...ok, depth: -5 }))).toMatch(/depth/i);
    expect(userMessage(() => planMultibeam({ ...ok, openingAngle: 180 * D }))).toMatch(/opening angle/);
    expect(userMessage(() => planMultibeam({ ...ok, openingAngle: 0 }))).toMatch(/opening angle/);
    expect(userMessage(() => planMultibeam({ ...ok, overlapPct: 100 }))).toMatch(/overlap/i);
    expect(userMessage(() => planMultibeam({ ...ok, overlapPct: -1 }))).toMatch(/overlap/i);
    expect(userMessage(() => planMultibeam({ ...ok, usablePct: 0 }))).toMatch(/usable/i);
    expect(userMessage(() => planMultibeam({ ...ok, speed: 0 }))).toMatch(/speed/);
    expect(userMessage(() => planMultibeam({ ...ok, turnTime: -1 }))).toMatch(/turn time/);
    expect(userMessage(() => planMultibeam({ ...ok, width: 0 }))).toMatch(/width/);
    expect(userMessage(() => planMultibeam({ ...ok, length: NaN }))).toMatch(/length/);
    const sb = { mapSpacingMm: 10, scale: 5000, crossRatio: 10, length: 4000, width: 900, speed: 2.5, turnTime: 60 };
    expect(userMessage(() => planSingleBeam({ ...sb, mapSpacingMm: 0 }))).toMatch(/millimetres/);
    expect(userMessage(() => planSingleBeam({ ...sb, scale: -1 }))).toMatch(/scale/);
    expect(userMessage(() => planSingleBeam({ ...sb, crossRatio: 0 }))).toMatch(/ratio/);
  });
});

describe("hydro-planning: calculator", () => {
  const c = () => calc("hydro-planning");
  const rowsOf = (v: Values) => {
    const r = c().compute(v, ctx);
    const b = r.blocks.find((x) => x.kind === "kv");
    return b && b.kind === "kv" ? Object.fromEntries(b.rows) : {};
  };

  it("multibeam example matches the hand calculation", () => {
    // depth 12, θ 120°: swath = 24·tan 60° = 41.569 ; effective (90 %) = 37.412 ; spacing (20 % overlap) = 29.930
    // width 900: ceil((900 − 37.412)/29.930) + 1 = ceil(28.82) + 1 = 30 ; length 4000 → total 120000 m
    // time on line = 120000/2.6 = 46153.8 s ; turns 29·180 = 5220 s ; total 51373.8 s
    const rows = rowsOf(c().example);
    expect(rows["Swath width on the sea bed, 2·d·tan(θ/2)"]).toBe("41.569");
    expect(rows["Effective swath"]).toBe("37.412");
    expect(rows["Line spacing, effective swath × (1 − overlap)"]).toBe("29.930");
    expect(rows["Number of lines"]).toBe("30");
    expect(rows["Total line length"]).toBe("120000.000");
    expect(rows["Total time"]).toContain("14:16:14");
  });

  it("single-beam example gives 19 main lines and 9 cross lines", () => {
    const rows = rowsOf({ ...c().example, sounder: "single", length: "4000", width: "900", speed: "2.5", turn: "60" });
    expect(rows["Main-line spacing on the ground, mm × scale / 1000"]).toBe("50.000");
    expect(rows["Number of main lines"]).toBe("19");
    expect(rows["Number of cross lines"]).toBe("9");
    expect(rows["Total line length"]).toBe("84100.000");
  });

  it("has a plot, a CSV line list and checks for multibeam", () => {
    const r = c().compute(c().example, ctx);
    expect(r.blocks.some((b) => b.kind === "plot")).toBe(true);
    const t = r.blocks.find((b) => b.kind === "table");
    expect(t && t.kind === "table" ? t.rows.length : 0).toBe(30);
    const chk = r.blocks.find((b) => b.kind === "checks");
    expect(chk && chk.kind === "checks" ? chk.items.every((i) => i.pass) : false).toBe(true);
  });

  it("names the field in plain sentences", () => {
    expect(userMessage(() => c().compute({ ...c().example, depth: "abc" }, ctx))).toMatch(/Depth/);
    expect(userMessage(() => c().compute({ ...c().example, depth: "-3" }, ctx))).toMatch(/depth/);
    expect(userMessage(() => c().compute({ ...c().example, theta: "" }, ctx))).toMatch(/Swath opening angle/);
    expect(userMessage(() => c().compute({ ...c().example, sounder: "single", mapmm: "x" }, ctx))).toMatch(/Main-line spacing/);
    expect(userMessage(() => c().compute({ ...c().example, speed: "0" }, ctx))).toMatch(/speed/);
  });
});

describe("generic smoke checks for every Stage M-b calculator", () => {
  const variants: [string, Calculator, Values][] = [
    ...HYDRO_B_CALCULATORS.map((k): [string, Calculator, Values] => [k.id, k, k.example]),
    ["hydro-planning (single beam)", calc("hydro-planning"), { ...calc("hydro-planning").example, sounder: "single" }],
  ];

  it("lists only calculators of the right group with unique kebab-case ids", () => {
    const ids = HYDRO_B_CALCULATORS.map((k) => k.id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/));
    HYDRO_B_CALCULATORS.forEach((k) => {
      expect(k.group).toBe("Hydrographic surveying");
      expect(k.hint.length).toBeGreaterThan(10);
    });
    expect(calc("sounding-position").keywords).toMatch(/sounding/);
    expect(calc("hydro-planning").keywords).toMatch(/iho/);
  });

  it("example covers every input key and select values are valid", () => {
    HYDRO_B_CALCULATORS.forEach((k) => {
      k.fields.forEach((f) => {
        expect(k.example).toHaveProperty(f.key);
        if (f.type === "select") expect(f.options?.map((o) => o.value)).toContain(k.example[f.key]);
        if (f.type === "textarea") expect(f.label).toMatch(/:/);
      });
    });
  });

  for (const [name, k, ex] of variants) {
    it(`${name}: example runs, has a kv or table block, no NaN/undefined/Infinity, working non-empty`, () => {
      const r = k.compute(ex, ctx);
      expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
      expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
      expect((r.working ?? []).length).toBeGreaterThan(0);
    });

    it(`${name}: empty input throws a plain UserError or returns without NaN/undefined`, () => {
      const empty: Values = {};
      for (const f of k.fields) {
        if (f.type === "select") empty[f.key] = ex[f.key];
        else if (f.type === "checkbox") empty[f.key] = false;
        else empty[f.key] = "";
      }
      try {
        const r = k.compute(empty, ctx);
        expect(JSON.stringify(r)).not.toMatch(/NaN|undefined/);
      } catch (e) {
        expect(e).toBeInstanceOf(UserError);
        expect((e as Error).message).not.toMatch(/NaN|undefined/);
        expect((e as Error).message.length).toBeGreaterThan(5);
      }
    });
  }
});
