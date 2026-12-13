// Independent validation of the tape, transformation, cadastral, mining and
// astronomy calculators. Expected values are recomputed here from the stated
// conventions; no GeoCalc output is used as an expected value.
import { describe, expect, it } from "vitest";
import { byId } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";
import type { Ctx, Result } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 9,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 9) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 9),
};

function compute(id: string, values = byId(id)!.example): Result {
  return byId(id)!.compute(values, ctx);
}

function num(s: string): number {
  const m = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) throw new Error(`no number in "${s}"`);
  return Number(m[0]);
}

function dms(s: string): number {
  const m = s.match(/(-?\d+)°(?:(\d+(?:\.\d+)?)′)?(?:(\d+(?:\.\d+)?)″)?/);
  if (!m) throw new Error(`no DMS in "${s}"`);
  const sign = m[1].trim().startsWith("-") ? -1 : 1;
  return sign * (Math.abs(Number(m[1])) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600);
}

function kv(r: Result, label: string): string {
  for (const b of r.blocks) {
    if (b.kind === "kv") {
      const row = b.rows.find(([k]) => k.startsWith(label));
      if (row) return row[1];
    }
  }
  throw new Error(`kv row not found: ${label}`);
}

function table(r: Result, title: string) {
  const b = r.blocks.find((x) => x.kind === "table" && x.title === title);
  if (!b || b.kind !== "table") throw new Error(`table not found: ${title}`);
  return b;
}

describe("tape-corrections", () => {
  const L = 150;
  const r = compute("tape-corrections");
  const ct = 0.0000115 * (28 - 20) * L;
  const cp = ((100 - 50) * L) / (3.0 * 200000);
  const span = L / 3;
  const cs = -(3 * 0.15 ** 2 * span ** 3) / (24 * 100 ** 2);
  const ch = -(L - Math.sqrt(L * L - 1.25 ** 2));
  const after = L + ct + cp + cs + ch;
  const csea = -(after * 450) / (6378000 + 450);

  it("computes the five standard corrections", () => {
    expect(Math.abs(num(kv(r, "Temperature")) - ct)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Tension")) - cp)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "Sag")) - cs)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "Slope")) - ch)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "Sea level")) - csea)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "Corrected length")) - (after + csea))).toBeLessThan(5e-5);
  });
});

describe("transform-2d", () => {
  const pts: [number, number, number, number][] = [
    [0, 0, 1000.002, 2000.001],
    [100, 0, 1129.907, 2075.004],
    [100, 100, 1054.898, 2204.909],
    [0, 100, 924.998, 2129.901],
  ];
  // Conformal: E' = aE − bN + c, N' = bE + aN + f. Solve on centred coordinates.
  const e1 = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const n1 = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const e2 = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  const n2 = pts.reduce((s, p) => s + p[3], 0) / pts.length;
  let s11 = 0;
  let s12 = 0;
  let s22 = 0;
  let r1 = 0;
  let r2 = 0;
  for (const [e, n, E, N] of pts) {
    const x = e - e1;
    const y = n - n1;
    const u = E - e2;
    const v = N - n2;
    s11 += x * x + y * y;
    s22 += x * x + y * y;
    s12 += 0;
    r1 += x * u + y * v;
    r2 += -y * u + x * v;
  }
  const a = r1 / s11;
  const b = r2 / s22;
  const c = e2 - (a * e1 - b * n1);
  const f = n2 - (b * e1 + a * n1);
  const r = compute("transform-2d");

  it("solves the four-parameter conformal transformation", () => {
    expect(Math.abs(num(kv(r, "a, b, c").split(",")[0]) - a)).toBeLessThan(5e-10); // 9 dp
    expect(Math.abs(num(kv(r, "a, b, c").split(",")[1]) - -b)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "a, b, c").split(",")[2]) - c)).toBeLessThan(5e-7);
    expect(Math.abs(num(kv(r, "Scale")) - Math.hypot(a, b))).toBeLessThan(5e-10);
    expect(Math.abs(dms(kv(r, "Rotation")) - ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360)).toBeLessThan(5e-6);
  });

  it("transforms the points and reports the residuals", () => {
    const t = table(r, "Transformed points");
    const targets: [string, number, number, number, number][] = [
      ["X1", 50, 50, 1027.45125, 2102.45375],
      ["X2", 20, 80, 965.9787, 2118.9227],
    ];
    for (let i = 0; i < targets.length; i++) {
      const [, e, n, E, N] = targets[i];
      expect(Math.abs(num(t.rows[i][3]) - (a * e - b * n + c)), `${targets[i][0]} easting`).toBeLessThan(5e-9);
      expect(Math.abs(num(t.rows[i][4]) - (b * e + a * n + f)), `${targets[i][0]} northing`).toBeLessThan(5e-9);
      expect(Math.abs(E - (a * e - b * n + c))).toBeLessThan(5e-9);
      expect(Math.abs(N - (b * e + a * n + f))).toBeLessThan(5e-9);
    }
    const res = table(r, "Residuals at common points");
    for (let i = 0; i < pts.length; i++) {
      const ve = pts[i][2] - (a * pts[i][0] - b * pts[i][1] + c);
      const vn = pts[i][3] - (b * pts[i][0] + a * pts[i][1] + f);
      expect(Math.abs(num(res.rows[i][1]) - ve), `point ${i + 1} vE`).toBeLessThan(5e-5); // 4 dp
      expect(Math.abs(num(res.rows[i][2]) - vn), `point ${i + 1} vN`).toBeLessThan(5e-5);
    }
  });
});

