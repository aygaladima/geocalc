import { describe, expect, it } from "vitest";
import { backBearing, formatDMS, parseAngle, toQuadrant, norm360, UserError } from "../src/lib/angles";
import { chainageOffset, intersectBearings, intersectDistances, intersectLineCircle, join, pointAtChainage, polar } from "../src/lib/cogo";
import { areaByCoordinates, simpson, trapezoidal } from "../src/lib/area";
import { computeTraverse } from "../src/lib/traverse";
import { adjustLevels, reduceLevels } from "../src/lib/levelling";
import { convertLength, convertArea } from "../src/lib/units";

describe("angles", () => {
  it("parses the supported formats", () => {
    expect(parseAngle("45 30 15")).toBeCloseTo(45 + 30 / 60 + 15 / 3600, 12);
    expect(parseAngle("45°30′15″")).toBeCloseTo(45.504166666667, 10);
    expect(parseAngle("45.5")).toBe(45.5);
    expect(parseAngle("-10 30")).toBeCloseTo(-10.5, 12);
  });
  it("parses quadrant bearings", () => {
    expect(parseAngle("N 45 30 E")).toBeCloseTo(45.5, 12);
    expect(parseAngle("S 10 E")).toBeCloseTo(170, 12);
    expect(parseAngle("S 10 W")).toBeCloseTo(190, 12);
    expect(parseAngle("N 10 W")).toBeCloseTo(350, 12);
    expect(parseAngle("N 0 E")).toBe(0);
    expect(parseAngle("S 90 W")).toBeCloseTo(270, 12);
  });
  it("rejects bad input with plain sentences", () => {
    expect(() => parseAngle("")).toThrow(UserError);
    expect(() => parseAngle("45 75 00")).toThrow(/minutes/);
    expect(() => parseAngle("N 120 E")).toThrow(/between 0 and 90/);
    expect(() => parseAngle("abc")).toThrow(UserError);
  });
  it("formats DMS with carry and quadrant text", () => {
    expect(formatDMS(45.504166666667)).toBe("45°30′15″");
    expect(formatDMS(29.99999999)).toBe("30°00′00″");
    expect(toQuadrant(135)).toBe("S 45°00′00″ E");
    expect(toQuadrant(315)).toBe("N 45°00′00″ W");
  });
  it("normalises bearings at the boundaries", () => {
    expect(norm360(360)).toBe(0);
    expect(norm360(-90)).toBe(270);
    expect(backBearing(0)).toBe(180);
    expect(backBearing(270)).toBe(90);
    expect(backBearing(180)).toBe(0);
  });
});

describe("units", () => {
  it("converts length and area", () => {
    expect(convertLength(1, "ft", "m")).toBeCloseTo(0.3048, 12);
    expect(convertLength(1, "usft", "m")).toBeCloseTo(0.3048006096, 9);
    expect(convertArea(1, "ha", "m2")).toBe(10000);
    expect(convertArea(1, "acre", "m2")).toBeCloseTo(4046.8564224, 7);
  });
});

describe("cogo", () => {
  it("joins two points", () => {
    const j = join({ e: 0, n: 0 }, { e: 100, n: 100 });
    expect(j.az).toBeCloseTo(45, 10);
    expect(j.dist).toBeCloseTo(141.4213562373, 9);
    expect(j.quadrant).toBe("NE");
    expect(join({ e: 0, n: 0 }, { e: 0, n: -5 }).az).toBeCloseTo(180, 10);
    expect(join({ e: 0, n: 0 }, { e: -5, n: 0 }).az).toBeCloseTo(270, 10);
    expect(join({ e: 0, n: 0 }, { e: 5, n: 0 }).az).toBeCloseTo(90, 10);
  });
  it("refuses a zero-length join", () => {
    expect(() => join({ e: 1, n: 1 }, { e: 1, n: 1 })).toThrow(/identical/);
  });
  it("polar is the inverse of join", () => {
    const p = polar({ e: 500, n: 1000 }, 123.456, 321.5);
    const j = join({ e: 500, n: 1000 }, p);
    expect(j.az).toBeCloseTo(123.456, 9);
    expect(j.dist).toBeCloseTo(321.5, 9);
  });
  it("intersects bearings", () => {
    const r = intersectBearings({ e: 0, n: 0 }, 45, { e: 100, n: 0 }, 315);
    expect(r.p.e).toBeCloseTo(50, 9);
    expect(r.p.n).toBeCloseTo(50, 9);
    expect(() => intersectBearings({ e: 0, n: 0 }, 45, { e: 10, n: 0 }, 225)).toThrow(/parallel/);
  });
  it("intersects distances (3-4-5)", () => {
    const r = intersectDistances({ e: 0, n: 0 }, 5, { e: 6, n: 0 }, 5);
    expect(r.right.e).toBeCloseTo(3, 9);
    expect(r.right.n).toBeCloseTo(-4, 9);
    expect(r.left.n).toBeCloseTo(4, 9);
    expect(() => intersectDistances({ e: 0, n: 0 }, 1, { e: 10, n: 0 }, 1)).toThrow(/do not meet/);
  });
  it("intersects a line with a circle", () => {
    const r = intersectLineCircle({ e: 0, n: -10 }, 0, { e: 0, n: 0 }, 5);
    expect(r.length).toBe(2);
    expect(r[0].p.n).toBeCloseTo(-5, 9);
    expect(r[1].p.n).toBeCloseTo(5, 9);
    expect(intersectLineCircle({ e: 20, n: 0 }, 0, { e: 0, n: 0 }, 5)).toEqual([]);
  });
  it("chainage and offset round trip", () => {
    const a = { e: 100, n: 200 }, b = { e: 300, n: 400 };
    const p = pointAtChainage(a, b, 120, 15);
    const r = chainageOffset(a, b, p);
    expect(r.chainage).toBeCloseTo(120, 9);
    expect(r.offset).toBeCloseTo(15, 9);
  });
});

