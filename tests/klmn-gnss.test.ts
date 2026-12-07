import { describe, expect, it } from "vitest";
import { UserError } from "../src/lib/angles";
import { makeCtx } from "./ctx-klmn";
import { ELLIPSOIDS, ecefToGeodetic, geodeticToEcef } from "../src/lib/geodesy";
import { chiSquareLimits95, K95_2D } from "../src/lib/lsq";
import { GNSS_CALCULATORS } from "../src/calculators/gnss";
import {
  adjustNetwork, baselineGeometry, baselinePrecision, dop, ecefDeltaToEnu, enuMatrix, loopClosure, modeAccuracy, siteCalibration,
  type CalPoint,
} from "../src/lib/gnss";
import { allForms, parseCalendar, parseLeapTable, taiFromGpsCalendar, taiFromGpsWeek, taiFromMjd, taiToUtc, utcToTai, LEAP_SECOND_TABLE, daysFromCivil } from "../src/lib/gnss-time";
import { makeSentence, nmeaChecksum, nmeaCoordToDeg, parseNmeaLine, parseNmeaText } from "../src/lib/gnss-nmea";

const ctx = makeCtx(3, "dms");
const calc = (id: string) => GNSS_CALCULATORS.find((c) => c.id === id)!;
const T = LEAP_SECOND_TABLE;
const utc = (s: string) => utcToTai(parseCalendar(s, "t"), T);

describe("ECEF to local frame", () => {
  // Hand calculation: at lat 0, lon 0, ECEF X is up, Y is east, Z is north. dX=10, dY=20, dZ=30 gives E=20, N=30, U=10.
  it("equator / Greenwich hand case", () => {
    const r = ecefDeltaToEnu(0, 0, [10, 20, 30]);
    expect(r.e).toBeCloseTo(20, 12);
    expect(r.n).toBeCloseTo(30, 12);
    expect(r.u).toBeCloseTo(10, 12);
  });
  // At the north pole (lat 90, lon 0): E = dY, N = -dX, U = dZ.
  it("north pole hand case", () => {
    const r = ecefDeltaToEnu(90, 0, [10, 20, 30]);
    expect(r.e).toBeCloseTo(20, 9);
    expect(r.n).toBeCloseTo(-10, 9);
    expect(r.u).toBeCloseTo(30, 9);
  });
  it("rotation is orthonormal", () => {
    const R = enuMatrix(9.0579, 7.4951);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const d = R[i].reduce((s, v, k) => s + v * R[j][k], 0);
      expect(d).toBeCloseTo(i === j ? 1 : 0, 14);
    }
  });
  // Round trip: build the ECEF delta from a known local offset with the transpose, then recover it.
  it("round trip through two geodetic points", () => {
    const el = ELLIPSOIDS.wgs84;
    const a = geodeticToEcef(el, 9.0579, 7.4951, 476.2);
    const R = enuMatrix(9.0579, 7.4951);
    const d = [0, 1, 2].map((j) => R[0][j] * 1250.4 + R[1][j] * 830.7 + R[2][j] * 12.4);
    const b = { x: a.x + d[0], y: a.y + d[1], z: a.z + d[2] };
    const back = ecefToGeodetic(el, a);
    expect(back.lat).toBeCloseTo(9.0579, 9);
    expect(back.h).toBeCloseTo(476.2, 5);
    const g = baselineGeometry(9.0579, 7.4951, b.x - a.x, b.y - a.y, b.z - a.z);
    expect(g.e).toBeCloseTo(1250.4, 8);
    expect(g.n).toBeCloseTo(830.7, 8);
    expect(g.u).toBeCloseTo(12.4, 8);
    expect(g.slope).toBeCloseTo(Math.hypot(1250.4, 830.7, 12.4), 8);
  });
  it("azimuth and vertical angle at 0, 90, 180, 270 degrees", () => {
    expect(baselineGeometry(0, 0, 0, 100, 0).azimuthDeg).toBeCloseTo(90, 9);
    expect(baselineGeometry(0, 0, 0, 0, 100).azimuthDeg).toBeCloseTo(0, 9);
    expect(baselineGeometry(0, 0, 0, 0, -100).azimuthDeg).toBeCloseTo(180, 9);
    expect(baselineGeometry(0, 0, 0, -100, 0).azimuthDeg).toBeCloseTo(270, 9);
    expect(baselineGeometry(0, 0, 100, 0, 0).verticalAngleDeg).toBeCloseTo(90, 9);
  });
  it("zero baseline and bad latitude give plain sentences", () => {
    expect(() => baselineGeometry(9, 7, 0, 0, 0)).toThrow(/zero length/);
    expect(() => baselineGeometry(95, 7, 1, 2, 3)).toThrow(UserError);
  });
  // Hand calculation: 10 mm over 2000 m = 10 / 2 km = 5 ppm. With a = 6 mm: b = sqrt(100 - 36) / 2 = 4 ppm.
  it("precision in ppm and a + b ppm", () => {
    expect(baselinePrecision(10, 2000).ppm).toBeCloseTo(5, 12);
    expect(baselinePrecision(10, 2000, 6).b).toBeCloseTo(4, 12);
    expect(baselinePrecision(4, 2000, 6).b).toBe(0);
  });
  it("calculator reports a bad row by line number", () => {
    const bad = { ...calc("gnss-baseline").example, rows: "A, 1, 2, 3\nB, 1, abc, 3" };
    expect(() => calc("gnss-baseline").compute(bad, ctx)).toThrow(/Line 2: ΔY "abc" is not a number/);
  });
});

