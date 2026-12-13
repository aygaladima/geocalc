// Independent validation of Domain A calculators.
// Every expected value here is computed from a formula written in this file or
// from a stated physical/legal definition. Nothing is copied from GeoCalc output.
// Sources and tolerances are recorded per test and summarised in
// docs/VALIDATION_MATRIX.md.
import { describe, expect, it } from "vitest";
import { byId } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";
import type { Block, Ctx, Result, Values } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 9,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 9) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 9),
};

function compute(id: string, values: Values = byId(id)!.example): Result {
  return byId(id)!.compute(values, ctx);
}

function block(r: Result, kind: Block["kind"], title?: string): Block | undefined {
  return r.blocks.find((b) => b.kind === kind && (title === undefined || b.title === title));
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

function tableRow(r: Result, title: string | undefined, firstCell: string): string[] {
  for (const b of r.blocks) {
    if (b.kind !== "table") continue;
    if (title !== undefined && b.title !== title) continue;
    const row = b.rows.find((cells) => cells[0] === firstCell);
    if (row) return row;
  }
  throw new Error(`table row not found: ${title ?? "*"} / ${firstCell}`);
}

/** First signed decimal in a display string (commas removed, units ignored). */
function num(s: string): number {
  const m = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!m) throw new Error(`no number in "${s}"`);
  return Number(m[0]);
}

/** Parse "63°26′05.816″" into decimal degrees. */
/** Denominator of a ratio shown as "1 : 19,200". */
function ratio(s: string): number {
  const m = s.replace(/,/g, "").match(/:\s*(\d+(?:\.\d+)?)/);
  if (!m) throw new Error("no ratio in " + JSON.stringify(s));
  return Number(m[1]);
}

function dms(s: string): number {
  const m = s.match(/(-?\d+)°(?:(\d+(?:\.\d+)?)′)?(?:(\d+(?:\.\d+)?)″)?/);
  if (!m) throw new Error(`no DMS in "${s}"`);
  const sign = Number(m[1]) < 0 ? -1 : 1;
  return sign * (Math.abs(Number(m[1])) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600);
}

const TOL_TRIG = 1e-6; // trigonometric results agree to 1e-6 after 9-decimal formatting
const TOL_EXACT = 1e-8; // arithmetic on exactly defined quantities

describe("angles (DMS, decimal, gon, radians, mils, bearings)", () => {
  // Source: definitions. 1 gon = 0.9°; 1 rad = 180/π degrees; 6400 mils = 360°.
  it("converts 45°30′15″ to every unit", () => {
    const row = tableRow(compute("angles"), undefined, "45 30 15");
    const deg = 45 + 30 / 60 + 15 / 3600;
    // Decimal degrees are displayed to 6 decimals.
    expect(Math.abs(num(row[2]) - deg)).toBeLessThan(1e-6);
    expect(Math.abs(num(row[3]) - deg * 10 / 9)).toBeLessThan(1e-5); // gon
    // Displayed to 7 decimals, so the tolerance is half a unit in the last place.
    expect(Math.abs(num(row[4]) - deg * Math.PI / 180)).toBeLessThan(1e-6);
    // Mils are displayed to 2 decimals.
    expect(Math.abs(num(row[5]) - deg * 6400 / 360)).toBeLessThan(0.005);
    expect(dms(row[1])).toBeCloseTo(deg, 7);
    expect(dms(row[6])).toBeCloseTo(deg, 7); // whole circle
  });

  it("normalises a negative angle to the whole circle and takes the back bearing", () => {
    const row = tableRow(compute("angles"), undefined, "-12 30 00");
    expect(dms(row[6])).toBeCloseTo(347.5, 7);
    expect(dms(row[8])).toBeCloseTo(167.5, 7); // back bearing = 347.5 - 180
  });

  it("converts a quadrant bearing", () => {
    const row = tableRow(compute("angles"), undefined, "S 20 15 W");
    expect(dms(row[6])).toBeCloseTo(200.25, 7); // 180 + 20.25
  });
});

