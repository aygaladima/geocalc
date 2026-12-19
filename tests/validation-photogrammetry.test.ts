// Independent validation of the photogrammetry and remote-sensing calculators.
// Every expected value is recomputed here from the published formula, except the
// georeferencing fit, which is solved again by normal equations in this file.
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

function inverse(a: number[][]): number[][] {
  const n = a.length;
  const m = a.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    [m[col], m[piv]] = [m[piv], m[col]];
    const p = m[col][col];
    m[col] = m[col].map((x) => x / p);
    for (let r = 0; r < n; r++) {
      if (r === col || m[r][col] === 0) continue;
      const f = m[r][col];
      m[r] = m[r].map((x, j) => x - f * m[col][j]);
    }
  }
  return m.map((r) => r.slice(n));
}

describe("uav-flight-plan", () => {
  const sensorW = 13.2;
  const sensorH = 8.8;
  const imgW = 5472;
  const imgH = 3648;
  const f = 8.8;
  const H = 100;
  const pitchA = (sensorW / imgW) * 1000; // µm
  const pitchB = (sensorH / imgH) * 1000;
  const footprintA = (H * sensorW) / f;
  const footprintB = (H * sensorH) / f;
  const base = footprintB * (1 - 0.8);
  const spacing = footprintA * (1 - 0.7);
  const r = compute("uav-flight-plan");

  it("computes the pixel pitch, GSD and footprints", () => {
    const [across, along] = kv(r, "Pixel pitch").split("/").map((s) => num(s));
    expect(Math.abs(across - pitchA)).toBeLessThan(5e-10); // 9 dp
    expect(Math.abs(along - pitchB)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "GSD across")) - ((H * pitchA) / f / 1000) * 100)).toBeLessThan(5e-10); // cm/pixel
    expect(Math.abs(num(kv(r, "Ground footprint along")) - footprintB)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Ground footprint across")) - footprintA)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Photo base")) - base)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Line spacing")) - spacing)).toBeLessThan(5e-10);
  });

  it("plans the mission", () => {
    // The quotients are whole numbers; the tiny epsilon only absorbs binary rounding.
    const photosPerStrip = Math.ceil((500 - footprintB) / base - 1e-9) + 1;
    const strips = Math.ceil((300 - footprintA) / spacing - 1e-9) + 1;
    expect(num(kv(r, "Photos per strip"))).toBe(photosPerStrip);
    expect(num(kv(r, "Number of strips"))).toBe(strips);
    expect(num(kv(r, "Total photos"))).toBe(photosPerStrip * strips);
    expect(Math.abs(num(kv(r, "Length flown")) - (photosPerStrip - 1) * base)).toBeLessThan(5e-10);
    const time = strips * ((photosPerStrip - 1) * base / 8) + (strips - 1) * 15;
    expect(Math.abs(num(kv(r, "Flight time")) - time)).toBeLessThan(0.05); // 1 dp
    expect(kv(r, "GCPs for a regular grid")).toBe("6 × 4 = 24 at 100.000000000 m spacing");
  });

  it("plans from a target GSD instead of a height", () => {
    const gsd = 2.5; // cm/pixel
    const height = ((gsd / 100) * f) / (sensorW / imgW); // m
    const res = compute("uav-flight-plan", { ...byId("uav-flight-plan")!.example, mode: "gsd", gsd: "2.5" });
    expect(Math.abs(num(kv(res, "Flying height")) - height)).toBeLessThan(5e-9); // 9 dp
    expect(Math.abs(num(kv(res, "GSD across")) - gsd)).toBeLessThan(5e-9);
  });
});