describe("loop closure", () => {
  const rows = (arr: [string, string, number, number, number, boolean?][]) => arr.map((r, i) => ({ line: i + 1, from: r[0], to: r[1], dx: r[2], dy: r[3], dz: r[4], flagR: !!r[5] }));
  // Hand calculation: wX = 100 + 50 - 150.003 = -0.003; wY = 0; wZ = 0.004 -> linear 0.005 m. Length = 100 + 50 + 150.003 = 300.003 (only X).
  it("hand case", () => {
    const r = loopClosure(rows([["A", "B", 100, 0, 0], ["B", "C", 50, 0, 0.004], ["C", "A", -150.003, 0, 0]]), false);
    expect(r.wx).toBeCloseTo(-0.003, 12);
    expect(r.wz).toBeCloseTo(0.004, 12);
    expect(r.linear).toBeCloseTo(0.005, 12);
    expect(r.length).toBeCloseTo(300.003 + 0.004 * 0, 3);
    expect(r.ppm).toBeCloseTo((0.005 / r.length) * 1e6, 9);
  });
  it("a reversed row gets its sign flipped automatically", () => {
    const r = loopClosure(rows([["A", "B", 100, 20, 5], ["B", "C", 50, -30, 7], ["A", "C", 150, -10, 12]]), true);
    expect(r.rows[2].reversed).toBe(true);
    expect(r.linear).toBeCloseTo(0, 12);
  });
  it("explicit R flag works too", () => {
    const r = loopClosure(rows([["A", "B", 1, 2, 3], ["B", "C", 4, 5, 6], ["A", "C", 5, 7, 9, true]]), true);
    expect(r.linear).toBeCloseTo(0, 12);
  });
  it("refuses open loops, non-contiguous rows and too few rows", () => {
    expect(() => loopClosure(rows([["A", "B", 1, 1, 1], ["B", "C", 1, 1, 1], ["C", "D", 1, 1, 1]]), true)).toThrow(/do not form a closed loop/);
    expect(() => loopClosure(rows([["A", "B", 1, 1, 1], ["C", "D", 1, 1, 1], ["D", "A", 1, 1, 1]]), true)).toThrow(/Line 2/);
    expect(() => loopClosure(rows([["A", "B", 1, 1, 1], ["B", "A", -1, -1, -1]]), true)).toThrow(/at least 3/);
  });
  it("calculator example passes the 10 ppm example tolerance", () => {
    const out = calc("gnss-loop-closure").compute(calc("gnss-loop-closure").example, ctx);
    const checks = out.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items[0].pass).toBe(true);
  });
});

