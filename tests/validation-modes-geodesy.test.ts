// Closes the mode and output gaps in the geodesy and CRS calculators:
// UTM in reverse and in the southern hemisphere, convergence and point scale,
// Vincenty on all seven ellipsoids, every ellipsoid's parameters and meridian
// arc, the Molodensky method, and the Minna belts EPSG:26391/26392/26332.
//
// References: pyproj 3.7.2 (PROJ 9.5.1, EPSG dataset v11.022) for the
// projections, convergence and scale factors and for the Molodensky pipeline;
// GeographicLib 2.1 for the geodesics; the EPSG registry (proj.db) for the
// ellipsoid parameters. None of the expected values comes from GeoCalc output.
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

function compute(id: string, values: Record<string, unknown>): Result {
  return byId(id)!.compute({ ...byId(id)!.example, ...values }, ctx);
}

function num(s: string): number {
  const m = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/i);
  if (!m) throw new Error(`no number in "${s}"`);
  return Number(m[0]);
}

function lastNum(s: string): number {
  const all = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi);
  if (!all) throw new Error(`no number in "${s}"`);
  return Number(all[all.length - 1]);
}

function dmsDeg(s: string): number {
  const m = s.match(/(-?\d+)°(?:(\d+(?:\.\d+)?)′)?(?:(\d+(?:\.\d+)?)″)?/);
  if (!m) throw new Error(`no DMS in "${s}"`);
  const sign = m[1].trim().startsWith("-") ? -1 : 1;
  return sign * (Math.abs(Number(m[1])) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600);
}

function toDms(degPositive: number, seconds = 3): string {
  let d = Math.floor(degPositive);
  let rem = (degPositive - d) * 60;
  let m = Math.floor(rem);
  const s = (rem - m) * 60;
  if (s >= 60 - 0.5 * 10 ** -seconds) {
    rem = 0;
    m += 1;
  }
  if (m >= 60) {
    m -= 60;
    d += 1;
  }
  return `${d} ${m} ${s.toFixed(seconds)}`;
}

function table(r: Result, title?: string) {
  const b = r.blocks.find((x) => x.kind === "table" && (title === undefined || x.title === title));
  if (!b || b.kind !== "table") throw new Error(`table not found: ${title}`);
  return b;
}

function kv(r: Result, label: string): string {
  for (const b of r.blocks) {
    if (b.kind !== "kv") continue;
    const row = b.rows.find(([k]) => k.startsWith(label));
    if (row) return row[1];
  }
  throw new Error(`no key-value row starting "${label}"`);
}

