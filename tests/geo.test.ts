import { describe, expect, it } from "vitest";
import { ELLIPSOIDS, derive, ecefToGeodetic, geodeticToEcef, helmert, helmertInverse, meridianArc, molodensky, tmForward, tmInverse, utmParams, utmZone, vincentyDirect, vincentyInverse } from "../src/lib/geodesy";
import { CRS, TRANSFORMS, conversionInfo, convertPoint } from "../src/lib/crs";
import { cholesky, inverse, mul, qrLeastSquares, solve, identity, transpose } from "../src/lib/matrix";
import { chiSquareLimits95, solveLsq } from "../src/lib/lsq";
import { adjustLevelNetwork, adjustNetwork2D } from "../src/lib/network";
import { deflectionTable, simpleCurve, verticalCurve } from "../src/lib/curves";
import { solveTriangle, sphericalExcess } from "../src/lib/triangle";
import { curvatureRefraction, tapeCorrections, volumesFromSections, weightedMean, stadia } from "../src/lib/misc";
import { fitTransform } from "../src/lib/transform2d";

const W = ELLIPSOIDS.wgs84;
const C80 = ELLIPSOIDS.clarke1880rgs;

describe("matrix", () => {
  const A = [[4, 2, 0.6], [2, 5, 1], [0.6, 1, 3]];
  it("inverts and solves", () => {
    const P = mul(A, inverse(A));
    P.forEach((row, i) => row.forEach((x, j) => expect(x).toBeCloseTo(i === j ? 1 : 0, 12)));
    const x = solve(A, [1, 2, 3]);
    expect(mul(A, transpose([x]).map((r) => r) as number[][])[0]).toBeDefined();
    const back = A.map((row) => row.reduce((s, v, j) => s + v * x[j], 0));
    expect(back[0]).toBeCloseTo(1, 12);
    expect(back[2]).toBeCloseTo(3, 12);
  });
  it("factorises by Cholesky", () => {
    const L = cholesky(A);
    const R = mul(L, transpose(L));
    R.forEach((row, i) => row.forEach((x, j) => expect(x).toBeCloseTo(A[i][j], 12)));
    expect(() => cholesky([[1, 2], [2, 1]])).toThrow();
  });
  it("QR least squares fits a line exactly", () => {
    const X = [0, 1, 2, 3].map((x) => [1, x]);
    const y = [1, 3, 5, 7];
    const b = qrLeastSquares(X, y);
    expect(b[0]).toBeCloseTo(1, 12);
    expect(b[1]).toBeCloseTo(2, 12);
    expect(identity(2)[1][1]).toBe(1);
  });
});

describe("ellipsoid and meridian arc", () => {
  it("derives WGS84 parameters", () => {
    const d = derive(W);
    expect(d.b).toBeCloseTo(6356752.314245, 5);
    expect(d.e2).toBeCloseTo(0.00669437999014, 12);
  });
  it("meridian arc to 45° (known value 4 984 944.378 m)", () => {
    expect(meridianArc(W, 45)).toBeCloseTo(4984944.378, 2);
    expect(meridianArc(W, 90)).toBeCloseTo(10001965.729, 2);
  });
  it("ECEF round trip", () => {
    const x = geodeticToEcef(W, 9.07, 7.4, 450);
    const g = ecefToGeodetic(W, x);
    expect(g.lat).toBeCloseTo(9.07, 11);
    expect(g.lon).toBeCloseTo(7.4, 11);
    expect(g.h).toBeCloseTo(450, 5);
    const pole = ecefToGeodetic(W, geodeticToEcef(W, 89.9, 10, 100));
    expect(pole.lat).toBeCloseTo(89.9, 10);
  });
});