describe("time scales", () => {
  // Facts: GPS week 1024 began at 1999-08-22 00:00:00 GPS time (first rollover); week 2048 began 2019-04-07 00:00:00 GPS time
  // (second rollover, 2019-04-06 23:59:42 UTC because GPS - UTC was 18 s).
  it("first rollover 1999-08-22", () => {
    const f = allForms(taiFromGpsCalendar(parseCalendar("1999-08-22 00:00:00", "t")), T);
    expect(f.gpsWeek).toBe(1024);
    expect(f.gpsWeekMod1024).toBe(0);
    expect(f.gpsRollovers).toBe(1);
    expect(f.tow).toBe(0);
    expect(f.utc).toMatchObject({ y: 1999, mo: 8, d: 21, h: 23, mi: 59 });
    expect(f.utc.s).toBeCloseTo(47, 9);
  });
  it("second rollover 2019-04-07", () => {
    const f = allForms(taiFromGpsWeek(2048, 0), T);
    expect(f.gpsRollovers).toBe(2);
    expect(f.utc).toMatchObject({ y: 2019, mo: 4, d: 6, h: 23, mi: 59 });
    expect(f.utc.s).toBeCloseTo(42, 9);
  });
  it("GPS epoch is week 0, TOW 0, and GPS = UTC at the epoch", () => {
    const f = allForms(utc("1980-01-06 00:00:00"), T);
    expect(f.gpsWeek).toBe(0);
    expect(f.tow).toBe(0);
    expect(f.gps).toMatchObject({ y: 1980, mo: 1, d: 6, h: 0, mi: 0 });
    expect(f.taiMinusUtc).toBe(19);
    expect(f.gpsMinusUtc).toBe(0);
  });
  it("MJD of 1972-01-01 is 41317 and JD of 2000-01-01 12:00 is 2451545", () => {
    expect(allForms(utc("1972-01-01 00:00:00"), T).mjd).toBeCloseTo(41317, 9);
    expect(allForms(utc("2000-01-01 12:00:00"), T).jd).toBeCloseTo(2451545, 9);
    expect(daysFromCivil(1858, 11, 17) + 40587).toBe(0);
  });
  it("2026 values: TAI - UTC = 37, GPS - UTC = 18, day of year", () => {
    const f = allForms(utc("2026-12-05 14:30:15"), T);
    expect(f.taiMinusUtc).toBe(37);
    expect(f.gpsMinusUtc).toBe(18);
    expect(f.doy).toBe(339);
    expect(f.gps.s).toBeCloseTo(33, 9);
  });
  it("leap second instant 2016-12-31 23:59:60 is valid and one second before 2017-01-01", () => {
    const a = utc("2016-12-31 23:59:60"), b = utc("2017-01-01 00:00:00"), c = utc("2016-12-31 23:59:59");
    expect(b - a).toBe(1);
    expect(a - c).toBe(1);
    const back = taiToUtc(a, T);
    expect(back).toMatchObject({ y: 2016, mo: 12, d: 31, h: 23, mi: 59 });
    expect(back.s).toBeCloseTo(60, 9);
    expect(allForms(a, T).gpsMinusUtc).toBe(18);
  });
  it("refuses 23:59:60 on a day without a leap second", () => {
    expect(() => utc("2016-06-30 23:59:60")).toThrow(/not a leap-second instant/);
    expect(() => utc("2015-06-30 23:59:60")).not.toThrow();
  });
  it("round trip UTC -> TAI -> UTC across every table step", () => {
    for (const t of T.slice(1)) {
      for (const off of [-1, 0, 1]) {
        for (const extra of [-1.5, -0.5, 0, 0.25, 12345]) {
          const tai = (t.days + off) * 86400 + t.taiMinusUtc + extra;
          const cal = taiToUtc(tai, T);
          expect(utcToTai(cal, T)).toBeCloseTo(tai, 6);
        }
      }
    }
  });
  // Independent check: the MJD column of the IERS file Leap_Second.dat (fetched from hpiers.obspm.fr, "updated through Bulletin 72, July 2026").
  it("leap-second table agrees with the IERS file (MJD of each step and the TAI-UTC value)", () => {
    const iers: [number, number][] = [[41317, 10], [41499, 11], [41683, 12], [42048, 13], [42413, 14], [42778, 15], [43144, 16], [43509, 17], [43874, 18], [44239, 19], [44786, 20], [45151, 21], [45516, 22], [46247, 23], [47161, 24], [47892, 25], [48257, 26], [48804, 27], [49169, 28], [49534, 29], [50083, 30], [50630, 31], [51179, 32], [53736, 33], [54832, 34], [56109, 35], [57204, 36], [57754, 37]];
    expect(T.length).toBe(iers.length);
    T.forEach((t, i) => {
      expect(t.days + 40587).toBe(iers[i][0]);
      expect(t.taiMinusUtc).toBe(iers[i][1]);
    });
  });
  it("MJD round trip", () => {
    const tai = utc("2024-02-29 06:07:08");
    expect(taiFromMjd(allForms(tai, T).mjd, T)).toBeCloseTo(tai, 5);
  });
  it("bad input gives plain sentences", () => {
    expect(() => parseCalendar("12/05/2026", "UTC time")).toThrow(/must look like/);
    expect(() => utc("2026-02-30 00:00:00")).toThrow(/does not exist/);
    expect(() => utc("1970-01-01 00:00:00")).toThrow(/1972/);
    expect(() => parseLeapTable("2017-01-01, x")).toThrow(/line 1/);
    expect(() => parseLeapTable("")).toThrow(/empty/);
    expect(() => taiFromGpsWeek(10, 604800)).toThrow(/Time of week/);
  });
  it("the user can extend the leap-second table", () => {
    const ext = parseLeapTable("2017-01-01, 37\n2030-01-01, 38");
    expect(allForms(utcToTai(parseCalendar("2031-01-01 00:00:00", "t"), ext), ext).taiMinusUtc).toBe(38);
  });
  it("calculator: GPS week form round trip", () => {
    const c = calc("gnss-time");
    const out = c.compute({ ...c.example, mode: "week", value: "2048, 0", roll: "0" }, ctx);
    const first = out.blocks[0];
    expect(first.kind === "kv" && first.rows[0][1]).toMatch(/^2019-04-06 23:59:42/);
  });
});