describe("utm-wgs84: convergence, point scale, reverse and southern hemisphere", () => {
  // pyproj Proj.get_factors() on EPSG:32631 / 32632 / 32633.
  const cities: [string, number, number, string, number, number][] = [
    // name, lat, lon, zone, convergence (deg), point scale
    ["Lagos", 6.5244, 3.3792, "31", 0.043087736, 0.999621754],
    ["Ibadan", 7.3775, 3.947, "31", 0.121611741, 0.999735191],
    ["Sokoto", 13.0622, 5.239, "31", 0.506282745, 1.000329308],
    ["Abuja", 9.0579, 7.4951, "32", -0.236974351, 0.999938557],
    ["Enugu", 6.4432, 7.4946, "32", -0.168972418, 0.999943048],
    ["Lokoja", 7.8024, 6.733, "32", -0.307922169, 1.000373599],
    ["Kano", 12.0022, 8.5919, "32", -0.084865488, 0.999624417],
    ["PortHarcourt", 4.8156, 7.0134, "32", -0.166841127, 1.000200917],
    ["Yola", 9.209, 12.489, "33", -0.402106848, 1.000542225],
    ["Maiduguri", 11.8467, 13.157, "33", -0.378484, 1.000098736],
  ];
  const rows = cities.map(([n, la, lo]) => `${n}, ${la}, ${lo}`).join("\n");

  it("reports pyproj's convergence, point scale and zone", () => {
    const r = compute("utm-wgs84", { mode: "ll", zone: "", hemi: "N", rows });
    const t = table(r);
    cities.forEach(([name, , , zone, conv, scale]) => {
      const row = t.rows.find((x) => x[0] === name)!;
      expect(row[1]).toBe(`${zone}N`);
      // The table prints convergence to 5 dp and scale to 8 dp.
      expect(Math.abs(num(row[4]) - conv)).toBeLessThan(5e-6);
      expect(Math.abs(num(row[5]) - scale)).toBeLessThan(5e-9);
    });
  });

  it("converts UTM back to latitude and longitude in each zone", () => {
    // pyproj forward EPSG:4326 → EPSG:32631/32/33 at the same four cities.
    const forward: [string, string, number, number, number, number][] = [
      // name, zone, easting, northing, latitude, longitude
      ["Lagos", "31", 541924.301398761, 721189.217245889, 6.5244, 3.3792],
      ["Abuja", "32", 334598.6285731, 1001595.479238445, 9.0579, 7.4951],
      ["Kano", "32", 455574.620183656, 1326829.808424714, 12.0022, 8.5919],
      ["Maiduguri", "33", 299228.122702634, 1310265.188844946, 11.8467, 13.157],
    ];
    for (const zone of ["31", "32", "33"]) {
      const inZone = forward.filter((x) => x[1] === zone);
      if (inZone.length === 0) continue;
      const r = compute("utm-wgs84", {
        mode: "utm",
        zone,
        hemi: "N",
        rows: inZone.map(([n, , e, nn]) => `${n}, ${e.toFixed(6)}, ${nn.toFixed(6)}`).join("\n"),
      });
      const t = table(r);
      inZone.forEach(([name, , , , lat, lon]) => {
        const row = t.rows.find((x) => x[0] === name)!;
        expect(row[1]).toBe(`${zone}N`);
        // Latitude and longitude are printed to 8 dp.
        expect(Math.abs(num(row[2]) - lat)).toBeLessThan(5e-8);
        expect(Math.abs(num(row[3]) - lon)).toBeLessThan(5e-8);
      });
    }
  });

  it("applies the southern hemisphere false northing", () => {
    // pyproj inverse of EPSG:32732 / EPSG:32733.
    const cases: [string, string, number, number, number, number, number][] = [
      // name, zone, easting, northing, latitude, longitude, convergence
      ["S1", "32", 500000, 7000000, -27.122469642, 9, 0],
      ["S2", "32", 600000, 7500000, -22.603908502, 9.972936748, -0.37399],
      ["S1", "33", 500000, 7000000, -27.122469642, 15, 0],
      ["S2", "33", 600000, 7500000, -22.603908502, 15.972936748, -0.37399],
    ];
    for (const zone of ["32", "33"]) {
      const r = compute("utm-wgs84", {
        mode: "utm",
        zone,
        hemi: "S",
        rows: cases
          .filter((x) => x[1] === zone)
          .map(([n, , e, nn]) => `${n}, ${e.toFixed(6)}, ${nn.toFixed(6)}`)
          .join("\n"),
      });
      const t = table(r);
      cases.filter((x) => x[1] === zone).forEach(([name, , , , lat, lon, conv]) => {
        const row = t.rows.find((x) => x[0] === name)!;
        expect(row[1]).toBe(`${zone}S`);
        // Columns: Point, Zone, Lat, Lon, Latitude, Longitude, Convergence, Scale.
        expect(Math.abs(num(row[2]) - lat)).toBeLessThan(5e-8);
        expect(Math.abs(num(row[3]) - lon)).toBeLessThan(5e-8);
        expect(Math.abs(num(row[6]) - conv)).toBeLessThan(5e-6);
      });
    }
  });
});

describe("geodesic-vincenty on all seven ellipsoids", () => {
  // GeographicLib 2.1, Geodesic(a, 1/f), on the Geoscience Australia pair
  // (Flinders Peak → Buninyong) used in the calculator's example.
  const cases: [string, number, number, number, number, number][] = [
    // ellipsoid, distance, azimuth 1 (signed), azimuth 2 (signed), direct latitude, direct longitude
    ["wgs84", 54972.271139201, -53.131840797, -52.826369371, -37.652821138889, 143.926495527778],
    ["grs80", 54972.271139129, -53.131840798, -52.826369372, -37.652821138889, 143.926495527778],
    ["clarke1880rgs", 54972.99699539, -53.133734944, -52.828263518, -37.652821138889, 143.926495527778],
    ["clarke1866", 54972.705461869, -53.133129983, -52.827658556, -37.652821138889, 143.926495527778],
    ["bessel1841", 54965.938638619, -53.131493558, -52.826022132, -37.652821138889, 143.926495527778],
    ["airy1830", 54967.379898411, -53.13142705, -52.825955623, -37.652821138889, 143.926495527778],
    ["intl1924", 54974.372077495, -53.132331792, -52.826860365, -37.652821138889, 143.926495527778],
  ];

  it.each(cases)("%s inverse", (ell, s12, azi1, azi2) => {
    const r = compute("geodesic-vincenty", { ell, mode: "inverse" });
    // The result prints the distance to 3 dp and the azimuths to 0.001″.
    expect(Math.abs(num(kv(r, "Geodesic distance")) - s12)).toBeLessThan(5e-4);
    const norm = (a: number) => ((a % 360) + 360) % 360;
    expect(Math.abs(dmsDeg(kv(r, "Forward azimuth")) - norm(azi1))).toBeLessThan(5e-7);
    expect(Math.abs(dmsDeg(kv(r, "Reverse azimuth")) - norm(azi2))).toBeLessThan(5e-7);
  });

  it.each(cases)("%s direct", (ell, s12, azi1, azi2, lat2, lon2) => {
    const r = compute("geodesic-vincenty", {
      ell,
      mode: "direct",
      az: toDms(((azi1 % 360) + 360) % 360),
      dist: s12.toFixed(6),
    });
    // The direct result is printed as latitude/longitude in brackets as well
    // as DMS, to 9 dp.
    expect(Math.abs(lastNum(kv(r, "Latitude 2")) - lat2)).toBeLessThan(5e-9);
    expect(Math.abs(lastNum(kv(r, "Longitude 2")) - lon2)).toBeLessThan(5e-9);
    const norm = (a: number) => ((a % 360) + 360) % 360;
    expect(Math.abs(dmsDeg(kv(r, "Reverse azimuth")) - norm(azi2))).toBeLessThan(5e-7);
  });
});