describe("transform-2d affine mode", () => {
  const pts: [number, number, number, number][] = [
    [0, 0, 1000.002, 2000.001],
    [100, 0, 1129.907, 2075.004],
    [100, 100, 1054.898, 2204.909],
    [0, 100, 924.998, 2129.901],
  ];
  // Six-parameter affine solved by least squares: [E N 1] -> E' and -> N'.
  const normal = (target: (p: [number, number, number, number]) => number) => {
    const m = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const rhs = [0, 0, 0];
    for (const p of pts) {
      const row = [p[0], p[1], 1];
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) m[i][j] += row[i] * row[j];
        rhs[i] += row[i] * target(p);
      }
    }
    // Gaussian elimination with partial pivoting.
    const a = m.map((r, i) => [...r, rhs[i]]);
    for (let i = 0; i < 3; i++) {
      let p = i;
      for (let k = i + 1; k < 3; k++) if (Math.abs(a[k][i]) > Math.abs(a[p][i])) p = k;
      [a[i], a[p]] = [a[p], a[i]];
      for (let k = i + 1; k < 3; k++) {
        const f = a[k][i] / a[i][i];
        for (let j = i; j < 4; j++) a[k][j] -= f * a[i][j];
      }
    }
    const x = [0, 0, 0];
    for (let i = 2; i >= 0; i--) {
      x[i] = (a[i][3] - a[i].slice(i + 1, 3).reduce((s2, v, j) => s2 + v * x[i + 1 + j], 0)) / a[i][i];
    }
    return x;
  };
  const eP = normal((p) => p[2]);
  const nP = normal((p) => p[3]);
  const r = compute("transform-2d", { ...byId("transform-2d")!.example, kind: "affine" });

  it("solves the six parameters", () => {
    const abc = kv(r, "a, b, c").split(",").map(num);
    const def = kv(r, "d, e, f").split(",").map(num);
    for (let i = 0; i < 2; i++) {
      expect(Math.abs(abc[i] - eP[i]), `a,b ${i}`).toBeLessThan(5e-9); // 9 dp
      expect(Math.abs(def[i] - nP[i]), `d,e ${i}`).toBeLessThan(5e-9);
    }
    // The translations are printed to 4 dp, so the expectation is the exact value
    // rounded to that resolution: half a unit in the 4th decimal, plus 1e-9 for the
    // binary representation of a value that sits exactly on the rounding boundary.
    expect(Math.abs(abc[2] - eP[2])).toBeLessThanOrEqual(5e-5 + 1e-9);
    expect(Math.abs(def[2] - nP[2])).toBeLessThanOrEqual(5e-5 + 1e-9);
  });

  it("reports the axis scales and the RMSE of fit", () => {
    const scales = kv(r, "Scale along E / N axes").split("/").map(num);
    expect(Math.abs(scales[0] - Math.hypot(eP[0], nP[0]))).toBeLessThan(5e-9);
    expect(Math.abs(scales[1] - Math.hypot(eP[1], nP[1]))).toBeLessThan(5e-9);
    let ss = 0;
    for (const p of pts) {
      const ve = p[2] - (eP[0] * p[0] + eP[1] * p[1] + eP[2]);
      const vn = p[3] - (nP[0] * p[0] + nP[1] * p[1] + nP[2]);
      ss += ve * ve + vn * vn;
    }
    expect(Math.abs(num(kv(r, "RMSE of fit")) - Math.sqrt(ss / (2 * (pts.length - 3))))).toBeLessThan(5e-5); // 4 dp
  });
});