describe("DOP", () => {
  // Hand calculation (see test comment in section 6 of the build notes): one satellite at the zenith and three at 0 deg elevation,
  // azimuths 0, 120, 240. AtA = diag(1.5, 1.5) plus the block [[1,-1],[-1,4]] for (U, clock); inverse block = 1/3 [[4,1],[1,1]].
  // HDOP = sqrt(4/3), VDOP = sqrt(4/3), PDOP = sqrt(8/3), TDOP = sqrt(1/3), GDOP = sqrt(3).
  it("zenith + 3 horizon satellites", () => {
    const d = dop([{ name: "Z", azDeg: 0, elDeg: 90 }, { name: "a", azDeg: 0, elDeg: 0 }, { name: "b", azDeg: 120, elDeg: 0 }, { name: "c", azDeg: 240, elDeg: 0 }]);
    expect(d.hdop).toBeCloseTo(Math.sqrt(4 / 3), 12);
    expect(d.vdop).toBeCloseTo(Math.sqrt(4 / 3), 12);
    expect(d.pdop).toBeCloseTo(Math.sqrt(8 / 3), 12);
    expect(d.tdop).toBeCloseTo(Math.sqrt(1 / 3), 12);
    expect(d.gdop).toBeCloseTo(Math.sqrt(3), 12);
  });
  it("identities GDOP² = PDOP² + TDOP² and PDOP² = HDOP² + VDOP²", () => {
    const d = dop([{ name: "1", azDeg: 10, elDeg: 30 }, { name: "2", azDeg: 100, elDeg: 55 }, { name: "3", azDeg: 200, elDeg: 20 }, { name: "4", azDeg: 300, elDeg: 70 }, { name: "5", azDeg: 250, elDeg: 12 }]);
    expect(d.gdop ** 2).toBeCloseTo(d.pdop ** 2 + d.tdop ** 2, 12);
    expect(d.pdop ** 2).toBeCloseTo(d.hdop ** 2 + d.vdop ** 2, 12);
  });
  it("adding a satellite never makes GDOP worse", () => {
    const four = [{ name: "1", azDeg: 10, elDeg: 30 }, { name: "2", azDeg: 100, elDeg: 55 }, { name: "3", azDeg: 200, elDeg: 20 }, { name: "4", azDeg: 300, elDeg: 70 }];
    expect(dop([...four, { name: "5", azDeg: 250, elDeg: 12 }]).gdop).toBeLessThanOrEqual(dop(four).gdop);
  });
  it("too few or degenerate satellites", () => {
    expect(() => dop([{ name: "1", azDeg: 0, elDeg: 45 }, { name: "2", azDeg: 90, elDeg: 45 }, { name: "3", azDeg: 180, elDeg: 45 }])).toThrow(/At least 4/);
    const same = [1, 2, 3, 4].map((i) => ({ name: String(i), azDeg: 45, elDeg: 45 }));
    expect(() => dop(same)).toThrow(UserError);
  });
  it("calculator: mask removes a low satellite; too many removed is an error", () => {
    const c = calc("gnss-dop");
    const out = c.compute(c.example, ctx);
    const k = out.blocks[0];
    expect(k.kind === "kv" && k.rows.find((r) => r[0] === "Below the mask")![1]).toMatch(/R07/);
    expect(() => c.compute({ ...c.example, mask: "60" }, ctx)).toThrow(/at least 4 are needed/);
    expect(() => c.compute({ ...c.example, rows: "A, 10, 20\nB, 20, 30\nC, 30, abc\nD, 1, 2" }, ctx)).toThrow(/Line 3/);
  });
});