describe("photo-scale-relief", () => {
  it("computes the photo scale and the ground distance", () => {
    const r = compute("photo-scale-relief");
    const f = 152;
    const H = 1500;
    const h = 300;
    expect(Math.abs(num(kv(r, "Scale if the ground were flat").split(":")[1]) - (H * 1000) / f)).toBeLessThan(0.05); // 1 : 9868.4
    expect(Math.abs(num(kv(r, "Scale at terrain height").split(":")[1]) - ((H - h) * 1000) / f)).toBeLessThan(0.05);
    expect(Math.abs(num(kv(r, "Flying height above the terrain")) - (H - h))).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Ground distance at terrain height")) - (84.5 * (H - h)) / f)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Ground distance at datum scale")) - (84.5 * H) / f)).toBeLessThan(5e-10);
  });

  it("computes relief displacement and object height", () => {
    const d = compute("photo-scale-relief", { ...byId("photo-scale-relief")!.example, task: "relief_d" });
    expect(Math.abs(num(kv(d, "Relief displacement")) - (95 * 45) / 1200)).toBeLessThan(5e-10);
    const h = compute("photo-scale-relief", { ...byId("photo-scale-relief")!.example, task: "relief_h" });
    expect(Math.abs(num(kv(h, "Object height")) - (3.5625 * 1200) / 95)).toBeLessThan(5e-10);
  });

  it("computes heights from parallax", () => {
    const obj = compute("photo-scale-relief", { ...byId("photo-scale-relief")!.example, task: "parallax_obj" });
    expect(Math.abs(num(kv(obj, "Parallax at the top")) - (88 + 1.7))).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(obj, "Object height")) - (1500 * 1.7) / (88 + 1.7))).toBeLessThan(5e-10);
    const pts = compute("photo-scale-relief", { ...byId("photo-scale-relief")!.example, task: "parallax_pts" });
    const za = 1800 - (800 * 152) / 90;
    const zb = 1800 - (800 * 152) / 91.5;
    expect(Math.abs(num(kv(pts, "Elevation of A")) - za)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(pts, "Elevation of B")) - zb)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(pts, "Height difference")) - (zb - za))).toBeLessThan(5e-10);
  });
});

describe("band-indices", () => {
  const samples: [string, number, number, number, number][] = [
    ["Lekki mangrove", 0.028, 0.052, 0.031, 0.298],
    ["Oyo savanna", 0.035, 0.068, 0.059, 0.243],
    ["Jebba lake", 0.042, 0.06, 0.035, 0.021],
    ["Kano bare soil", 0.095, 0.14, 0.19, 0.26],
    ["Lagos built-up", 0.09, 0.11, 0.125, 0.15],
  ];
  const indices = (b: number, g: number, r: number, n: number) => ({
    ndvi: (n - r) / (n + r),
    ndwi: (g - n) / (g + n),
    evi: (2.5 * (n - r)) / (n + 6 * r - 7.5 * b + 1),
    savi: (1.5 * (n - r)) / (n + r + 0.5),
  });

  it("computes NDVI, NDWI, EVI and SAVI from reflectance", () => {
    const t = table(compute("band-indices"), "Spectral indices");
    for (let i = 0; i < samples.length; i++) {
      const [, b, g, r, n] = samples[i];
      const x = indices(b, g, r, n);
      expect(Math.abs(num(t.rows[i][1]) - x.ndvi), `${samples[i][0]} NDVI`).toBeLessThan(5e-10); // 9 dp
      expect(Math.abs(num(t.rows[i][2]) - x.ndwi), `${samples[i][0]} NDWI`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][3]) - x.evi), `${samples[i][0]} EVI`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][4]) - x.savi), `${samples[i][0]} SAVI`).toBeLessThan(5e-10);
    }
  });

  it("converts DN to reflectance first when asked", () => {
    const res = compute("band-indices", { ...byId("band-indices")!.example, units: "dn", rows: "A, 100, 200, 150, 900\nB, 50, 60, 55, 45" });
    const t = table(res, "Spectral indices");
    const a = indices(100 / 10000, 200 / 10000, 150 / 10000, 900 / 10000);
    const b = indices(50 / 10000, 60 / 10000, 55 / 10000, 45 / 10000);
    expect(Math.abs(num(t.rows[0][1]) - a.ndvi)).toBeLessThan(5e-10);
    expect(Math.abs(num(t.rows[0][3]) - a.evi)).toBeLessThan(5e-10);
    expect(Math.abs(num(t.rows[1][1]) - b.ndvi)).toBeLessThan(5e-10);
    expect(Math.abs(num(t.rows[1][4]) - b.savi)).toBeLessThan(5e-10);
  });
});