describe("dip-strike other modes", () => {
  const deg = Math.PI / 180;
  const rApp = compute("dip-strike", { ...byId("dip-strike")!.example, mode: "apparent" });
  const rTwo = compute("dip-strike", { ...byId("dip-strike")!.example, mode: "two" });

  it("derives the apparent dip from the true dip", () => {
    const trueDip = (32 + 15 / 60) * deg;
    const dipDir = 135 * deg;
    const section = 90 * deg;
    const apparent = Math.atan(Math.tan(trueDip) * Math.cos(section - dipDir)) / deg;
    expect(Math.abs(dms(kv(rApp, "Apparent dip in the section")) - apparent)).toBeLessThan(5e-7);
    expect(Math.abs(dms(kv(rApp, "Angle from the strike to the section")) - 45)).toBeLessThan(5e-7);
  });

  it("solves the true dip from two apparent dips", () => {
    const a1 = (13 + 7 / 60 + 30 / 3600) * deg;
    const a2 = (14 + 58 / 60 + 30 / 3600) * deg;
    const az1 = 100 * deg;
    const az2 = 215 * deg;
    // tan(a1)/tan(a2) = cos(az1 - d)/cos(az2 - d); solve for the dip direction d.
    const ratio = Math.tan(a1) / Math.tan(a2);
    const d = Math.atan((ratio * Math.cos(az2) - Math.cos(az1)) / (Math.sin(az1) - ratio * Math.sin(az2)));
    // Choose the branch in which both sections have a positive component down-dip.
    const dipDir = Math.cos(az1 - d) > 0 && Math.cos(az2 - d) > 0 ? ((d / deg) + 360) % 360 : ((d / deg) + 180 + 360) % 360;
    const dip = Math.atan(Math.tan(a1) / Math.cos(az1 - dipDir * deg)) / deg;
    expect(Math.abs(dms(kv(rTwo, "Strike, azimuth")) - ((dipDir - 90 + 360) % 360))).toBeLessThan(5e-6);
    expect(Math.abs(dms(kv(rTwo, "True dip")) - dip)).toBeLessThan(5e-6);
  });
});

describe("deed-closure without the compass rule", () => {
  const r = compute("deed-closure", { ...byId("deed-closure")!.example, bowditch: false });

  it("omits the correction tables", () => {
    expect(r.blocks.some((b) => b.title === "Bowditch (compass rule) correction")).toBe(false);
    expect(r.blocks.some((b) => b.title === "Bowditch corrections and corrected beacons")).toBe(false);
  });
});