describe("NMEA", () => {
  // Widely published example sentence (NMEA 0183 reference examples): checksum 47.
  const gga = "$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47";
  it("checksum matches the published value and an independent XOR", () => {
    expect(nmeaChecksum(gga.slice(1, gga.indexOf("*")))).toBe("47");
    let x = 0;
    for (const ch of "GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,") x ^= ch.charCodeAt(0);
    expect(x.toString(16).toUpperCase()).toBe("47");
  });
  it("decodes GGA", () => {
    const s = parseNmeaLine(gga, 1);
    expect(s.checksumOk).toBe(true);
    expect(s.talker).toBe("GP");
    expect(s.position!.lat).toBeCloseTo(48 + 7.038 / 60, 12);
    expect(s.position!.lon).toBeCloseTo(11 + 31 / 60, 12);
    expect(s.position!.alt).toBeCloseTo(545.4, 9);
    expect(s.position!.quality).toMatch(/1 = GPS fix/);
  });
  it("hemispheres and coordinate formats", () => {
    expect(nmeaCoordToDeg("0631.4640", "N", true)).toBeCloseTo(6 + 31.464 / 60, 12);
    expect(nmeaCoordToDeg("0631.4640", "S", true)).toBeCloseTo(-(6 + 31.464 / 60), 12);
    expect(nmeaCoordToDeg("00322.7520", "W", false)).toBeCloseTo(-(3 + 22.752 / 60), 12);
    expect(nmeaCoordToDeg("", "N", true)).toBeUndefined();
    expect(() => nmeaCoordToDeg("0699.0", "N", true)).toThrow(/60 or more/);
    expect(() => nmeaCoordToDeg("0631.4640", "E", true)).toThrow(/hemisphere/);
  });
  it("wrong checksum fails, missing checksum is reported separately", () => {
    expect(parseNmeaLine("$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*48", 1).checksumOk).toBe(false);
    expect(parseNmeaLine("$GPVTG,054.7,T,034.4,M,005.5,N,010.2,K", 1).checksumOk).toBeUndefined();
  });
  it("any talker, all six sentence types, unknown sentences listed", () => {
    for (const body of ["GNGGA,1,,,,,0,00,,,M,,M,,", "GLRMC,1,V,,,,,,,,,,N", "GAGSA,A,1,,,,,,,,,,,,,,,", "GBGSV,1,1,00", "GPVTG,,T,,M,,N,,K,N", "GNGLL,,,,,,V,N"]) {
      const s = parseNmeaLine(makeSentence(body), 1);
      expect(s.known).toBe(true);
      expect(s.checksumOk).toBe(true);
    }
    const u = parseNmeaLine(makeSentence("PGRMM,WGS 84"), 1);
    expect(u.known).toBe(false);
    expect(parseNmeaLine("hello", 2).isSentence).toBe(false);
  });
  it("reports the line of a bad coordinate", () => {
    expect(() => parseNmeaText(makeSentence("GPGGA,1,12,N,00322.0,E,1") + "\n" + makeSentence("GPGGA,1,12,N,00322.0,E,1"))).toThrow(/Line 1/);
  });
  it("calculator: example has passes and one fail, and a position table", () => {
    const c = calc("nmea-decoder");
    const out = c.compute(c.example, ctx);
    const checks = out.blocks.find((b) => b.kind === "checks");
    expect(checks && checks.kind === "checks" && checks.items.filter((i) => !i.pass).length).toBe(1);
    expect(out.blocks.some((b) => b.kind === "table" && b.title === "Positions")).toBe(true);
    expect(() => c.compute({ text: "no sentences here" }, ctx)).toThrow(/None of the lines/);
  });
});