describe("dn-reflectance", () => {
  const dns = [38, 52, 67, 81, 95, 120];
  const gain = 1.0591;
  const offset = -6.0591;
  const esun = 1533;
  const zenith = 90 - 62.4;
  const d = 1 - 0.01672 * Math.cos((0.9856 * (35 - 4)) * Math.PI / 180);

  it("computes radiance and TOA reflectance", () => {
    const r = compute("dn-reflectance");
    expect(Math.abs(num(kv(r, "Earth-Sun distance")) - d)).toBeLessThan(5e-6); // 5 dp
    expect(Math.abs(num(kv(r, "d²")) - d * d)).toBeLessThan(5e-6);
    expect(Math.abs(dms(kv(r, "Solar zenith")) - zenith)).toBeLessThan(5e-4);
    expect(Math.abs(num(kv(r, "cos(zenith)")) - Math.cos((zenith * Math.PI) / 180))).toBeLessThan(5e-6); // 5 dp
    const t = table(r, "Results");
    for (let i = 0; i < dns.length; i++) {
      const radiance = gain * dns[i] + offset;
      const rho = (Math.PI * radiance * d * d) / (esun * Math.cos((zenith * Math.PI) / 180));
      expect(Math.abs(num(t.rows[i][2]) - radiance), `line ${i + 1} radiance`).toBeLessThan(5e-10); // 9 dp
      expect(Math.abs(num(t.rows[i][3]) - rho), `line ${i + 1} reflectance`).toBeLessThan(5e-5); // 4 dp
    }
  });
});

describe("class-accuracy", () => {
  const matrix = [
    [65, 4, 22, 24],
    [6, 81, 5, 8],
    [0, 11, 85, 19],
    [4, 7, 3, 90],
  ];
  const n = matrix.flat().reduce((a, b) => a + b, 0);
  const rowTotals = matrix.map((r) => r.reduce((a, b) => a + b, 0));
  const colTotals = matrix[0].map((_, j) => matrix.reduce((s, r) => s + r[j], 0));
  const diagonal = matrix.reduce((s, r, i) => s + r[i], 0);
  const theta1 = diagonal / n;
  const theta2 = rowTotals.reduce((s, rt, i) => s + (rt * colTotals[i]) / n ** 2, 0);
  const theta3 = matrix.reduce((s, r, i) => s + (r[i] * (rowTotals[i] + colTotals[i])) / n ** 2, 0);
  const theta4 = matrix.reduce(
    (s, r, i) => s + r.reduce((ss, v, j) => ss + (v * (rowTotals[j] + colTotals[i]) ** 2) / n ** 3, 0),
    0,
  );
  const kappa = (theta1 - theta2) / (1 - theta2);
  const variance =
    (1 / n) *
      ((theta1 * (1 - theta1)) / (1 - theta2) ** 2 +
        (2 * (1 - theta1) * (2 * theta1 * theta2 - theta3)) / (1 - theta2) ** 3 +
        ((1 - theta1) ** 2 * (theta4 - 4 * theta2 ** 2)) / (1 - theta2) ** 4);

  it("computes the overall accuracy and kappa", () => {
    const r = compute("class-accuracy");
    expect(num(kv(r, "Samples n"))).toBe(n);
    expect(num(kv(r, "Correctly classified"))).toBe(diagonal);
    expect(Math.abs(num(kv(r, "Overall accuracy")) - theta1 * 100)).toBeLessThan(5e-9); // 9 dp
    expect(Math.abs(num(kv(r, "Kappa")) - kappa)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Approximate variance of kappa")) - variance)).toBeLessThan(5e-7); // 6 dp
    expect(Math.abs(num(kv(r, "Standard error of kappa")) - Math.sqrt(variance))).toBeLessThan(5e-5); // 4 dp
  });

  it("computes the per-class accuracies", () => {
    const t = table(compute("class-accuracy"), "Per-class accuracy");
    for (let i = 0; i < 4; i++) {
      const producer = (matrix[i][i] / colTotals[i]) * 100;
      const user = (matrix[i][i] / rowTotals[i]) * 100;
      expect(Math.abs(num(t.rows[i][4]) - producer), `class ${i} producer`).toBeLessThan(5e-9);
      expect(Math.abs(num(t.rows[i][5]) - user), `class ${i} user`).toBeLessThan(5e-9);
      expect(Math.abs(num(t.rows[i][6]) - (100 - producer)), `class ${i} omission`).toBeLessThan(5e-9);
      expect(Math.abs(num(t.rows[i][7]) - (100 - user)), `class ${i} commission`).toBeLessThan(5e-9);
    }
  });

  it("transposes the matrix when the rows are the reference", () => {
    const transposed = matrix[0].map((_, j) => matrix.map((r) => r[j]));
    const res = compute("class-accuracy", {
      ...byId("class-accuracy")!.example,
      orient: "rows_ref",
      matrix: transposed.map((r) => r.join(", ")).join("\n"),
    });
    // The same numbers transposed must give the same overall accuracy and kappa.
    expect(Math.abs(num(kv(res, "Overall accuracy")) - theta1 * 100)).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(res, "Kappa")) - kappa)).toBeLessThan(5e-5);
  });
});