describe("ellipsoid-params on all seven ellipsoids", () => {
  // Semi-major axis and inverse flattening read from the EPSG registry
  // (proj.db, EPSG dataset v11.022), table "ellipsoid".
  const registry: [string, string, number, number][] = [
    ["wgs84", "EPSG:7030", 6378137, 298.257223563],
    ["grs80", "EPSG:7019", 6378137, 298.257222101],
    ["clarke1880rgs", "EPSG:7012", 6378249.145, 293.465],
    ["clarke1866", "EPSG:7008", 6378206.4, 294.9786982138982],
    ["bessel1841", "EPSG:7004", 6377397.155, 299.1528128],
    ["airy1830", "EPSG:7001", 6377563.396, 299.3249646],
    ["intl1924", "EPSG:7022", 6378388, 297],
  ];

  it.each(registry)("%s matches the registry and the derived quantities", (ell, epsg, a, invf) => {
    const r = compute("ellipsoid-params", { ell, lat: "45 00 00" });
    expect(kv(r, "Source / status")).toContain(epsg);
    // Semi-major axis is printed as an integer; 1/f to 9 dp.
    expect(Math.abs(num(kv(r, "Semi-major axis")) - a)).toBeLessThan(5e-7);
    expect(Math.abs(num(kv(r, "Inverse flattening")) - invf)).toBeLessThan(5e-9);
    const f = 1 / invf;
    const b = a * (1 - f);
    const e2 = 1 - (b * b) / (a * a);
    const ep2 = (a * a - b * b) / (b * b);
    expect(Math.abs(num(kv(r, "Semi-minor axis")) - b)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "First eccentricity")) - e2)).toBeLessThan(5e-14); // 10 dp
    expect(Math.abs(num(kv(r, "Second eccentricity")) - ep2)).toBeLessThan(5e-14);
    // Radii of curvature at the requested latitude, from the closed forms
    // M = a(1−e²)/(1−e²sin²φ)^{3/2} and N = a/(1−e²sin²φ)^{1/2}.
    const phi = (45 * Math.PI) / 180;
    const w2 = 1 - e2 * Math.sin(phi) ** 2;
    const M = (a * (1 - e2)) / Math.pow(w2, 1.5);
    const N = a / Math.sqrt(w2);
    expect(Math.abs(num(kv(r, "Radius in the meridian")) - M)).toBeLessThan(5e-4); // 3 dp
    expect(Math.abs(num(kv(r, "Radius in the prime vertical")) - N)).toBeLessThan(5e-4);
    expect(Math.abs(num(kv(r, "Mean radius")) - Math.sqrt(M * N))).toBeLessThan(5e-4);
  });

  it.each(registry)("%s meridian arc agrees with a numerical integration of M(φ)", (ell, _epsg, a, invf) => {
    // Independent check: Simpson's rule on M(φ) = a(1−e²)/(1−e²sin²φ)^{3/2}
    // from the equator to the latitude.
    const e2 = 1 - (1 - 1 / invf) ** 2;
    const lat = (45 * Math.PI) / 180;
    const n = 4000;
    const h = lat / n;
    const m = (phi: number) => (a * (1 - e2)) / Math.pow(1 - e2 * Math.sin(phi) ** 2, 1.5);
    let sum = m(0) + m(lat);
    for (let i = 1; i < n; i++) sum += m(i * h) * (i % 2 ? 4 : 2);
    const arc = (sum * h) / 3;
    const r = compute("ellipsoid-params", { ell, lat: "45 00 00" });
    expect(Math.abs(num(kv(r, "Meridian arc")) - arc)).toBeLessThan(5e-4); // 3 dp
  });
});

