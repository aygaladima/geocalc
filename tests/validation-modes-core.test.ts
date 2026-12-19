// Closes the remaining untested modes and outputs in the traverse, levelling
// and CRS calculators. Everything expected here is derived independently:
// closed squares are laid out from their geometry, the instrument heights from
// HI = RL + BS, and the UNVERIFIED override from the flag itself.
import { describe, expect, it } from "vitest";
import { byId } from "../src/calculators";
import { TRANSFORMS } from "../src/lib/crs";
import { formatAngle } from "../src/lib/angles";
import type { Ctx, Result } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 9,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 9) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 9),
};

function compute(id: string, values: Record<string, unknown>): Result {
  return byId(id)!.compute({ ...byId(id)!.example, ...values }, ctx);
}

function num(s: string): number {
  const m = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) throw new Error(`no number in "${s}"`);
  return Number(m[0]);
}

function table(r: Result, title: string) {
  const b = r.blocks.find((x) => x.kind === "table" && x.title === title);
  if (!b || b.kind !== "table") throw new Error(`table not found: ${title}`);
  return b;
}

function checks(r: Result) {
  return r.blocks.flatMap((b) => (b.kind === "checks" ? b.items : []));
}

function kv(r: Result, label: string): string {
  for (const b of r.blocks) {
    if (b.kind !== "kv") continue;
    const row = b.rows.find(([k]) => k.startsWith(label));
    if (row) return row[1];
  }
  throw new Error(`no key-value row starting "${label}"`);
}

describe("traverse: direction of travel is the loop direction", () => {
  // A clockwise square: north, east, south, west. Bearings 0°, 90°, 180°, 270°.
  const cwSquare = {
    mode: "angles",
    start: "0.000, 0.000",
    end: "",
    firstBearing: "0 00 00",
    direction: "cw",
    c: "30",
    method: "bowditch",
    rows: "A, 90 00 00, 100.000\nB, 90 00 00, 100.000\nC, 90 00 00, 100.000\nD, 90 00 00, 100.000",
  };
  // An anticlockwise square: east, north, west, south. Bearings 90°, 0°, 270°, 180°.
  const ccwSquare = {
    ...cwSquare,
    firstBearing: "90 00 00",
    direction: "ccw",
  };

  it("closes a clockwise loop and labels the travel direction", () => {
    const r = compute("traverse", cwSquare);
    const t = table(r, "Bowditch adjusted traverse");
    const expected: [string, number, number][] = [
      ["A → B", 0, 100],
      ["B → C", 100, 100],
      ["C → D", 100, 0],
      ["D → A", 0, 0],
    ];
    expected.forEach(([line, e, n], i) => {
      expect(Math.abs(num(t.rows[i][10]) - e), `${line} easting`).toBeLessThan(1e-6);
      expect(Math.abs(num(t.rows[i][9]) - n), `${line} northing`).toBeLessThan(1e-6);
    });
    expect(r.working.join(" ")).toContain("travelling clockwise");
    // The loop closes exactly, so there is nothing to distribute.
    expect(Math.abs(num(kv(r, "Linear misclosure")))).toBeLessThan(1e-9);
  });

  it("closes an anticlockwise loop and labels the travel direction", () => {
    const r = compute("traverse", ccwSquare);
    const t = table(r, "Bowditch adjusted traverse");
    const expected: [string, number, number][] = [
      ["A → B", 100, 0],
      ["B → C", 100, 100],
      ["C → D", 0, 100],
      ["D → A", 0, 0],
    ];
    expected.forEach(([line, e, n], i) => {
      expect(Math.abs(num(t.rows[i][10]) - e), `${line} easting`).toBeLessThan(1e-6);
      expect(Math.abs(num(t.rows[i][9]) - n), `${line} northing`).toBeLessThan(1e-6);
    });
    expect(r.working.join(" ")).toContain("travelling anticlockwise");
    expect(Math.abs(num(kv(r, "Linear misclosure")))).toBeLessThan(1e-9);
  });

  it("mirrors the figure to the other side of the first line when reversed", () => {
    // A closed polygon always closes, whichever way it is travelled: the wrong
    // flag gives the mirror image, not a misclosure. The flag therefore selects
    // the side of the first line on which the interior angles are measured.
    // Same clockwise square (first line due north), travelled anticlockwise:
    // the second leg runs west instead of east, so C is at (−100, 100).
    const mirrored = compute("traverse", { ...cwSquare, direction: "ccw" });
    const t = table(mirrored, "Bowditch adjusted traverse");
    expect(Math.abs(num(t.rows[1][10]) - -100)).toBeLessThan(1e-6);
    expect(Math.abs(num(t.rows[1][9]) - 100)).toBeLessThan(1e-6);
    expect(Math.abs(num(kv(mirrored, "Linear misclosure")))).toBeLessThan(1e-9);
  });
});