describe("Transverse Mercator / UTM", () => {
  it("UTM zone finder", () => {
    expect(utmZone(3)).toBe(31);
    expect(utmZone(7.4)).toBe(32);
    expect(utmZone(-180)).toBe(1);
    expect(utmZone(179.9)).toBe(60);
  });
  it("matches the meridian arc on the central meridian", () => {
    const r = tmForward(W, utmParams(31, false), 45, 3);
    expect(r.e).toBeCloseTo(500000, 6);
    expect(r.n).toBeCloseTo(0.9996 * 4984944.378, 2);
    expect(r.scale).toBeCloseTo(0.9996, 9);
    expect(Math.abs(r.convergence)).toBeLessThan(1e-9);
  });
  it("equator on the central meridian", () => {
    const r = tmForward(W, utmParams(32, false), 0, 9);
    expect(r.n).toBeCloseTo(0, 6);
  });
  it("convergence and scale off the central meridian", () => {
    const r = tmForward(W, utmParams(31, false), 45, 4);
    expect(r.convergence).toBeCloseTo(Math.sin((45 * Math.PI) / 180) * 1, 2);
    expect(r.scale).toBeGreaterThan(0.9996);
    expect(r.scale).toBeLessThan(1.0);
  });
  it("round trips to better than 1 mm across a zone and the southern hemisphere", () => {
    const pts: [number, number][] = [[0.1, 3.2], [9.5, 8.9], [14, 2.1], [4.2, 5.8], [-33.9, 18.4], [60, 5.5]];
    for (const [lat, lon] of pts) {
      const z = utmZone(lon);
      const tm = utmParams(z, lat < 0);
      const f = tmForward(W, tm, lat, lon);
      const b = tmInverse(W, tm, f.e, f.n);
      const dN = (b.lat - lat) * 111000, dE = (b.lon - lon) * 111000 * Math.cos((lat * Math.PI) / 180);
      expect(Math.abs(dN)).toBeLessThan(0.001);
      expect(Math.abs(dE)).toBeLessThan(0.001);
    }
  });
  it("Nigeria West Belt origin gives the false easting (EPSG:26391)", () => {
    const p = CRS["EPSG:26391"].projection!.params;
    const r = tmForward(C80, p, 4, 4.5);
    expect(r.e).toBeCloseTo(230738.26, 6);
    expect(r.n).toBeCloseTo(0, 6);
    expect(r.scale).toBeCloseTo(0.99975, 9);
  });
  it("northing increases with latitude on the Mid Belt", () => {
    const p = CRS["EPSG:26392"].projection!.params;
    const a = tmForward(C80, p, 9, 8.5), b = tmForward(C80, p, 10, 8.5);
    expect(b.n - a.n).toBeGreaterThan(110000);
    expect(b.n - a.n).toBeLessThan(112000);
    expect(a.e).toBeCloseTo(670553.98, 6);
  });
  it("refuses a point far outside the zone", () => {
    expect(() => tmForward(W, utmParams(31, false), 10, 100)).toThrow(/too far/);
  });
});

