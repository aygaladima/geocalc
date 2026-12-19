// Independent validation of the GNSS calculators.
// Troposphere, ionosphere, baseline geometry, loop closure, time, DOP, NMEA and
// accuracy are recomputed here from their published formulas. Site calibration
// and the ECEF network adjustment are solved independently in pure Python by
// scripts/validation/lsq_reference.py; the numbers below come from that script.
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

function row(r: Result, title: string, ...firstCells: string[]): string[] {
  const b = table(r, title);
  const found = b.rows.find((c) => firstCells.every((f, i) => c[i] === f));
  if (!found) throw new Error(`row ${firstCells.join("/")} not found in ${title}`);
  return found;
}

/** Gauss-Jordan inverse of a small square matrix (used for the DOP cofactor). */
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

describe("gnss-atmosphere (troposphere)", () => {
  // Saastamoinen (1972) in the form of Davis et al. (1985); Magnus form from the WMO guide.
  const P = 957;
  const t = 27;
  const rh = 65;
  const lat = 9 + 4 / 60 + 30 / 3600;
  const h = 476;
  const elev = 35;
  const T = t + 273.15;
  const es = 6.112 * Math.exp((17.62 * t) / (243.12 + t));
  const e = (rh / 100) * es;
  const denom = 1 - 0.00266 * Math.cos((2 * lat * Math.PI) / 180) - 0.00028 * (h / 1000);
  const zhd = (0.0022768 * P) / denom;
  const zwd = 0.002277 * (1255 / T + 0.05) * e;
  const mapping = 1 / Math.sin((elev * Math.PI) / 180);
  const r = compute("gnss-atmosphere");

  it("computes the water-vapour pressures", () => {
    expect(Math.abs(num(kv(r, "Temperature T")) - T)).toBeLessThan(5e-3); // 2 dp
    expect(Math.abs(num(kv(r, "Saturation vapour pressure")) - es)).toBeLessThan(5e-4); // 3 dp
    expect(Math.abs(num(kv(r, "Water-vapour pressure")) - e)).toBeLessThan(5e-4); // 3 dp
  });

  it("computes the zenith delays", () => {
    expect(Math.abs(num(kv(r, "Zenith hydrostatic delay")) - zhd)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Zenith wet delay")) - zwd)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Zenith total delay")) - (zhd + zwd))).toBeLessThan(5e-5); // 4 dp
  });

  it("computes the slant delay with the 1/sin mapping", () => {
    expect(Math.abs(num(kv(r, "Mapping factor")) - mapping)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Slant hydrostatic")) - zhd * mapping)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Slant wet")) - zwd * mapping)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Slant total")) - (zhd + zwd) * mapping)).toBeLessThan(5e-5); // 4 dp
  });

  it("tabulates the delay against elevation", () => {
    const t90 = table(r, "Delay versus elevation (same weather, same station)");
    const elevations = [90, 75, 60, 45, 30, 20, 15, 10, 5];
    expect(t90.rows.length).toBe(elevations.length);
    for (let i = 0; i < elevations.length; i++) {
      const m = 1 / Math.sin((elevations[i] * Math.PI) / 180);
      const cells = t90.rows[i];
      expect(Math.abs(num(cells[1]) - m), `mapping at ${elevations[i]}°`).toBeLessThan(5e-4); // 3 dp
      expect(Math.abs(num(cells[2]) - zhd * m), `hydrostatic at ${elevations[i]}°`).toBeLessThan(5e-4); // 3 dp
      expect(Math.abs(num(cells[3]) - zwd * m), `wet at ${elevations[i]}°`).toBeLessThan(5e-4); // 3 dp
      expect(Math.abs(num(cells[4]) - (zhd + zwd) * m), `total at ${elevations[i]}°`).toBeLessThan(5e-4); // 3 dp
    }
  });

  it("passes its three range checks", () => {
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items.length).toBe(3);
    for (const c of check.items) expect(c.pass, c.label).toBe(true);
  });
});

