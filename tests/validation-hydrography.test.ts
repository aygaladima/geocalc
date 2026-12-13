// Independent validation of the hydrographic calculators. Expected values are
// recomputed here from the stated conventions; the IHO S-44 limits are the
// values recorded in the calculator (the primary PDF was not available).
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

/** Integrate max(0, template(x) − bed(x)) with both piecewise linear. */
function cutArea(offsets: number[], beds: number[], template: (x: number) => number): number {
  const half = 60;
  const xs = [...offsets];
  // Add the template kinks so the integrand is linear on every panel.
  for (const kink of [-half, half]) if (!xs.some((x) => Math.abs(x - kink) < 1e-12)) xs.push(kink);
  xs.sort((a, b) => a - b);
  const bedAt = (x: number) => {
    if (x <= offsets[0]) return beds[0];
    for (let i = 0; i < offsets.length - 1; i++) {
      if (x >= offsets[i] && x <= offsets[i + 1]) {
        const t = (x - offsets[i]) / (offsets[i + 1] - offsets[i]);
        return beds[i] + t * (beds[i + 1] - beds[i]);
      }
    }
    return beds[beds.length - 1];
  };
  const c = xs.map((x) => template(x) - bedAt(x));
  let area = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    const dx = xs[i + 1] - xs[i];
    const c0 = c[i];
    const c1 = c[i + 1];
    if (c0 >= 0 && c1 >= 0) area += (dx * (c0 + c1)) / 2;
    else if (c0 > 0 && c1 < 0) area += (dx * c0 * c0) / (2 * (c0 - c1));
    else if (c0 < 0 && c1 > 0) area += (dx * c1 * c1) / (2 * (c1 - c0));
  }
  return area;
}

describe("sounding-reduction", () => {
  // Depth below surface = reading + draft + squat + settlement − heave;
  // reduced depth = depth below surface − tide.
  const rows: [string, number, number, number | undefined][] = [
    ["S001", 5.2, 1.3, 0.1],
    ["S002", 5.45, 1.32, -0.05],
    ["S003", 5.8, 1.35, 0.08],
    ["S004", 6.1, 1.37, 0],
    ["S005", 3.2, 3.9, 0.02],
    ["S006", 5.95, 1.41, undefined],
  ];
  const r = compute("sounding-reduction");

  it("reduces every sounding to chart datum", () => {
    const t = table(r, "Reduced soundings");
    for (let i = 0; i < rows.length; i++) {
      const [, reading, tide, heave] = rows[i];
      const belowSurface = reading + 0.45 + 0.1 + 0.05 - (heave ?? 0);
      const reduced = belowSurface - tide;
      expect(Math.abs(num(t.rows[i][6]) - belowSurface), `${rows[i][0]} below surface`).toBeLessThan(5e-10); // 9 dp
      expect(Math.abs(num(t.rows[i][8]) - reduced), `${rows[i][0]} reduced`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][9]) - -reduced), `${rows[i][0]} seabed height`).toBeLessThan(5e-10);
    }
  });

  it("summarises the line and flags the drying height", () => {
    expect(num(kv(r, "Soundings"))).toBe(6);
    expect(Math.abs(num(kv(r, "Constant correction")) - 0.6)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Shallowest reduced depth")) - -0.12)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Deepest reduced depth")) - 5.33)).toBeLessThan(5e-10);
    const mean = (4.4 + 4.78 + 4.97 + 5.33 - 0.12 + 5.14) / 6;
    expect(Math.abs(num(kv(r, "Mean reduced depth")) - mean)).toBeLessThan(5e-10);
    expect(r.blocks.some((b) => b.kind === "note" && b.kind === "note" && b.text.includes("S005"))).toBe(true);
  });
});

