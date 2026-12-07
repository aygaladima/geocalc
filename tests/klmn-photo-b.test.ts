// Tests for the Stage L-b calculators (Photogrammetry, UAV & remote sensing).
// Stage L-b1: world-file, georef-fit, lidar-density.
import { describe, expect, it } from "vitest";
import { formatAngle, UserError } from "../src/lib/angles";
import { solve, transpose, mul } from "../src/lib/matrix";
import type { Ctx, Block, Calculator, Result, Values } from "../src/calculators/types";
import { PHOTO_B_CALCULATORS } from "../src/calculators/photo-b";
import { lidarPlan } from "../src/lib/photo-b";
import {
  affineWorld,
  buildWorld,
  describeWorld,
  evalPoly,
  fitPolynomial,
  imageGeometry,
  mapToPixel,
  minPoints,
  pixelToMap,
  polyTerms,
  worldFileLines,
  worldFromLines,
} from "../src/lib/remote-b";
import type { GcpPoint, PolyOrder } from "../src/lib/remote-b";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const calc = (id: string): Calculator => {
  const c = PHOTO_B_CALCULATORS.find((x) => x.id === id);
  if (!c) throw new Error("missing calculator " + id);
  return c;
};
const run = (id: string, over: Values = {}): Result => {
  const c = calc(id);
  return c.compute({ ...c.example, ...over }, ctx);
};
type Kv = Extract<Block, { kind: "kv" }>;
type Table = Extract<Block, { kind: "table" }>;
const kvOf = (r: Result, title: string): Kv => {
  const b = r.blocks.find((x) => x.kind === "kv" && x.title === title);
  if (!b) throw new Error("no kv block " + title);
  return b as Kv;
};
const kvVal = (r: Result, title: string, key: string): string => {
  const row = kvOf(r, title).rows.find((x) => x[0] === key);
  if (!row) throw new Error("no row " + key);
  return row[1];
};
const tableOf = (r: Result, start: string): Table => {
  const b = r.blocks.find((x) => x.kind === "table" && (x.title ?? "").startsWith(start));
  if (!b) throw new Error("no table " + start);
  return b as Table;
};
const errOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError but nothing was thrown");
};
const plain = (m: string) => expect(m).not.toMatch(/NaN|undefined|Infinity/);