describe("gnss-atmosphere (Klobuchar ionosphere)", () => {
  // IS-GPS-200 section 20.3.3.5.2.5, angles in semicircles.
  const alpha = [0.1118e-7, -0.7451e-8, -0.5961e-7, 0.1192e-6];
  const beta = [0.1167e6, -0.2294e6, -0.1311e6, 0.1049e7];
  const lat = 6 + 27 / 60;
  const lon = 3 + 24 / 60;
  const az = 60;
  const el = 35;
  const gpsTime = 13 * 3600;
  const r = compute("gnss-atmosphere", { ...byId("gnss-atmosphere")!.example, mode: "iono" });

  const E = el / 180;
  const psi = 0.0137 / (E + 0.11) - 0.022;
  const phiI = lat / 180 + psi * Math.cos((az * Math.PI) / 180);
  const lambdaI = lon / 180 + (psi * Math.sin((az * Math.PI) / 180)) / Math.cos(phiI * Math.PI);
  const phiM = phiI + 0.064 * Math.cos((lambdaI - 1.617) * Math.PI);
  const localTime = (((43200 * lambdaI + gpsTime) % 86400) + 86400) % 86400;
  const poly = (c: number[], x: number) => c[0] + c[1] * x + c[2] * x * x + c[3] * x * x * x;
  const amp = Math.max(poly(alpha, phiM), 0);
  const per = Math.max(poly(beta, phiM), 72000);
  const x = (2 * Math.PI * (localTime - 50400)) / per;
  const F = 1 + 16 * Math.pow(0.53 - E, 3);
  const delayS = F * (5e-9 + amp * (1 - (x * x) / 2 + (x ** 4) / 24));
  const delayM = delayS * 299792458;

  it("computes the L1 and L2 slant delays", () => {
    expect(Math.abs(num(kv(r, "Slant delay on L1 (nanoseconds)")) - delayS * 1e9)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Slant delay on L1 (metres)")) - delayM)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Same model scaled to L2")) - delayM * (1575.42 / 1227.6) ** 2)).toBeLessThan(5e-5); // 4 dp
    expect(kv(r, "Model branch")).toBe("Daytime half-cosine (|x| < 1.57)");
  });

  it("reports the intermediate values", () => {
    expect(Math.abs(dms(kv(r, "Earth-centred angle")) - psi * 180)).toBeLessThan(5e-4); // 1 dp of arc
    expect(Math.abs(dms(kv(r, "Pierce-point latitude")) - phiI * 180)).toBeLessThan(5e-4);
    expect(Math.abs(dms(kv(r, "Pierce-point longitude")) - lambdaI * 180)).toBeLessThan(5e-4);
    expect(Math.abs(dms(kv(r, "Geomagnetic latitude")) - phiM * 180)).toBeLessThan(5e-4);
    expect(Math.abs(num(kv(r, "Amplitude AMP")) - amp)).toBeLessThan(5e-13); // 4 significant digits
    expect(Math.abs(num(kv(r, "Period PER")) - per)).toBeLessThan(0.05); // 1 dp
    expect(Math.abs(num(kv(r, "Phase x")) - x)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Obliquity factor")) - F)).toBeLessThan(5e-6); // 5 dp
    const [hh, mm, ss] = kv(r, "Local time at pierce point").split(":").map(Number);
    expect(Math.abs(hh * 3600 + mm * 60 + ss - localTime)).toBeLessThan(1); // shown to the second
  });

  it("tabulates the delay through the day", () => {
    const t = table(r, "Delay through the day (same satellite direction)");
    expect(t.rows.length).toBe(24); // one row per hour, 00:00 to 23:00
    // The night value is F × 5 ns; the peak is near 14:00 local time at the pierce point.
    const night = F * 5e-9 * 299792458;
    const midday = t.rows[13];
    expect(Math.abs(num(midday[2]) - delayS * 1e9)).toBeLessThan(5e-3); // 3 dp
    expect(Math.abs(num(t.rows[0][3]) - night)).toBeLessThan(5e-4); // 3 dp
    expect(Math.abs(num(midday[3]) - delayM)).toBeLessThan(5e-4); // 3 dp
  });
});