describe("tide-datum", () => {
  const gauge: [number, number, number][] = [
    [6, 0.62, 0.7],
    [7, 0.85, 0.93],
    [8, 1.08, 1.14],
    [9, 1.21, 1.25],
  ];
  const interp = (t: number, column: number) => {
    for (let i = 0; i < gauge.length - 1; i++) {
      if (t >= gauge[i][0] && t <= gauge[i + 1][0]) {
        const f = (t - gauge[i][0]) / (gauge[i + 1][0] - gauge[i][0]);
        return gauge[i][column] + f * (gauge[i + 1][column] - gauge[i][column]);
      }
    }
    throw new Error("outside the record");
  };
  const times = [6 + 20 / 60, 7 + 5 / 60, 7 + 40 / 60, 8 + 15 / 60, 8 + 50 / 60];

  it("interpolates the tide in time and space", () => {
    const r = compute("tide-datum");
    const t = table(r, "Tide at each sounding time");
    for (let i = 0; i < times.length; i++) {
      const ha = interp(times[i], 1);
      const hb = interp(times[i], 2);
      const h = 0.65 * ha + 0.35 * hb;
      expect(Math.abs(num(t.rows[i][1]) - ha), `tide A at ${times[i]}`).toBeLessThan(5e-10); // 9 dp
      expect(Math.abs(num(t.rows[i][2]) - hb), `tide B at ${times[i]}`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][3]) - h), `tide at point ${times[i]}`).toBeLessThan(5e-10);
      expect(t.rows[i][4]).toBe("no");
    }
  });

  it("converts heights between datums with the typed offsets", () => {
    const r = compute("tide-datum", { ...byId("tide-datum")!.example, task: "datum" });
    expect(Math.abs(num(kv(r, "Net offset applied")) - (-0.76 + 3.214))).toBeLessThan(5e-10);
    const t = table(r, "Converted heights");
    const heights = [1.45, 0.8, -0.2];
    for (let i = 0; i < heights.length; i++) {
      expect(Math.abs(num(t.rows[i][1]) - heights[i])).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][2]) - (heights[i] - 0.76 + 3.214))).toBeLessThan(5e-10);
    }
  });
});

describe("sound-velocity", () => {
  it("computes the harmonic mean speed and travel time from a profile", () => {
    const r = compute("sound-velocity");
    const profile: [number, number][] = [
      [0, 1524.6], [0.5, 1524.6], [2, 1524.9], [4, 1525.3], [6, 1523.8], [8, 1521.9], [10, 1520.7], [12, 1520.9],
    ];
    let sumH = 0;
    let sumHOverC = 0;
    const t = table(r, "Layers and travel times");
    for (let i = 0; i < profile.length - 1; i++) {
      const h = profile[i + 1][0] - profile[i][0];
      const c = (profile[i][1] + profile[i + 1][1]) / 2;
      sumH += h;
      sumHOverC += h / c;
      expect(Math.abs(num(t.rows[i][3]) - c), `layer ${i} speed`).toBeLessThan(5e-10); // 9 dp
      expect(Math.abs(num(t.rows[i][4]) - h / c), `layer ${i} time`).toBeLessThan(5e-7); // 6 dp
    }
    expect(Math.abs(num(kv(r, "Mean sound speed")) - sumH / sumHOverC)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Total depth")) - sumH)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "One-way travel time")) - sumHOverC)).toBeLessThan(5e-7);
    expect(Math.abs(num(kv(r, "Two-way travel time")) - 2 * sumHOverC)).toBeLessThan(5e-7);
  });

  it("reduces a bar check and scales measured depths", () => {
    const bar = compute("sound-velocity", { ...byId("sound-velocity")!.example, mode: "bar" });
    const trueSpeed = (1500 * 6) / 5.88;
    expect(Math.abs(num(kv(bar, "True sound speed")) - trueSpeed)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(bar, "Correction factor")) - trueSpeed / 1500)).toBeLessThan(5e-6); // 5 dp
    expect(Math.abs(num(kv(bar, "Percentage correction")) - ((trueSpeed / 1500 - 1) * 100))).toBeLessThan(5e-4); // 3 dp
    const depth = compute("sound-velocity", { ...byId("sound-velocity")!.example, mode: "depth" });
    const factor = 1522.4 / 1500;
    expect(Math.abs(num(kv(depth, "Scale factor")) - factor)).toBeLessThan(5e-7);
    const t = table(depth, "Corrected depths");
    for (const cells of t.rows) {
      expect(Math.abs(num(cells[2]) - num(cells[1]) * factor), `${cells[0]} true depth`).toBeLessThan(5e-10);
    }
  });
});