describe("datum shifts", () => {
  const t = TRANSFORMS["minna-wgs84-1168"].params;
  it("geocentric shift Minna -> WGS84 and back", () => {
    const p = { lat: 9.0, lon: 7.5, h: 300 };
    const x = helmert(t, geodeticToEcef(C80, p.lat, p.lon, p.h));
    expect(x.x - geodeticToEcef(C80, p.lat, p.lon, p.h).x).toBeCloseTo(-92, 9);
    const back = ecefToGeodetic(C80, helmertInverse(t, x));
    expect(back.lat).toBeCloseTo(p.lat, 11);
    expect(back.h).toBeCloseTo(300, 5);
  });
  it("Molodensky agrees with the geocentric shift to better than 1 m", () => {
    const p = { lat: 9.0, lon: 7.5, h: 300 };
    const m = molodensky(C80, W, t.tx, t.ty, t.tz, p.lat, p.lon, p.h);
    const g = ecefToGeodetic(W, helmert(t, geodeticToEcef(C80, p.lat, p.lon, p.h)));
    expect(Math.abs(m.lat - g.lat) * 111000).toBeLessThan(1);
    expect(Math.abs(m.lon - g.lon) * 111000).toBeLessThan(1);
    expect(Math.abs(m.h - g.h)).toBeLessThan(1);
  });
  it("labels Helmert conventions with the correct rotation sign", () => {
    const base = { tx: 0, ty: 0, tz: 0, rx: 0, ry: 0, rz: 1, ppm: 0 };
    const X = { x: 6e6, y: 0, z: 0 };
    const pv = helmert({ ...base, convention: "position-vector" }, X);
    const cf = helmert({ ...base, convention: "coordinate-frame" }, X);
    expect(pv.y).toBeCloseTo(6e6 * 4.84813681e-6, 4);
    expect(cf.y).toBeCloseTo(-6e6 * 4.84813681e-6, 4);
    const inv = helmertInverse({ ...base, tx: 10, ppm: 3, convention: "position-vector" }, helmert({ ...base, tx: 10, ppm: 3, convention: "position-vector" }, X));
    expect(inv.x).toBeCloseTo(6e6, 5);
  });
  it("converts between Minna Mid Belt and WGS84 UTM 32N and back", () => {
    const r = convertPoint("EPSG:26392", "EPSG:32632", "geocentric", { e: 700000, n: 1000000 });
    expect(r.e).toBeDefined();
    const back = convertPoint("EPSG:32632", "EPSG:26392", "geocentric", { e: r.e!, n: r.n! });
    expect(back.e).toBeCloseTo(700000, 3);
    expect(back.n).toBeCloseTo(1000000, 3);
    // the shift is of the order of 100 m
    expect(Math.hypot(r.e! - 700000 + 0, 0)).toBeGreaterThan(1);
  });
  it("flags UNVERIFIED parameters before running", () => {
    // EPSG:1754 was checked against the EPSG registry (v11.022) and is VERIFIED,
    // so it no longer raises the flag. Exercise the mechanism with a temporarily
    // unverified transformation, then restore the real status.
    const verified = conversionInfo("EPSG:26392", "EPSG:32632", "helmert", "minna-wgs84-1754");
    expect(verified.issues.filter((i) => i.fatal)).toHaveLength(0);
    expect(verified.transforms.map((t) => t.epsg)).toEqual(["EPSG:1754"]);
    const saved = TRANSFORMS["minna-wgs84-1754"].status;
    TRANSFORMS["minna-wgs84-1754"].status = "UNVERIFIED";
    try {
      const info = conversionInfo("EPSG:26392", "EPSG:32632", "helmert", "minna-wgs84-1754");
      expect(info.issues.some((i) => i.fatal && /UNVERIFIED/.test(i.text))).toBe(true);
    } finally {
      TRANSFORMS["minna-wgs84-1754"].status = saved;
    }
    const ok = conversionInfo("EPSG:26392", "EPSG:32632", "geocentric");
    expect(ok.issues.filter((i) => i.fatal)).toHaveLength(0);
  });
});

describe("Vincenty", () => {
  const G = ELLIPSOIDS.grs80;
  // Flinders Peak to Buninyong: Geoscience Australia worked example (GRS80)
  const lat1 = -(37 + 57 / 60 + 3.7203 / 3600), lon1 = 144 + 25 / 60 + 29.5244 / 3600;
  const lat2 = -(37 + 39 / 60 + 10.1561 / 3600), lon2 = 143 + 55 / 60 + 35.3839 / 3600;
  it("inverse problem", () => {
    const r = vincentyInverse(G, lat1, lon1, lat2, lon2);
    expect(r.dist).toBeCloseTo(54972.271, 2);
    expect(r.az1).toBeCloseTo(306 + 52 / 60 + 5.37 / 3600, 4);
    expect(r.approx).toBe(false);
  });
  it("direct problem reverses the inverse", () => {
    const r = vincentyInverse(G, lat1, lon1, lat2, lon2);
    const d = vincentyDirect(G, lat1, lon1, r.az1, r.dist);
    expect(d.lat).toBeCloseTo(lat2, 9);
    expect(d.lon).toBeCloseTo(lon2, 9);
  });
  it("coincident points and near-antipodal fall-back", () => {
    expect(vincentyInverse(W, 10, 10, 10, 10).dist).toBe(0);
    const r = vincentyInverse(W, 0, 0, 0.5, 179.7);
    expect(Number.isFinite(r.dist)).toBe(true);
    expect(r.dist).toBeGreaterThan(19e6);
  });
});