describe("world-file", () => {
  const A = 0.05;
  const E = -0.05;
  const C = 555000;
  const F = 713500;

  it("writes the six lines and reports the image geometry", () => {
    const r = compute("world-file");
    const t = table(r, "World file (six lines, dot as the decimal separator)");
    expect(Math.abs(num(t.rows[0][3]) - A)).toBeLessThan(5e-11); // 10 dp
    expect(Math.abs(num(t.rows[3][3]) - E)).toBeLessThan(5e-11);
    expect(Math.abs(num(t.rows[4][3]) - C)).toBeLessThan(5e-11);
    expect(Math.abs(num(t.rows[5][3]) - F)).toBeLessThan(5e-11);
    expect(Math.abs(num(kv(r, "Pixel width")) - A)).toBeLessThan(5e-7);
    expect(Math.abs(num(kv(r, "Pixel height")) - -E)).toBeLessThan(5e-7);
    expect(Math.abs(num(kv(r, "Pixel area")) - A * -E)).toBeLessThan(5e-7);
    expect(kv(r, "Image size")).toBe("6000 × 4000 pixels");
  });

  it("computes the corners, the extent and the area", () => {
    const r = compute("world-file");
    const corners = table(r, "Image corners (outer corners of the outer pixels)");
    const halfW = (6000 * A) / 2;
    const halfH = (4000 * -E) / 2;
    const cx = C + halfW - A / 2;
    const cy = F - halfH + -E / 2;
    for (const cells of corners.rows) {
      const col = num(cells[1]);
      const row = num(cells[2]);
      expect(Math.abs(num(cells[3]) - (C + A * col - 0 * row))).toBeLessThan(5e-10);
      expect(Math.abs(num(cells[4]) - (F - 0 * col + E * row))).toBeLessThan(5e-10);
    }
    expect(Math.abs(num(kv(r, "Min Easting")) - (cx - halfW))).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Max Northing")) - (cy + halfH))).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Extent in Easting")) - 2 * halfW)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Ground area covered")) - 4 * halfW * halfH)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Image centre").split(",")[0]) - cx)).toBeLessThan(5e-10);
  });

  it("reads the six lines back and round-trips", () => {
    const r = compute("world-file", { ...byId("world-file")!.example, mode: "reverse", origin: "corner" });
    const checks = r.blocks.filter((b) => b.kind === "checks").flatMap((b) => (b.kind === "checks" ? b.items : []));
    expect(checks.length).toBe(2);
    for (const c of checks) expect(c.pass, c.label).toBe(true);
    expect(Math.abs(num(kv(r, "Pixel width")) - A)).toBeLessThan(5e-7);
  });
});