describe("gnss-baseline", () => {
  const lat = 9.0579;
  const lon = 7.4951;
  const phi = (lat * Math.PI) / 180;
  const lam = (lon * Math.PI) / 180;
  const rot = [
    [-Math.sin(lam), Math.cos(lam), 0],
    [-Math.sin(phi) * Math.cos(lam), -Math.sin(phi) * Math.sin(lam), Math.cos(phi)],
    [Math.cos(phi) * Math.cos(lam), Math.cos(phi) * Math.sin(lam), Math.sin(phi)],
  ];
  const baselines: [string, number, number, number][] = [
    ["BM-Garki", -280.6214, 1224.2553, 822.29],
    ["BM-Wuse", 51.6762, -2323.9151, 1523.5452],
    ["BM-Maitama", 15.2032, 4158.0091, -3334.1165],
  ];
  const r = compute("gnss-baseline");

  it("rotates the ECEF vectors into the local frame", () => {
    for (const [name, dx, dy, dz] of baselines) {
      const d = [dx, dy, dz];
      const enu = rot.map((rowM) => rowM.reduce((s, c, i) => s + c * d[i], 0));
      const cells = row(r, "Baselines in the local frame (m)", name);
      expect(Math.abs(num(cells[4]) - enu[0]), `${name} dE`).toBeLessThan(5e-10); // 9 dp
      expect(Math.abs(num(cells[5]) - enu[1]), `${name} dN`).toBeLessThan(5e-10); // 9 dp
      expect(Math.abs(num(cells[6]) - enu[2]), `${name} dU`).toBeLessThan(5e-10); // 9 dp
    }
  });

  it("computes slope, horizontal distance, azimuth and vertical angle", () => {
    for (const [name, dx, dy, dz] of baselines) {
      const d = [dx, dy, dz];
      const enu = rot.map((rowM) => rowM.reduce((s, c, i) => s + c * d[i], 0));
      const horizontal = Math.hypot(enu[0], enu[1]);
      const cells = row(r, "Baselines in the local frame (m)", name);
      expect(Math.abs(num(cells[7]) - Math.hypot(horizontal, enu[2])), `${name} slope`).toBeLessThan(5e-10);
      expect(Math.abs(num(cells[8]) - horizontal), `${name} horizontal`).toBeLessThan(5e-10);
      expect(Math.abs(dms(cells[9]) - ((Math.atan2(enu[0], enu[1]) * 180) / Math.PI + 360) % 360), `${name} azimuth`).toBeLessThan(1e-6);
      expect(Math.abs(dms(cells[10]) - (Math.atan2(enu[2], horizontal) * 180) / Math.PI), `${name} vertical angle`).toBeLessThan(1e-6);
    }
  });

  it("reports the precision in ppm and as a + b ppm", () => {
    const sigmas: [string, number, number][] = [["BM-Garki", 4, 8], ["BM-Wuse", 4, 8], ["BM-Maitama", 5, 10]];
    for (const [name, sh, sv] of sigmas) {
      const cells = row(r, "Baseline precision", name);
      // Length comes from the geometry table; recompute it independently.
      const d = baselines.find((b) => b[0] === name)!;
      const enu = rot.map((rowM) => rowM.reduce((s, c, i) => s + c * d[i + 1], 0));
      const length = Math.hypot(...enu);
      expect(Math.abs(num(cells[1]) - sh), `${name} sigma horizontal`).toBeLessThan(0.05); // 1 dp
      expect(Math.abs(num(cells[2]) - (sh / length) * 1000), `${name} ppm horizontal`).toBeLessThan(0.005); // 2 dp
      expect(Math.abs(num(cells[4]) - sv), `${name} sigma vertical`).toBeLessThan(0.05);
      expect(Math.abs(num(cells[5]) - (sv / length) * 1000), `${name} ppm vertical`).toBeLessThan(0.005);
      // "3.0 mm + 1.76 ppm": b = sqrt(sigma² − a²) / length.
      const a = 3;
      expect(Math.abs(num(cells[3].split("+")[1]) - (Math.sqrt(sh * sh - a * a) / length) * 1000), `${name} b horizontal`).toBeLessThan(0.005);
      expect(Math.abs(num(cells[6].split("+")[1]) - (Math.sqrt(sv * sv - a * a) / length) * 1000), `${name} b vertical`).toBeLessThan(0.005);
    }
  });
});