describe("area", () => {
  it("computes a rectangle either way round", () => {
    const rect = [{ e: 0, n: 0 }, { e: 100, n: 0 }, { e: 100, n: 50 }, { e: 0, n: 50 }];
    const ccw = areaByCoordinates(rect);
    expect(ccw.area).toBeCloseTo(5000, 9);
    expect(ccw.perimeter).toBeCloseTo(300, 9);
    expect(ccw.clockwise).toBe(false);
    const cw = areaByCoordinates([...rect].reverse());
    expect(cw.area).toBeCloseTo(5000, 9);
    expect(cw.clockwise).toBe(true);
  });
  it("is stable for large coordinates", () => {
    const o = { e: 5e5, n: 1e7 };
    const r = areaByCoordinates([{ e: o.e, n: o.n }, { e: o.e + 30, n: o.n }, { e: o.e + 30, n: o.n + 40 }, { e: o.e, n: o.n + 40 }]);
    expect(r.area).toBeCloseTo(1200, 8);
  });
  it("flags a bow-tie", () => {
    const bow = areaByCoordinates([{ e: 0, n: 0 }, { e: 10, n: 10 }, { e: 10, n: 0 }, { e: 0, n: 10 }]);
    expect(bow.selfIntersecting).toBe(true);
  });
  it("needs three points", () => {
    expect(() => areaByCoordinates([{ e: 0, n: 0 }, { e: 1, n: 1 }])).toThrow(/3 points/);
  });
  it("trapezoidal and Simpson agree with a parabola y = x² (Simpson exact)", () => {
    const ys = [0, 1, 4, 9, 16];
    expect(simpson(ys, 1)).toBeCloseTo(64 / 3, 10);
    expect(trapezoidal(ys, 1)).toBeCloseTo(22, 10);
    expect(() => simpson([1, 2, 3, 4], 1)).toThrow();
  });
});

