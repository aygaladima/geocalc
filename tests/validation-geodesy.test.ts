// Independent validation of the geodesy and CRS calculators.
//
// Reference values are produced by scripts/validation/crs_reference.py using
// pyproj 3.7.2 (PROJ 9.5.1) and GeographicLib 2.1. They are not taken from
// GeoCalc output. See docs/VALIDATION_MATRIX.md for the tool versions and the
// exact EPSG operations used.
import { describe, expect, it } from "vitest";
import { byId } from "../src/calculators";
import { convertPoint } from "../src/lib/crs";
import { formatAngle } from "../src/lib/angles";
import type { Ctx, Result, Values } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 9,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 9) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 9),
};

function compute(id: string, values: Values = byId(id)!.example): Result {
  return byId(id)!.compute(values, ctx);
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

/** Value in a named table column for the row whose first cell is `firstCell`. */
function col(r: Result, firstCell: string, column: string): string {
  for (const b of r.blocks) {
    if (b.kind !== "table") continue;
    const index = b.columns.indexOf(column);
    if (index < 0) continue;
    const row = b.rows.find((cells) => cells[0] === firstCell);
    if (row) return row[index];
  }
  throw new Error(`column "${column}" for "${firstCell}" not found`);
}

function num(s: string): number {
  const m = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) throw new Error(`no number in "${s}"`);
  return Number(m[0]);
}

/** Number inside the parentheses of a display string such as "-37°39′10.15″ (-37.652821146°)". */
function parenNum(s: string): number {
  const m = s.match(/\((-?\d+(?:\.\d+)?)\s*°\)/);
  if (!m) throw new Error(`no parenthesised number in "${s}"`);
  return Number(m[1]);
}

describe("utm-wgs84", () => {
  // Reference: pyproj Transformer from EPSG:4326 to EPSG:32631/32632/32633.
  const expected: [string, string, number, number][] = [
    ["Lagos", "31N", 541924.301398761, 721189.217245889],
    ["Ibadan", "31N", 604515.441345951, 815591.437470892],
    ["Sokoto", "31N", 742795.462785085, 1445086.782493497],
    ["Abuja", "32N", 334598.6285731, 1001595.479238445],
    ["Enugu", "32N", 333518.937700426, 712442.736700971],
    ["Lokoja", "32N", 249996.369781315, 863124.673294615],
    ["Kano", "32N", 455574.620183656, 1326829.808424714],
    ["PortHarcourt", "32N", 279672.469612515, 532601.814192264],
    ["Yola", "33N", 224081.839734508, 1018926.823465547],
    ["Maiduguri", "33N", 299228.122702634, 1310265.188844946],
  ];

  it("converts ten Nigerian cities from WGS 84 geographic to UTM", () => {
    const r = compute("utm-wgs84", {
      ...byId("utm-wgs84")!.example,
      mode: "ll",
      rows: [
        ["Lagos", 6.5244, 3.3792],
        ["Ibadan", 7.3775, 3.947],
        ["Sokoto", 13.0622, 5.239],
        ["Abuja", 9.0579, 7.4951],
        ["Enugu", 6.4432, 7.4946],
        ["Lokoja", 7.8024, 6.733],
        ["Kano", 12.0022, 8.5919],
        ["PortHarcourt", 4.8156, 7.0134],
        ["Yola", 9.209, 12.489],
        ["Maiduguri", 11.8467, 13.157],
      ]
        .map(([n, lat, lon]) => `${n}, ${lat}, ${lon}`)
        .join("\n"),
    });
    for (const [name, zone, e, n] of expected) {
      expect(col(r, name, "Zone"), name).toBe(zone);
      expect(Math.abs(num(col(r, name, "Easting")) - e), `${name} easting`).toBeLessThan(1e-6);
      expect(Math.abs(num(col(r, name, "Northing")) - n), `${name} northing`).toBeLessThan(1e-6);
    }
  });
});