describe("gnss-loop-closure", () => {
  const r = compute("gnss-loop-closure");
  // The third row runs P1 → P3 against the loop, so it is reversed.
  const legs: [string, string, number, number, number][] = [
    ["P1", "P2", 332.3035, -3548.1731, 701.2465],
    ["P2", "P3", -36.4757, 6481.9272, -4857.6559],
    ["P3", "P1", -295.8289, -2933.7579, 4156.4065],
  ];
  const wx = legs.reduce((s, l) => s + l[2], 0);
  const wy = legs.reduce((s, l) => s + l[3], 0);
  const wz = legs.reduce((s, l) => s + l[4], 0);
  const linear = Math.hypot(wx, wy, wz);
  const length = legs.reduce((s, l) => s + Math.hypot(l[2], l[3], l[4]), 0);

  it("reports the misclosure and the closure ratio", () => {
    expect(Math.abs(num(kv(r, "Misclosure in X")) - wx)).toBeLessThan(5e-5); // 4 dp
    expect(Math.abs(num(kv(r, "Misclosure in Y")) - wy)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "Misclosure in Z")) - wz)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "Linear misclosure")) - linear)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "Loop length")) - length)).toBeLessThan(5e-9); // 9 dp
    expect(Math.abs(num(kv(r, "Closure (ppm)")) - (linear / length) * 1e6)).toBeLessThan(0.005); // 2 dp
  });

  it("lists the baselines as used, with the reversed row marked", () => {
    const t = table(r, "Baselines as used");
    expect(t.rows.length).toBe(3);
    expect(t.rows[2][2]).toBe("yes");
    expect(Math.abs(num(t.rows[2][6]) - Math.hypot(...legs[2].slice(2) as number[]))).toBeLessThan(5e-9);
  });

  it("checks the closure against the stated tolerance", () => {
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items[0].pass).toBe(true);
  });
});

describe("gnss-time", () => {
  const r = compute("gnss-time");
  // Independent date arithmetic with the platform calendar (leap seconds added by hand).
  const utcMs = Date.UTC(2026, 11, 5, 14, 30, 15);
  const epochMs = Date.UTC(1980, 0, 6, 0, 0, 0);
  const secondsSinceEpoch = (utcMs - epochMs) / 1000 + 18; // GPS − UTC = 18 s on this date
  const week = Math.floor(secondsSinceEpoch / 604800);
  const tow = secondsSinceEpoch - week * 604800;
  const mjd = utcMs / 86400000 + 40587;

  it("converts UTC to GPS and TAI with the stated leap seconds", () => {
    expect(kv(r, "UTC")).toBe("2026-12-05 14:30:15.000");
    expect(kv(r, "GPS time")).toBe("2026-12-05 14:30:33.000");
    expect(kv(r, "TAI")).toBe("2026-12-05 14:30:52.000");
    expect(kv(r, "TAI − UTC (s)")).toBe("37");
    expect(kv(r, "GPS − UTC (s)")).toBe("18");
    expect(kv(r, "TAI − GPS (s, exact)")).toBe("19");
  });

  it("computes the numeric time forms", () => {
    expect(Math.abs(num(kv(r, "Julian Date")) - (mjd + 2400000.5))).toBeLessThan(5e-7); // 6 dp
    expect(Math.abs(num(kv(r, "Modified Julian Date")) - mjd)).toBeLessThan(5e-7);
    expect(kv(r, "Year and day of year")).toBe("2026, day 339");
    expect(Math.abs(num(kv(r, "Seconds since GPS epoch")) - secondsSinceEpoch)).toBeLessThan(5e-4); // 3 dp
    expect(num(kv(r, "GPS week (full)"))).toBe(week);
    expect(num(kv(r, "GPS week modulo 1024"))).toBe(week % 1024);
    expect(num(kv(r, "Week rollovers completed"))).toBe(Math.floor(week / 1024));
    expect(Math.abs(num(kv(r, "Time of week")) - tow)).toBeLessThan(5e-4);
    expect(num(kv(r, "Day of GPS week"))).toBe(6);
  });

  it("accepts every input mode and returns the same instant", () => {
    const cases: [string, string][] = [
      ["gps", "2026-12-05 14:30:33"],
      ["tai", "2026-12-05 14:30:52"],
      ["doy", "2026 339 14:30:15"],
      ["week", "2447 570633"],
    ];
    for (const [mode, value] of cases) {
      const res = compute("gnss-time", { ...byId("gnss-time")!.example, mode, value, roll: "0" });
      expect(kv(res, "UTC"), mode).toBe("2026-12-05 14:30:15.000");
    }
    // JD and MJD carry only milliseconds, so they round to 14:30:14.976.
    for (const [mode, value] of [["jd", "2461380.104340"], ["mjd", "61379.604340"]] as [string, string][]) {
      const res = compute("gnss-time", { ...byId("gnss-time")!.example, mode, value, roll: "0" });
      expect(kv(res, "UTC"), mode).toBe("2026-12-05 14:30:14.976");
    }
  });
});