describe("weisbach underground transfer", () => {
  const r = compute("weisbach");
  const gammaU = (0 + 7 / 60 + 12 / 3600) * (Math.PI / 180);
  const aU = 2.45;
  const bU = 5.7;
  const c = 3.25;
  const alphaU = Math.asin((aU / c) * Math.sin(gammaU));
  const azAB = 123 + 27 / 60 + 23.771 / 3600;

  it("transfers the surface wire azimuth to the underground reference line", () => {
    const toWireA = azAB - (alphaU * 180) / Math.PI + 180;
    const uAng = 2 + 45 / 60 + 58 / 3600;
    const ref = ((toWireA - uAng) % 360 + 360) % 360;
    expect(Math.abs(dms(kv(r, "Azimuth underground, instrument → wire A")) - toWireA)).toBeLessThan(5e-6);
    expect(Math.abs(dms(kv(r, "Azimuth of the underground reference line")) - ref)).toBeLessThan(5e-6);
  });
});

describe("deed-closure", () => {
  // Quadrant bearings converted to azimuths, then plane coordinates.
  const calls: [number, number][] = [
    [2 + 10 / 60, 50.12],
    [92 + 19.5 / 60, 30.05],
    [181 + 50 / 60, 49.93],
    [271 + 54.5 / 60, 30.33],
  ];
  const start = [321450.0, 1003210.0];
  const r = compute("deed-closure");
  let e = start[0];
  let n = start[1];
  const coords: [number, number][] = [[e, n]];
  for (const [az, d] of calls) {
    e += d * Math.sin((az * Math.PI) / 180);
    n += d * Math.cos((az * Math.PI) / 180);
    coords.push([e, n]);
  }
  const dE = e - start[0];
  const dN = n - start[1];
  const shoelace = (p: [number, number][]) =>
    Math.abs(p.reduce((s, [x, y], i) => {
      const [x2, y2] = p[(i + 1) % p.length];
      return s + (x + x2) * (y2 - y);
    }, 0)) / 2;

  it("computes the misclosure and the area", () => {
    expect(Math.abs(num(kv(r, "Misclosure in easting")) - dE)).toBeLessThan(5e-10); // 9 dp
    expect(Math.abs(num(kv(r, "Misclosure in northing")) - dN)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Closing error")) - Math.hypot(dE, dN))).toBeLessThan(5e-10);
    expect(Math.abs(dms(kv(r, "Bearing of closing line")) - ((Math.atan2(-dE, -dN) * 180) / Math.PI + 360) % 360)).toBeLessThan(5e-6);
    expect(Math.abs(num(kv(r, "Area (m²)")) - shoelace(coords))).toBeLessThan(5e-9);
  });

  it("distributes the misclosure by the compass rule", () => {
    const total = calls.reduce((s, c) => s + c[1], 0);
    const t = table(r, "Bowditch corrections and corrected beacons");
    let ce = 0;
    let cn = 0;
    for (let i = 0; i < calls.length; i++) {
      ce += (-dE * calls[i][1]) / total;
      cn += (-dN * calls[i][1]) / total;
      expect(Math.abs(num(t.rows[i][1]) - (-dE * calls[i][1]) / total), `call ${i + 1} dE correction`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][2]) - (-dN * calls[i][1]) / total), `call ${i + 1} dN correction`).toBeLessThan(5e-10);
      void ce;
      void cn;
    }
    // After correction the last beacon is the start point and the parcel closes.
    const last = t.rows[t.rows.length - 1];
    expect(Math.abs(num(last[5]) - start[0])).toBeLessThan(5e-9);
    expect(Math.abs(num(last[6]) - start[1])).toBeLessThan(5e-9);
    const corrected: [number, number][] = [coords[0]];
    for (let i = 0; i < calls.length; i++) {
      const prev = corrected[corrected.length - 1];
      corrected.push([
        prev[0] + calls[i][1] * Math.sin((calls[i][0] * Math.PI) / 180) + (-dE * calls[i][1]) / total,
        prev[1] + calls[i][1] * Math.cos((calls[i][0] * Math.PI) / 180) + (-dN * calls[i][1]) / total,
      ]);
    }
    expect(corrected[corrected.length - 1][0] - start[0]).toBeLessThan(1e-9);
    expect(corrected[corrected.length - 1][1] - start[1]).toBeLessThan(1e-9);
    expect(Math.abs(num(kv(r, "Corrected area (m²)")) - shoelace(corrected))).toBeLessThan(5e-9);
  });
});