describe("crs-convert: Minna belts to WGS 84 geographic (EPSG:1168)", () => {
  // Reference: pyproj from each Minna belt (Clarke 1880 RGS) with
  // +towgs84=-92,-93,122,0,0,0,0, which is EPSG:1168 "Minna to WGS 84 (2)".
  const cases: [string, string, number, number, number, number][] = [
    ["EPSG:26391", "Lagos", 106882.325406, 279146.542539, 6.5244, 3.3792],
    ["EPSG:26391", "Ibadan", 169784.410004, 373368.1891, 7.3775, 3.947],
    ["EPSG:26391", "Sokoto", 310956.247279, 1002077.660064, 13.0622, 5.239],
    ["EPSG:26392", "Abuja", 560175.069092, 559283.491361, 9.0579, 7.4951],
    ["EPSG:26392", "Enugu", 559435.873749, 270140.06677, 6.4432, 7.4946],
    ["EPSG:26392", "Lokoja", 475758.009584, 420717.286024, 7.8024, 6.733],
    ["EPSG:26393", "Yola", 1109232.029593, 575838.046747, 9.209, 12.489],
    ["EPSG:26393", "Maiduguri", 1182013.498822, 867610.06096, 11.8467, 13.157],
  ];

  for (const [src, name, e, n, lat, lon] of cases) {
    it(`${src} ${name} -> WGS 84`, () => {
      const r = compute("crs-convert", {
        ...byId("crs-convert")!.example,
        src,
        dst: "EPSG:4326",
        method: "geocentric",
        tf: "minna-wgs84-1168",
        rows: `${name}, ${e.toFixed(6)}, ${n.toFixed(6)}`,
      });
      expect(Math.abs(num(col(r, name, "Lat (decimal °)")) - lat), `${name} latitude`).toBeLessThan(1e-8);
      expect(Math.abs(num(col(r, name, "Lon (decimal °)")) - lon), `${name} longitude`).toBeLessThan(1e-8);
    });
  }
});

describe("crs-convert: Minna belts to WGS 84 UTM (EPSG:1168)", () => {
  // Reference: pyproj from each belt with EPSG:1168 to the matching UTM zone.
  const cases: [string, string, number, number, number, number][] = [
    ["EPSG:26391", "EPSG:32631", "Lagos", 106882.325406, 279146.542539, 541924.301738892, 721189.217036286],
    ["EPSG:26391", "EPSG:32631", "Ibadan", 169784.410004, 373368.1891, 604515.441680905, 815591.437296835],
    ["EPSG:26392", "EPSG:32632", "Abuja", 560175.069092, 559283.491361, 334598.628832458, 1001595.479144795],
    ["EPSG:26392", "EPSG:32632", "Enugu", 559435.873749, 270140.06677, 333518.937935771, 712442.736537117],
    ["EPSG:26392", "EPSG:32632", "Lokoja", 475758.009584, 420717.286024, 249996.370048762, 863124.673157408],
    ["EPSG:26393", "EPSG:32633", "Yola", 1109232.029593, 575838.046747, 224081.839892294, 1018926.823401708],
    ["EPSG:26393", "EPSG:32633", "Maiduguri", 1182013.498822, 867610.06096, 299228.1228566, 1310265.188839268],
  ];

  for (const [src, dst, name, e, n, outE, outN] of cases) {
    it(`${src} ${name} -> ${dst}`, () => {
      const r = compute("crs-convert", {
        ...byId("crs-convert")!.example,
        src,
        dst,
        method: "geocentric",
        tf: "minna-wgs84-1168",
        rows: `${name}, ${e.toFixed(6)}, ${n.toFixed(6)}`,
      });
      expect(Math.abs(num(col(r, name, "Easting")) - outE), `${name} easting`).toBeLessThan(1e-6);
      expect(Math.abs(num(col(r, name, "Northing")) - outN), `${name} northing`).toBeLessThan(1e-6);
    });
  }
});

