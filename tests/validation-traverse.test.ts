// Independent validation of the traverse calculator (Bowditch adjustment).
// Expected values are computed here from the standard compass (Bowditch) rule:
// distribute the angular misclosure equally, derive bearings, compute latitudes
// and departures, then distribute the linear misclosure in proportion to distance.
import { describe, expect, it } from "vitest";
import { byId } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";
import type { Ctx, Result, Values } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 9,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 9) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 9),
};

function compute(values: Values): Result {
  return byId("traverse")!.compute(values, ctx);
}

function num(s: string): number {
  const m = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) throw new Error(`no number in "${s}"`);
  return Number(m[0]);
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

/** Parse "90°00′12.500″" (or a signed variant) into decimal degrees. */
function dms(s: string): number {
  const m = s.match(/(-?\d+)°(?:(\d+(?:\.\d+)?)′)?(?:(\d+(?:\.\d+)?)″)?/);
  if (!m) throw new Error(`no DMS in "${s}"`);
  const sign = Number(m[1]) < 0 ? -1 : 1;
  return sign * (Math.abs(Number(m[1])) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600);
}

function row(r: Result, title: string, firstCell: string): string[] {
  for (const b of r.blocks) {
    if (b.kind !== "table" || b.title !== title) continue;
    const found = b.rows.find((cells) => cells[0] === firstCell);
    if (found) return found;
  }
  throw new Error(`row ${firstCell} in ${title} not found`);
}

describe("traverse (angles mode, Bowditch)", () => {
  const r = compute(byId("traverse")!.example);

  it("reports the angular misclosure and the equal correction", () => {
    // 90°00'20" + 89°59'40" + 90°00'30" + 90°00'00" = 360°00'30"
    expect(Math.abs(num(kv(r, "Angular misclosure")) - 30)).toBeLessThan(0.05);
    expect(Math.abs(num(kv(r, "Correction to each angle")) - -7.5)).toBeLessThan(0.05);
    expect(Math.abs(num(kv(r, "Tolerance")) - 60)).toBeLessThan(0.05);
  });

  it("derives the adjusted bearings from the first bearing and corrected angles", () => {
    const expected = [45, 135 + 27.5 / 3600, 225 + 5 / 3600, 315 + 12.5 / 3600];
    const stations = ["A", "B", "C", "D"];
    for (let i = 0; i < stations.length; i++) {
      const bearing = dms(row(r, "Angles and bearings", stations[i])[4]);
      expect(Math.abs(bearing - expected[i]), stations[i]).toBeLessThan(1e-7);
    }
  });

  it("computes the linear misclosure and relative precision", () => {
    // Independent latitudes and departures from the adjusted bearings.
    const bearings = [45, 135 + 27.5 / 3600, 225 + 5 / 3600, 315 + 12.5 / 3600].map((d) => (d * Math.PI) / 180);
    const distances = [120.0, 80.02, 120.05, 79.985];
    let sumN = 0;
    let sumE = 0;
    for (let i = 0; i < 4; i++) {
      sumN += distances[i] * Math.cos(bearings[i]);
      sumE += distances[i] * Math.sin(bearings[i]);
    }
    const perimeter = distances.reduce((a, b) => a + b, 0);
    const misclosure = Math.hypot(sumN, sumE);
    expect(Math.abs(num(kv(r, "Σ distances")) - perimeter)).toBeLessThan(1e-6);
    expect(Math.abs(num(kv(r, "ΣΔN")) - sumN)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "ΣΔE")) - sumE)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "Linear misclosure")) - misclosure)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "Relative precision").split(":")[1]) - perimeter / misclosure)).toBeLessThan(2);
  });

  it("adjusts coordinates by the compass rule in proportion to distance", () => {
    const bearings = [45, 135 + 27.5 / 3600, 225 + 5 / 3600, 315 + 12.5 / 3600].map((d) => (d * Math.PI) / 180);
    const distances = [120.0, 80.02, 120.05, 79.985];
    const perimeter = distances.reduce((a, b) => a + b, 0);
    let sumN = 0;
    let sumE = 0;
    const rawN: number[] = [];
    const rawE: number[] = [];
    for (let i = 0; i < 4; i++) {
      rawN.push(distances[i] * Math.cos(bearings[i]));
      rawE.push(distances[i] * Math.sin(bearings[i]));
      sumN += rawN[i];
      sumE += rawE[i];
    }
    let north = 1000;
    let east = 1000;
    const expected: [string, number, number][] = [];
    for (let i = 0; i < 4; i++) {
      const corrN = (-sumN * distances[i]) / perimeter;
      const corrE = (-sumE * distances[i]) / perimeter;
      north += rawN[i] + corrN;
      east += rawE[i] + corrE;
      expected.push([["A → B", "B → C", "C → D", "D → A"][i], north, east]);
    }
    for (const [line, n, e] of expected) {
      const cells = row(r, "Bowditch adjusted traverse", line);
      expect(Math.abs(num(cells[9]) - n), `${line} northing`).toBeLessThan(1e-6);
      expect(Math.abs(num(cells[10]) - e), `${line} easting`).toBeLessThan(1e-6);
    }
    // A closed traverse must finish on its start point.
    const last = expected[expected.length - 1];
    expect(Math.abs(last[1] - 1000)).toBeLessThan(1e-6);
    expect(Math.abs(last[2] - 1000)).toBeLessThan(1e-6);
  });
});

