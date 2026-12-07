// Tests for Module L (Photogrammetry, UAV & remote sensing).
import { describe, expect, it } from "vitest";
import { UserError, formatAngle } from "../src/lib/angles";
import type { Ctx, Values, Block } from "../src/calculators/types";
import { PHOTO_CALCULATORS } from "../src/calculators/photo";
import { CALCULATORS } from "../src/calculators";
import {
  coverCount,
  elevationFromParallax,
  flightPlan,
  heightFromDisplacement,
  heightFromParallaxDifference,
  reliefDisplacement,
  scaleDenominator,
} from "../src/lib/photo";
import { confusionStats, earthSunDistance, evi, ndvi, ndwi, savi, toaReflectance } from "../src/lib/remote";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const calc = (id: string) => {
  const c = PHOTO_CALCULATORS.find((x) => x.id === id);
  if (!c) throw new Error(`calculator ${id} is not registered`);
  return c;
};
const run = (id: string, over: Values = {}) => {
  const c = calc(id);
  return c.compute({ ...c.example, ...over }, ctx);
};
const kvMap = (blocks: Block[]) => {
  const m = new Map<string, string>();
  for (const b of blocks) if (b.kind === "kv") for (const [k, v] of b.rows) m.set(k, v);
  return m;
};
const table = (blocks: Block[], title: string) => {
  const t = blocks.find((b) => b.kind === "table" && b.title === title);
  if (!t || t.kind !== "table") throw new Error(`no table titled ${title}`);
  return t;
};
const notes = (blocks: Block[]) => blocks.filter((b) => b.kind === "note").map((b) => (b.kind === "note" ? b.text : "")).join(" | ");
const msgOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError but nothing was thrown");
};

