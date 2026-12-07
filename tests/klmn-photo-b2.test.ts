import { describe, expect, it } from "vitest";
import { PHOTO_B2_CALCULATORS } from "../src/calculators/photo-b2";
import { formatAngle, UserError } from "../src/lib/angles";
import { mul } from "../src/lib/matrix";
import {
  accuracyStats,
  circularError,
  groundToImage,
  imageToGround,
  makeCamera,
  orthonormalityError,
  rotationMatrix,
  roundTripError,
  type Checkpoint,
} from "../src/lib/photo-b2";
import type { Block, Calculator, Ctx, Values } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const DEG = Math.PI / 180;
const calc = (id: string): Calculator => {
  const c = PHOTO_B2_CALCULATORS.find((x) => x.id === id);
  if (!c) throw new Error("missing calculator " + id);
  return c;
};
const run = (id: string, over: Values = {}) => {
  const c = calc(id);
  return c.compute({ ...c.example, ...over }, ctx);
};
const kinds = (blocks: Block[], k: Block["kind"]) => blocks.filter((b) => b.kind === k);

/** Build checkpoints from reference (1000, 2000, 50) plus given errors (measured - reference). */
function cps(dx: number[], dy: number[], dz: number[]): Checkpoint[] {
  return dx.map((_, i) => ({
    name: `P${i + 1}`,
    line: i + 1,
    ref: [1000, 2000, 50],
    meas: [1000 + dx[i], 2000 + dy[i], 50 + dz[i]],
  }));
}