describe("traverse", () => {
  const sq = (dists: number[], mode: "bearings" = "bearings") =>
    computeTraverse({
      mode, start: { e: 1000, n: 1000 }, c: 30,
      legs: [0, 90, 180, 270].map((b, i) => ({ name: "ABCD"[i], value: b, dist: dists[i] })),
    });
  it("closes a perfect square", () => {
    const r = sq([100, 100, 100, 100]);
    expect(r.closingError).toBeLessThan(1e-9);
    expect(r.bowditch.coords[3].e).toBeCloseTo(1000, 9);
  });
  it("applies Bowditch in proportion to length", () => {
    const r = sq([100, 100, 99, 100]);
    expect(r.misN).toBeCloseTo(1, 9);
    expect(r.misE).toBeCloseTo(0, 9);
    expect(r.closingError).toBeCloseTo(1, 9);
    expect(r.precision).toBeCloseTo(399, 6);
    expect(r.bowditch.corrN[0]).toBeCloseTo(-100 / 399, 9);
    expect(r.bowditch.coords[3].n).toBeCloseTo(1000, 9);
    expect(r.bowditch.coords[3].e).toBeCloseTo(1000, 9);
  });
  it("applies Transit in proportion to |ΔN| and |ΔE|", () => {
    const r = sq([100, 100, 99, 100]);
    // |dN| = 100 and 99 only; correction N = -1 * |dN| / 199
    expect(r.transit.corrN[0]).toBeCloseTo(-100 / 199, 9);
    expect(r.transit.corrN[1]).toBeCloseTo(0, 9);
    expect(r.transit.coords[3].n).toBeCloseTo(1000, 9);
  });
  it("adjusts angular misclosure equally and checks ±c√n", () => {
    const r = computeTraverse({
      mode: "angles", start: { e: 0, n: 0 }, firstBearing: 0, clockwise: true, c: 30,
      legs: [
        { name: "A", value: 90 + 20 / 3600, dist: 100 },
        { name: "B", value: 90 - 10 / 3600, dist: 100 },
        { name: "C", value: 90, dist: 100 },
        { name: "D", value: 90, dist: 100 },
      ],
    });
    expect(r.angular!.misclosure * 3600).toBeCloseTo(10, 6);
    expect(r.angular!.correctionEach * 3600).toBeCloseTo(-2.5, 6);
    expect(r.angular!.tolerance * 3600).toBeCloseTo(60, 6);
    expect(r.angular!.ok).toBe(true);
    expect(r.legs.reduce((s, l) => s + l.correctedAngle!, 0)).toBeCloseTo(360, 10);
  });
  it("propagates bearings for a clockwise and an anticlockwise square", () => {
    const mk = (cw: boolean, first: number) =>
      computeTraverse({
        mode: "angles", start: { e: 0, n: 0 }, firstBearing: first, clockwise: cw, c: 30,
        legs: ["A", "B", "C", "D"].map((name) => ({ name, value: 90, dist: 100 })),
      });
    const cw = mk(true, 0);
    expect(cw.legs.map((l) => Math.round(l.bearing))).toEqual([0, 90, 180, 270]);
    expect(cw.closingError).toBeLessThan(1e-9);
    const ccw = mk(false, 0);
    expect(ccw.legs.map((l) => Math.round(l.bearing))).toEqual([0, 270, 180, 90]);
    expect(ccw.closingError).toBeLessThan(1e-9);
  });
  it("handles a link traverse between known points", () => {
    const r = computeTraverse({
      mode: "bearings", start: { e: 0, n: 0 }, end: { e: 100, n: 100 }, c: 30,
      legs: [{ name: "A", value: 0, dist: 100.02 }, { name: "B", value: 90, dist: 100 }],
    });
    expect(r.misN).toBeCloseTo(0.02, 9);
    expect(r.bowditch.coords[1].n).toBeCloseTo(100, 9);
    expect(r.bowditch.coords[1].e).toBeCloseTo(100, 9);
  });
  it("rejects a zero distance", () => {
    expect(() => computeTraverse({ mode: "bearings", start: { e: 0, n: 0 }, c: 30, legs: [{ name: "A", value: 0, dist: 0 }, { name: "B", value: 90, dist: 10 }] })).toThrow(/greater than zero/);
  });
});

describe("levelling", () => {
  const rows = [
    { name: "A", bs: 1.524 },
    { name: "B", is: 1.8 },
    { name: "C", fs: 0.915, bs: 2.2 },
    { name: "D", fs: 1.1 },
  ];
  it("reduces by rise and fall with arithmetic checks", () => {
    const r = reduceLevels(rows, "riseFall", 100, undefined, 12);
    expect(r.rows[1].rl).toBeCloseTo(99.724, 9);
    expect(r.rows[1].fall).toBeCloseTo(0.276, 9);
    expect(r.rows[2].rl).toBeCloseTo(100.609, 9);
    expect(r.rows[3].rl).toBeCloseTo(101.709, 9);
    expect(r.sumBS - r.sumFS).toBeCloseTo(1.709, 9);
    expect(r.checkBsFs).toBe(true);
    expect(r.checkRiseFall).toBe(true);
  });
  it("height of collimation gives the same levels", () => {
    const a = reduceLevels(rows, "riseFall", 100, undefined, 12);
    const b = reduceLevels(rows, "collimation", 100, undefined, 12);
    a.rows.forEach((r, i) => expect(b.rows[i].rl).toBeCloseTo(r.rl, 9));
    expect(b.rows[0].hi).toBeCloseTo(101.524, 9);
    expect(b.rows[2].hi).toBeCloseTo(102.809, 9);
  });
  it("reports the closing error against ±c√K and distributes it", () => {
    const loop = [
      { name: "BM1", bs: 1.5 },
      { name: "TP1", fs: 1.2, bs: 1.4, dist: 500 },
      { name: "TP2", fs: 1.1, bs: 1.6, dist: 500 },
      { name: "BM1", fs: 2.192, dist: 1000 },
    ];
    const r = reduceLevels(loop, "riseFall", 50, 50, 12);
    expect(r.misclosure).toBeCloseTo(0.008, 9);
    expect(r.toleranceMm).toBeCloseTo(12 * Math.sqrt(2), 9);
    expect(r.withinTolerance).toBe(true);
    const a = adjustLevels(r, "distance");
    expect(a.rows[3].adjRL).toBeCloseTo(50, 9);
    const b = adjustLevels(r, "setups");
    expect(b.rows[3].adjRL).toBeCloseTo(50, 9);
    expect(b.rows[0].adjRL).toBeCloseTo(50, 9);
  });
  it("rejects a malformed booking", () => {
    expect(() => reduceLevels([{ name: "A", bs: 1 }, { name: "B", is: 1, bs: 2 }, { name: "C", fs: 1 }], "riseFall", 0, undefined, 12)).toThrow(/middle row/);
    expect(() => reduceLevels([{ name: "A", fs: 1 }, { name: "B", fs: 1 }], "riseFall", 0, undefined, 12)).toThrow(/first row/);
  });
});