describe("beacon-subdivision", () => {
  const corners: [number, number][] = [
    [447210, 1327850],
    [447330, 1327846],
    [447336, 1327946],
    [447214, 1327950],
  ];
  const N = 6;
  const r = compute("beacon-subdivision");
  const lerp = (p: [number, number], q: [number, number], t: number): [number, number] => [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
  const U = (k: number) => lerp(corners[0], corners[1], k / N);
  const V = (k: number) => lerp(corners[3], corners[2], k / N);
  // Area is translation invariant, so shift the polygon onto its own centroid
  // first: at grid coordinates (~1e6) the unshifted products lose digits.
  const shoelace = (raw: [number, number][]) => {
    const cx = raw.reduce((s, p) => s + p[0], 0) / raw.length;
    const cy = raw.reduce((s, p) => s + p[1], 0) / raw.length;
    const p = raw.map(([x, y]) => [x - cx, y - cy] as [number, number]);
    return Math.abs(p.reduce((s, [x, y], i) => {
      const [x2, y2] = p[(i + 1) % p.length];
      return s + (x + x2) * (y2 - y);
    }, 0)) / 2;
  };

  it("divides the two opposite sides into equal parts", () => {
    const t = table(r, "Beacon list (B1… numbered round the perimeter starting at corner 1)");
    expect(t.rows.length).toBe(2 * N + 2);
    for (let k = 1; k < N; k++) {
      const u = U(k);
      expect(Math.abs(num(t.rows[k][2]) - u[0]), `U${k} easting`).toBeLessThan(5e-9);
      expect(Math.abs(num(t.rows[k][3]) - u[1]), `U${k} northing`).toBeLessThan(5e-9);
    }
    expect(Math.abs(num(kv(r, "Parcel area (m²)")) - shoelace(corners))).toBeLessThan(5e-9);
  });

  it("computes each plot area by the shoelace formula", () => {
    const t = table(r, "Plot areas");
    let sum = 0;
    for (let k = 0; k < N; k++) {
      const poly = [U(k), U(k + 1), V(k + 1), V(k)];
      const area = shoelace(poly);
      sum += area;
      expect(Math.abs(num(t.rows[k][2]) - area), `plot ${k + 1} area`).toBeLessThan(5e-9);
    }
    expect(Math.abs(sum - shoelace(corners))).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Sum of plot areas (m²)")) - sum)).toBeLessThan(5e-9);
  });
});

describe("tolerance-check", () => {
  const r = compute("tolerance-check");

  it("applies the three typed limits", () => {
    const t = table(r, "Limits and results");
    expect(Math.abs(num(t.rows[0][1].split("=")[2]) - 10 * Math.sqrt(6))).toBeLessThan(0.005); // 2 dp
    expect(t.rows[0][4]).toBe("Passes");
    expect(t.rows[1][4]).toBe("Passes");
    expect(Math.abs(num(t.rows[2][1].split("=")[2]) - 12 * Math.sqrt(6.2))).toBeLessThan(0.005);
    expect(t.rows[2][4]).toBe("Fails");
    expect(kv(r, "Tests passed")).toBe("2");
  });

  it("passes each check with the same verdict", () => {
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items.map((c) => c.pass)).toEqual([true, true, false]);
  });
});