describe("least squares", () => {
  it("chi-square limits", () => {
    expect(chiSquareLimits95(1).hi).toBeCloseTo(5.024, 3);
    const big = chiSquareLimits95(30);
    expect(big.hi).toBeCloseTo(46.979, 1);
    expect(big.lo).toBeCloseTo(16.791, 1);
  });
  it("recovers exact parameters from noise-free data", () => {
    const A = [[1, 0], [0, 1], [1, 1], [1, -1]];
    const l = [3, 4, 7, -1];
    const r = solveLsq(A, l, [1, 1, 1, 1]);
    expect(r.dx[0]).toBeCloseTo(3, 10);
    expect(r.dx[1]).toBeCloseTo(4, 10);
    expect(r.vtPv).toBeLessThan(1e-20);
    expect(r.dof).toBe(2);
  });
  it("redundancy numbers sum to the degrees of freedom", () => {
    const A = [[1, 0], [0, 1], [1, 1], [1, -1]];
    const r = solveLsq(A, [3.01, 3.98, 7.02, -0.97], [1, 2, 1, 3]);
    expect(r.redundancy.reduce((a, b) => a + b, 0)).toBeCloseTo(2, 10);
  });
  it("levelling network: weighted by distance (hand solution)", () => {
    const r = adjustLevelNetwork(
      [
        { from: "A", to: "B", dh: 2, dist: 1000 },
        { from: "B", to: "C", dh: 3, dist: 1000 },
        { from: "A", to: "C", dh: 5.03, dist: 1000 },
      ],
      { A: 100 }
    );
    const C = r.heights[r.names.indexOf("C")];
    expect(C).toBeCloseTo(105.02, 9); // (105*0.5 + 105.03*1)/1.5
    expect(r.dof).toBe(1);
  });
  it("levelling network: noise-free recovery and datum check", () => {
    const r = adjustLevelNetwork(
      [{ from: "A", to: "B", dh: 2, dist: 500 }, { from: "B", to: "C", dh: 3, dist: 500 }, { from: "C", to: "A", dh: -5, dist: 500 }],
      { A: 10 }
    );
    expect(r.heights[0]).toBeCloseTo(12, 10);
    expect(r.heights[1]).toBeCloseTo(15, 10);
    expect(() => adjustLevelNetwork([{ from: "A", to: "B", dh: 1, dist: 1 }], {})).toThrow(/datum/);
  });
  it("2D network recovers true coordinates from noise-free observations", () => {
    const P = { e: 50, n: 80 };
    const dist = (a: { e: number; n: number }) => Math.hypot(P.e - a.e, P.n - a.n);
    const az = (Math.atan2(P.e - 0, P.n - 0) * 180) / Math.PI;
    const res = adjustNetwork2D(
      { A: { e: 0, n: 0 }, B: { e: 100, n: 0 } },
      { P: { e: 45, n: 70 } },
      [
        { from: "A", to: "P", type: "D", value: dist({ e: 0, n: 0 }), sigma: 0.005 },
        { from: "B", to: "P", type: "D", value: dist({ e: 100, n: 0 }), sigma: 0.005 },
        { from: "A", to: "P", type: "B", value: az, sigma: 10 },
      ]
    );
    expect(res.points[0].e).toBeCloseTo(50, 6);
    expect(res.points[0].n).toBeCloseTo(80, 6);
    expect(res.points[0].ellipse.a).toBeGreaterThan(0);
    expect(res.dof).toBe(1);
  });
  it("2D network refuses too few observations", () => {
    expect(() => adjustNetwork2D({ A: { e: 0, n: 0 } }, { P: { e: 1, n: 1 } }, [{ from: "A", to: "P", type: "D", value: 1.4, sigma: 0.01 }])).toThrow(/not enough/);
  });
});