describe("units (length, area, slope)", () => {
  // Sources: international foot = 0.3048 m exactly (International Yard and Pound
  // Agreement, 1959); US survey foot = 1200/3937 m exactly (Mendenhall Order, 1893).
  it("converts US survey feet to metres and international feet", () => {
    const r = compute("units", { ...byId("units")!.example, kind: "length", unit: "usft", value: "1000" });
    const usft = 1200 / 3937; // metres
    expect(Math.abs(num(kv(r, "metre")) - 1000 * usft)).toBeLessThan(1e-6);
    expect(Math.abs(num(kv(r, "foot (international)")) - 1000 * usft / 0.3048)).toBeLessThan(1e-5);
  });

  it("uses the exact chain of 66 international feet", () => {
    const r = compute("units", { ...byId("units")!.example, kind: "length", unit: "usft", value: "1000" });
    expect(Math.abs(num(kv(r, "chain")) - 1000 * (1200 / 3937) / 20.1168)).toBeLessThan(1e-6);
  });

  it("converts square metres to acres and hectares", () => {
    const r = compute("units", { ...byId("units")!.example, kind: "area", unit: "m2", value: "10000" });
    expect(Math.abs(num(kv(r, "hectare")) - 1)).toBeLessThan(1e-6);
    expect(Math.abs(num(kv(r, "acre")) - 10000 / 4046.8564224)).toBeLessThan(1e-6);
  });
});

describe("map scale", () => {
  // Source: definition of the representative fraction 1:n.
  it("converts map distances and areas to the ground", () => {
    const r = compute("map-scale");
    expect(Math.abs(num(kv(r, "Ground distance (m)")) - 0.0846 * 2500)).toBeLessThan(1e-6);
    expect(Math.abs(num(kv(r, "Ground area (m²)")) - 0.00124 * 2500 * 2500)).toBeLessThan(1e-3);
  });

  it("computes the precision ratio and the smallest plottable distance", () => {
    const r = compute("map-scale");
    expect(Math.abs(ratio(kv(r, "Precision ratio")) - 480 / 0.025)).toBeLessThan(1e-3);
    expect(Math.abs(num(kv(r, "Smallest plottable")) - 0.00025 * 2500)).toBeLessThan(1e-9);
  });
});

describe("coordinate geometry", () => {
  // Source: plane trigonometry. distance = √(ΔE² + ΔN²); bearing = atan2(ΔE, ΔN).
  it("join: distance and whole-circle bearing between two points", () => {
    const row = tableRow(compute("cogo-join-polar"), "Lines", "A → B");
    const dE = 1100 - 1000;
    const dN = 1050 - 1000;
    expect(Math.abs(num(row[4]) - Math.hypot(dE, dN))).toBeLessThan(TOL_TRIG);
    expect(Math.abs(dms(row[5]) - (Math.atan2(dE, dN) * 180) / Math.PI)).toBeLessThan(1e-5);
    expect(Math.abs(dms(row[7]) - (Math.atan2(dE, dN) * 180) / Math.PI - 180)).toBeLessThan(1e-5);
  });

  it("bearing-bearing intersection of two lines", () => {
    const r = compute("cogo-intersection", { ...byId("cogo-intersection")!.example, mode: "bb" });
    // A(1000,1000) at 45°, B(1100,1000) at 315°: by symmetry the crossing is (1050,1050).
    expect(Math.abs(num(kv(r, "Intersection Easting")) - 1050)).toBeLessThan(1e-6);
    expect(Math.abs(num(kv(r, "Intersection Northing")) - 1050)).toBeLessThan(1e-6);
  });

  it("distance-distance intersection of two circles", () => {
    const r = compute("cogo-intersection", { ...byId("cogo-intersection")!.example, mode: "dd" });
    // Equal radii about A(1000,1000) and B(1100,1000): x = 1050,
    // y = 1000 + √(70.711² - 50²) = 1050.0005.
    const dy = Math.sqrt(70.711 * 70.711 - 50 * 50);
    expect(Math.abs(num(kv(r, "Solution 1 (right of A→B): Easting")) - 1050)).toBeLessThan(1e-6);
    expect(Math.abs(num(kv(r, "Solution 1 Northing")) - (1000 - dy))).toBeLessThan(1e-6);
    expect(Math.abs(num(kv(r, "Solution 2 (left of A→B): Easting")) - 1050)).toBeLessThan(1e-6);
    expect(Math.abs(num(kv(r, "Solution 2 Northing")) - (1000 + dy))).toBeLessThan(1e-6);
  });

  it("offset and chainage of a point from a line", () => {
    const r = compute("cogo-offset");
    // A(1000,1000) → B(1200,1100); P1(1050,1060).
    const ax = 1000, ay = 1000, bx = 1200, by = 1100, px = 1050, py = 1060;
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy);
    const t = ((px - ax) * dx + (py - ay) * dy) / (len * len);
    const chainage = t * len;
    // Positive when the point is left of A→B: cross(AB, AP) = dx·ΔN − dy·ΔE.
    const offset = (dx * (py - ay) - dy * (px - ax)) / len;
    const row = tableRow(r, undefined, "P1");
    expect(Math.abs(num(row[3]) - chainage)).toBeLessThan(1e-6);
    expect(Math.abs(num(row[4]) - Math.abs(offset))).toBeLessThan(1e-6);
    expect(row[5]).toBe(offset > 0 ? "left" : "right");
  });
});