describe("weisbach", () => {
  const r = compute("weisbach");
  const gamma = 0 + 7 / 60 + 15 / 3600;
  const c = 3.25;
  const a = 6.05;
  const b = 2.8;
  // Side a = CB is opposite wire A, and is the longer side, so the angle at A
  // is 180° minus the sine-rule value; the angle at B is the small one.
  const alpha = Math.PI - Math.asin((a / c) * Math.sin((gamma * Math.PI) / 180));
  const beta = Math.asin((b / c) * Math.sin((gamma * Math.PI) / 180));
  const azRef = 201 + 15 / 60;
  const angToA = 281 + 58 / 60 + 54 / 3600;
  const azToA = ((azRef + angToA) % 360) * Math.PI / 180;
  const azAB = azToA + (Math.PI - alpha);

  it("solves the surface triangle by the sine rule", () => {
    const t = table(r, "Weisbach triangles");
    expect(Math.abs(dms(t.rows[0][1]) - gamma)).toBeLessThan(5e-7);
    expect(Math.abs(dms(t.rows[0][4]) - (alpha * 180) / Math.PI)).toBeLessThan(5e-6);
    expect(Math.abs(dms(t.rows[0][5]) - (beta * 180) / Math.PI)).toBeLessThan(5e-6);
    // The instrument offset from the line AB is b sin α.
    expect(Math.abs(num(t.rows[0][7]) - b * Math.sin(alpha))).toBeLessThan(5e-5); // 3 dp
  });

  it("transfers the azimuth underground", () => {
    expect(Math.abs(dms(kv(r, "Azimuth of wire line A → B")) - ((azAB * 180) / Math.PI % 360))).toBeLessThan(5e-6);
    expect(Math.abs(dms(kv(r, "Azimuth of wire line B → A")) - (((azAB * 180) / Math.PI + 180) % 360))).toBeLessThan(5e-6);
    expect(Math.abs(dms(kv(r, "Azimuth on the surface, instrument → wire A")) - ((azToA * 180) / Math.PI))).toBeLessThan(5e-6);
  });
});

describe("dip-strike", () => {
  const p1 = [335210, 713640, 141.82];
  const p2 = [335590, 713455, 86.21];
  const p3 = [335395, 713120, 88.18];
  const v1 = [p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]];
  const v2 = [p3[0] - p1[0], p3[1] - p1[1], p3[2] - p1[2]];
  const cross = [v1[1] * v2[2] - v1[2] * v2[1], v1[2] * v2[0] - v1[0] * v2[2], v1[0] * v2[1] - v1[1] * v2[0]];
  const dip = Math.atan(Math.hypot(cross[0], cross[1]) / Math.abs(cross[2]));
  // Down-dip direction: the horizontal direction in which the bed loses height.
  const dipDir = ((Math.atan2(-cross[0], -cross[1]) * 180) / Math.PI + 360) % 360;
  const r = compute("dip-strike");

  it("solves the three-point problem", () => {
    expect(Math.abs(dms(kv(r, "True dip")) - (dip * 180) / Math.PI)).toBeLessThan(5e-6);
    expect(Math.abs(dms(kv(r, "Dip direction, azimuth")) - dipDir)).toBeLessThan(5e-6);
    expect(Math.abs(dms(kv(r, "Strike, azimuth")) - ((dipDir - 90 + 360) % 360))).toBeLessThan(5e-6);
  });

  it("reports the centroid and the plane elevation there", () => {
    const ce = (p1[0] + p2[0] + p3[0]) / 3;
    const cn = (p1[1] + p2[1] + p3[1]) / 3;
    expect(Math.abs(num(kv(r, "Centroid easting")) - ce)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Centroid northing")) - cn)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Bed elevation at the centroid")) - (p1[2] + p2[2] + p3[2]) / 3)).toBeLessThan(5e-10);
  });
});