describe("georef-fit", () => {
  const pts: [number, number, number, number][] = [
    [250, 300, 555012.512, 713484.992],
    [5750, 280, 555287.491, 713486.015],
    [5800, 3700, 555290.006, 713314.987],
    [300, 3750, 555014.985, 713312.51],
    [3000, 2000, 555150.014, 713399.994],
    [1500, 1000, 555074.996, 713450.011],
    [4500, 1200, 555225.003, 713439.982],
    [2400, 3300, 555119.99, 713335.006],
  ];
  // Affine fit by normal equations: E = a0 + a1 col + a2 row, N = b0 + b1 col + b2 row.
  const ata = [
    [pts.length, pts.reduce((s, p) => s + p[0], 0), pts.reduce((s, p) => s + p[1], 0)],
    [pts.reduce((s, p) => s + p[0], 0), pts.reduce((s, p) => s + p[0] * p[0], 0), pts.reduce((s, p) => s + p[0] * p[1], 0)],
    [pts.reduce((s, p) => s + p[1], 0), pts.reduce((s, p) => s + p[0] * p[1], 0), pts.reduce((s, p) => s + p[1] * p[1], 0)],
  ];
  const q = inverse(ata);
  const solve = (target: number[]) => q.map((row) => row.reduce((s, c, i) => s + c * pts.reduce((ss, p) => ss + [1, p[0], p[1]][i] * target[pts.indexOf(p)], 0), 0));
  const e = solve(pts.map((p) => p[2]));
  const nn = solve(pts.map((p) => p[3]));

  it("fits the affine model and reports the residuals", () => {
    const r = compute("georef-fit");
    expect(Math.abs(num(kv(r, "RMSE E")) - Math.sqrt(pts.reduce((s, p) => s + (e[0] + e[1] * p[0] + e[2] * p[1] - p[2]) ** 2, 0) / pts.length))).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "RMSE N")) - Math.sqrt(pts.reduce((s, p) => s + (nn[0] + nn[1] * p[0] + nn[2] * p[1] - p[3]) ** 2, 0) / pts.length))).toBeLessThan(5e-5);
    const t = table(r, "Coefficients (pixel coordinates 0,0 = centre of the upper-left pixel)");
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(num(t.rows[i][1]) - e[i]), `E coefficient ${i}`).toBeLessThan(1e-9); // 10 dp print, two solvers
      expect(Math.abs(num(t.rows[i][2]) - nn[i]), `N coefficient ${i}`).toBeLessThan(1e-9);
    }
    const residuals = table(r, "Residuals (computed − given)");
    expect(residuals.rows.length).toBe(pts.length);
    for (let i = 0; i < pts.length; i++) {
      expect(Math.abs(num(residuals.rows[i][5]) - (e[0] + e[1] * pts[i][0] + e[2] * pts[i][1] - pts[i][2])), `point ${i + 1} vE`).toBeLessThan(5e-5);
      expect(Math.abs(num(residuals.rows[i][6]) - (nn[0] + nn[1] * pts[i][0] + nn[2] * pts[i][1] - pts[i][3])), `point ${i + 1} vN`).toBeLessThan(5e-5);
    }
  });

  it("reproduces the control points through the inverse", () => {
    const r = compute("georef-fit");
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items[0].pass).toBe(true);
    const inv = table(r, "Inverse (map → pixel), in your pixel coordinates: col = c1·E + c2·N + c0, row = r1·E + r2·N + r0");
    const det = e[1] * nn[2] - e[2] * nn[1];
    // col = (b2 (E − a0) − a2 (N − b0)) / det, row = (−b1 (E − a0) + a1 (N − b0)) / det
    expect(Math.abs(num(inv.rows[0][1]) - nn[2] / det)).toBeLessThan(5e-9);
    expect(Math.abs(num(inv.rows[0][2]) - -nn[1] / det)).toBeLessThan(5e-9);
    expect(Math.abs(num(inv.rows[1][1]) - -e[2] / det)).toBeLessThan(5e-9);
    expect(Math.abs(num(inv.rows[1][2]) - e[1] / det)).toBeLessThan(5e-9);
  });
});

describe("lidar-density", () => {
  const H = 120;
  const fov = 60;
  const prr = 240000;
  const speed = 20;
  const overlap = 0.3;
  const swath = 2 * H * Math.tan(((fov / 2) * Math.PI) / 180);
  const r = compute("lidar-density");

  it("computes the swath and the point density", () => {
    expect(Math.abs(num(kv(r, "Swath width")) - swath)).toBeLessThan(5e-10); // 9 dp
    expect(Math.abs(num(kv(r, "Effective swath")) - swath * (1 - overlap))).toBeLessThan(5e-10);
    const density = prr / (speed * swath);
    expect(Math.abs(num(kv(r, "Point density, one pass")) - density)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Point density with overlap")) - density / (1 - overlap))).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Average point spacing, one pass")) - 1 / Math.sqrt(density))).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Average point spacing with overlap")) - 1 / Math.sqrt(density / (1 - overlap)))).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Laser footprint diameter")) - (H * 0.5) / 1000)).toBeLessThan(5e-5); // 4 dp
  });
});