describe("PHOTO_B2_CALCULATORS registry", () => {
  it("contains the Stage L-b2 calculators in the right group", () => {
    const ids = PHOTO_B2_CALCULATORS.map((c) => c.id);
    expect(ids).toContain("map-accuracy");
    expect(ids).toContain("collinearity");
    PHOTO_B2_CALCULATORS.forEach((c) => {
      expect(c.group).toBe("Photogrammetry, UAV & remote sensing");
      expect(c.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      c.fields.forEach((f) => expect(c.example).toHaveProperty(f.key));
      c.fields
        .filter((f) => f.type === "select")
        .forEach((f) => expect(f.options!.map((o) => o.value)).toContain(c.example[f.key]));
    });
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("generic smoke checks", () => {
  PHOTO_B2_CALCULATORS.forEach((c) => {
    it(`${c.id}: example runs, has kv/table, no NaN, working non-empty`, () => {
      const r = c.compute(c.example, ctx);
      expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
      expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
      expect(r.working && r.working.length > 0).toBe(true);
    });
    it(`${c.id}: empty input throws or returns without NaN/undefined`, () => {
      const empty: Values = { ...c.example };
      c.fields.forEach((f) => {
        if (f.type === "textarea" || f.type === "text") empty[f.key] = "";
        if (f.type === "checkbox") empty[f.key] = false;
      });
      try {
        const r = c.compute(empty, ctx);
        expect(JSON.stringify(r)).not.toMatch(/NaN|undefined/);
      } catch (e) {
        expect(e).toBeInstanceOf(UserError);
        expect((e as Error).message).not.toMatch(/NaN|undefined/);
        expect((e as Error).message.length).toBeGreaterThan(10);
      }
    });
  });
  it("collinearity example also runs in image-to-ground mode", () => {
    const r = run("collinearity", { mode: "i2g" });
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
    expect(kinds(r.blocks, "table").length).toBeGreaterThan(0);
  });
});

/* ---------------------------------------------------------------- */
/* map-accuracy maths                                                */
/* ---------------------------------------------------------------- */
describe("accuracyStats (NSSDA)", () => {
  /*
   * Hand calculation, 4 points, errors (measured - reference):
   *   dX = +0.1, -0.1, +0.1, -0.1   -> RMSEx = sqrt(4 * 0.01 / 4) = 0.1
   *   dY = +0.1, +0.1, -0.1, -0.1   -> RMSEy = 0.1
   *   RMSEr = sqrt(0.1^2 + 0.1^2) = 0.14142135623731
   *   Accuracy_r = 1.7308 * 0.14142135623731 = 0.244770...  (= 2.4477 * 0.1 to 4 digits; 1.7308 = 2.4477 / 1.4142)
   *   dZ = +0.2, 0, -0.2, 0 -> RMSEz = sqrt((0.04 + 0.04) / 4) = sqrt(0.02) = 0.14142135623731
   *   Accuracy_z = 1.9600 * 0.14142135623731 = 0.27718585822512
   *   mean dZ = 0; sample SD = sqrt(0.08 / 3) = 0.16329931618555
   *   mean dX = 0, sample SD dX = sqrt(0.04 / 3) = 0.11547005383793
   */
  const s = accuracyStats(cps([0.1, -0.1, 0.1, -0.1], [0.1, 0.1, -0.1, -0.1], [0.2, 0, -0.2, 0]));
  it("matches the hand calculation", () => {
    expect(s.rmseX).toBeCloseTo(0.1, 12);
    expect(s.rmseY).toBeCloseTo(0.1, 12);
    expect(s.rmseR).toBeCloseTo(0.14142135623731, 12);
    expect(s.accR95).toBeCloseTo(1.7308 * 0.14142135623731, 12);
    expect(s.accR95).toBeCloseTo(0.24477, 4);
    expect(s.rmseZ).toBeCloseTo(0.14142135623731, 12);
    expect(s.accZ95).toBeCloseTo(0.27718585822512, 10);
    expect(s.z.mean).toBeCloseTo(0, 12);
    expect(s.z.sd).toBeCloseTo(0.16329931618555, 10);
    expect(s.x.sd).toBeCloseTo(0.11547005383793, 10);
    expect(s.hCase).toBe("equal-ish");
    expect(s.ratio).toBeCloseTo(1, 9);
  });
  it("finds the worst points (first one wins a tie)", () => {
    expect(s.worstZ.name).toBe("P1");
    expect(s.worstR.dr).toBeCloseTo(0.14142135623731, 12);
  });
  it("parts add up: RMSEr squared equals RMSEx squared plus RMSEy squared and equals RMS of radial errors", () => {
    const rmsRadial = Math.sqrt(s.errors.reduce((a, e) => a + e.dr * e.dr, 0) / s.n);
    expect(s.rmseR).toBeCloseTo(rmsRadial, 12);
  });
  it("RMSE equals sqrt(SD^2 (n-1)/n + mean^2) for each axis (consistency)", () => {
    const t = accuracyStats(cps([0.05, 0.12, -0.02, 0.2, 0.01], [0.1, -0.03, 0.07, 0.02, -0.11], [0.3, 0.1, -0.25, 0.05, 0.0]));
    for (const a of [t.x, t.y, t.z]) {
      expect(a.rmse).toBeCloseTo(Math.sqrt((a.sd * a.sd * (5 - 1)) / 5 + a.mean * a.mean), 12);
    }
  });
  it("ratio between 0.6 and 1 still uses 1.7308 and is above the 0.5-sum approximation", () => {
    const t = accuracyStats(cps([0.1, -0.1, 0.1, -0.1], [0.08, 0.08, -0.08, -0.08], [0, 0, 0, 0]));
    expect(t.ratio).toBeCloseTo(0.8, 9);
    expect(t.hCase).toBe("equal-ish");
    expect(t.accR95).toBeCloseTo(1.7308 * Math.hypot(0.1, 0.08), 12);
    expect(t.accR95).toBeGreaterThan(t.accR95Approx);
    expect(t.accR95Approx).toBeCloseTo(2.4477 * 0.5 * 0.18, 12);
  });
  it("ratio below 0.6 switches to the unequal-axes value, which matches a brute-force 2-D integral", () => {
    const t = accuracyStats(cps([0.1, -0.1, 0.1, -0.1], [0.02, 0.02, -0.02, -0.02], [0, 0, 0, 0]));
    expect(t.hCase).toBe("unequal");
    expect(t.ratio).toBeCloseTo(0.2, 9);
    // independent route: sum the bivariate normal density over a Cartesian grid inside the circle of radius R
    const R = t.accR95;
    const sx = 0.1,
      sy = 0.02;
    const N = 1200;
    let p = 0;
    const h = (2 * R) / N;
    for (let i = 0; i < N; i++) {
      const x = -R + (i + 0.5) * h;
      for (let j = 0; j < N; j++) {
        const y = -R + (j + 0.5) * h;
        if (x * x + y * y <= R * R) p += Math.exp(-0.5 * ((x / sx) ** 2 + (y / sy) ** 2));
      }
    }
    p *= (h * h) / (2 * Math.PI * sx * sy);
    expect(p).toBeCloseTo(0.95, 2);
  });
  it("circularError reproduces the NSSDA circular factor 2.4477 for equal sigmas and 1.96 in one dimension", () => {
    // sqrt(-2 ln 0.05) = 2.4477468...
    expect(circularError(1, 1)).toBeCloseTo(Math.sqrt(-2 * Math.log(0.05)), 6);
    expect(circularError(1, 1)).toBeCloseTo(2.4477, 3);
    expect(circularError(1, 0)).toBeCloseTo(1.959964, 5);
    expect(circularError(0, 0)).toBe(0);
  });
  it("all-zero errors give zero accuracy, no NaN", () => {
    const t = accuracyStats(cps([0, 0, 0], [0, 0, 0], [0, 0, 0]));
    expect(t.accR95).toBe(0);
    expect(t.ratio).toBe(1);
    expect(JSON.stringify(t)).not.toMatch(/NaN|null/);
  });
  it("refuses fewer than 2 checkpoints with a plain sentence", () => {
    expect(() => accuracyStats(cps([0.1], [0.1], [0.1]))).toThrow(/at least 2 checkpoints/);
  });
});

describe("map-accuracy calculator", () => {
  it("example result: 12 checkpoints, warns about fewer than 20, has residual table with CSV name", () => {
    const r = run("map-accuracy");
    const tables = kinds(r.blocks, "table") as Extract<Block, { kind: "table" }>[];
    expect(tables.some((t) => t.csvName === "checkpoint_residuals" && t.rows.length === 12)).toBe(true);
    const notes = kinds(r.blocks, "note") as Extract<Block, { kind: "note" }>[];
    expect(notes.some((n) => n.tone === "warn" && /Only 12 checkpoints/.test(n.text))).toBe(true);
    expect(kinds(r.blocks, "checks").length).toBe(1);
    expect(kinds(r.blocks, "plot").length).toBe(1);
  });
  it("hand-calculated 4-point input gives the expected displayed values", () => {
    const pts = `A, 1000.1, 2000.1, 50.2, 1000, 2000, 50
B, 999.9, 2000.1, 50, 1000, 2000, 50
C, 1000.1, 1999.9, 49.8, 1000, 2000, 50
D, 999.9, 1999.9, 50, 1000, 2000, 50`;
    const r = run("map-accuracy", { pts, classes: "", gsd: "" });
    const kvs = kinds(r.blocks, "kv") as Extract<Block, { kind: "kv" }>[];
    const rows = Object.fromEntries(kvs.flatMap((b) => b.rows));
    expect(rows["RMSEx"]).toBe("0.100");
    expect(rows["RMSEr = √(RMSEx² + RMSEy²)"]).toBe("0.141");
    expect(rows["RMSEz"]).toBe("0.141");
    const acc = Object.entries(rows).find(([k]) => k.startsWith("Horizontal accuracy at 95"))!;
    expect(acc[1]).toBe("0.245");
    const accz = Object.entries(rows).find(([k]) => k.startsWith("Vertical accuracy at 95"))!;
    expect(accz[1]).toBe("0.277");
  });
  it("class table pass/fail works, including the 2g (GSD multiple) form", () => {
    const pts = `A, 1000.1, 2000.1, 50.2, 1000, 2000, 50
B, 999.9, 2000.1, 50, 1000, 2000, 50
C, 1000.1, 1999.9, 49.8, 1000, 2000, 50
D, 999.9, 1999.9, 50, 1000, 2000, 50`;
    // RMSEr = 0.1414, RMSEz = 0.1414
    const r = run("map-accuracy", { pts, gsd: "0.1", classes: "Loose, 0.2, 0.2\nTight, 0.1, -\nByGSD, 2g, 1g" });
    const checks = (kinds(r.blocks, "checks")[0] as Extract<Block, { kind: "checks" }>).items;
    expect(checks.map((c) => c.pass)).toEqual([true, true, false, true, false]);
    // 2g = 0.2 (pass), 1g = 0.1 (fail)
  });
  it("flags unequal RMSEx and RMSEy with a warning note", () => {
    const pts = `A, 1000.1, 2000.02, 50, 1000, 2000, 50
B, 999.9, 2000.02, 50, 1000, 2000, 50
C, 1000.1, 1999.98, 50, 1000, 2000, 50
D, 999.9, 1999.98, 50, 1000, 2000, 50`;
    const r = run("map-accuracy", { pts, classes: "" });
    const notes = kinds(r.blocks, "note") as Extract<Block, { kind: "note" }>[];
    expect(notes.some((n) => /does not apply/.test(n.text))).toBe(true);
  });
  it("bad input names the line and the problem", () => {
    const bad = "A,1,2,3,1,2,3\nB,1,2,3,1,2,3\nC,1,abc,3,1,2,3";
    expect(() => run("map-accuracy", { pts: bad })).toThrow(/Line 3/);
    expect(() => run("map-accuracy", { pts: bad })).toThrow(/not a number/);
    expect(() => run("map-accuracy", { pts: "A,1,2,3\nB,1,2,3" })).toThrow(/Line 1: expected 7 values/);
  });
  it("edge cases: empty, one record, bad GSD, GSD multiple without GSD", () => {
    expect(() => run("map-accuracy", { pts: "" })).toThrow(/at least 2 checkpoints/);
    expect(() => run("map-accuracy", { pts: "A,1,2,3,1,2,3" })).toThrow(/at least 2 checkpoints/);
    expect(() => run("map-accuracy", { gsd: "-0.03" })).toThrow(/GSD must be greater than zero/);
    expect(() => run("map-accuracy", { gsd: "abc" })).toThrow(/GSD/);
    expect(() => run("map-accuracy", { gsd: "", classes: "X, 2g, 1" })).toThrow(/GSD box/);
    expect(() => run("map-accuracy", { classes: "X, 0, 1" })).toThrow(/greater than zero/);
    expect(() => run("map-accuracy", { classes: "X" })).toThrow(/Line 1 of the class table/);
  });
});

/* ---------------------------------------------------------------- */
/* collinearity maths                                                */
/* ---------------------------------------------------------------- */
describe("rotationMatrix (Wolf, Dewitt & Wilkinson convention)", () => {
  it("is the identity for zero angles and a quarter turn about z for kappa = 90 degrees", () => {
    const I = rotationMatrix(0, 0, 0);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(I[i][j]).toBeCloseTo(i === j ? 1 : 0, 14);
    const K = rotationMatrix(0, 0, 90 * DEG);
    const expected = [
      [0, 1, 0],
      [-1, 0, 0],
      [0, 0, 1],
    ];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(K[i][j]).toBeCloseTo(expected[i][j], 14);
  });
  it("closed form equals the product R_kappa * R_phi * R_omega built from the elementary rotations", () => {
    const [o, p, k] = [12.3 * DEG, -7.9 * DEG, 133.4 * DEG];
    const Ro = [
      [1, 0, 0],
      [0, Math.cos(o), Math.sin(o)],
      [0, -Math.sin(o), Math.cos(o)],
    ];
    const Rp = [
      [Math.cos(p), 0, -Math.sin(p)],
      [0, 1, 0],
      [Math.sin(p), 0, Math.cos(p)],
    ];
    const Rk = [
      [Math.cos(k), Math.sin(k), 0],
      [-Math.sin(k), Math.cos(k), 0],
      [0, 0, 1],
    ];
    const P = mul(Rk, mul(Rp, Ro));
    const M = rotationMatrix(o, p, k);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(M[i][j]).toBeCloseTo(P[i][j], 13);
  });
  it("is orthonormal for many angle combinations", () => {
    for (const a of [-170, -45, 0, 3, 90, 200]) {
      for (const b of [-80, 0, 12, 85]) {
        expect(orthonormalityError(rotationMatrix(a * DEG, b * DEG, (a + b) * DEG))).toBeLessThan(1e-14);
      }
    }
  });
});

describe("collinearity equations", () => {
  /*
   * Hand calculation 1 (vertical photo): f = 150, omega = phi = kappa = 0, camera (0, 0, 1000), point (100, 50, 0).
   *   dX = 100, dY = 50, dZ = -1000, M = I, denominator = -1000
   *   x = -150 * 100 / (-1000) = 15.0 ;  y = -150 * 50 / (-1000) = 7.5
   * Hand calculation 2: same but kappa = 90 degrees, M = [[0,1,0],[-1,0,0],[0,0,1]]:
   *   m1.d = 50, m2.d = -100, m3.d = -1000  ->  x = -150 * 50 / (-1000) = 7.5 ;  y = -150 * (-100) / (-1000) = -15.0
   * Hand calculation 3: omega = 30 degrees only, point (0, 100, -1000 relative):
   *   m2 = (0, cos30, sin30), m3 = (0, -sin30, cos30)
   *   m2.d = 100 cos30 - 1000 sin30 = 86.6025404 - 500 = -413.3974596
   *   m3.d = -100 sin30 - 1000 cos30 = -50 - 866.0254038 = -916.0254038
   *   x = 0 ; y = -150 * (-413.3974596) / (-916.0254038) = -67.6942
   */
  it("hand calculation 1: vertical photo", () => {
    const c = makeCamera(150, 0, 0, 0, 0, 1000, 0, 0, 0);
    const p = groundToImage(c, 100, 50, 0);
    expect(p.x).toBeCloseTo(15, 12);
    expect(p.y).toBeCloseTo(7.5, 12);
    expect(p.range).toBeCloseTo(Math.sqrt(100 ** 2 + 50 ** 2 + 1000 ** 2), 10);
  });
  it("principal point offset is added", () => {
    const c = makeCamera(150, 0.01, -0.005, 0, 0, 1000, 0, 0, 0);
    const p = groundToImage(c, 100, 50, 0);
    expect(p.x).toBeCloseTo(15.01, 12);
    expect(p.y).toBeCloseTo(7.495, 12);
  });
  it("hand calculation 2: kappa = 90 degrees", () => {
    const c = makeCamera(150, 0, 0, 0, 0, 1000, 0, 0, 90 * DEG);
    const p = groundToImage(c, 100, 50, 0);
    expect(p.x).toBeCloseTo(7.5, 12);
    expect(p.y).toBeCloseTo(-15, 12);
  });
  it("hand calculation 3: omega = 30 degrees", () => {
    const c = makeCamera(150, 0, 0, 0, 0, 1000, 30 * DEG, 0, 0);
    const p = groundToImage(c, 0, 100, 0);
    expect(p.x).toBeCloseTo(0, 12);
    expect(p.y).toBeCloseTo(-67.6942, 3);
  });
  it("inverse of hand calculation 1 recovers the ground point", () => {
    const c = makeCamera(150, 0, 0, 0, 0, 1000, 0, 0, 0);
    const g = imageToGround(c, 15, 7.5, 0);
    expect(g.X).toBeCloseTo(100, 10);
    expect(g.Y).toBeCloseTo(50, 10);
    expect(g.lambda).toBeCloseTo(1000 / 150, 12);
  });
  it("round trip ground -> image -> ground agrees to far better than 1 mm for tilted cameras", () => {
    const cams = [
      makeCamera(152, 0.01, -0.005, 336500, 1001800, 1250, 1.25 * DEG, -0.75 * DEG, 92.5 * DEG),
      makeCamera(35, 0, 0, 500, -200, 300, 8 * DEG, -12 * DEG, -170 * DEG),
      makeCamera(24, -0.2, 0.1, 0, 0, 120, -25 * DEG, 30 * DEG, 45 * DEG),
    ];
    for (const c of cams) {
      for (const [dx, dy, dz] of [
        [0, 0, -100],
        [50, -80, -90],
        [-30, 40, -110],
        [10, 10, -60],
      ]) {
        const X = c.X0 + dx, Y = c.Y0 + dy, Z = c.Z0 + dz;
        expect(roundTripError(c, X, Y, Z)).toBeLessThan(1e-6);
        const im = groundToImage(c, X, Y, Z);
        const g = imageToGround(c, im.x, im.y, Z);
        expect(Math.abs(g.X - X)).toBeLessThan(1e-6);
        expect(Math.abs(g.Y - Y)).toBeLessThan(1e-6);
      }
    }
  });
  it("the nadir point of a vertical photo maps to the principal point", () => {
    const c = makeCamera(152, 0.02, 0.03, 1000, 2000, 900, 0, 0, 0);
    const p = groundToImage(c, 1000, 2000, 100);
    expect(p.x).toBeCloseTo(0.02, 12);
    expect(p.y).toBeCloseTo(0.03, 12);
  });
  it("refuses a point at the camera height, behind the camera, and bad focal length", () => {
    const c = makeCamera(150, 0, 0, 0, 0, 1000, 0, 0, 0);
    expect(() => groundToImage(c, 5, 5, 1000, "Line 2 (A)")).toThrow(/Line 2 \(A\) is at the camera height/);
    expect(() => groundToImage(c, 5, 5, 1500)).toThrow(/behind the camera/);
    expect(() => imageToGround(c, 1, 1, 1000)).toThrow(/camera height/);
    expect(() => imageToGround(c, 1, 1, 1500)).toThrow(/wrong side/);
    expect(() => makeCamera(0, 0, 0, 0, 0, 1000, 0, 0, 0)).toThrow(/focal length/);
    // a ray parallel to the horizontal plane: tilt the camera 90 degrees about y and look along the horizon
    const h = makeCamera(150, 0, 0, 0, 0, 1000, 0, 90 * DEG, 0);
    expect(() => imageToGround(h, 0, 0, 0)).toThrow(/parallel|wrong side/);
  });
});

describe("collinearity calculator", () => {
  it("ground-to-image example: round-trip check passes and table has all points", () => {
    const r = run("collinearity");
    const tables = kinds(r.blocks, "table") as Extract<Block, { kind: "table" }>[];
    const t = tables.find((x) => x.csvName === "collinearity_ground_to_image")!;
    expect(t.rows.length).toBe(5);
    const checks = (kinds(r.blocks, "checks")[0] as Extract<Block, { kind: "checks" }>).items;
    expect(checks.every((c) => c.pass)).toBe(true);
    expect(tables.some((x) => x.csvName === "rotation_matrix" && x.rows.length === 3)).toBe(true);
    expect(r.working!.join("\n")).toMatch(/Rκ · Rφ · Rω/);
  });
  it("calculator values equal the library for a hand case (vertical photo)", () => {
    const r = run("collinearity", {
      focal: "150",
      pp: "0, 0",
      camera: "0, 0, 1000",
      attitude: "0, 0, 0",
      ptsG: "A, 100, 50, 0",
    });
    const t = (kinds(r.blocks, "table") as Extract<Block, { kind: "table" }>[]).find((x) => x.csvName === "collinearity_ground_to_image")!;
    expect(t.rows[0][4]).toBe("15.000");
    expect(t.rows[0][5]).toBe("7.500");
  });
  it("calculator round trip: image-to-ground output fed back as ground-to-image returns the image point", () => {
    const base = { focal: "152", pp: "0.010, -0.005", camera: "336500, 1001800, 1250", attitude: "1 15 00, -0 45 00, 92 30 00" };
    const r = run("collinearity", { ...base, mode: "i2g", ptsI: "P1, 12.345, -45.678, 495.2" });
    const t = (kinds(r.blocks, "table") as Extract<Block, { kind: "table" }>[]).find((x) => x.csvName === "collinearity_image_to_ground")!;
    const X = t.rows[0][4], Y = t.rows[0][5];
    const r2 = run("collinearity", { ...base, mode: "g2i", ptsG: `P1, ${X}, ${Y}, 495.2` });
    const t2 = (kinds(r2.blocks, "table") as Extract<Block, { kind: "table" }>[]).find((x) => x.csvName === "collinearity_ground_to_image")!;
    // X and Y were printed to 3 decimals (1 mm), so the image point agrees to about 1 mm / scale (scale ~ 5000 -> 0.0002 mm)
    expect(parseFloat(t2.rows[0][4])).toBeCloseTo(12.345, 2);
    expect(parseFloat(t2.rows[0][5])).toBeCloseTo(-45.678, 2);
  });
  it("accepts attitude in decimal degrees and in DMS", () => {
    const a = run("collinearity", { attitude: "1.25, -0.75, 92.5" });
    const b = run("collinearity", { attitude: "1 15 00, -0 45 00, 92 30 00" });
    expect(JSON.stringify(a.blocks.filter((x) => x.kind === "table"))).toBe(JSON.stringify(b.blocks.filter((x) => x.kind === "table")));
  });
  it("plain-sentence errors name the line or the field", () => {
    expect(() => run("collinearity", { ptsG: "A, 336400, 1001700, 500\nB, 336500, x, 500" })).toThrow(/Line 2/);
    expect(() => run("collinearity", { ptsG: "A, 1, 2" })).toThrow(/Line 1: expected 4 values/);
    expect(() => run("collinearity", { ptsG: "A, 336500, 1001800, 1250" })).toThrow(/Line 1 \(A\) is at the camera height/);
    expect(() => run("collinearity", { ptsG: "\n\nA, 336500, 1001800, 1500" })).toThrow(/Line 3 \(A\) is behind the camera/);
    expect(() => run("collinearity", { focal: "0" })).toThrow(/focal length/);
    expect(() => run("collinearity", { focal: "abc" })).toThrow(/Focal length/);
    expect(() => run("collinearity", { camera: "1, 2" })).toThrow(/Camera position/);
    expect(() => run("collinearity", { pp: "" })).toThrow(/Principal point/);
    expect(() => run("collinearity", { attitude: "1, 2" })).toThrow(/Attitude/);
    expect(() => run("collinearity", { attitude: "1, 2, abc" })).toThrow(/Attitude κ/);
    expect(() => run("collinearity", { ptsG: "" })).toThrow(/at least one ground point/);
    expect(() => run("collinearity", { mode: "i2g", ptsI: "" })).toThrow(/at least one image point/);
  });
});