describe("accuracy planning", () => {
  // Hand calculation: a = 3 mm, b = 0.5 ppm, L = 12 km: sigma = sqrt(9 + 36) = 6.7082 mm; 95 % horizontal = 2.4477 x 6.7082 = 16.419 mm.
  it("sigma and 95 % values", () => {
    const o = modeAccuracy({ name: "x", ah: 3, bh: 0.5, av: 5, bv: 0.5, t0: 20, k: 2 }, 12);
    expect(o.sh).toBeCloseTo(Math.sqrt(45), 12);
    expect(o.h95).toBeCloseTo(2.447746830680816 * Math.sqrt(45), 9);
    expect(o.sv).toBeCloseTo(Math.sqrt(25 + 36), 12);
    expect(o.v95).toBeCloseTo(1.96 * Math.sqrt(61), 12);
    expect(o.minTime).toBe(44);
  });
  it("zero length gives a alone; negative length refused", () => {
    expect(modeAccuracy({ name: "x", ah: 3, bh: 0.5, av: 5, bv: 0.5, t0: 0, k: 0 }, 0).sh).toBe(3);
    expect(() => modeAccuracy({ name: "x", ah: 3, bh: 0.5, av: 5, bv: 0.5, t0: 0, k: 0 }, -1)).toThrow(UserError);
  });
  it("calculator labels the planning aid UNVERIFIED", () => {
    const c = calc("gnss-accuracy");
    const out = c.compute(c.example, ctx);
    expect(JSON.stringify(out.blocks)).toContain("UNVERIFIED");
    expect(() => c.compute({ ...c.example, rows: "A, 1, 2" }, ctx)).toThrow(/Line 1/);
  });
});