describe("iho-s44", () => {
  const tvu = (a: number, b: number, d: number) => Math.sqrt(a * a + (b * d) ** 2);
  const orders: [string, number, number, number][] = [
    ["Exclusive", 0.15, 0.0075, 1],
    ["Special", 0.25, 0.0075, 2],
    ["Order 1a/1b", 0.5, 0.013, 5],
    ["Order 2", 1.0, 0.023, 20],
  ];

  it("computes the TVU limit and the THU rule for the chosen order", () => {
    const r = compute("iho-s44");
    expect(kv(r, "Order")).toBe("Special");
    expect(Math.abs(num(kv(r, "Maximum allowable TVU")) - tvu(0.25, 0.0075, 12.5))).toBeLessThan(5e-10); // 9 dp
    expect(Math.abs(num(kv(r, "Maximum allowable THU")) - 2)).toBeLessThan(5e-10);
  });

  it("tabulates every order and the chosen order at several depths", () => {
    const r = compute("iho-s44");
    const all = table(r, "All orders at 12.500000000 m");
    for (let i = 0; i < orders.length; i++) {
      const [, a, b, thu] = orders[i];
      expect(Math.abs(num(all.rows[i][3]) - tvu(a, b, 12.5)), `${orders[i][0]} TVU`).toBeLessThan(5e-10);
      expect(Math.abs(num(all.rows[i][5]) - (thu === 5 || thu === 20 ? thu + (thu === 5 ? 0.05 : 0.1) * 12.5 : thu)), `${orders[i][0]} THU`).toBeLessThan(5e-10);
    }
    const depths = table(r, "Special: limits at your depths");
    for (const cells of depths.rows) {
      expect(Math.abs(num(cells[1]) - tvu(0.25, 0.0075, num(cells[0])))).toBeLessThan(5e-10);
      expect(Math.abs(num(cells[2]) - 2)).toBeLessThan(5e-10);
    }
  });

  it("compares the achieved values with the limits", () => {
    const r = compute("iho-s44");
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items[0].pass).toBe(false); // 0.31 m against 0.267 m
    expect(check.items[1].pass).toBe(true); // 1.4 m against 2 m
  });
});

describe("cross-line", () => {
  const crossings: [number, number][] = [
    [8.42, 8.35], [9.1, 9.31], [10.25, 10.18], [11.8, 11.52],
    [12.35, 12.4], [13.02, 13.3], [9.88, 9.85], [11.15, 11.3],
  ];
  const d = crossings.map(([m, c]) => m - c);
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  const sd = Math.sqrt(d.reduce((s, v) => s + (v - mean) ** 2, 0) / (d.length - 1));
  const rms = Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length);
  const limit = (depth: number) => Math.sqrt(0.25 ** 2 + (0.0075 * depth) ** 2);

  it("computes the cross-line statistics", () => {
    const r = compute("cross-line");
    expect(num(kv(r, "Crossings"))).toBe(8);
    expect(Math.abs(num(kv(r, "Mean difference")) - mean)).toBeLessThan(5e-10); // 9 dp
    expect(Math.abs(num(kv(r, "Standard deviation")) - sd)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "RMS of differences")) - rms)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Maximum absolute difference")) - 0.28)).toBeLessThan(5e-10);
    expect(kv(r, "Within the limit")).toBe("75.0 % (6 of 8)");
  });

  it("applies the S-44 TVU limit at the mean depth of each crossing", () => {
    const r = compute("cross-line");
    const t = table(r, "Crossings");
    for (let i = 0; i < crossings.length; i++) {
      const depth = (crossings[i][0] + crossings[i][1]) / 2;
      expect(Math.abs(num(t.rows[i][4]) - depth), `crossing ${i} mean depth`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][5]) - limit(depth)), `crossing ${i} limit`).toBeLessThan(5e-10);
      expect(t.rows[i][6]).toBe(Math.abs(d[i]) <= limit(depth) ? "pass" : "FAIL");
    }
  });

  it("applies the √2 allowance when asked", () => {
    const r = compute("cross-line", { ...byId("cross-line")!.example, root2: true });
    const t = table(r, "Crossings");
    // X4 failed at 0.280 m against 0.2649 m; with √2 the limit is 0.3746 m.
    expect(Math.abs(num(t.rows[3][5]) - Math.SQRT2 * limit(11.66))).toBeLessThan(5e-10);
    expect(t.rows[3][6]).toBe("pass");
  });
});