describe("crs-convert: Molodensky, convergence and the Minna belts", () => {
  it("matches pyproj's standard Molodensky pipeline", () => {
    // pyproj +proj=molodensky with the Clarke 1880 (RGS) ellipsoid,
    // da = a_WGS84 − a_Clarke, df = f_WGS84 − f_Clarke, shifts −92, −93, +122,
    // run in the inverse (WGS 84 → Minna) direction to match this conversion.
    const cases: [string, number, number, number, number][] = [
      // name, latitude in, longitude in, latitude out, longitude out
      ["Abuja", 9.0579, 7.4951, 9.057643221829256, 7.495829515812123],
      ["Lagos", 6.5244, 3.3792, 6.523915294654762, 3.37999033665845],
    ];
    const r = compute("crs-convert", {
      src: "EPSG:4326",
      dst: "EPSG:4263",
      method: "molodensky",
      tf: "minna-wgs84-1168",
      rows: cases.map(([n, la, lo]) => `${n}, ${la}, ${lo}`).join("\n"),
    });
    const t = table(r);
    cases.forEach(([name, , , lat, lon]) => {
      const row = t.rows.find((x) => x[0] === name)!;
      // GeoCalc and PROJ arrange the standard Molodensky formula differently.
      // The largest difference at these two points is 5.5e-8° (about 6 mm),
      // so the tolerance is 1e-7° (about 1 cm). The transformation itself is
      // accurate to 15 m, so this is far below its own uncertainty.
      expect(Math.abs(num(row[1]) - lat)).toBeLessThan(1e-7);
      expect(Math.abs(num(row[2]) - lon)).toBeLessThan(1e-7);
    });
  });

  it("projects to the belts and reports pyproj's convergence and point scale", () => {
    // pyproj: EPSG:4326 → EPSG:26391/26392 through "Minna to WGS 84 (2)",
    // then Proj.get_factors() at the resulting Minna latitude and longitude.
    const cases: [string, string, number, number, number, number, number, number][] = [
      // target CRS, name, lat in, lon in, easting, northing, convergence, scale
      ["EPSG:26391", "Lagos", 6.5244, 3.3792, 106882.325405551, 279146.542538527, -0.127269498, 0.999939851],
      ["EPSG:26392", "Abuja", 9.0579, 7.4951, 560175.069092418, 559283.4913611, -0.158100719, 0.999900757],
    ];
    for (const [dst, name, lat, lon, e, n, conv, scale] of cases) {
      const r = compute("crs-convert", {
        src: "EPSG:4326",
        dst,
        method: "geocentric",
        tf: "minna-wgs84-1168",
        rows: `${name}, ${lat}, ${lon}`,
      });
      const t = table(r);
      expect(Math.abs(num(t.rows[0][1]) - e)).toBeLessThan(5e-7); // 9 dp
      expect(Math.abs(num(t.rows[0][2]) - n)).toBeLessThan(5e-7);
      expect(Math.abs(num(t.rows[0][5]) - conv)).toBeLessThan(5e-7); // 6 dp
      expect(Math.abs(num(t.rows[0][6]) - scale)).toBeLessThan(5e-9); // 8 dp
    }
  });

  it("converts through the Minna UTM zones EPSG:26331 and EPSG:26332", () => {
    // pyproj TransformerGroup, operation "Minna to WGS 84 (2)", both ways.
    const cases: [string, string, number, number, number, number][] = [
      // source, name, belt easting, belt northing, latitude, longitude
      ["EPSG:26331", "Lagos", 542012.491112, 721069.660715, 6.524399998, 3.379200003],
      ["EPSG:26331", "Sokoto", 742884.544602, 1444970.340232, 13.0622, 5.239000003],
      ["EPSG:26332", "Abuja", 334675.576631, 1001475.716298, 9.057899999, 7.495100002],
      ["EPSG:26332", "Kano", 455651.917809, 1326711.035513, 12.0022, 8.591900002],
    ];
    for (const [src, name, e, n, lat, lon] of cases) {
      const r = compute("crs-convert", {
        src,
        dst: "EPSG:4326",
        method: "geocentric",
        tf: "minna-wgs84-1168",
        rows: `${name}, ${e.toFixed(6)}, ${n.toFixed(6)}`,
      });
      const t = table(r);
      const row = t.rows.find((x) => x[0] === name)!;
      expect(Math.abs(num(row[1]) - lat)).toBeLessThan(5e-8);
      expect(Math.abs(num(row[2]) - lon)).toBeLessThan(5e-8);
    }
  });
});