describe("deformation", () => {
  // Displacement = epoch 2 − epoch 1; σ of a difference = √(σ1² + σ2²).
  const rows: [string, number[], number[], number[], number[]][] = [
    ["REF1", [675210.412, 1090388.225, 168.441], [675210.4126, 1090388.2246, 168.4417], [0.0015, 0.0015, 0.002]],
    ["CP1", [675246.881, 1090402.119, 152.3865], [675246.8821, 1090402.1182, 152.3844], [0.002, 0.002, 0.003]],
    ["CP2", [675291.332, 1090421.774, 152.379], [675291.3339, 1090421.7752, 152.3746], [0.002, 0.002, 0.003]],
    ["CP3", [675335.906, 1090441.503, 152.3712], [675335.9131, 1090441.4978, 152.3574], [0.002, 0.002, 0.003]],
  ];
  const r = compute("deformation");

  it("computes the displacements and their standard deviations", () => {
    const t = table(r, "Displacements (metres)");
    for (let i = 0; i < rows.length; i++) {
      const [, e1, e2, sig] = rows[i];
      const d = [e2[0] - e1[0], e2[1] - e1[1], e2[2] - e1[2]];
      expect(Math.abs(num(t.rows[i][1]) - d[0]), `${rows[i][0]} dE`).toBeLessThan(5e-10); // 9 dp
      expect(Math.abs(num(t.rows[i][2]) - d[1]), `${rows[i][0]} dN`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][3]) - d[2]), `${rows[i][0]} dH`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][4]) - Math.hypot(d[0], d[1])), `${rows[i][0]} horizontal`).toBeLessThan(5e-10);
      for (let j = 0; j < 3; j++) {
        expect(Math.abs(num(t.rows[i][6 + j]) - Math.sqrt(sig[j] ** 2 + sig[j] ** 2)), `${rows[i][0]} sigma ${j}`).toBeLessThan(5e-10);
      }
    }
  });

  it("tests the significance against the chi-square limits", () => {
    const t = table(r, "Significance tests at 95 % (T compared with the chi-square limit)");
    const limits = [3.841, 5.991, 7.815];
    for (let i = 0; i < rows.length; i++) {
      const [, e1, e2, sig] = rows[i];
      const d = [e2[0] - e1[0], e2[1] - e1[1], e2[2] - e1[2]];
      const s = (j: number) => Math.sqrt(sig[j] ** 2 + sig[j] ** 2);
      const tv = (d[2] / s(2)) ** 2;
      const th = (d[0] / s(0)) ** 2 + (d[1] / s(1)) ** 2;
      expect(Math.abs(num(t.rows[i][1]) - tv), `${rows[i][0]} T vertical`).toBeLessThan(0.005); // 2 dp
      expect(Math.abs(num(t.rows[i][2]) - th), `${rows[i][0]} T horizontal`).toBeLessThan(0.005);
      expect(Math.abs(num(t.rows[i][3]) - (tv + th)), `${rows[i][0]} T 3D`).toBeLessThan(0.005);
      expect(t.rows[i][4]).toBe(tv > limits[0] ? "Significant" : "Not significant");
      expect(t.rows[i][5]).toBe(th > limits[1] ? "Significant" : "Not significant");
      expect(t.rows[i][6]).toBe(tv + th > limits[2] ? "Significant" : "Not significant");
    }
  });
});

describe("plumb-check", () => {
  const r = compute("plumb-check");

  it("computes the resultant out-of-plumb and compares it with the tolerance", () => {
    const d = Math.hypot(0.03, -0.04);
    expect(Math.abs(num(kv(r, "Resultant out of plumb d (m)")) - d)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Resultant out of plumb d (mm)")) - d * 1000)).toBeLessThan(0.05);
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items[0].pass).toBe(true);
    expect(check.items[0].detail).toContain("0.1250 m allowed");
  });
});