describe("site calibration", () => {
  const a = 1.00012 * Math.cos(0.0021), b = 1.00012 * Math.sin(0.0021), tE = -310250.6, tN = -884120.3;
  const g: [number, number, number][] = [[420153.274, 1002455.118, 468.9], [421870.553, 1003012.64, 471.35], [422310.901, 1001180.372, 466.8], [420788.116, 1000540.905, 473.2], [421512.44, 1001840.23, 469.6], [421000, 1002100, 470]];
  const mk = (h: (e: number, n: number) => number): CalPoint[] => g.map(([e, n, hg], i) => ({ line: i + 1, name: `P${i + 1}`, eg: e, ng: n, hg, el: a * e - b * n + tE, nl: b * e + a * n + tN, hl: hg + h(e, n) }));
  it("noise-free data recovers the truth (constant height shift)", () => {
    const r = siteCalibration(mk(() => -28.347), "constant");
    expect(r.scale).toBeCloseTo(1.00012, 10);
    expect(r.rotationDeg).toBeCloseTo((0.0021 * 180) / Math.PI, 8);
    expect(r.tE).toBeCloseTo(tE, 5);
    expect(r.tN).toBeCloseTo(tN, 5);
    expect(r.rmsHoriz).toBeLessThan(1e-7);
    expect(r.rmsH).toBeLessThan(1e-9);
  });
  it("noise-free tilted plane and quadratic surface are recovered", () => {
    const plane = (e: number, n: number) => -28 + 2e-5 * (e - 421000) - 1e-5 * (n - 1001500);
    expect(siteCalibration(mk(plane), "plane").rmsH).toBeLessThan(1e-8);
    const quad = (e: number, n: number) => plane(e, n) + 1e-8 * (e - 421000) ** 2 - 2e-9 * (e - 421000) * (n - 1001500);
    expect(siteCalibration(mk(quad), "quadratic").rmsH).toBeLessThan(1e-6);
    expect(siteCalibration(mk(quad), "plane").rmsH).toBeGreaterThan(1e-4);
  });
  it("a gross error is flagged as the worst point", () => {
    const pts = mk(() => -28.347);
    pts[3].el += 0.05;
    const r = siteCalibration(pts, "constant");
    expect(r.worstHoriz).toBe(3);
  });
  it("two-point fit is exact; one point and bad height-model inputs are refused", () => {
    expect(siteCalibration(mk(() => 0).slice(0, 2), "constant").rmsHoriz).toBeLessThan(1e-7);
    expect(() => siteCalibration(mk(() => 0).slice(0, 1), "constant")).toThrow(/at least 2/);
    expect(() => siteCalibration(mk(() => 0).slice(0, 5), "quadratic")).toThrow(/at least 6/);
    expect(() => siteCalibration(mk(() => 0).slice(0, 2), "plane")).toThrow(/at least 3/);
  });
  it("collinear points warn for 2D and refuse a plane", () => {
    const line: CalPoint[] = [0, 1, 2, 3].map((i) => ({ line: i + 1, name: `L${i}`, eg: 1000 + i * 100, ng: 2000 + i * 50, hg: 10, el: 1000 + i * 100, nl: 2000 + i * 50, hl: 10 }));
    expect(siteCalibration(line, "constant").warnings.join(" ")).toMatch(/straight line/);
    expect(() => siteCalibration(line, "plane")).toThrow(/straight line/);
  });
  it("coincident points and a scale far from 1 are handled", () => {
    const same: CalPoint[] = [0, 1].map((i) => ({ line: i + 1, name: `S${i}`, eg: 5, ng: 5, hg: 1, el: 6, nl: 7, hl: 1 }));
    expect(() => siteCalibration(same, "constant")).toThrow(/same place/);
    const far = mk(() => 0).map((p) => ({ ...p, el: p.el * 1.01 }));
    expect(siteCalibration(far, "constant").warnings.join(" ")).toMatch(/unit mismatch/);
  });
  it("calculator example runs and bad row names the line", () => {
    const c = calc("gnss-calibration");
    expect(c.compute(c.example, ctx).blocks.length).toBeGreaterThan(3);
    expect(() => c.compute({ ...c.example, rows: "A, 1, 2, 3, 4, 5, 6\nB, 1, 2, 3, x, 5, 6" }, ctx)).toThrow(/Line 2: E_local "x"/);
  });
});