describe("areas and volumes", () => {
  // Source: shoelace formula; trapezoidal and Simpson rules; average end area.
  it("polygon area by coordinates (shoelace)", () => {
    const r = compute("area-coordinates");
    const pts: [number, number][] = [[1000, 1000], [1120.5, 1015.2], [1150.75, 1090.4], [1060.2, 1135.6], [985.3, 1080.1]];
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const [e1, n1] = pts[i];
      const [e2, n2] = pts[(i + 1) % pts.length];
      sum += e1 * n2 - e2 * n1;
    }
    const area = Math.abs(sum) / 2;
    expect(Math.abs(num(kv(r, "Area (m²)")) - area)).toBeLessThan(1e-6);
    expect(Math.abs(num(kv(r, "Area (hectares)")) - area / 10000)).toBeLessThan(1e-9);
    expect(Math.abs(num(kv(r, "Area (acres)")) - area / 4046.8564224)).toBeLessThan(1e-6);
  });

  it("area from offsets by the trapezoidal and Simpson rules", () => {
    const r = compute("area-offsets");
    const o = [0, 4.2, 5.8, 6.1, 5.0, 3.3, 0];
    const h = 10;
    const trap = h * ((o[0] + o[o.length - 1]) / 2 + o.slice(1, -1).reduce((a, b) => a + b, 0));
    const simpson = (h / 3) * (o[0] + o[o.length - 1] + 4 * (o[1] + o[3] + o[5]) + 2 * (o[2] + o[4]));
    expect(Math.abs(num(kv(r, "Trapezoidal rule")) - trap)).toBeLessThan(1e-9);
    expect(Math.abs(num(kv(r, "Simpson")) - simpson)).toBeLessThan(1e-6);
  });

  it("volumes by average end area and Simpson's rule", () => {
    const r = compute("volumes-sections");
    const a = [0, 12.5, 30.2, 28.4, 9.6];
    const h = 20;
    let endArea = 0;
    for (let i = 0; i < a.length - 1; i++) endArea += ((a[i] + a[i + 1]) / 2) * h;
    const simpson = (h / 3) * (a[0] + a[a.length - 1] + 4 * (a[1] + a[3]) + 2 * a[2]);
    expect(Math.abs(num(kv(r, "Volume, average end area")) - endArea)).toBeLessThan(1e-9);
    // Displayed to 2 decimals: half a unit in the last place.
    expect(Math.abs(num(kv(r, "Volume, prismoidal")) - simpson)).toBeLessThan(0.005);
  });
});