describe("gnss-dop", () => {
  const r = compute("gnss-dop");
  // Design matrix rows: [-cos(el) sin(az), -cos(el) cos(az), -sin(el), 1].
  const sats: [string, number, number][] = [
    ["G05", 35, 62], ["G12", 118, 41], ["G19", 204, 27], ["G25", 281, 55],
    ["G30", 330, 18], ["E04", 160, 72], ["E11", 75, 33],
  ];
  const A = sats.map(([, az, el]) => {
    const a = (az * Math.PI) / 180;
    const e = (el * Math.PI) / 180;
    return [-Math.cos(e) * Math.sin(a), -Math.cos(e) * Math.cos(a), -Math.sin(e), 1];
  });
  const ata = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => A.reduce((s, rowA) => s + rowA[i] * rowA[j], 0)));
  const Q = inverse(ata);

  it("computes the dilution of precision from the design matrix", () => {
    const hdop = Math.sqrt(Q[0][0] + Q[1][1]);
    const vdop = Math.sqrt(Q[2][2]);
    const pdop = Math.sqrt(Q[0][0] + Q[1][1] + Q[2][2]);
    const tdop = Math.sqrt(Q[3][3]);
    const gdop = Math.sqrt(Q[0][0] + Q[1][1] + Q[2][2] + Q[3][3]);
    expect(Math.abs(num(kv(r, "GDOP")) - gdop)).toBeLessThan(0.005); // 2 dp
    expect(Math.abs(num(kv(r, "PDOP")) - pdop)).toBeLessThan(0.005);
    expect(Math.abs(num(kv(r, "HDOP")) - hdop)).toBeLessThan(0.005);
    expect(Math.abs(num(kv(r, "VDOP")) - vdop)).toBeLessThan(0.005);
    expect(Math.abs(num(kv(r, "TDOP")) - tdop)).toBeLessThan(0.005);
    expect(num(kv(r, "Satellites used"))).toBe(7);
    expect(kv(r, "Below the mask")).toBe("R07 (8.0°)");
  });
});