describe("map-accuracy", () => {
  // Measured and reference coordinates of the 12 checkpoints (metres).
  const pts: [string, number[], number[]][] = [
    ["CP01", [335812.043, 1001420.058, 468.322], [335812.0, 1001420.0, 468.29]],
    ["CP02", [336045.971, 1001633.964, 471.108], [336046.0, 1001634.0, 471.05]],
    ["CP03", [336290.512, 1001390.047, 475.64], [336290.5, 1001390.0, 475.71]],
    ["CP04", [336534.036, 1001712.981, 480.215], [336534.0, 1001713.0, 480.15]],
    ["CP05", [336770.944, 1001505.061, 483.907], [336771.0, 1001505.0, 483.98]],
    ["CP06", [337012.039, 1001840.972, 488.53], [337012.0, 1001841.0, 488.47]],
    ["CP07", [335905.987, 1001905.04, 472.846], [335906.0, 1001905.0, 472.79]],
    ["CP08", [336188.062, 1002010.955, 477.381], [336188.0, 1002011.0, 477.44]],
    ["CP09", [336422.958, 1002144.043, 481.026], [336423.0, 1002144.0, 480.96]],
    ["CP10", [336690.031, 1002080.047, 486.774], [336690.0, 1002080.0, 486.84]],
    ["CP11", [336935.049, 1002215.962, 491.302], [336935.0, 1002216.0, 491.23]],
    ["CP12", [337150.018, 1001612.057, 494.118], [337150.0, 1001612.0, 494.19]],
  ];
  const d = pts.map(([, m, ref]) => m.map((v, i) => v - ref[i]));
  const rmse = (axis: number) => Math.sqrt(d.reduce((s, v) => s + v[axis] ** 2, 0) / d.length);
  const rmseX = rmse(0);
  const rmseY = rmse(1);
  const rmseZ = rmse(2);
  const rmseR = Math.sqrt(rmseX ** 2 + rmseY ** 2);
  const r = compute("map-accuracy");

  it("computes the NSSDA accuracy values", () => {
    expect(num(kv(r, "Checkpoints used"))).toBe(12);
    expect(Math.abs(num(kv(r, "RMSEx")) - rmseX)).toBeLessThan(5e-10); // 9 dp
    expect(Math.abs(num(kv(r, "RMSEy")) - rmseY)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "RMSEr")) - rmseR)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "RMSEmin / RMSEmax")) - Math.min(rmseX, rmseY) / Math.max(rmseX, rmseY))).toBeLessThan(5e-4); // 3 dp
    expect(Math.abs(num(kv(r, "Horizontal accuracy at 95 %")) - 1.7308 * rmseR)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "RMSEz")) - rmseZ)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Vertical accuracy at 95 %")) - 1.96 * rmseZ)).toBeLessThan(5e-10);
  });

  it("computes the per-axis statistics and the residuals", () => {
    const t = table(r, "Error statistics per axis (error = measured − reference)");
    const meanX = d.reduce((s, v) => s + v[0], 0) / d.length;
    const sdX = Math.sqrt(d.reduce((s, v) => s + (v[0] - meanX) ** 2, 0) / (d.length - 1));
    expect(Math.abs(num(t.rows[0][1]) - meanX)).toBeLessThan(5e-10);
    expect(Math.abs(num(t.rows[0][2]) - sdX)).toBeLessThan(5e-10);
    const residuals = table(r, "Residuals per checkpoint (measured − reference)");
    for (let i = 0; i < pts.length; i++) {
      expect(Math.abs(num(residuals.rows[i][1]) - d[i][0]), `${pts[i][0]} dX`).toBeLessThan(5e-10);
      expect(Math.abs(num(residuals.rows[i][2]) - d[i][1]), `${pts[i][0]} dY`).toBeLessThan(5e-10);
      expect(Math.abs(num(residuals.rows[i][3]) - d[i][2]), `${pts[i][0]} dZ`).toBeLessThan(5e-10);
      expect(Math.abs(num(residuals.rows[i][4]) - Math.hypot(d[i][0], d[i][1])), `${pts[i][0]} radial`).toBeLessThan(5e-10);
    }
    const worst = d.reduce((best, v, i) => (Math.hypot(v[0], v[1]) > Math.hypot(d[best][0], d[best][1]) ? i : best), 0);
    expect(kv(r, "Largest horizontal error").startsWith(pts[worst][0])).toBe(true);
  });

  it("compares the RMSE with the class table and the GSD", () => {
    expect(Math.abs(num(kv(r, "RMSEr / GSD")) - rmseR / 0.03)).toBeLessThan(0.005); // 2 dp
    expect(Math.abs(num(kv(r, "RMSEz / GSD")) - rmseZ / 0.03)).toBeLessThan(0.005);
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items.length).toBe(6);
    // Class B's horizontal limit (0.05 m) is smaller than the achieved RMSEr.
    expect(check.items[2].pass).toBe(false);
    for (const i of [0, 1, 3, 4, 5]) expect(check.items[i].pass, check.items[i].label).toBe(true);
  });
});