describe("curves", () => {
  // Source: circular curve geometry. T = R tan(Δ/2), L = RΔ, chord = 2R sin(Δ/2).
  it("simple circular curve elements", () => {
    const r = compute("curve-simple");
    const R = 300;
    const delta = (40 * Math.PI) / 180;
    expect(Math.abs(num(kv(r, "Tangent length")) - R * Math.tan(delta / 2))).toBeLessThan(TOL_TRIG);
    expect(Math.abs(num(kv(r, "Curve length")) - R * delta)).toBeLessThan(TOL_TRIG);
    expect(Math.abs(num(kv(r, "Long chord")) - 2 * R * Math.sin(delta / 2))).toBeLessThan(TOL_TRIG);
    expect(Math.abs(num(kv(r, "External distance")) - R * (1 / Math.cos(delta / 2) - 1))).toBeLessThan(TOL_TRIG);
    expect(Math.abs(num(kv(r, "Mid-ordinate")) - R * (1 - Math.cos(delta / 2)))).toBeLessThan(TOL_TRIG);
  });

  it("vertical parabolic curve passes through its grade-line ends", () => {
    // y = y_PVC + g1·x + (g2-g1)x²/(2L), grades as decimals.
    const r = compute("curve-vertical");
    const L = 100, g1 = 0.02, g2 = -0.03;
    const yPvc = 100 - g1 * (L / 2);
    expect(Math.abs(num(kv(r, "PVC chainage").split("/")[1]) - yPvc)).toBeLessThan(1e-6);
    const atPvi = yPvc + g1 * (L / 2) + ((g2 - g1) * (L / 2) * (L / 2)) / (2 * L);
    const row = tableRow(r, "Levels at stations", "500.000");
    expect(Math.abs(num(row[4]) - atPvi)).toBeLessThan(1e-6);
    const e = Math.abs(g2 - g1) * L / 8;
    expect(Math.abs(num(kv(r, "Middle ordinate")) - e)).toBeLessThan(1e-6);
  });
});

describe("triangles and field methods", () => {
  // Source: sine and cosine rules; stadia D = Ks cos²θ, V = Ks sinθ cosθ.
  it("triangle solver: SSA ambiguous case, first solution", () => {
    const r = compute("triangle-solver");
    const a = 5, A = (30 * Math.PI) / 180, b = 8;
    const sinB = (b * Math.sin(A)) / a;
    const B = Math.asin(sinB);
    const C = Math.PI - A - B;
    const c = (a * Math.sin(C)) / Math.sin(A);
    const area = 0.5 * a * b * Math.sin(C);
    expect(Math.abs(dms(kv(r, "A / B / C").split("/")[2].trim()) - (C * 180) / Math.PI)).toBeLessThan(1e-4);
    expect(Math.abs(num(kv(r, "a / b / c").split("/")[2]) - c)).toBeLessThan(1e-4);
    expect(Math.abs(num(kv(r, "Area")) - area)).toBeLessThan(1e-4);
  });

  it("stadia tacheometry: horizontal distance, vertical and reduced level", () => {
    const row = tableRow(compute("tacheometry"), undefined, "P1");
    const s = 2.35 - 1.25; // 1.100
    const theta = ((3 + 20 / 60) * Math.PI) / 180;
    const D = 100 * s * Math.cos(theta) * Math.cos(theta);
    const V = 100 * s * Math.sin(theta) * Math.cos(theta);
    expect(Math.abs(num(row[3]) - D)).toBeLessThan(5e-4);
    expect(Math.abs(num(row[4]) - V)).toBeLessThan(5e-4);
    expect(Math.abs(num(row[5]) - (100 + 1.45 - 1.8 + V))).toBeLessThan(5e-4);
  });

  it("weighted mean and standard error of the mean", () => {
    const r = compute("weighted-mean");
    const obs = [[152.347, 0.004], [152.351, 0.003], [152.344, 0.005], [152.349, 0.004]];
    const w = obs.map(([, s]) => 1 / (s * s));
    const sw = w.reduce((a, b) => a + b, 0);
    const mean = obs.reduce((sum, [v], i) => sum + v * w[i], 0) / sw;
    expect(Math.abs(num(kv(r, "Weighted mean")) - mean)).toBeLessThan(1e-5);
    // Displayed to 5 decimals.
    expect(Math.abs(num(kv(r, "Standard error of the mean")) - 1 / Math.sqrt(sw))).toBeLessThan(1e-5);
  });
});