/** small deterministic generator so tests are repeatable */
function lcg(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/* ------------------------------------------------------------------ generic smoke checks */

describe("generic checks for every Stage L-b1 calculator", () => {
  for (const c of PHOTO_B_CALCULATORS) {
    describe(c.id, () => {
      it("has the right group, a kebab-case id and a complete example", () => {
        expect(c.group).toBe("Photogrammetry, UAV & remote sensing");
        expect(c.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        for (const f of c.fields) {
          expect(c.example).toHaveProperty(f.key);
          if (f.type === "select") {
            expect(f.options!.map((o) => o.value)).toContain(c.example[f.key]);
          }
          if (f.type === "textarea") expect(f.label).toMatch(/:|,/);
        }
      });
      it("runs its example with kv/table output, no NaN, and a working", () => {
        const r = c.compute(c.example, ctx);
        expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
        expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
        expect((r.working ?? []).length).toBeGreaterThan(0);
      });
      it("handles empty input with a plain error or a clean result", () => {
        const v: Values = { ...c.example };
        for (const f of c.fields) {
          if (f.type === "textarea" || f.type === "text") v[f.key] = "";
          if (f.type === "checkbox") v[f.key] = false;
        }
        try {
          const r = c.compute(v, ctx);
          expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
        } catch (e) {
          expect(e).toBeInstanceOf(UserError);
          plain((e as Error).message);
        }
      });
    });
  }
  it("world-file reverse example also runs cleanly", () => {
    const r = run("world-file", { mode: "reverse" });
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });
  it("keywords find the tools", () => {
    expect(calc("world-file").keywords).toMatch(/worldfile/);
    expect(calc("lidar-density").keywords).toMatch(/lidar/);
    expect(calc("georef-fit").keywords).toMatch(/georeference/);
  });
});

/* ------------------------------------------------------------------ world-file */

describe("world-file", () => {
  // Published example: Wikipedia "World file" (citing the Esri world-file definition),
  // falknermap.jpg is 800 x 600 pixels, world file 32.0 / 0.0 / 0.0 / -32.0 / 691200.0 / 4576000.0.
  // The pixel at col 171, row 343 is at E 696672, N 4565024.
  it("reproduces the published Falkner Island example", () => {
    const p = buildWorld(32, -32, 0, 0, 691200, 4576000, "centre");
    expect(worldFileLines(p)).toEqual([32, 0, 0, -32, 691200, 4576000]);
    const [e, n] = pixelToMap(p, 171, 343);
    expect(e).toBe(696672); // 691200 + 171*32
    expect(n).toBe(4565024); // 4576000 - 343*32
  });

  it("gives hand-calculated corners for the Falkner image (outer corners are half a pixel out)", () => {
    // UL outer corner: 691200 - 16 = 691184 ; 4576000 + 16 = 4576016
    // LR outer corner: col 799.5 -> 691200 + 799.5*32 = 716784 ; row 599.5 -> 4576000 - 599.5*32 = 4556816
    const r = run("world-file", { px: "32", py: "-32", ul: "691200, 4576000", imgW: "800", imgH: "600" });
    const t = tableOf(r, "Image corners");
    expect(t.rows[0].slice(3)).toEqual(["691184.000", "4576016.000"]);
    expect(t.rows[2].slice(3)).toEqual(["716784.000", "4556816.000"]);
    expect(kvVal(r, "Extent (bounding box of the image)", "Extent in Easting")).toBe("25600.000");
    expect(kvVal(r, "Extent (bounding box of the image)", "Extent in Northing")).toBe("19200.000");
    const wf = tableOf(r, "World file");
    expect(wf.rows.map((x) => parseFloat(x[3]))).toEqual([32, 0, 0, -32, 691200, 4576000]);
    expect(wf.rows.map((x) => x[1]).join("")).toBe("ADBECF");
  });

  it("moves a corner-based origin half a pixel to the pixel centre", () => {
    // corner (691184, 4576016) -> centre C = 691184 + 0.5*(32+0) = 691200 ; F = 4576016 + 0.5*(0-32) = 4576000
    const p = buildWorld(32, -32, 0, 0, 691184, 4576016, "corner");
    expect(p.C).toBe(691200);
    expect(p.F).toBe(4576000);
  });

  it("describes a rotated image by hand: 30 degrees, pixel 0.1 m", () => {
    // x-axis = s(cos t, sin t), y-axis (down the rows) = s(sin t, -cos t)
    const s = 0.1, t = (30 * Math.PI) / 180;
    const p = buildWorld(s * Math.cos(t), -s * Math.cos(t), s * Math.sin(t), s * Math.sin(t), 1000, 2000, "centre");
    const d = describeWorld(p);
    expect(d.pixelWidth).toBeCloseTo(0.1, 12);
    expect(d.pixelHeight).toBeCloseTo(0.1, 12);
    expect(d.rotationDeg).toBeCloseTo(30, 10);
    expect(d.skewDeg).toBeCloseTo(0, 9);
    expect(d.pixelArea).toBeCloseTo(0.01, 12);
    expect(d.flipped).toBe(false);
  });

  it("round trip: forward values -> six lines -> reverse gives the same corners and extent", () => {
    const s = 0.08, t = (17.25 * Math.PI) / 180;
    const fwd = run("world-file", {
      mode: "forward",
      px: String(s * Math.cos(t)),
      py: String(-s * Math.cos(t)),
      rotD: String(s * Math.sin(t)),
      rotB: String(s * Math.sin(t)),
      ul: "560123.456, 710987.654",
      origin: "centre",
      imgW: "4000",
      imgH: "3000",
    });
    const lines = tableOf(fwd, "World file").rows.map((r) => r[3]);
    const rev = run("world-file", { mode: "reverse", wf: lines.join("\n"), imgW: "4000", imgH: "3000" });
    expect(tableOf(rev, "Image corners").rows).toEqual(tableOf(fwd, "Image corners").rows);
    expect(kvOf(rev, "Extent (bounding box of the image)").rows).toEqual(kvOf(fwd, "Extent (bounding box of the image)").rows);
    expect(kvOf(rev, "Image geometry").rows).toEqual(kvOf(fwd, "Image geometry").rows);
  });

  it("round trip in the maths: map -> pixel -> map and lines -> parameters", () => {
    const p = buildWorld(0.0432, -0.0517, 0.0071, 0.0033, 555000.25, 713500.75, "centre");
    const back = worldFromLines(worldFileLines(p));
    expect(back).toEqual(p);
    for (const [c, r] of [[0, 0], [5999, 3999], [1234.5, 2345.25], [-0.5, -0.5]]) {
      const [e, n] = pixelToMap(p, c, r);
      const [c2, r2] = mapToPixel(p, e, n);
      expect(c2).toBeCloseTo(c, 8);
      expect(r2).toBeCloseTo(r, 8);
    }
  });

  it("accepts the six numbers on one line, and comments", () => {
    const r = run("world-file", { mode: "reverse", wf: "# my file\n32, 0, 0, -32, 691200, 4576000", imgW: "800", imgH: "600" });
    expect(tableOf(r, "World file").rows[4][3]).toBe("691200.0000000000");
  });

  it("flags an upside-down image (positive y pixel size)", () => {
    const r = run("world-file", { py: "0.05" });
    const warn = r.blocks.find((b) => b.kind === "note" && b.tone === "warn");
    expect(warn).toBeTruthy();
  });

  it("refuses degenerate or bad input with plain sentences", () => {
    expect(errOf(() => run("world-file", { py: "0", rotD: "0", rotB: "0" }))).toMatch(/no area/);
    expect(errOf(() => run("world-file", { px: "0" }))).toMatch(/no area/);
    expect(errOf(() => run("world-file", { imgW: "0" }))).toMatch(/Image width.*whole number/);
    expect(errOf(() => run("world-file", { imgH: "12.5" }))).toMatch(/Image height.*whole number/);
    expect(errOf(() => run("world-file", { px: "abc" }))).toMatch(/Pixel size in x.*not a number/);
    expect(errOf(() => run("world-file", { ul: "555000" }))).toMatch(/Upper-left coordinates/);
    expect(errOf(() => run("world-file", { mode: "reverse", wf: "0.05\n0\n0\n-0.05\n555000" }))).toMatch(/six numbers \(found 5\)/);
    const m = errOf(() => run("world-file", { mode: "reverse", wf: "0.05\n0\nabc\n-0.05\n555000\n713500" }));
    expect(m).toMatch(/Line 3/);
    expect(m).toMatch(/not a number/);
    expect(errOf(() => run("world-file", { mode: "reverse", wf: "" }))).toMatch(/six world-file lines/);
    expect(errOf(() => imageGeometry(buildWorld(1, -1, 0, 0, 0, 0, "centre"), 0, 5))).toMatch(/whole numbers/);
  });
});

/* ------------------------------------------------------------------ georef-fit */

const gcp = (name: string, col: number, row: number, e: number, n: number, line = 1): GcpPoint => ({ name, col, row, e, n, line });

describe("georef-fit", () => {
  // Hand calculation. Four pixel corners of a 100 x 100 square, E = a0 + a1*col + a2*row.
  // E = 1000.00, 1010.04, 999.98, 1010.06 at (0,0), (100,0), (0,100), (100,100).
  // Slopes from the symmetric square (least squares for this layout reduces to differences of sums):
  //   a1 = ((E2+E4) - (E1+E3)) / 200 : E2+E4 = 1010.04 + 1010.06 = 2020.10 ; E1+E3 = 1000.00 + 999.98 = 1999.98 ; a1 = 20.12/200 = 0.1006
  //   a2 = ((E3+E4) - (E1+E2)) / 200 : E3+E4 = 999.98 + 1010.06 = 2010.04 ; E1+E2 = 1000.00 + 1010.04 = 2010.04 ; a2 = 0
  //   mean = (1000.00 + 1010.04 + 999.98 + 1010.06)/4 = 4020.08/4 = 1005.02 ; a0 = 1005.02 - 50*0.1006 = 999.99
  //   computed = 999.99, 1010.05, 999.99, 1010.05 ; residual (computed - given) = -0.01, +0.01, +0.01, -0.01
  // N = 2000, 2000, 1990, 1990 is exactly N = 2000 - 0.1*row, so zero residual.
  // RMSE_E = sqrt(4*0.01^2/4) = 0.01 ; RMSE_r = sqrt((4*0.0001 + 0)/4) = 0.01 ; sigma0 = sqrt(0.0004/2) = 0.0141421356
  const square = [
    gcp("A", 0, 0, 1000.0, 2000),
    gcp("B", 100, 0, 1010.04, 2000),
    gcp("C", 0, 100, 999.98, 1990),
    gcp("D", 100, 100, 1010.06, 1990),
  ];

  it("matches the hand-calculated 4-point affine least squares", () => {
    const fit = fitPolynomial(square, 1);
    expect(fit.coefE[0]).toBeCloseTo(999.99, 9);
    expect(fit.coefE[1]).toBeCloseTo(0.1006, 12);
    expect(fit.coefE[2]).toBeCloseTo(0, 12);
    expect(fit.coefN[0]).toBeCloseTo(2000, 9);
    expect(fit.coefN[1]).toBeCloseTo(0, 12);
    expect(fit.coefN[2]).toBeCloseTo(-0.1, 12);
    const v = fit.residuals.map((r) => r.vE);
    [-0.01, 0.01, 0.01, -0.01].forEach((x, i) => expect(v[i]).toBeCloseTo(x, 9));
    fit.residuals.forEach((r) => expect(r.vN).toBeCloseTo(0, 9));
    expect(fit.rmseE).toBeCloseTo(0.01, 10);
    expect(fit.rmseR).toBeCloseTo(0.01, 10);
    expect(fit.dof).toBe(2);
    expect(fit.sigma0!).toBeCloseTo(Math.sqrt(0.0004 / 2), 10);
  });

  it("agrees with an independent route (normal equations in original coordinates)", () => {
    const rnd = lcg(7);
    const pts = Array.from({ length: 9 }, (_, i) => {
      const c = Math.round(rnd() * 5000), r = Math.round(rnd() * 3500);
      return gcp("P" + i, c, r, 555000 + 0.05 * c + 0.0004 * r + (rnd() - 0.5) * 0.04, 713500 + 0.0003 * c - 0.05 * r + (rnd() - 0.5) * 0.04);
    });
    const A = pts.map((q) => [1, q.col, q.row]);
    const At = transpose(A);
    const N = mul(At, A);
    const xe = solve(N, mul(At, pts.map((q) => [q.e])).map((x) => x[0]));
    const xn = solve(N, mul(At, pts.map((q) => [q.n])).map((x) => x[0]));
    const fit = fitPolynomial(pts, 1);
    xe.forEach((x, i) => expect(fit.coefE[i]).toBeCloseTo(x, 6));
    xn.forEach((x, i) => expect(fit.coefN[i]).toBeCloseTo(x, 6));
  });

  // Noise-free data must be recovered exactly. Truth is written in the ORIGINAL pixel coordinates.
  const truthE = [555000, 0.05, 0.0004, 2e-9, -1e-9, 3e-9, 1e-13, -2e-13, 1e-13, -3e-13];
  const truthN = [713500, 0.0003, -0.05, -1e-9, 2e-9, 1e-9, -1e-13, 1e-13, 2e-13, 1e-13];
  const truth = (order: PolyOrder, k: number[], c: number, r: number) =>
    polyTerms(order).reduce((s, [i, j], t) => s + k[t] * Math.pow(c, i) * Math.pow(r, j), 0);

  for (const order of [1, 2, 3] as PolyOrder[]) {
    for (const extra of [0, 5]) {
      it(`recovers noise-free order-${order} coefficients (${minPoints(order) + extra} points)`, () => {
        const rnd = lcg(11 + order + extra);
        const n = minPoints(order) + extra;
        const pts = Array.from({ length: n }, (_, i) => {
          const c = rnd() * 6000, r = rnd() * 4000;
          return gcp("P" + i, c, r, truth(order, truthE, c, r), truth(order, truthN, c, r));
        });
        const fit = fitPolynomial(pts, order);
        // A coefficient is judged by its effect on a position at the far edge of the image (col 6000, row 4000):
        // error x 6000^i x 4000^j must stay below 10 micrometres. (With exactly the minimum number of points the
        // rounding of the 7-digit Easting/Northing values is amplified, so a relative test on a 1e-13 term is too strict.)
        polyTerms(order).forEach(([i, j], t) => {
          const reach = Math.pow(6000, i) * Math.pow(4000, j);
          expect(Math.abs(fit.coefE[t] - truthE[t]) * reach).toBeLessThanOrEqual(1e-5);
          expect(Math.abs(fit.coefN[t] - truthN[t]) * reach).toBeLessThanOrEqual(1e-5);
        });
        fit.residuals.forEach((r) => expect(r.vR).toBeLessThan(1e-6));
        expect(fit.rmseR).toBeLessThan(1e-6);
        const [e, nn] = evalPoly(fit, 3210, 1234);
        expect(Math.abs(e - truth(order, truthE, 3210, 1234))).toBeLessThan(1e-5);
        expect(Math.abs(nn - truth(order, truthN, 3210, 1234))).toBeLessThan(1e-5);
      });
    }
  }

  it("recovers a world file, in both pixel conventions (round trip)", () => {
    const w = buildWorld(0.0432, -0.0517, 0.0071, 0.0033, 555000.25, 713500.75, "centre");
    const cols = [[10, 20], [5900, 40], [5800, 3900], [30, 3950], [3000, 2000]];
    const centre = cols.map(([c, r], i) => gcp("P" + i, c, r, ...pixelToMap(w, c, r)));
    const f1 = affineWorld(fitPolynomial(centre, 1), "centre");
    worldFileLines(w).forEach((x, i) => expect(worldFileLines(f1)[i]).toBeCloseTo(x, 8));
    // the same image measured from the outer corner: every col,row is 0.5 larger
    const corner = centre.map((q) => ({ ...q, col: q.col + 0.5, row: q.row + 0.5 }));
    const f2 = affineWorld(fitPolynomial(corner, 1), "corner");
    worldFileLines(w).forEach((x, i) => expect(worldFileLines(f2)[i]).toBeCloseTo(x, 8));
  });

  it("refuses too few points with a plain sentence", () => {
    expect(errOf(() => fitPolynomial(square.slice(0, 2), 1))).toMatch(/at least 3 control points but only 2 were given/);
    expect(errOf(() => run("georef-fit", { pts: "A,0,0,1,1\nB,10,0,2,1", model: "affine" }))).toMatch(/at least 3/);
    const six = Array.from({ length: 5 }, (_, i) => gcp("P" + i, i * 10, (i * 7) % 13, i, i * i));
    expect(errOf(() => fitPolynomial(six, 2))).toMatch(/at least 6 control points but only 5 were given/);
    expect(errOf(() => fitPolynomial(six.concat(six).slice(0, 9), 3))).toMatch(/at least 10/);
    expect(minPoints(1)).toBe(3);
    expect(minPoints(2)).toBe(6);
    expect(minPoints(3)).toBe(10);
  });

  it("refuses collinear and coincident points", () => {
    const line = [0, 1, 2, 3, 4].map((i) => gcp("L" + i, i * 100, i * 50, 1000 + i, 2000 + i));
    expect(errOf(() => fitPolynomial(line, 1))).toMatch(/straight line/);
    const same = [0, 1, 2].map((i) => gcp("S" + i, 5, 5, i, i));
    expect(errOf(() => fitPolynomial(same, 1))).toMatch(/same pixel position/);
    // points on a vertical line (all the same column)
    const vert = [0, 1, 2, 3].map((i) => gcp("V" + i, 100, i * 30, i, i));
    expect(errOf(() => fitPolynomial(vert, 1))).toMatch(/straight line/);
    // six points that all lie on one circle make an order-2 fit singular
    const circle = [0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i * Math.PI) / 3;
      return gcp("C" + i, 500 + 300 * Math.cos(a), 500 + 300 * Math.sin(a), i, i);
    });
    expect(errOf(() => fitPolynomial(circle, 2))).toMatch(/cannot be solved/);
  });

  it("warns when there is no redundancy and shows zero residuals", () => {
    const r = run("georef-fit", { pts: "A,0,0,1000,2000\nB,100,0,1010,2000\nC,0,100,1000,1990", model: "affine" });
    const note = r.blocks.find((b) => b.kind === "note" && b.tone === "warn") as Extract<Block, { kind: "note" }>;
    expect(note.text).toMatch(/no redundancy/);
    expect(kvVal(r, "Fit summary", "RMSE (horizontal)")).toBe("0.0000");
    expect(kvVal(r, "Fit summary", "σ0 (from redundancy)")).toMatch(/not available/);
  });

  it("runs the worked example: affine, RMSE at centimetre level, worst point flagged, inverse and world file", () => {
    const r = run("georef-fit");
    const rmse = parseFloat(kvVal(r, "Fit summary", "RMSE (horizontal)"));
    expect(rmse).toBeGreaterThan(0);
    expect(rmse).toBeLessThan(0.03);
    const table = tableOf(r, "Residuals");
    expect(table.rows.filter((x) => x[8].includes("worst")).length).toBe(1);
    const worstName = kvVal(r, "Fit summary", "Worst point").split(" ")[0];
    expect(table.rows.find((x) => x[8].includes("worst"))![0]).toBe(worstName);
    const hz = table.rows.map((x) => parseFloat(x[7]));
    expect(hz[table.rows.findIndex((x) => x[0] === worstName)]).toBe(Math.max(...hz));
    const wf = tableOf(r, "World-file parameters").rows.map((x) => parseFloat(x[2]));
    expect(wf[0]).toBeCloseTo(0.05, 4); // A
    expect(wf[3]).toBeCloseTo(-0.05, 4); // E
    expect(wf[4]).toBeCloseTo(555000, 1); // C
    expect(wf[5]).toBeCloseTo(713500, 1); // F
    const chk = r.blocks.find((b) => b.kind === "checks") as Extract<Block, { kind: "checks" }>;
    expect(chk.items.every((i) => i.pass)).toBe(true);
    expect(r.blocks.some((b) => b.kind === "plot")).toBe(true);
  });

  it("polynomial models show no world file, and need their points", () => {
    const rnd = lcg(5);
    const rows = Array.from({ length: 8 }, (_, i) => {
      const c = Math.round(rnd() * 1000), r = Math.round(rnd() * 800);
      return `P${i}, ${c}, ${r}, ${(1000 + 0.5 * c + 1e-5 * c * r).toFixed(3)}, ${(2000 - 0.5 * r).toFixed(3)}`;
    });
    const r = run("georef-fit", { pts: rows.join("\n"), model: "poly2" });
    expect(r.blocks.some((b) => b.kind === "table" && (b.title ?? "").startsWith("World-file"))).toBe(false);
    expect(tableOf(r, "Coefficients").rows.length).toBe(6);
    expect(errOf(() => run("georef-fit", { pts: rows.join("\n"), model: "poly3" }))).toMatch(/at least 10 control points but only 8/);
  });

  it("the inverse (map to pixel) round-trips the fitted points", () => {
    const r = run("georef-fit");
    const inv = tableOf(r, "Inverse").rows;
    const num = (s: string) => Number(s);
    // inverse coefficients are shown with coef(), check the first control point numerically
    const c1 = num(inv[0][1]), c2 = num(inv[1][1]), c0 = num(inv[2][1]);
    const r1 = num(inv[0][2]), r2 = num(inv[1][2]), r0 = num(inv[2][2]);
    const col = c1 * 555012.512 + c2 * 713484.992 + c0;
    const row = r1 * 555012.512 + r2 * 713484.992 + r0;
    expect(col).toBeCloseTo(250, 0);
    expect(row).toBeCloseTo(300, 0);
  });

  it("gives plain-sentence errors that name the line", () => {
    const m1 = errOf(() => run("georef-fit", { pts: "A,0,0,1,1\nB,abc,0,2,1\nC,0,10,1,2" }));
    expect(m1).toMatch(/Line 2/);
    expect(m1).toMatch(/not a number/);
    const m2 = errOf(() => run("georef-fit", { pts: "A,0,0,1,1\nB,10,0,2\nC,0,10,1,2" }));
    expect(m2).toMatch(/Line 2/);
    expect(m2).toMatch(/name, col, row, E, N/);
    expect(errOf(() => run("georef-fit", { pts: "" }))).toMatch(/Enter the control points/);
    [m1, m2].forEach(plain);
  });
});