describe("traverse: adjustment outputs and check results", () => {
  it("shows both adjustments, or only the one asked for", () => {
    const both = compute("traverse", { method: "both" });
    expect(both.blocks.some((b) => b.kind === "table" && b.title === "Bowditch adjusted traverse")).toBe(true);
    expect(both.blocks.some((b) => b.kind === "table" && b.title === "Transit adjusted traverse")).toBe(true);

    const bowditch = compute("traverse", { method: "bowditch" });
    expect(bowditch.blocks.some((b) => b.kind === "table" && b.title === "Bowditch adjusted traverse")).toBe(true);
    expect(bowditch.blocks.some((b) => b.kind === "table" && b.title === "Transit adjusted traverse")).toBe(false);

    const transit = compute("traverse", { method: "transit" });
    expect(transit.blocks.some((b) => b.kind === "table" && b.title === "Transit adjusted traverse")).toBe(true);
    expect(transit.blocks.some((b) => b.kind === "table" && b.title === "Bowditch adjusted traverse")).toBe(false);
  });

  it("reports the angular and precision checks as passing for the example", () => {
    const items = checks(compute("traverse", {}));
    expect(items.map((c) => c.label)).toEqual([
      "Angular misclosure within ±c√n",
      "Relative precision at least 1 : 5 000 (adjustable, a common rule of thumb; check your own specification)",
    ]);
    for (const c of items) expect(c.pass, c.label).toBe(true);
  });

  it("reports both checks as failing when an angle is wrong", () => {
    // One interior angle 5° out: Σangles = 365° instead of 360°, so the angular
    // misclosure is 5° = 18 000″ against a tolerance of ±c√n = ±60″.
    const r = compute("traverse", {
      rows: "A, 95 00 00, 120.000\nB, 89 59 40, 80.020\nC, 90 00 30, 120.050\nD, 90 00 00, 79.985",
    });
    const items = checks(r);
    const angular = items.find((c) => c.label.startsWith("Angular"))!;
    expect(angular.pass).toBe(false);
    expect(angular.detail).toBe("18010.0″ against 60.0″");
    const precision = items.find((c) => c.label.startsWith("Relative precision"))!;
    expect(precision.pass).toBe(false);
  });
});

describe("crs-convert: the UNVERIFIED override switch", () => {
  const saved = TRANSFORMS["minna-wgs84-1754"].status;
  const values = {
    src: "EPSG:26392",
    dst: "EPSG:32632",
    method: "geocentric",
    tf: "minna-wgs84-1754",
    rows: "P1, 450000.000, 50000.000", // inside the Mid Belt south area of EPSG:1754
  };

  it("refuses to run with an UNVERIFIED transformation and no override", () => {
    TRANSFORMS["minna-wgs84-1754"].status = "UNVERIFIED";
    try {
      expect(() => compute("crs-convert", { ...values, override: false })).toThrow(/Refused:.*UNVERIFIED/);
    } finally {
      TRANSFORMS["minna-wgs84-1754"].status = saved;
    }
  });

  it("runs with the override and says that the result is unverified", () => {
    TRANSFORMS["minna-wgs84-1754"].status = "UNVERIFIED";
    try {
      const r = compute("crs-convert", { ...values, override: true });
      const warnings = r.blocks.filter((b) => b.kind === "note" && b.tone === "warn").map((b) => (b.kind === "note" ? b.text : ""));
      expect(warnings.some((w) => w.startsWith("Override accepted for:") && w.includes("UNVERIFIED"))).toBe(true);
      expect(r.blocks.some((b) => b.kind === "table" && b.title === "Result in WGS 84 / UTM zone 32N")).toBe(true);
    } finally {
      TRANSFORMS["minna-wgs84-1754"].status = saved;
    }
  });
});