describe("nmea-decoder", () => {
  const r = compute("nmea-decoder");
  const lines = byId("nmea-decoder")!.example.text.split("\n");
  const checksum = (s: string): string => {
    const body = s.slice(1, s.indexOf("*"));
    let x = 0;
    for (let i = 0; i < body.length; i++) x ^= body.charCodeAt(i);
    return x.toString(16).toUpperCase().padStart(2, "0");
  };

  it("checks the checksum of every sentence", () => {
    const t = table(r, "Sentences");
    expect(t.rows.length).toBe(lines.length);
    for (let i = 0; i < lines.length; i++) {
      const computed = checksum(lines[i]);
      expect(t.rows[i][4], `line ${i + 1} computed`).toBe(computed);
      expect(t.rows[i][2], `line ${i + 1} verdict`).toBe(computed === t.rows[i][3] ? "Passes" : "Fails");
    }
    // The eighth sentence carries a wrong checksum (00 instead of 7D).
    expect(t.rows[7][2]).toBe("Fails");
    expect(t.rows[7][4]).toBe("7D");
  });

  it("decodes the position, time and fix fields", () => {
    const lat = 6 + 31.464 / 60;
    const lon = 3 + 22.752 / 60;
    const fields = table(r, "Decoded fields").rows;
    const find = (line: string, field: string) => fields.find((f) => f[0] === line && f[2] === field)?.[3];
    expect(find("1", "UTC time")).toBe("09:27:50.00 UTC");
    expect(Math.abs(num(find("1", "Latitude (deg)")!) - lat)).toBeLessThan(5e-9); // 8 dp
    expect(Math.abs(num(find("1", "Longitude (deg)")!) - lon)).toBeLessThan(5e-9);
    expect(find("1", "Fix quality")).toBe("4 = RTK fixed [UNVERIFIED]");
    expect(find("1", "Satellites used")).toBe("12");
    expect(find("2", "Date")).toBe("05-12-26 (DD-MM-YY)");
    expect(find("5", "PDOP")).toBe("1.3");
    expect(find("6", "Satellites in view")).toBe("08");
    expect(find("8", "Fix quality")).toBe("1 = GPS fix (SPS) [UNVERIFIED]");
  });

  it("lists the positions of the sentences that carry one", () => {
    const t = table(r, "Positions");
    expect(t.rows.length).toBe(4);
    expect(t.rows.map((c) => c[1])).toEqual(["GGA", "RMC", "GLL", "GGA"]);
    expect(Math.abs(num(t.rows[3][3]) - (6 + 31.4641 / 60))).toBeLessThan(5e-9);
    expect(Math.abs(num(t.rows[3][5]) - 38.5)).toBeLessThan(5e-9);
  });
});

describe("gnss-accuracy", () => {
  const r = compute("gnss-accuracy");
  const modes: [string, number, number, number, number, number, number][] = [
    // name, ah, bh, av, bv, t0, k
    ["Static (EXAMPLE)", 3, 0.5, 5, 0.5, 20, 2],
    ["Rapid static (EXAMPLE)", 5, 0.5, 10, 0.5, 8, 1],
    ["RTK (EXAMPLE)", 8, 1, 15, 1, 1, 0],
    ["PPK (EXAMPLE)", 8, 1, 15, 1, 3, 0],
    ["PPP (EXAMPLE)", 10, 0, 20, 0, 30, 0],
  ];

  it("computes sigma, the 95 % values and the minimum time", () => {
    const L = 12;
    const t = table(r, "Expected accuracy at 12.00 km");
    for (const [name, ah, bh, av, bv, t0, k] of modes) {
      const cells = t.rows.find((c) => c[0] === name)!;
      const sh = Math.sqrt(ah * ah + (bh * L) ** 2);
      const sv = Math.sqrt(av * av + (bv * L) ** 2);
      expect(Math.abs(num(cells[1]) - sh), `${name} sigma h`).toBeLessThan(0.05); // 1 dp
      expect(Math.abs(num(cells[2]) - 2.4477 * sh), `${name} 95% h`).toBeLessThan(0.05);
      expect(Math.abs(num(cells[3]) - sv), `${name} sigma v`).toBeLessThan(0.05);
      expect(Math.abs(num(cells[4]) - 1.96 * sv), `${name} 95% v`).toBeLessThan(0.05);
      expect(Math.abs(num(cells[5]) - (t0 + k * L)), `${name} minimum time`).toBeLessThan(0.5);
    }
  });

  it("checks the planned session against the minimum time", () => {
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items.length).toBe(5);
    for (const c of check.items) expect(c.pass, c.label).toBe(true);
  });
});