describe("curves", () => {
  it("simple circular curve elements", () => {
    const c = simpleCurve(300, 40, 1000);
    expect(c.T).toBeCloseTo(109.191, 3);
    expect(c.L).toBeCloseTo(209.4395, 3);
    expect(c.LC).toBeCloseTo(205.2121, 3);
    expect(c.E).toBeCloseTo(300 * (1 / Math.cos((20 * Math.PI) / 180) - 1), 9);
    expect(c.pc).toBeCloseTo(890.809, 3);
    expect(c.pt).toBeCloseTo(890.809 + 209.4395, 3);
  });
  it("deflection table ends at half the deflection angle", () => {
    const c = simpleCurve(300, 40, 1000);
    const t = deflectionTable(c, 20);
    expect(t[0].deflection).toBe(0);
    expect(t[t.length - 1].deflection).toBeCloseTo(20, 9);
    expect(t[1].chainage).toBe(900);
    expect(t[t.length - 1].chordFromPC).toBeCloseTo(c.LC, 9);
  });
  it("rejects bad curve inputs", () => {
    expect(() => simpleCurve(0, 30, 0)).toThrow();
    expect(() => simpleCurve(100, 200, 0)).toThrow();
  });
  it("vertical curve levels and turning point", () => {
    const v = verticalCurve(500, 100, 2, -3, 100);
    expect(v.pvc).toBe(450);
    expect(v.pvcRL).toBeCloseTo(99, 9);
    expect(v.pvtRL).toBeCloseTo(98.5, 9);
    expect(v.turning!.chainage).toBeCloseTo(490, 9);
    expect(v.turning!.rl).toBeCloseTo(99.4, 9);
    expect(v.levelAt(550)).toBeCloseTo(98.5, 9);
    expect(v.K).toBeCloseTo(20, 9);
    expect(v.e).toBeCloseTo(0.625, 9);
    expect(v.levelAt(500)).toBeCloseTo(100 - 0.625, 9);
  });
});

describe("triangle", () => {
  it("SSS 3-4-5", () => {
    const r = solveTriangle({ a: 3, b: 4, c: 5 });
    expect(r.solutions[0].tri.C).toBeCloseTo(90, 9);
    expect(r.solutions[0].tri.A).toBeCloseTo(36.8699, 4);
    expect(r.solutions[0].area).toBeCloseTo(6, 9);
    expect(() => solveTriangle({ a: 1, b: 2, c: 5 })).toThrow(/cannot form/);
  });
  it("SAS", () => {
    const r = solveTriangle({ a: 3, b: 4, C: 90 });
    expect(r.solutions[0].tri.c).toBeCloseTo(5, 9);
    expect(r.solutions[0].tri.A + r.solutions[0].tri.B).toBeCloseTo(90, 9);
  });
  it("ASA and AAS", () => {
    const r = solveTriangle({ A: 40, B: 60, c: 10 });
    expect(r.solutions[0].tri.C).toBeCloseTo(80, 9);
    expect(r.solutions[0].tri.a).toBeCloseTo((10 * Math.sin((40 * Math.PI) / 180)) / Math.sin((80 * Math.PI) / 180), 9);
    const s = solveTriangle({ A: 40, B: 60, a: 10 });
    expect(s.solutions[0].tri.b).toBeCloseTo((10 * Math.sin((60 * Math.PI) / 180)) / Math.sin((40 * Math.PI) / 180), 9);
  });
  it("SSA ambiguous case gives two solutions", () => {
    const r = solveTriangle({ A: 30, a: 5, b: 8 });
    expect(r.ambiguous).toBe(true);
    const Bs = r.solutions.map((s) => s.tri.B).sort((x, y) => x - y);
    expect(Bs[0]).toBeCloseTo(53.1301, 3);
    expect(Bs[1]).toBeCloseTo(126.8699, 3);
  });
  it("SSA unambiguous and impossible", () => {
    expect(solveTriangle({ A: 30, a: 10, b: 8 }).solutions).toHaveLength(1);
    expect(() => solveTriangle({ A: 30, a: 3, b: 8 })).toThrow(/no triangle/);
  });
  it("needs exactly three elements", () => {
    expect(() => solveTriangle({ a: 3, b: 4 })).toThrow(/three/);
  });
  it("spherical excess of a 100 km² triangle is about 0.5″", () => {
    expect(sphericalExcess(1e8)).toBeCloseTo(0.508, 2);
  });
});