describe("network adjustment", () => {
  const el = ELLIPSOIDS.wgs84;
  const A = { line: 1, name: "A", latDeg: 6.5, lonDeg: 3.4, h: 20 };
  // Hand calculation: two observations of the same vector A->B (X differs by 4 mm), equal sigma 5 mm.
  // B = mean; residuals +-2 mm in X only; v'Pv = 2 (0.002/0.005)^2 = 0.32; dof = 6 - 3 = 3.
  // Each ECEF component of B has variance sigma^2/2 = 12.5 mm^2, so sigma = 3.5355 mm in E, N and U (isotropic).
  const two = [
    { line: 1, from: "A", to: "B", dx: 10.0, dy: 20.0, dz: 30.0, sigmaMm: 5 },
    { line: 2, from: "A", to: "B", dx: 10.004, dy: 20.0, dz: 30.0, sigmaMm: 5 },
  ];
  it("two repeated baselines: mean, residuals, variance factor and ellipse", () => {
    const r = adjustNetwork([A], two, false, false);
    const a = geodeticToEcef(el, A.latDeg, A.lonDeg, A.h);
    const b = r.stations.find((s) => s.name === "B")!;
    expect(b.x - a.x).toBeCloseTo(10.002, 9);
    expect(r.dof).toBe(3);
    expect(r.test.chi2).toBeCloseTo(0.32, 9);
    expect(r.s02).toBeCloseTo(0.32 / 3, 9);
    expect(r.residuals[0].vx).toBeCloseTo(0.002, 10);
    expect(r.residuals[1].vx).toBeCloseTo(-0.002, 10);
    expect(b.sE).toBeCloseTo(0.005 / Math.SQRT2, 9);
    expect(b.sN).toBeCloseTo(0.005 / Math.SQRT2, 9);
    expect(b.sU).toBeCloseTo(0.005 / Math.SQRT2, 9);
    expect(b.ellipse.a).toBeCloseTo(K95_2D * 0.005 / Math.SQRT2, 9);
    expect(b.ellipse.b).toBeCloseTo(K95_2D * 0.005 / Math.SQRT2, 9);
    expect(b.vert95).toBeCloseTo(1.96 * 0.005 / Math.SQRT2, 9);
  });
  it("global test uses the chi-square limits (2 dof: 5.991 upper-tail 95 %; 3 dof 7.815)", () => {
    // one-sided 95 % values are tabulated: chi2(0.95, 2) = 5.991, chi2(0.95, 3) = 7.815. Our two-sided upper limit is the 97.5 % value:
    // chi2(0.975, 2) = 7.378, chi2(0.975, 3) = 9.348 (standard tables).
    expect(chiSquareLimits95(2).hi).toBeCloseTo(7.3778, 3);
    expect(chiSquareLimits95(3).hi).toBeCloseTo(9.3484, 3);
    expect(chiSquareLimits95(2).lo).toBeCloseTo(0.0506, 3);
  });
  it("noise-free constrained network recovers the truth and has zero residuals", () => {
    const truth: Record<string, [number, number, number]> = { C1: [6.5, 3.4, 20], C2: [6.55, 3.46, 25], P1: [6.52, 3.41, 22], P2: [6.53, 3.45, 30], P3: [6.51, 3.44, 18] };
    const E: Record<string, { x: number; y: number; z: number }> = {};
    for (const k in truth) E[k] = geodeticToEcef(el, ...truth[k]);
    const bl = (f: string, t: string, n: number) => ({ line: n, from: f, to: t, dx: E[t].x - E[f].x, dy: E[t].y - E[f].y, dz: E[t].z - E[f].z, sigmaMm: 5 });
    const bls = [bl("C1", "P1", 1), bl("C1", "P2", 2), bl("P1", "P2", 3), bl("P2", "P3", 4), bl("C2", "P3", 5), bl("C2", "P1", 6)];
    const fixed = [{ line: 1, name: "C1", latDeg: 6.5, lonDeg: 3.4, h: 20 }, { line: 2, name: "C2", latDeg: 6.55, lonDeg: 3.46, h: 25 }];
    const r = adjustNetwork(fixed, bls, true, false);
    for (const s of r.stations) {
      expect(s.x).toBeCloseTo(E[s.name].x, 6);
      expect(s.y).toBeCloseTo(E[s.name].y, 6);
      expect(s.z).toBeCloseTo(E[s.name].z, 6);
    }
    expect(r.test.chi2).toBeLessThan(1e-6);
    expect(r.dof).toBe(18 - 9);
    const min = adjustNetwork(fixed, bls, false, false);
    expect(min.dof).toBe(18 - 12);
    const c2 = min.stations.find((s) => s.name === "C2")!;
    expect(Math.abs(c2.diffFromGiven!.e)).toBeLessThan(1e-6);
  });
  it("refuses: no redundancy, unconnected stations, one fixed station in constrained mode, same station, zero sigma", () => {
    expect(() => adjustNetwork([A], [two[0]], false, false)).toThrow(/No redundancy/);
    expect(() => adjustNetwork([A], [...two, { line: 3, from: "X", to: "Y", dx: 1, dy: 1, dz: 1, sigmaMm: 5 }], false, false)).toThrow(/not connected/);
    expect(() => adjustNetwork([A], two, true, false)).toThrow(/two or more fixed/);
    expect(() => adjustNetwork([A], [{ ...two[0], to: "A" }], false, false)).toThrow(/same station/);
    expect(() => adjustNetwork([A], [{ ...two[0], sigmaMm: 0 }, two[1]], false, false)).toThrow(/greater than 0/);
    expect(() => adjustNetwork([], two, false, false)).toThrow(/at least one fixed/);
  });
  it("calculator example (constrained and minimal) runs and has a plot with ellipses", () => {
    const c = calc("gnss-network");
    for (const mode of ["con", "min"]) {
      const out = c.compute({ ...c.example, mode }, ctx);
      const plot = out.blocks.find((b) => b.kind === "plot");
      expect(plot && plot.kind === "plot" && plot.data.ellipses!.length).toBeGreaterThan(0);
    }
    expect(() => c.compute({ ...c.example, rows: "CORS1, P1, 1, 2, three, 5" }, ctx)).toThrow(/Line 1: ΔZ "three"/);
  });
});