describe("gnss-calibration", () => {
  // Reference: scripts/validation/lsq_reference.py, pure-Python least squares.
  const r = compute("gnss-calibration");

  it("fits the four-parameter similarity", () => {
    expect(Math.abs(num(kv(r, "Scale")) - 1.00011976)).toBeLessThan(5e-9); // 8 dp
    expect(Math.abs(num(kv(r, "Scale − 1 (ppm)")) - 119.8)).toBeLessThan(0.05); // 1 dp
    expect(Math.abs(dms(kv(r, "Rotation")) - 0.12038631)).toBeLessThan(5e-6); // 3 dp of arc
    expect(Math.abs(num(kv(r, "Translation E")) - -310249.36)).toBeLessThan(5e-4); // 3 dp
    expect(Math.abs(num(kv(r, "Translation N")) - -884120.539)).toBeLessThan(5e-4);
    expect(Math.abs(num(kv(r, "a = scale × cos(rotation)")) - 1.0001175548)).toBeLessThan(5e-11); // 10 dp
    expect(Math.abs(num(kv(r, "b = scale × sin(rotation)")) - 0.0021013876)).toBeLessThan(5e-11);
  });

  it("fits the plane height model and reports the residuals", () => {
    expect(Math.abs(num(kv(r, "a (shift at centre)")) - -28.3432)).toBeLessThan(5e-5); // 6 dp
    expect(Math.abs(num(kv(r, "b (slope in E")) - 0.03248)).toBeLessThan(5e-7);
    expect(Math.abs(num(kv(r, "c (slope in N")) - -0.012679)).toBeLessThan(5e-7);
    const residuals: [string, number, number, number][] = [
      ["CP1", -0.0029, -0.006, 0.0009],
      ["CP2", 0.0088, 0.0068, -0.0045],
      ["CP3", -0.0072, -0.0051, 0.0002],
      ["CP4", 0.007, 0.003, -0.0037],
      ["CP5", -0.0058, 0.0012, 0.0071],
    ];
    const residualTable = table(r, "Residuals (local − fitted), metres");
    for (const [point, ve, vn, vh] of residuals) {
      const cells = residualTable.rows.find((c) => c[0].startsWith(point))!;
      expect(Math.abs(num(cells[1]) - ve), `${point} vE`).toBeLessThan(5e-5); // 4 dp
      expect(Math.abs(num(cells[2]) - vn), `${point} vN`).toBeLessThan(5e-5);
      expect(Math.abs(num(cells[3]) - vh), `${point} vH`).toBeLessThan(5e-5);
    }
    expect(Math.abs(num(kv(r, "RMS E (m)")) - 0.0066)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "RMS N (m)")) - 0.0049)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "RMS horizontal (m)")) - 0.0082)).toBeLessThan(5e-5);
    expect(Math.abs(num(kv(r, "RMS H (m)")) - 0.0041)).toBeLessThan(5e-5);
    expect(kv(r, "Worst horizontal")).toBe("CP2, 0.0112 m");
    expect(kv(r, "Worst height")).toBe("CP5, 0.0071 m");
  });
});