describe("misc surveying formulas", () => {
  it("curvature and refraction: 0.0675 d² (d in km) with k = 1/7", () => {
    const r = curvatureRefraction(1000, 1 / 7, 6371000);
    expect(r.combined).toBeCloseTo(0.0675, 3);
  });
  it("tape corrections", () => {
    const r = tapeCorrections({ measured: 100, tempC: 30, stdTempC: 20, alpha: 1.1e-5, tension: 100, stdTension: 100, area: 0, youngs: 0, weightPerM: 0, spans: 1, heightDiff: 2, heightMSL: 0 });
    expect(r.temperature).toBeCloseTo(0.011, 9);
    expect(r.slope).toBeCloseTo(-(100 - Math.sqrt(9996)), 12);
    expect(r.sag).toBeCloseTo(0, 12);
    expect(r.corrected).toBeCloseTo(100 + 0.011 - 0.0200020002, 6);
  });
  it("stadia tacheometry on a horizontal sight", () => {
    const r = stadia(100, 0, 1.5, 0, 1.4, 1.4, 50);
    expect(r.H).toBeCloseTo(150, 9);
    expect(r.rl).toBeCloseTo(50, 9);
  });
  it("weighted mean", () => {
    const r = weightedMean([10, 12], [1, 1]);
    expect(r.mean).toBe(11);
    expect(r.sigma).toBeCloseTo(Math.SQRT1_2, 12);
  });
  it("end-area and prismoidal volumes", () => {
    const r = volumesFromSections([0, 10, 20], [0, 10, 40]);
    expect(r.endArea).toBeCloseTo(5 * 10 + 25 * 10, 9);
    expect(r.prismoidal).toBeCloseTo((10 / 3) * (0 + 4 * 10 + 40), 9);
  });
});

describe("2D transformations", () => {
  const src = [{ e: 0, n: 0 }, { e: 100, n: 0 }, { e: 100, n: 100 }, { e: 0, n: 100 }];
  const th = (30 * Math.PI) / 180, s = 1.5;
  const tf = (p: { e: number; n: number }) => ({ e: 1000 + s * (Math.cos(th) * p.e - Math.sin(th) * p.n), n: 2000 + s * (Math.sin(th) * p.e + Math.cos(th) * p.n) });
  const pts = src.map((p, i) => ({ name: "P" + i, from: p, to: tf(p) }));
  it("conformal recovers scale, rotation and translation", () => {
    const r = fitTransform("conformal", pts);
    expect(r.scale).toBeCloseTo(1.5, 10);
    expect(r.rotationDeg).toBeCloseTo(30, 9);
    expect(r.m[2]).toBeCloseTo(1000, 8);
    expect(r.m[5]).toBeCloseTo(2000, 8);
    r.residuals.forEach((x) => expect(Math.abs(x.vE) + Math.abs(x.vN)).toBeLessThan(1e-8));
  });
  it("affine recovers an exact affine map", () => {
    const af = (p: { e: number; n: number }) => ({ e: 5 + 2 * p.e + 0.1 * p.n, n: -3 + 0.2 * p.e + 1.5 * p.n });
    const r = fitTransform("affine", src.map((p, i) => ({ name: "Q" + i, from: p, to: af(p) })));
    expect(r.m[0]).toBeCloseTo(2, 9);
    expect(r.m[4]).toBeCloseTo(1.5, 9);
    expect(r.apply({ e: 50, n: 50 }).e).toBeCloseTo(af({ e: 50, n: 50 }).e, 8);
  });
  it("detects collinear and too few points", () => {
    expect(() => fitTransform("affine", [0, 1, 2].map((i) => ({ name: "C" + i, from: { e: i, n: i }, to: { e: i, n: i } })))).toThrow(/collinear/);
    expect(() => fitTransform("conformal", [pts[0]])).toThrow(/at least 2/);
  });
});