describe("sounding-position", () => {
  const heading = ((132 + 30 / 60) * Math.PI) / 180;
  const roll = ((2 + 15 / 60) * Math.PI) / 180;
  const pitch = ((-1 - 10 / 60) * Math.PI) / 180;
  // C = Rz(heading) · Ry(pitch) · Rx(roll), body (fwd, stbd, down) → (north, east, down).
  const rz = (a: number) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
  const ry = (a: number) => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
  const rx = (a: number) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
  const mul = (a: number[][], b: number[][]) => a.map((r) => b[0].map((_, j) => r.reduce((s, c, k) => s + c * b[k][j], 0)));
  const C = mul(mul(rz(heading), ry(pitch)), rx(roll));
  const body = [3.5, 0.6, 5.1]; // forward, starboard, down
  const offset = C.map((r) => r.reduce((s, c, j) => s + c * body[j], 0));
  const r = compute("sounding-position");

  it("rotates the lever arm into the north-east-down frame", () => {
    expect(Math.abs(num(kv(r, "Transducer Easting")) - (543210.45 + offset[1]))).toBeLessThan(5e-9); // 9 dp
    expect(Math.abs(num(kv(r, "Transducer Northing")) - (712845.9 + offset[0]))).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Vertical drop of the transducer")) - offset[2])).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Horizontal distance antenna → transducer")) - Math.hypot(offset[0], offset[1]))).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Transducer height")) - (4.3 + 0.12 - offset[2]))).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Depth below chart datum")) - (9.35 - (4.3 + 0.12 - offset[2])))).toBeLessThan(5e-9);
  });

  it("applies the same lever arm to every epoch", () => {
    const t = table(r, "Transducer position at each epoch");
    expect(t.rows.length).toBe(5);
    const headings = [132 + 30 / 60, 132 + 31 / 60, 132 + 29 / 60, 132 + 30 / 60, 132 + 32 / 60];
    const rolls = [2 + 15 / 60, 1 + 40 / 60, -(0 + 50 / 60), -(2 + 5 / 60), -(1 + 10 / 60)];
    const pitches = [-(1 + 10 / 60), -(0 + 45 / 60), 0 + 20 / 60, 1 + 5 / 60, 0 + 30 / 60];
    const heaves = [0.12, 0.16, 0.24, 0.19, 0.08];
    const antenna = [
      [543210.45, 712845.9, 4.3],
      [543212.12, 712844.28, 4.34],
      [543213.79, 712842.66, 4.41],
      [543215.46, 712841.04, 4.37],
      [543217.13, 712839.42, 4.29],
    ];
    for (let i = 0; i < t.rows.length; i++) {
      const h = (headings[i] * Math.PI) / 180;
      const ro = (rolls[i] * Math.PI) / 180;
      const pi = (pitches[i] * Math.PI) / 180;
      const c = mul(mul(rz(h), ry(pi)), rx(ro));
      const o = c.map((row) => row.reduce((sum, v, j) => sum + v * body[j], 0));
      expect(Math.abs(num(t.rows[i][5]) - (antenna[i][0] + o[1])), `epoch ${i + 1} easting`).toBeLessThan(5e-9); // 9 dp
      expect(Math.abs(num(t.rows[i][6]) - (antenna[i][1] + o[0])), `epoch ${i + 1} northing`).toBeLessThan(5e-9);
      expect(Math.abs(num(t.rows[i][7]) - (antenna[i][2] + heaves[i] - o[2])), `epoch ${i + 1} height`).toBeLessThan(5e-9);
    }
  });
});