/* ------------------------------------------------------------------ lidar-density */

describe("lidar-density", () => {
  // Hand calculation for H = 120 m, FOV = 60 deg, PRR = 240 kHz, speed = 20 m/s, overlap 30 %, divergence 0.5 mrad.
  //   swath      = 2*120*tan(30 deg) = 240/sqrt(3) = 138.5640646 m
  //   one pass   = 240000/(20*138.5640646) = 240000*sqrt(3)/4800 = 50*sqrt(3) = 86.60254 points/m2
  //   effective  = 138.5640646*0.7 = 96.99484522 m
  //   overlapped = 86.60254/0.7 = 123.7179148 points/m2
  //   spacing    = 1/sqrt(123.7179148) = 0.0899  m
  //   footprint  = 120*0.0005 = 0.06 m
  it("matches the hand calculation", () => {
    const r = lidarPlan({ height: 120, fovDeg: 60, prrHz: 240000, speed: 20, overlapPct: 30, divergenceMrad: 0.5 });
    expect(r.swath).toBeCloseTo(240 / Math.sqrt(3), 10);
    expect(r.densitySingle).toBeCloseTo(50 * Math.sqrt(3), 9);
    expect(r.effectiveSwath).toBeCloseTo((240 / Math.sqrt(3)) * 0.7, 10);
    expect(r.densityOverlap).toBeCloseTo((50 * Math.sqrt(3)) / 0.7, 9);
    expect(r.spacingOverlap).toBeCloseTo(1 / Math.sqrt((50 * Math.sqrt(3)) / 0.7), 12);
    expect(r.footprint).toBeCloseTo(0.06, 12);
    expect(r.lineSpacing).toBeCloseTo(r.effectiveSwath, 12);
  });

  it("is consistent: density x swath x speed = PRR, spacing² x density = 1, 90 degrees gives swath 2H", () => {
    const r = lidarPlan({ height: 85.5, fovDeg: 90, prrHz: 100000, speed: 12.5, overlapPct: 0 });
    expect(r.swath).toBeCloseTo(2 * 85.5, 10);
    expect(r.densitySingle * r.swath * 12.5).toBeCloseTo(100000, 6);
    expect(r.spacingSingle ** 2 * r.densitySingle).toBeCloseTo(1, 12);
    expect(r.densityOverlap).toBeCloseTo(r.densitySingle, 12);
    const o = lidarPlan({ height: 85.5, fovDeg: 90, prrHz: 100000, speed: 12.5, overlapPct: 50 });
    expect(o.densityOverlap).toBeCloseTo(2 * o.densitySingle, 10);
    expect(o.footprint).toBeUndefined();
  });

  it("shows the example on screen with the assumptions in the working", () => {
    const r = run("lidar-density");
    expect(kvVal(r, "LiDAR plan", "Swath width")).toBe("138.564");
    expect(kvVal(r, "LiDAR plan", "Point density, one pass (points/m²)")).toBe("86.603");
    expect(kvVal(r, "LiDAR plan", "Point density with overlap (points/m²)")).toBe("123.718");
    expect(kvVal(r, "LiDAR plan", "Laser footprint diameter")).toBe("0.0600");
    expect(r.working!.join("\n")).toMatch(/single return/);
    expect(r.working!.join("\n")).toMatch(/uniform/);
  });

  it("accepts an angle in degrees-minutes-seconds and a blank divergence", () => {
    const r = run("lidar-density", { fov: "60°00′00″", div: "" });
    expect(kvVal(r, "LiDAR plan", "Swath width")).toBe("138.564");
    expect(kvVal(r, "LiDAR plan", "Laser footprint diameter")).toMatch(/not calculated/);
  });

  it("refuses zero, negative and impossible values with plain sentences", () => {
    expect(errOf(() => run("lidar-density", { h: "0" }))).toMatch(/Flying height.*greater than zero/);
    expect(errOf(() => run("lidar-density", { h: "-50" }))).toMatch(/Flying height/);
    expect(errOf(() => run("lidar-density", { fov: "180" }))).toMatch(/field of view/);
    expect(errOf(() => run("lidar-density", { fov: "0" }))).toMatch(/field of view/);
    expect(errOf(() => run("lidar-density", { prr: "0" }))).toMatch(/Pulse repetition rate/);
    expect(errOf(() => run("lidar-density", { speed: "-3" }))).toMatch(/Aircraft speed/);
    expect(errOf(() => run("lidar-density", { overlap: "100" }))).toMatch(/Side overlap/);
    expect(errOf(() => run("lidar-density", { overlap: "-1" }))).toMatch(/Side overlap/);
    expect(errOf(() => run("lidar-density", { div: "-0.1" }))).toMatch(/divergence/);
  });

  it("gives plain-sentence errors that name the field", () => {
    const m = errOf(() => run("lidar-density", { h: "abc" }));
    expect(m).toMatch(/Flying height above ground/);
    expect(m).toMatch(/not a number/);
    const m2 = errOf(() => run("lidar-density", { div: "xyz" }));
    expect(m2).toMatch(/divergence/);
    expect(errOf(() => run("lidar-density", { fov: "sixty" }))).toMatch(/Scan field of view/);
    [m, m2].forEach(plain);
  });
});