describe("collinearity", () => {
  const deg = (d: number) => (d * Math.PI) / 180;
  const omega = deg(1 + 15 / 60);
  const phi = deg(-0.75);
  const kappa = deg(92.5);
  // M = Rkappa · Rphi · Romega, elements as published (Wolf, Dewitt & Wilkinson).
  const m = [
    [Math.cos(phi) * Math.cos(kappa), Math.sin(omega) * Math.sin(phi) * Math.cos(kappa) + Math.cos(omega) * Math.sin(kappa), -Math.cos(omega) * Math.sin(phi) * Math.cos(kappa) + Math.sin(omega) * Math.sin(kappa)],
    [-Math.cos(phi) * Math.sin(kappa), -Math.sin(omega) * Math.sin(phi) * Math.sin(kappa) + Math.cos(omega) * Math.cos(kappa), Math.cos(omega) * Math.sin(phi) * Math.sin(kappa) + Math.sin(omega) * Math.cos(kappa)],
    [Math.sin(phi), -Math.sin(omega) * Math.cos(phi), Math.cos(omega) * Math.cos(phi)],
  ];
  const f = 152;
  const xp = 0.01;
  const yp = -0.005;
  const cam = [336500, 1001800, 1250];
  const gcp: [string, number[]][] = [
    ["GCP1", [336200, 1001500, 495.2]],
    ["GCP2", [336780, 1001540, 502.45]],
    ["GCP3", [336450, 1002010, 488.9]],
    ["GCP4", [336120, 1002080, 491.3]],
    ["GCP5", [336690, 1002150, 497.8]],
  ];
  const r = compute("collinearity");

  it("forms the rotation matrix", () => {
    const t = table(r, "Rotation matrix M");
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        expect(Math.abs(num(t.rows[i][j + 1]) - m[i][j]), `m${i + 1}${j + 1}`).toBeLessThan(5e-9); // 8 dp
      }
    }
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items[0].pass).toBe(true);
    expect(check.items[1].pass).toBe(true);
  });

  it("projects the ground points into the image", () => {
    const t = table(r, "Image coordinates (x, y in mm, same unit as the focal length)");
    for (let i = 0; i < gcp.length; i++) {
      const [X, Y, Z] = gcp[i][1];
      const dx = [X - cam[0], Y - cam[1], Z - cam[2]];
      const row = m.map((mm) => mm.reduce((s, c, j) => s + c * dx[j], 0));
      const x = xp - (f * row[0]) / row[2];
      const y = yp - (f * row[1]) / row[2];
      expect(Math.abs(num(t.rows[i][4]) - x), `${gcp[i][0]} x`).toBeLessThan(5e-10); // 9 dp
      expect(Math.abs(num(t.rows[i][5]) - y), `${gcp[i][0]} y`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][7]))).toBeLessThan(5e-7); // round trip, 6 dp
    }
  });
});