describe("hydro-planning", () => {
  const depth = 12;
  const theta = 120;
  const swath = 2 * depth * Math.tan(((theta / 2) * Math.PI) / 180);
  const effective = swath * 0.9;
  const spacing = effective * (1 - 0.2);
  const lines = Math.ceil((900 - effective) / spacing - 1e-9) + 1;
  const r = compute("hydro-planning");

  it("computes the swath, the spacing and the number of lines", () => {
    expect(Math.abs(num(kv(r, "Swath width")) - swath)).toBeLessThan(5e-10); // 9 dp
    expect(Math.abs(num(kv(r, "Effective swath")) - effective)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Line spacing")) - spacing)).toBeLessThan(5e-10);
    expect(num(kv(r, "Number of lines"))).toBe(lines);
    expect(Math.abs(num(kv(r, "Total line length")) - lines * 4000)).toBeLessThan(5e-10);
    const onLine = (lines * 4000) / 2.6;
    const total = onLine + (lines - 1) * 180;
    expect(Math.abs(num(kv(r, "Time on line").split("(")[1].split(")")[0]) - onLine / 3600)).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Total time").split("(")[1].split(")")[0]) - total / 3600)).toBeLessThan(5e-9);
  });

  it("lays the lines out across the area", () => {
    const t = table(r, "Line list (offset measured across the area from its west edge to the line centre)");
    expect(t.rows.length).toBe(lines);
    const even = (900 - effective) / (lines - 1);
    for (let i = 0; i < lines; i++) {
      expect(Math.abs(num(t.rows[i][1]) - (effective / 2 + i * even)), `line ${i + 1} offset`).toBeLessThan(5e-10);
    }
    expect(Math.abs(num(kv(r, "Width covered")) - (effective + (lines - 1) * spacing))).toBeLessThan(5e-10);
  });
});

describe("dredging-volume", () => {
  const sections: [number, number[]][] = [
    [0, [5.2, 8.1, 8.9, 9.2, 8.7, 7.9, 5.0]],
    [100, [5.0, 7.6, 8.3, 8.6, 8.1, 7.4, 4.8]],
    [200, [4.8, 7.2, 7.8, 8.1, 7.6, 7.0, 4.6]],
    [300, [5.1, 8.4, 9.0, 9.4, 9.1, 8.0, 5.3]],
  ];
  const offsets = [-120, -60, -30, 0, 30, 60, 120];
  const template = (x: number) => 9.5 - Math.max(0, Math.abs(x) - 60) / 4;
  const templateOd = (x: number) => template(x) + 0.3;
  const areas = sections.map(([, beds]) => cutArea(offsets, beds, template));
  const overDepth = sections.map(([, beds]) => cutArea(offsets, beds, templateOd) - cutArea(offsets, beds, template));
  const r = compute("dredging-volume");

  it("integrates the cut area at each section", () => {
    const t = table(r, "End areas at each chainage");
    for (let i = 0; i < sections.length; i++) {
      expect(Math.abs(num(t.rows[i][2]) - areas[i]), `section ${sections[i][0]} required area`).toBeLessThan(5e-9); // 9 dp
      expect(Math.abs(num(t.rows[i][3]) - overDepth[i]), `section ${sections[i][0]} over-depth area`).toBeLessThan(5e-9);
      expect(Math.abs(num(t.rows[i][4]) - (areas[i] + overDepth[i])), `section ${sections[i][0]} payable area`).toBeLessThan(5e-9);
    }
  });

  it("computes the volumes by the average end area", () => {
    let required = 0;
    let over = 0;
    for (let i = 0; i < sections.length - 1; i++) {
      required += ((areas[i] + areas[i + 1]) / 2) * 100;
      over += ((overDepth[i] + overDepth[i + 1]) / 2) * 100;
    }
    expect(Math.abs(num(kv(r, "Required volume")) - required)).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Allowable over-depth volume")) - over)).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Maximum payable volume")) - (required + over))).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Largest shoal")) - 2.5)).toBeLessThan(5e-10);
  });
});

describe("hydro-fix", () => {
  const s1 = [539600, 711200];
  const s2 = [545300, 710100];
  const r1 = 3640.05;
  const r2 = 3935.73;
  const d = Math.hypot(s2[0] - s1[0], s2[1] - s1[1]);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(r1 * r1 - a * a);
  const u = [(s2[0] - s1[0]) / d, (s2[1] - s1[1]) / d];
  const foot = [s1[0] + a * u[0], s1[1] + a * u[1]];
  const p1 = [foot[0] + h * -u[1], foot[1] + h * u[0]];
  const p2 = [foot[0] - h * -u[1], foot[1] - h * u[0]];
  const r = compute("hydro-fix");

  it("intersects the two ranging circles", () => {
    const e = num(kv(r, "Fix Easting"));
    const n = num(kv(r, "Fix Northing"));
    const near = (p: number[]) => Math.hypot(p[0] - e, p[1] - n);
    expect(Math.min(near(p1), near(p2))).toBeLessThan(5e-9); // 9 dp
    expect(Math.abs(Math.hypot(e - s1[0], n - s1[1]) - r1)).toBeLessThan(5e-9);
    expect(Math.abs(Math.hypot(e - s2[0], n - s2[1]) - r2)).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Distance between the stations")) - d)).toBeLessThan(5e-9);
    // Angle of cut at the fix between the two stations.
    const v1 = [s1[0] - e, s1[1] - n];
    const v2 = [s2[0] - e, s2[1] - n];
    const cosCut = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
    expect(Math.abs(dms(kv(r, "Angle of cut")) - (Math.acos(cosCut) * 180) / Math.PI)).toBeLessThan(5e-6);
  });

  it("lists both intersection points", () => {
    const t = table(r, "Both intersection points");
    expect(t.rows.length).toBe(2);
    expect(t.rows[0][1]).toContain("starboard");
    expect(t.rows[1][1]).toContain("port");
  });
});