describe("geodesic-vincenty", () => {
  // Reference: GeographicLib.WGS84.Inverse on the Geoscience Australia example.
  const lat2 = -37 - 39 / 60 - 10.1561 / 3600;
  const lon2 = 143 + 55 / 60 + 35.3839 / 3600;

  it("inverse: distance and azimuths", () => {
    const r = compute("geodesic-vincenty");
    expect(Math.abs(num(kv(r, "Geodesic distance")) - 54972.2711392)).toBeLessThan(5e-4);
    // GeographicLib returns -53.131840797 deg, i.e. 306.868159203 deg.
    const fwd = 360 - 53.131840797;
    const rev = 360 - 52.826369371;
    const parse = (s: string) => {
      const m = s.match(/(\d+)°(\d+)′([\d.]+)″/)!;
      return Number(m[1]) + Number(m[2]) / 60 + Number(m[3]) / 3600;
    };
    expect(Math.abs(parse(kv(r, "Forward azimuth")) - fwd)).toBeLessThan(1e-5);
    expect(Math.abs(parse(kv(r, "Reverse azimuth")) - rev)).toBeLessThan(1e-5);
  });

  it("direct: recovers the second point from azimuth and distance", () => {
    const r = compute("geodesic-vincenty", {
      ...byId("geodesic-vincenty")!.example,
      mode: "direct",
      az: "306 52 05.37",
      dist: "54972.271",
    });
    expect(Math.abs(parenNum(kv(r, "Latitude 2")) - lat2)).toBeLessThan(1e-6);
    expect(Math.abs(parenNum(kv(r, "Longitude 2")) - lon2)).toBeLessThan(1e-6);
  });
});

describe("ellipsoid-params", () => {
  // Reference: Clarke 1880 (RGS): a = 6378249.145 m, 1/f = 293.465 (EPSG:7012).
  it("reports Clarke 1880 (RGS) and its radii at 9°04′", () => {
    const r = compute("ellipsoid-params");
    const a = 6378249.145;
    const f = 1 / 293.465;
    const b = a * (1 - f);
    const e2 = 1 - (b * b) / (a * a);
    const ep2 = (a * a - b * b) / (b * b);
    const lat = ((9 + 4 / 60) * Math.PI) / 180;
    const M = (a * (1 - e2)) / Math.pow(1 - e2 * Math.sin(lat) ** 2, 1.5);
    const N = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
    expect(Math.abs(num(kv(r, "Semi-major axis")) - a)).toBeLessThan(5e-7);
    expect(Math.abs(num(kv(r, "Inverse flattening")) - 293.465)).toBeLessThan(5e-7);
    expect(Math.abs(num(kv(r, "Semi-minor axis")) - b)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "First eccentricity")) - e2)).toBeLessThan(5e-14);
    expect(Math.abs(num(kv(r, "Second eccentricity")) - ep2)).toBeLessThan(5e-14);
    expect(Math.abs(num(kv(r, "Radius in the meridian")) - M)).toBeLessThan(5e-4);
    expect(Math.abs(num(kv(r, "Radius in the prime vertical")) - N)).toBeLessThan(5e-4);
    expect(Math.abs(num(kv(r, "Mean radius")) - Math.sqrt(M * N))).toBeLessThan(5e-4);
  });
});