describe("gnss-network", () => {
  // Reference: scripts/validation/lsq_reference.py (ECEF linear adjustment, sigma = 5 mm).
  const r = compute("gnss-network");

  it("reports the counts and the variance factor", () => {
    expect(kv(r, "Observations")).toBe("21");
    expect(kv(r, "Unknowns")).toBe("9");
    expect(kv(r, "Degrees of freedom")).toBe("12");
    expect(Math.abs(num(kv(r, "A-posteriori variance factor")) - 0.435)).toBeLessThan(5e-4); // 3 dp
    expect(Math.abs(num(kv(r, "s₀")) - 0.66)).toBeLessThan(5e-4);
    expect(kv(r, "Mode")).toBe("constrained");
  });

  it("adjusts the free stations and keeps the fixed ones", () => {
    const expected: [string, number, number, number, number, number, number][] = [
      // station, X, Y, Z, lat, lon, h
      ["P1", 6245488.6907, 822951.9864, 998384.0006, 9.065409973, 7.506472787, 488.7755],
      ["P2", 6245820.9983, 819403.8188, 999085.2488, 9.071860148, 7.474082076, 467.9079],
      ["P3", 6245784.5215, 825885.7423, 994227.59, 9.027337683, 7.532573271, 504.0335],
    ];
    for (const [station, x, y, z, lat, lon, h] of expected) {
      const cells = row(r, "Adjusted coordinates", station);
      expect(cells[1]).toBe("no");
      expect(Math.abs(num(cells[2]) - x), `${station} X`).toBeLessThan(5e-5); // 4 dp
      expect(Math.abs(num(cells[3]) - y), `${station} Y`).toBeLessThan(5e-5);
      expect(Math.abs(num(cells[4]) - z), `${station} Z`).toBeLessThan(5e-5);
      expect(Math.abs(dms(cells[5]) - lat), `${station} latitude`).toBeLessThan(5e-7); // 3 dp of arc
      expect(Math.abs(dms(cells[6]) - lon), `${station} longitude`).toBeLessThan(5e-7);
      expect(Math.abs(num(cells[7]) - h), `${station} height`).toBeLessThan(5e-5);
    }
    for (const fixed of ["CORS1", "CORS2"]) {
      expect(row(r, "Adjusted coordinates", fixed)[1]).toBe("yes");
    }
  });

  it("reports the precision in the local frame", () => {
    const expected: [string, number, number, number, number, number][] = [
      // station, sigmaE, sigmaN, sigmaU, ellipse a, vertical 95 %
      ["P1", 2.9, 2.9, 2.9, 7.1, 5.7],
      ["P2", 3.4, 3.4, 3.4, 8.3, 6.6],
      ["P3", 3.4, 3.4, 3.4, 8.3, 6.6],
    ];
    for (const [station, se, sn, su, a, v95] of expected) {
      const cells = row(r, "Precision in the local east-north-up frame (from the stated σ), mm", station);
      expect(Math.abs(num(cells[1]) - se), `${station} sigma E`).toBeLessThan(0.05); // 1 dp
      expect(Math.abs(num(cells[2]) - sn), `${station} sigma N`).toBeLessThan(0.05);
      expect(Math.abs(num(cells[3]) - su), `${station} sigma U`).toBeLessThan(0.05);
      expect(Math.abs(num(cells[4]) - a), `${station} ellipse a`).toBeLessThan(0.05);
      expect(Math.abs(num(cells[7]) - v95), `${station} vertical 95%`).toBeLessThan(0.05);
    }
  });

  it("computes the residuals in millimetres", () => {
    const expected: [string, number, number, number][] = [
      ["CORS1 → P1", -4.95, -1.68, 3.21],
      ["CORS1 → P2", 5.09, 1.15, -3.87],
      ["P1 → P2", -1.15, 0.43, 1.62],
      ["P2 → P3", 3.94, 1.58, -2.24],
      ["CORS2 → P3", -2.73, -0.88, 1.77],
      ["CORS2 → P1", 2.59, 1.41, -1.11],
      ["P1 → P3", -1.21, -0.69, 0.48],
    ];
    for (const [baseline, vx, vy, vz] of expected) {
      const cells = row(r, "Residuals (mm) and normalised residuals v/σ", baseline);
      expect(Math.abs(num(cells[1]) - vx), `${baseline} vX`).toBeLessThan(0.005); // 2 dp
      expect(Math.abs(num(cells[2]) - vy), `${baseline} vY`).toBeLessThan(0.005);
      expect(Math.abs(num(cells[3]) - vz), `${baseline} vZ`).toBeLessThan(0.005);
    }
  });

  it("passes the global test with Wilson–Hilferty limits for 12 degrees of freedom", () => {
    const check = r.blocks.find((b) => b.kind === "checks");
    if (!check || check.kind !== "checks") throw new Error("no checks block");
    expect(check.items.length).toBe(1);
    expect(check.items[0].pass).toBe(true);
    // The calculator uses the Wilson–Hilferty approximation above 10 degrees of
    // freedom; at 12 dof it gives 4.38 against the exact 4.404 (0.5 % low).
    const label = check.items[0].label;
    const wh = (z: number) => 12 * Math.pow(1 - 2 / (9 * 12) + z * Math.sqrt(2 / (9 * 12)), 3);
    expect(Math.abs(num(label.split("between ")[1].split(" and ")[0]) - wh(-1.959964))).toBeLessThan(0.005);
    expect(Math.abs(num(label.split(" and ")[1].split(" (")[0]) - wh(1.959964))).toBeLessThan(0.005);
  });
});