describe("river-discharge", () => {
  // Mid-section, two-point velocities: v = (v0.2 + v0.8)/2, width = half the
  // distance to each neighbouring vertical, Q = Σ width × depth × v.
  const verticals: [number, number, number, number][] = [
    [0, 0, 0, 0], [15, 2.27, 0.59, 0.45], [30, 3.38, 0.74, 0.53], [45, 4.83, 0.86, 0.63],
    [60, 5.43, 0.92, 0.69], [75, 6.35, 1.0, 0.73], [90, 7.18, 1.06, 0.78], [105, 7.25, 1.09, 0.8],
    [120, 7.97, 1.13, 0.81], [135, 8.34, 1.14, 0.84], [150, 8.32, 1.15, 0.86], [165, 8.76, 1.17, 0.85],
    [180, 8.6, 1.17, 0.85], [195, 8.41, 1.15, 0.83], [210, 8.52, 1.14, 0.84], [225, 8.39, 1.1, 0.82],
    [240, 7.82, 1.09, 0.78], [255, 7.55, 1.04, 0.77], [270, 6.73, 0.99, 0.73], [285, 6.45, 0.94, 0.68],
    [300, 5.58, 0.87, 0.63], [315, 4.53, 0.78, 0.58], [330, 3.63, 0.68, 0.49], [345, 2.22, 0.56, 0.41],
    [360, 0, 0, 0],
  ];
  const v = verticals.map(([, , v02, v08]) => (v02 + v08) / 2);
  const width = verticals.map((_, i) =>
    i === 0 ? (verticals[1][0] - verticals[0][0]) / 2
      : i === verticals.length - 1 ? (verticals[i][0] - verticals[i - 1][0]) / 2
        : (verticals[i + 1][0] - verticals[i - 1][0]) / 2,
  );
  const q = verticals.reduce((s, vertical, i) => s + width[i] * vertical[1] * v[i], 0);
  const area = verticals.reduce((s, vertical, i) => s + width[i] * vertical[1], 0);
  const r = compute("river-discharge");

  it("computes the discharge by the mid-section method", () => {
    expect(num(kv(r, "Verticals (rows)"))).toBe(25);
    expect(Math.abs(num(kv(r, "Channel width")) - 360)).toBeLessThan(5e-10);
    expect(Math.abs(num(kv(r, "Total area")) - area)).toBeLessThan(5e-9); // 9 dp
    expect(Math.abs(num(kv(r, "Total discharge")) - q)).toBeLessThan(5e-9);
    expect(Math.abs(num(kv(r, "Mean velocity")) - q / area)).toBeLessThan(5e-9);
    const t = table(r, "Verticals (mid-section)");
    for (let i = 0; i < verticals.length; i++) {
      expect(Math.abs(num(t.rows[i][2]) - width[i]), `vertical ${i + 1} width`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][4]) - v[i]), `vertical ${i + 1} velocity`).toBeLessThan(5e-10);
      expect(Math.abs(num(t.rows[i][6]) - width[i] * verticals[i][1] * v[i]), `vertical ${i + 1} discharge`).toBeLessThan(5e-9);
    }
  });

  it("checks that no segment carries more than 10 % of the discharge", () => {
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items.length).toBe(2);
    for (const c of check.items) expect(c.pass, c.label).toBe(true);
  });
});