describe("traverse (bearings mode)", () => {
  it("runs a square traverse and closes on the start point", () => {
    const r = compute({
      ...byId("traverse")!.example,
      mode: "bearings",
      start: "1000.000, 1000.000",
      end: "",
      firstBearing: "0",
      direction: "cw",
      c: "30",
      method: "bowditch",
      rows: "A, 0, 100\nB, 90, 100\nC, 180, 100\nD, 270, 100",
    });
    // A(1000,1000) north 100, east 100, south 100, west 100 returns to the start.
    const expected: [string, number, number][] = [
      ["A → B", 1100, 1000],
      ["B → C", 1100, 1100],
      ["C → D", 1000, 1100],
      ["D → A", 1000, 1000],
    ];
    for (const [line, n, e] of expected) {
      const cells = row(r, "Bowditch adjusted traverse", line);
      expect(Math.abs(num(cells[9]) - n), `${line} northing`).toBeLessThan(1e-6);
      expect(Math.abs(num(cells[10]) - e), `${line} easting`).toBeLessThan(1e-6);
    }
  });
});

describe("traverse (transit rule and link traverse)", () => {
  // Same angles-mode example as above; the transit rule distributes the linear
  // misclosure in proportion to the absolute latitude (or departure) of each leg.
  const r = compute(byId("traverse")!.example);
  const bearings = [45, 135 + 27.5 / 3600, 225 + 5 / 3600, 315 + 12.5 / 3600].map((d) => (d * Math.PI) / 180);
  const distances = [120.0, 80.02, 120.05, 79.985];
  const dN = distances.map((d, i) => d * Math.cos(bearings[i]));
  const dE = distances.map((d, i) => d * Math.sin(bearings[i]));
  const sumN = dN.reduce((a, b) => a + b, 0);
  const sumE = dE.reduce((a, b) => a + b, 0);
  const absN = dN.reduce((s, v) => s + Math.abs(v), 0);
  const absE = dE.reduce((s, v) => s + Math.abs(v), 0);

  it("applies the transit rule to latitudes and departures", () => {
    let north = 1000;
    let east = 1000;
    const lines = ["A → B", "B → C", "C → D", "D → A"];
    for (let i = 0; i < 4; i++) {
      const corrN = (-sumN * Math.abs(dN[i])) / absN;
      const corrE = (-sumE * Math.abs(dE[i])) / absE;
      north += dN[i] + corrN;
      east += dE[i] + corrE;
      const cells = row(r, "Transit adjusted traverse", lines[i]);
      expect(Math.abs(num(cells[9]) - north), `${lines[i]} northing (transit)`).toBeLessThan(1e-6);
      expect(Math.abs(num(cells[10]) - east), `${lines[i]} easting (transit)`).toBeLessThan(1e-6);
    }
  });

  it("closes a square traverse when the angles are measured anticlockwise", () => {
    const res = compute({
      ...byId("traverse")!.example,
      direction: "ccw",
      rows: "A, 90, 100\nB, 90, 100\nC, 90, 100\nD, 90, 100",
    });
    // First bearing 45°, then 315°, 225° and 135° with 100 m legs: a rotated square.
    const s = Math.SQRT1_2 * 100;
    const expected: [string, number, number][] = [
      ["A → B", 1000 + s, 1000 + s],
      ["B → C", 1000 + 2 * s, 1000],
      ["C → D", 1000 + s, 1000 - s],
      ["D → A", 1000, 1000],
    ];
    for (const [line, n, e] of expected) {
      const cells = row(res, "Bowditch adjusted traverse", line);
      expect(Math.abs(num(cells[9]) - n), `${line} northing (ccw)`).toBeLessThan(1e-6);
      expect(Math.abs(num(cells[10]) - e), `${line} easting (ccw)`).toBeLessThan(1e-6);
    }
  });

  it("closes a link traverse on its given end point in bearings mode", () => {
    const res = compute({
      ...byId("traverse")!.example,
      mode: "bearings",
      start: "1000.000, 1000.000",
      end: "1050.000, 1051.000",
      rows: "A, 0, 100\nB, 90, 50\nC, 180, 50",
    });
    // Raw ends at (1050, 1050); the closing point is 1 m north, so the misclosure is −1 m in N.
    const last = row(res, "Bowditch adjusted traverse", "C → End");
    expect(Math.abs(num(last[9]) - 1051), "end northing").toBeLessThan(1e-6);
    expect(Math.abs(num(last[10]) - 1050), "end easting").toBeLessThan(1e-6);
  });
});