describe("astro-azimuth", () => {
  const phi = ((12 + 0 / 60 + 8 / 3600) * Math.PI) / 180;
  const lam = (8 + 35 / 60 + 31 / 3600) * Math.PI / 180;
  const rows: [number, number, number][] = [
    // GHA, declination, horizontal angle to the mark
    [47 + 12 / 60 + 40 / 3600, -(22 + 24 / 60 + 54 / 3600), 259 + 52 / 60 + 30 / 3600],
    [47 + 57 / 60 + 40 / 3600, -(22 + 24 / 60 + 55 / 3600), 259 + 32 / 60 + 25 / 3600],
    [48 + 42 / 60 + 40 / 3600, -(22 + 24 / 60 + 56 / 3600), 259 + 12 / 60 + 27 / 3600],
    [49 + 27 / 60 + 40 / 3600, -(22 + 24 / 60 + 57 / 3600), 258 + 53 / 60 + 10 / 3600],
    [50 + 12 / 60 + 40 / 3600, -(22 + 24 / 60 + 58 / 3600), 258 + 33 / 60 + 54 / 3600],
  ];
  const r = compute("astro-azimuth");

  it("computes the body azimuth and altitude for each row", () => {
    const t = table(r, "Each observation");
    for (let i = 0; i < rows.length; i++) {
      const [gha, dec, horizontal] = rows[i];
      const H = ((gha * Math.PI) / 180 + lam) % (2 * Math.PI);
      const delta = (dec * Math.PI) / 180;
      const sinH = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(H);
      const alt = Math.asin(sinH);
      const cosAz = (Math.sin(delta) - Math.sin(phi) * sinH) / (Math.cos(phi) * Math.cos(alt));
      const az = Math.acos(Math.min(1, Math.max(-1, cosAz)));
      // The azimuth is measured from north; the body is west of south here.
      const bodyAz = (360 - (az * 180) / Math.PI) % 360;
      expect(Math.abs(dms(t.rows[i][3]) - H * 180 / Math.PI), `row ${i + 1} LHA`).toBeLessThan(5e-6);
      expect(Math.abs(dms(t.rows[i][4]) - bodyAz), `row ${i + 1} body azimuth`).toBeLessThan(5e-6);
      expect(Math.abs(dms(t.rows[i][5]) - (alt * 180) / Math.PI), `row ${i + 1} altitude`).toBeLessThan(5e-6);
      expect(Math.abs(dms(t.rows[i][7]) - ((bodyAz + horizontal) % 360)), `row ${i + 1} mark azimuth`).toBeLessThan(5e-6);
    }
  });

  it("averages the mark azimuth and reports the standard deviation", () => {
    const az = rows.map(([gha, dec, horizontal]) => {
      const H = ((gha * Math.PI) / 180 + lam) % (2 * Math.PI);
      const delta = (dec * Math.PI) / 180;
      const sinH = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(H);
      const alt = Math.asin(sinH);
      const cosAz = (Math.sin(delta) - Math.sin(phi) * sinH) / (Math.cos(phi) * Math.cos(alt));
      const az = Math.acos(Math.min(1, Math.max(-1, cosAz)));
      return (360 - (az * 180) / Math.PI + horizontal) % 360;
    });
    const mean = az.reduce((a, b) => a + b, 0) / az.length;
    expect(Math.abs(dms(kv(r, "Mean azimuth of the mark")) - mean)).toBeLessThan(5e-6);
    const sd = Math.sqrt(az.reduce((s, v) => s + (v - mean) ** 2, 0) / (az.length - 1)) * 3600;
    expect(Math.abs(num(kv(r, "Standard deviation of one row")) - sd)).toBeLessThan(0.05); // 2 dp
  });
});

describe("astro-latitude", () => {
  const r = compute("astro-latitude");

  it("applies the altitude corrections in order", () => {
    const t = table(r, "Altitude corrections, step by step");
    const start = 67 + 36 / 60 + 20 / 3600;
    expect(Math.abs(dms(t.rows[0][2]) - start)).toBeLessThan(5e-7);
    expect(Math.abs(dms(t.rows[1][2]) - (start - 10 / 3600))).toBeLessThan(5e-7);
    expect(Math.abs(dms(t.rows[2][2]) - (start - 10 / 3600 - 24 / 3600))).toBeLessThan(5e-7);
    expect(Math.abs(dms(t.rows[3][2]) - (start - 10 / 3600 - 24 / 3600 + 965 / 3600))).toBeLessThan(5e-7);
  });

  it("derives the latitude from the zenith distance", () => {
    const h = 67 + 51 / 60 + 51 / 3600;
    const z = 90 - h;
    expect(Math.abs(dms(kv(r, "Corrected altitude")) - h)).toBeLessThan(5e-7);
    expect(Math.abs(dms(kv(r, "Zenith distance")) - z)).toBeLessThan(5e-7);
    // Upper culmination, body south of the zenith: φ = δ + z.
    const dec = -(10 + 8 / 60 + 18 / 3600);
    expect(Math.abs(dms(kv(r, "Latitude φ")) - (dec + z))).toBeLessThan(5e-7);
    expect(kv(r, "Hemisphere")).toBe("North");
  });
});