describe("crs-convert: EPSG:1754, checked against the EPSG registry", () => {
  // Reference: pyproj 3.7.2 (PROJ 9.5.1, EPSG dataset v11.022), selecting the
  // operation "Minna to WGS 84 (3)" by name from EPSG:26392 -> EPSG:4326.
  // EPSG:1754 is a 7-parameter position-vector transformation valid only in
  // southern Nigeria: 4.35°E to 9.45°E, 4.22°N to 6.95°N.
  const inside: [number, number, number, number][] = [
    [450000, 50000, 4.450262446, 6.512063617],
    [600000, 200000, 5.809386367, 7.862178977],
  ];
  const values = (rows: string) => ({
    ...byId("crs-convert")!.example,
    dst: "EPSG:4326",
    tf: "minna-wgs84-1754",
    rows,
  });

  it("matches pyproj inside the area of use", () => {
    for (const [e, n, lat, lon] of inside) {
      const r = compute("crs-convert", values(`P, ${e.toFixed(3)}, ${n.toFixed(3)}`));
      const row = r.blocks.find((b) => b.kind === "table")!.rows[0];
      expect(Math.abs(num(row[1]) - lat)).toBeLessThan(5e-9); // 8 dp printed
      expect(Math.abs(num(row[2]) - lon)).toBeLessThan(5e-9);
    }
  });

  it("refuses a point west of the area of use", () => {
    // Lagos, 3.38°E: inside EPSG:1168's area but west of EPSG:1754's 4.35°E limit.
    const r = () => compute("crs-convert", values("Lagos, 103647.692445, 281900.800544"));
    expect(r).toThrow(/EPSG:1754/);
    expect(r).toThrow(/outside that area/);
  });

  it("refuses a point north of the area of use", () => {
    const r = () => compute("crs-convert", values("North, 400000.000, 700000.000"));
    expect(r).toThrow(/EPSG:1754/);
  });

  it("applies the same restriction when converting from WGS 84", () => {
    const r = () =>
      compute("crs-convert", {
        ...byId("crs-convert")!.example,
        src: "EPSG:4326",
        dst: "EPSG:26392",
        tf: "minna-wgs84-1754",
        rows: "Outside, 20.000000, 0.000000",
      });
    expect(r).toThrow(/EPSG:1754/);
  });

  it("converts from WGS 84 inside the area of use", () => {
    const r = compute("crs-convert", {
      ...byId("crs-convert")!.example,
      src: "EPSG:4326",
      dst: "EPSG:26392",
      tf: "minna-wgs84-1754",
      rows: "Inside, 4.450000, 6.510000",
    });
    const row = r.blocks.find((b) => b.kind === "table")!.rows[0];
    // The projected values differ from pyproj by up to 0.02 mm because the
    // inverse Helmert and the geodetic conversion are iterative in both
    // implementations; 0.1 mm is five times that and 10 000 times smaller than
    // the 5 m accuracy of the operation itself.
    expect(Math.abs(num(row[1]) - 449770.808704784)).toBeLessThan(1e-4);
    expect(Math.abs(num(row[2]) - 49971.58772349)).toBeLessThan(1e-4);
    // The datum shift itself, before projection, agrees to better than 0.1 mm.
    const direct = convertPoint("EPSG:4326", "EPSG:26392", "helmert", { lat: 4.45, lon: 6.51 }, "minna-wgs84-1754");
    expect(Math.abs(direct.geo.lat - 4.449366751468271)).toBeLessThan(1e-9);
    expect(Math.abs(direct.geo.lon - 6.51065174351428)).toBeLessThan(1e-9);
  });

  it("states the registry accuracy and area for both transformations", () => {
    const r1754 = compute("crs-convert", values("P, 450000.000, 50000.000"));
    expect(kv(r1754, "Accuracy / area of use")).toContain("5 m (accuracy of the operation in the EPSG registry)");
    expect(kv(r1754, "Accuracy / area of use")).toContain("Nigeria - onshore south (4.35°E to 9.45°E, 4.22°N to 6.95°N)");
    expect(kv(r1754, "Parameters")).toContain("rx = 1.875″");
    expect(kv(r1754, "Parameters")).toContain("scale = 0.032 ppm");
    const r1168 = compute("crs-convert");
    expect(kv(r1168, "Accuracy / area of use")).toContain("15 m (accuracy of the operation in the EPSG registry)");
    expect(kv(r1168, "Accuracy / area of use")).toContain("Nigeria - onshore and offshore");
  });

  it("refuses EPSG:1168 outside Nigeria as well", () => {
    const r = () =>
      compute("crs-convert", {
        ...byId("crs-convert")!.example,
        src: "EPSG:4326",
        dst: "EPSG:26391",
        rows: "Europe, 48.000000, 2.000000",
      });
    expect(r).toThrow(/EPSG:1168/);
  });
});