// ---------------------------------------------------------------------------
// Generic smoke checks for every calculator of the module
// ---------------------------------------------------------------------------
describe("Module L smoke checks", () => {
  it("is registered in the workspace registry", () => {
    for (const c of PHOTO_CALCULATORS) expect(CALCULATORS).toContain(c);
  });
  for (const c of PHOTO_CALCULATORS) {
    describe(c.id, () => {
      it("has a valid definition", () => {
        expect(c.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(c.group).toBe("Photogrammetry, UAV & remote sensing");
        expect(c.hint.length).toBeGreaterThan(10);
        expect(c.keywords && c.keywords.length).toBeTruthy();
        for (const f of c.fields) {
          expect(c.example).toHaveProperty(f.key);
          if (f.type === "select") expect(f.options!.map((o) => o.value)).toContain(String(c.example[f.key]));
        }
      });
      it("example runs and gives clean output", () => {
        const r = c.compute(c.example, ctx);
        expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
        expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
        expect(r.working && r.working.length).toBeGreaterThan(0);
      });
      it("empty input gives a plain message or a clean result", () => {
        const v: Values = { ...c.example };
        for (const f of c.fields) {
          if (f.type === "text" || f.type === "textarea") v[f.key] = "";
          if (f.type === "checkbox") v[f.key] = false;
        }
        try {
          const r = c.compute(v, ctx);
          expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
        } catch (e) {
          expect(e).toBeInstanceOf(UserError);
          expect((e as Error).message).not.toMatch(/NaN|undefined|Infinity/);
          expect((e as Error).message.length).toBeGreaterThan(5);
        }
      });
    });
  }
  it("ids are unique", () => {
    const ids = PHOTO_CALCULATORS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ---------------------------------------------------------------------------
// uav-flight-plan
// ---------------------------------------------------------------------------
describe("uav-flight-plan", () => {
  // Hand calculation (1-inch sensor 13.2 x 8.8 mm, 5472 x 3648 px, f = 8.8 mm, H = 100 m):
  //   pixel pitch = 13.2/5472 = 2.41228 µm (both directions, 8.8/3648 is the same)
  //   GSD = 100 m x 0.00241228 mm / 8.8 mm = 0.0274123 m = 2.74123 cm
  //   footprint across = 100 x 13.2/8.8 = 150 m; along = 100 x 8.8/8.8 = 100 m
  //   base = 100 x (1-0.80) = 20 m; line spacing = 150 x (1-0.70) = 45 m
  //   photos/strip = ceil((500-100)/20)+1 = 21; strips = ceil((300-150)/45)+1 = ceil(3.33)+1 = 5; total 105
  //   interval = 20/8 = 2.5 s; strip length 20 x 20 = 400 m -> 50 s; time = 5 x 50 + 4 x 15 = 310 s
  //   GCP grid at 100 m: (ceil(500/100)+1) x (ceil(300/100)+1) = 6 x 4 = 24
  const base = {
    sensorWmm: 13.2,
    sensorHmm: 8.8,
    imgW: 5472,
    imgH: 3648,
    focalMm: 8.8,
    mode: "height" as const,
    heightM: 100,
    forwardPct: 80,
    sidePct: 70,
    lengthM: 500,
    widthM: 300,
    speed: 8,
    turnS: 15,
    gcpSpacingM: 100,
  };
  it("matches the hand calculation", () => {
    const p = flightPlan(base);
    expect(p.gsdAcrossCm).toBeCloseTo(2.741228, 5);
    expect(p.gsdAlongCm).toBeCloseTo(2.741228, 5);
    expect(p.gsdWorstCm).toBeCloseTo(2.741228, 5);
    expect(p.footAcross).toBeCloseTo(150, 9);
    expect(p.footAlong).toBeCloseTo(100, 9);
    expect(p.base).toBeCloseTo(20, 9);
    expect(p.lineSpacing).toBeCloseTo(45, 9);
    expect(p.intervalS).toBeCloseTo(2.5, 9);
    expect(p.photosPerStrip).toBe(21);
    expect(p.strips).toBe(5);
    expect(p.totalPhotos).toBe(105);
    expect(p.flightTimeS).toBeCloseTo(310, 9);
    expect(p.gcpTotal).toBe(24);
    expect(p.centres.length).toBe(105);
  });
  it("target GSD gives back the same height (round trip)", () => {
    const a = flightPlan(base);
    const b = flightPlan({ ...base, mode: "gsd", heightM: undefined, gsdCm: a.gsdWorstCm });
    expect(b.heightM).toBeCloseTo(100, 8);
    expect(b.totalPhotos).toBe(a.totalPhotos);
  });
  it("covers the whole area: last footprint reaches the far edge, spacing never exceeds the base", () => {
    for (const len of [150, 399, 400, 401, 1234.5]) {
      const n = coverCount(len, 100, 20);
      expect(100 + (n - 1) * 20).toBeGreaterThanOrEqual(len - 1e-9);
      if (n > 1) expect(100 + (n - 2) * 20).toBeLessThan(len);
    }
  });
  it("a block smaller than one footprint needs one photo and one strip", () => {
    const p = flightPlan({ ...base, lengthM: 50, widthM: 60 });
    expect(p.photosPerStrip).toBe(1);
    expect(p.strips).toBe(1);
    expect(p.flightTimeS).toBe(0);
  });
  it("non-square pixels: the worse GSD is reported", () => {
    const p = flightPlan({ ...base, imgH: 1824 }); // along pitch doubles
    expect(p.gsdAlongCm).toBeCloseTo(2 * p.gsdAcrossCm, 6);
    expect(p.gsdWorstCm).toBeCloseTo(p.gsdAlongCm, 9);
  });
  it("no GCP spacing means no GCP grid", () => {
    expect(flightPlan({ ...base, gcpSpacingM: 0 }).gcpTotal).toBe(0);
  });
  it("warns when the interval is shorter than 2 s", () => {
    const r = run("uav-flight-plan", { speed: "12" }); // 20 m / 12 = 1.67 s
    expect(notes(r.blocks)).toMatch(/shorter than 2 s/);
    expect(notes(run("uav-flight-plan").blocks)).not.toMatch(/shorter than 2 s/);
  });
  it("gives plain-sentence errors that name the field", () => {
    expect(msgOf(() => flightPlan({ ...base, forwardPct: 100 }))).toMatch(/Forward overlap/);
    expect(msgOf(() => flightPlan({ ...base, speed: 0 }))).toMatch(/Flight speed/);
    expect(msgOf(() => flightPlan({ ...base, heightM: -5 }))).toMatch(/Flying height/);
    expect(msgOf(() => run("uav-flight-plan", { height: "abc" }))).toMatch(/Flying height.*not a number/);
    expect(msgOf(() => run("uav-flight-plan", { mode: "gsd", gsd: "0" }))).toMatch(/Target GSD must be greater than 0/);
  });
});

// ---------------------------------------------------------------------------
// photo-scale-relief
// ---------------------------------------------------------------------------
describe("photo-scale-relief", () => {
  // Hand calculation: f = 152 mm, H = 1500 m, h = 300 m
  //   flat: N = 1500 x 1000 / 152 = 9868.42; terrain: N = 1200 x 1000 / 152 = 7894.74
  it("scale: flat and at terrain height", () => {
    expect(scaleDenominator(152, 1500)).toBeCloseTo(9868.4211, 3);
    expect(scaleDenominator(152, 1200)).toBeCloseTo(7894.7368, 3);
    const kv = kvMap(run("photo-scale-relief").blocks);
    expect(kv.get("Scale at terrain height h, f / (H − h)")).toContain("1 : 7894.7");
    // 84.5 mm on the photo x 7894.74 = 667.1 m
    expect(kv.get("Ground distance at terrain height")).toBe("667.105 m");
  });
  // Hand calculation: d = r h / H = 95 x 45 / 1200 = 3.5625 mm
  it("relief displacement and its inverse (round trip)", () => {
    expect(reliefDisplacement(95, 45, 1200)).toBeCloseTo(3.5625, 12);
    expect(heightFromDisplacement(3.5625, 1200, 95)).toBeCloseTo(45, 10);
    const r = run("photo-scale-relief", { task: "relief_d" });
    expect(kvMap(r.blocks).get("Relief displacement d = r h / H")).toBe("3.563 mm");
    const r2 = run("photo-scale-relief", { task: "relief_h" });
    expect(kvMap(r2.blocks).get("Object height h = d H / r")).toBe("45.000 m");
  });
  // Hand calculation: h = H dp / (p_base + dp) = 1500 x 1.7 / (88 + 1.7) = 2550 / 89.7 = 28.428 m
  it("object height from parallax difference", () => {
    expect(heightFromParallaxDifference(1500, 88, 1.7)).toBeCloseTo(28.42809, 4);
    expect(kvMap(run("photo-scale-relief", { task: "parallax_obj" }).blocks).get("Object height h = H dp / (p_base + dp)")).toBe("28.428 m");
  });
  it("parallax round trip: build parallaxes from p = B f / (H - h), recover h", () => {
    const f = 152, B = 800, H = 1500, h = 30;
    const pBase = (B * f) / H;
    const pTop = (B * f) / (H - h);
    expect(heightFromParallaxDifference(H, pBase, pTop - pBase)).toBeCloseTo(h, 9);
    expect(elevationFromParallax(H, B, f, pTop)).toBeCloseTo(h, 9);
  });
  // Hand calculation: h_A = 1800 - 800 x 152 / 90 = 1800 - 1351.111 = 448.889 m; h_B = 1800 - 121600/91.5 = 471.038 m
  it("elevations and height difference from parallax", () => {
    const kv = kvMap(run("photo-scale-relief", { task: "parallax_pts" }).blocks);
    expect(kv.get("Elevation of A, H − B f / p_a")).toBe("448.889 m");
    expect(kv.get("Elevation of B, H − B f / p_b")).toBe("471.038 m");
    expect(kv.get("Height difference B − A")).toBe("22.149 m");
  });
  it("sanity checks and plain errors", () => {
    expect(msgOf(() => run("photo-scale-relief", { H_m: "200", h_m: "300" }))).toMatch(/must be larger than the terrain elevation/);
    expect(msgOf(() => run("photo-scale-relief", { f_mm: "0" }))).toMatch(/Focal length must be greater than 0/);
    expect(msgOf(() => run("photo-scale-relief", { f_mm: "abc" }))).toMatch(/Focal length.*not a number/);
    expect(msgOf(() => run("photo-scale-relief", { task: "relief_d", hobj_m: "1300" }))).toMatch(/smaller than the flying height/);
    expect(msgOf(() => run("photo-scale-relief", { task: "relief_h", d_mm: "120" }))).toMatch(/cannot be larger than the radial distance/);
    expect(msgOf(() => run("photo-scale-relief", { task: "parallax_obj", pbase_mm: "0" }))).toMatch(/base of the object must be greater than 0|Parallax at the base/);
    expect(msgOf(() => run("photo-scale-relief", { task: "nonsense" }))).toMatch(/Choose one of the tasks/);
  });
  it("zero object height gives zero displacement; terrain elevation 0 gives equal scales", () => {
    expect(reliefDisplacement(95, 0, 1200)).toBe(0);
    expect(notes(run("photo-scale-relief", { h_m: "0" }).blocks)).toMatch(/both scales are the same/);
  });
});

// ---------------------------------------------------------------------------
// band-indices
// ---------------------------------------------------------------------------
describe("band-indices", () => {
  // Hand calculation, row "Lekki mangrove": B 0.028, G 0.052, R 0.031, NIR 0.298
  //   NDVI = (0.298-0.031)/(0.298+0.031) = 0.267/0.329 = 0.811550
  //   EVI = 2.5 x 0.267 / (0.298 + 6 x 0.031 - 7.5 x 0.028 + 1) = 0.6675 / 1.274 = 0.523940
  //   SAVI(L=0.5) = 1.5 x 0.267 / (0.298 + 0.031 + 0.5) = 0.4005 / 0.829 = 0.483112
  //   NDWI (Lekki) = (0.052-0.298)/(0.052+0.298) = -0.246/0.350 = -0.702857
  // Row "Jebba lake": G 0.060, NIR 0.021: NDWI = (0.060-0.021)/(0.060+0.021) = 0.039/0.081 = 0.481481
  it("matches the hand calculations", () => {
    expect(ndvi(0.298, 0.031)).toBeCloseTo(0.81155, 5);
    expect(evi(0.298, 0.031, 0.028)).toBeCloseTo(0.52394, 5);
    expect(savi(0.298, 0.031, 0.5)).toBeCloseTo(0.483112, 6);
    expect(ndwi(0.06, 0.021)).toBeCloseTo(0.481481, 6);
    const t = table(run("band-indices").blocks, "Spectral indices");
    expect(t.rows[0]).toEqual(["Lekki mangrove", "0.812", "-0.703", "0.524", "0.483"]);
    expect(t.rows[2][2]).toBe("0.481");
  });
  it("SAVI with L = 0 equals NDVI (consistency)", () => {
    expect(savi(0.298, 0.031, 0)).toBeCloseTo(ndvi(0.298, 0.031)!, 12);
  });
  it("DN input scaled to reflectance gives the same table as reflectance", () => {
    const rowsDn = "A, 280, 520, 310, 2980\nB, 350, 680, 590, 2430";
    const rowsRf = "A, 0.028, 0.052, 0.031, 0.298\nB, 0.035, 0.068, 0.059, 0.243";
    const a = table(run("band-indices", { units: "dn", dn_scale: "10000", rows: rowsDn }).blocks, "Spectral indices");
    const b = table(run("band-indices", { rows: rowsRf }).blocks, "Spectral indices");
    expect(a.rows).toEqual(b.rows);
  });
  it("a zero denominator gives a plain per-row message, never Infinity", () => {
    expect(ndvi(0, 0)).toBeNull();
    const r = run("band-indices", { rows: "Dark pixel, 0, 0, 0, 0\nOK, 0.03, 0.05, 0.04, 0.3" });
    const t = table(r.blocks, "Spectral indices");
    // NDVI and NDWI have zero denominators; EVI (denominator 1) and SAVI (denominator L = 0.5) are valid zeros.
    expect(t.rows[0]).toEqual(["Dark pixel", "n/a", "n/a", "0.000", "0.000"]);
    expect(notes(r.blocks)).toMatch(/Dark pixel: NDVI not calculated because NIR \+ Red is zero/);
    expect(notes(r.blocks)).toMatch(/Dark pixel: NDWI not calculated because Green \+ NIR is zero/);
    // EVI denominator NIR + 6 Red - 7.5 Blue + 1 = 2 + 12 - 15 + 1 = 0 exactly; SAVI denominator with L = 0.
    expect(evi(2, 2, 2)).toBeNull();
    expect(savi(0, 0, 0)).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });
  it("does not label land cover classes", () => {
    const text = JSON.stringify(run("band-indices").blocks.filter((b) => b.kind !== "table"));
    expect(text).not.toMatch(/dense vegetation|bare soil|healthy|stressed/i);
  });
  it("gives plain-sentence errors with the line number", () => {
    expect(msgOf(() => run("band-indices", { rows: "A, 0.1, 0.2, 0.3, 0.4\nB, 0.1, 0.2, abc, 0.4" }))).toMatch(/Line 2: Red value "abc" is not a number/);
    expect(msgOf(() => run("band-indices", { rows: "A, 0.1, 0.2" }))).toMatch(/Line 1: each row needs a name/);
    expect(msgOf(() => run("band-indices", { rows: "A, 0.1, 0.2, -0.3, 0.4" }))).toMatch(/Line 1: Red value.*negative/);
    expect(msgOf(() => run("band-indices", { rows: "" }))).toMatch(/at least one row/);
    expect(msgOf(() => run("band-indices", { savi_l: "2" }))).toMatch(/between 0 and 1/);
    expect(msgOf(() => run("band-indices", { units: "dn", dn_scale: "0" }))).toMatch(/must be greater than 0/);
  });
  it("warns when reflectance values exceed 1", () => {
    expect(notes(run("band-indices", { rows: "A, 0.1, 0.2, 0.3, 450" }).blocks)).toMatch(/above 1/);
  });
});

// ---------------------------------------------------------------------------
// dn-reflectance
// ---------------------------------------------------------------------------
describe("dn-reflectance", () => {
  // Hand calculation: gain 1, offset 0, DN = 100 -> L = 100; ESUN 1500; sun elevation 60 deg -> zenith 30 deg,
  //   cos 30 = 0.8660254; day 4 -> d = 1 - 0.01672 x cos(0) = 0.98328, d^2 = 0.9668396
  //   rho = pi x 100 x 0.9668396 / (1500 x 0.8660254) = 303.7416 / 1299.0381 = 0.233820
  it("matches the hand calculation", () => {
    expect(earthSunDistance(4)).toBeCloseTo(0.98328, 10);
    const rho = toaReflectance(100, 0.98328, 1500, 60);
    expect(rho).toBeCloseTo(0.23382, 5);
    const r = run("dn-reflectance", { dn: "100", gain: "1", offset: "0", esun: "1500", sun_elev: "60", doy: "4" });
    expect(table(r.blocks, "Results").rows[0]).toEqual(["1", "100.000", "100.000", "0.2338"]);
  });
  it("Earth-Sun distance is near the astronomical aphelion about day 185 (independent check)", () => {
    // Aphelion is 1.01671 AU (NASA Earth Fact Sheet); early July is day ~185.
    expect(earthSunDistance(185)).toBeCloseTo(1.01671, 3);
    expect(earthSunDistance(4)).toBeLessThan(earthSunDistance(100));
  });
  it("round trip: reflectance back to radiance and DN", () => {
    const gain = 1.0591, offset = -6.0591, dn = 95;
    const L = gain * dn + offset;
    const d = earthSunDistance(35);
    const rho = toaReflectance(L, d, 1533, 62.4);
    const Lback = (rho * 1533 * Math.cos((90 - 62.4) * (Math.PI / 180))) / (Math.PI * d * d);
    expect((Lback - offset) / gain).toBeCloseTo(dn, 9);
  });
  it("a typed-in distance equals the day-of-year result when it is the same number", () => {
    const d = earthSunDistance(35).toFixed(10);
    const a = table(run("dn-reflectance").blocks, "Results").rows;
    const b = table(run("dn-reflectance", { date_mode: "dist", dist_au: d }).blocks, "Results").rows;
    expect(b).toEqual(a);
  });
  it("states that this is TOA, not surface reflectance", () => {
    expect(notes(run("dn-reflectance").blocks)).toMatch(/top-of-atmosphere \(TOA\) reflectance, not surface reflectance/);
  });
  it("tells the user about negative results instead of hiding them", () => {
    const r = run("dn-reflectance", { dn: "0\n50" }); // gain x 0 + offset = -6.06 < 0
    expect(notes(r.blocks)).toMatch(/Negative radiance or reflectance at line 1/);
    expect(table(r.blocks, "Results").rows[0][2]).toBe("-6.059");
  });
  it("gives plain-sentence errors", () => {
    expect(msgOf(() => run("dn-reflectance", { sun_elev: "0" }))).toMatch(/Sun elevation.*above 0°/);
    expect(msgOf(() => run("dn-reflectance", { sun_elev: "-5" }))).toMatch(/Sun elevation/);
    expect(msgOf(() => run("dn-reflectance", { doy: "400" }))).toMatch(/Day of year/);
    expect(msgOf(() => run("dn-reflectance", { dn: "10\n12 abc" }))).toMatch(/Line 2: enter one DN value per line/);
    expect(msgOf(() => run("dn-reflectance", { dn: "10\nabc" }))).toMatch(/Line 2: DN "abc" is not a number/);
    expect(msgOf(() => run("dn-reflectance", { dn: "-4" }))).toMatch(/Line 1: DN -4 is negative/);
    expect(msgOf(() => run("dn-reflectance", { dn: "" }))).toMatch(/at least one DN/);
    expect(msgOf(() => run("dn-reflectance", { esun: "0" }))).toMatch(/ESUN must be greater than 0/);
    expect(msgOf(() => run("dn-reflectance", { date_mode: "dist", dist_au: "0" }))).toMatch(/Earth-Sun distance must be greater than 0/);
  });
});

// ---------------------------------------------------------------------------
// class-accuracy
// ---------------------------------------------------------------------------
describe("class-accuracy", () => {
  const M = [
    [65, 4, 22, 24],
    [6, 81, 5, 8],
    [0, 11, 85, 19],
    [4, 7, 3, 90],
  ];
  // Hand calculation (rows = map, columns = reference). Row totals 115, 100, 115, 104; column totals 75, 103, 115, 141; n = 434.
  //   overall = (65+81+85+90)/434 = 321/434 = 0.739631
  //   sum(row x col) = 115x75 + 100x103 + 115x115 + 104x141 = 8625 + 10300 + 13225 + 14664 = 46814
  //   kappa = (n x diag - sum) / (n^2 - sum) = (434x321 - 46814) / (434^2 - 46814) = 92500 / 141542 = 0.65352
  //   Forest producer's = 65/75 = 0.866667, user's = 65/115 = 0.565217
  it("matches the hand calculation", () => {
    const s = confusionStats(M, "map");
    expect(s.n).toBe(434);
    expect(s.mapTotals).toEqual([115, 100, 115, 104]);
    expect(s.refTotals).toEqual([75, 103, 115, 141]);
    expect(s.overall).toBeCloseTo(321 / 434, 12);
    expect(s.kappa!).toBeCloseTo(92500 / 141542, 12);
    expect(s.producers[0]!).toBeCloseTo(65 / 75, 12);
    expect(s.users[0]!).toBeCloseTo(65 / 115, 12);
  });
  it("kappa variance agrees with an independent multinomial delta-method calculation", () => {
    // Independent route: kappa as a function of the cell proportions p_ij, gradient by central differences,
    // Var = (1/n)(sum p g^2 - (sum p g)^2). Different formula and different code from the library.
    const s = confusionStats(M, "map");
    const n = s.n;
    const p = M.map((r) => r.map((x) => x / n));
    const kappaOf = (q: number[][]) => {
      let po = 0, pe = 0;
      for (let i = 0; i < 4; i++) {
        po += q[i][i];
        pe += q[i].reduce((a, b) => a + b, 0) * q.reduce((a, r) => a + r[i], 0);
      }
      return (po - pe) / (1 - pe);
    };
    let sg2 = 0, sg = 0;
    const h = 1e-6;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const up = p.map((r) => [...r]);
        const dn = p.map((r) => [...r]);
        up[i][j] += h;
        dn[i][j] -= h;
        const g = (kappaOf(up) - kappaOf(dn)) / (2 * h);
        sg2 += p[i][j] * g * g;
        sg += p[i][j] * g;
      }
    const varDelta = (sg2 - sg * sg) / n;
    expect(s.kappaVar!).toBeCloseTo(varDelta, 9);
    expect(Math.abs(s.kappaVar! / varDelta - 1)).toBeLessThan(1e-5);
  });
  it("transposed matrix with the other orientation gives the same statistics", () => {
    const T = M[0].map((_, j) => M.map((r) => r[j]));
    const a = confusionStats(M, "map");
    const b = confusionStats(T, "reference");
    expect(b.kappa).toBeCloseTo(a.kappa!, 12);
    expect(b.kappaVar).toBeCloseTo(a.kappaVar!, 12);
    expect(b.producers).toEqual(a.producers);
    const text = T.map((r) => r.join(", ")).join("\n");
    const ra = table(run("class-accuracy").blocks, "Per-class accuracy").rows;
    const rb = table(run("class-accuracy", { orient: "rows_ref", matrix: text }).blocks, "Per-class accuracy").rows;
    expect(rb).toEqual(ra);
  });
  it("parts add up: totals equal n, accuracy is correct over total", () => {
    const s = confusionStats(M, "map");
    expect(s.mapTotals.reduce((a, b) => a + b, 0)).toBe(s.n);
    expect(s.refTotals.reduce((a, b) => a + b, 0)).toBe(s.n);
    const kv = kvMap(run("class-accuracy").blocks);
    expect(kv.get("Overall accuracy")).toBe("73.963 %");
    expect(kv.get("Kappa")).toBe("0.6535");
  });
  it("perfect classification gives kappa 1 and variance 0", () => {
    const s = confusionStats([[10, 0], [0, 20]], "map");
    expect(s.kappa).toBeCloseTo(1, 12);
    expect(s.kappaVar!).toBeCloseTo(0, 12);
  });
  it("all samples in one class: kappa is undefined and the user is told", () => {
    const s = confusionStats([[5, 0], [0, 0]], "map");
    expect(s.kappa).toBeNull();
    const r = run("class-accuracy", { names: "A, B", matrix: "5, 0\n0, 0" });
    expect(notes(r.blocks)).toMatch(/Kappa cannot be calculated/);
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });
  it("a class with no samples shows n/a, not NaN", () => {
    const r = run("class-accuracy", { names: "A, B, C", matrix: "5, 1, 0\n2, 6, 0\n0, 0, 0" });
    expect(table(r.blocks, "Per-class accuracy").rows[2].slice(4)).toEqual(["n/a", "n/a", "n/a", "n/a"]);
  });
  it("states the orientation in the working", () => {
    expect(run("class-accuracy").working!.join("\n")).toMatch(/rows = map classes, columns = reference data/);
    expect(run("class-accuracy", { orient: "rows_ref" }).working!.join("\n")).toMatch(/rows = reference data/);
  });
  it("gives plain-sentence errors with the line number", () => {
    expect(msgOf(() => run("class-accuracy", { matrix: "1, 2, 3\n4, 5, 6" }))).toMatch(/Line 1: this row has 3 counts but the matrix has 2 rows.*square/);
    expect(msgOf(() => run("class-accuracy", { names: "A, B", matrix: "1, 2\n3, -4" }))).toMatch(/Line 2: count "-4" must be a whole number/);
    expect(msgOf(() => run("class-accuracy", { names: "A, B", matrix: "1, 2.5\n3, 4" }))).toMatch(/Line 1: count "2.5" must be a whole number/);
    expect(msgOf(() => run("class-accuracy", { names: "A, B", matrix: "1, x\n3, 4" }))).toMatch(/Line 1: Count "x" is not a number/);
    expect(msgOf(() => run("class-accuracy", { names: "A, B" }))).toMatch(/Give exactly 4 class names/);
    expect(msgOf(() => run("class-accuracy", { names: "A, B", matrix: "0, 0\n0, 0" }))).toMatch(/no samples/);
    expect(msgOf(() => run("class-accuracy", { names: "", matrix: "5" }))).toMatch(/at least 2 classes/);
    expect(msgOf(() => run("class-accuracy", { matrix: "" }))).toMatch(/Enter the confusion matrix/);
  });
});
