import { describe, expect, it } from "vitest";
import { formatAngle, UserError } from "../src/lib/angles";
import type { Ctx, Values } from "../src/calculators/types";
import { GNSS_ATMOSPHERE_CALCULATORS, gnssAtmosphere } from "../src/calculators/gnss-atmosphere";
import { CALCULATORS } from "../src/calculators/index";
import {
  C_LIGHT, klobuchar, klobucharDay, parseGpsTime, saturationVapourPressure, secondsToHms,
  troposphereDelay, waterVapourPressure, zenithHydrostatic,
} from "../src/lib/gnss-atmosphere";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const calc = GNSS_ATMOSPHERE_CALCULATORS[0];
const run = (v: Values) => calc.compute(v, ctx);
const ex = (over: Values = {}): Values => ({ ...calc.example, ...over });
const msgOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError but nothing was thrown");
};

const std = { pressureHPa: 1013.25, tempC: 15, rhPercent: 50, latDeg: 45, heightM: 0, elevDeg: 30 };
const zen = { alpha: [1e-8, 0, 0, 0], beta: [0, 0, 0, 0], latDeg: 0, lonDeg: 0, azDeg: 0, elDeg: 90, gpsTimeS: 50400 };

describe("registration and contract", () => {
  it("is registered in the right group with search keywords", () => {
    expect(gnssAtmosphere.id).toBe("gnss-atmosphere");
    expect(gnssAtmosphere.group).toBe("GNSS & positioning");
    expect(CALCULATORS.map((c) => c.id)).toContain("gnss-atmosphere");
    for (const w of ["troposphere", "ionosphere", "klobuchar"]) expect(gnssAtmosphere.keywords).toContain(w);
  });
  it("example has a value for every field and valid select options", () => {
    for (const f of calc.fields) {
      expect(calc.example).toHaveProperty(f.key);
      if (f.type === "select") expect(f.options!.map((o) => o.value)).toContain(calc.example[f.key]);
    }
  });
});

describe("smoke checks", () => {
  for (const mode of ["trop", "iono"]) {
    it(`example runs (${mode})`, () => {
      const r = run(ex({ mode }));
      expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
      expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
      expect(r.working!.length).toBeGreaterThan(0);
      expect(r.working!.join("\n")).not.toMatch(/NaN|undefined|Infinity/);
    });
    it(`empty input throws a clean message (${mode})`, () => {
      const empty: Values = {};
      for (const f of calc.fields) {
        empty[f.key] = f.type === "select" ? String(calc.example[f.key]) : f.type === "checkbox" ? false : "";
      }
      empty.mode = mode;
      const m = msgOf(() => run(empty));
      expect(m).not.toMatch(/NaN|undefined/);
      expect(m.length).toBeGreaterThan(10);
    });
  }
  it("table blocks have rows and consistent widths", () => {
    for (const mode of ["trop", "iono"]) {
      for (const b of run(ex({ mode })).blocks) {
        if (b.kind === "table") {
          expect(b.rows.length).toBeGreaterThan(0);
          for (const row of b.rows) expect(row.length).toBe(b.columns.length);
          expect(b.csvName).toBeTruthy();
        }
      }
    }
  });
});

describe("troposphere (Saastamoinen)", () => {
  // Hand calculation, standard conditions: P = 1013.25 hPa, phi = 45 deg so cos(2 phi) = cos 90 deg = 0
  // (to machine precision), H = 0 so the height term is 0, denominator = 1.
  //   ZHD = 0.0022768 * 1013.25 = 2.2768 + 13.25 * 0.0022768 = 2.2768 + 0.0301676 = 2.3069676 m
  it("hydrostatic zenith delay at standard conditions is 2.3069676 m", () => {
    const r = troposphereDelay(std);
    expect(r.zhd).toBeCloseTo(2.3069676, 9);
    expect(r.denominator).toBeCloseTo(1, 12);
  });

  // Hand calculation at 0 deg C and 100 % RH: Magnus gives e = 6.112 * exp(0) = 6.112 hPa exactly.
  // T = 273.15 K: 1255 / 273.15 = 4.594544, + 0.05 = 4.644544; * 6.112 = 28.38747; * 0.002277 = 0.064638 m.
  it("wet zenith delay at 0 deg C, 100 % RH is 0.064638 m", () => {
    expect(saturationVapourPressure(0)).toBe(6.112);
    const r = troposphereDelay({ ...std, tempC: 0, rhPercent: 100 });
    expect(r.eHPa).toBe(6.112);
    expect(r.zwd).toBeCloseTo(0.064638, 6);
  });

  // Hand calculation, 15 deg C, 50 % RH: 17.62 * 15 / 258.12 = 1.0239411; exp = 2.784151;
  // e_s = 6.112 * 2.784151 = 17.0167 hPa (WMO tables give about 17.04 hPa, Magnus is within 0.2 %);
  // e = 8.5084; 1255 / 288.15 + 0.05 = 4.405448; ZWD = 0.002277 * 4.405448 * 8.5084 = 0.085348 m.
  it("wet delay at 15 deg C, 50 % RH is about 0.08535 m and e_s matches the 17.0 hPa table value", () => {
    const r = troposphereDelay(std);
    expect(r.esHPa).toBeCloseTo(17.0167, 3);
    expect(Math.abs(r.esHPa - 17.04)).toBeLessThan(0.05);
    expect(r.eHPa).toBeCloseTo(8.5084, 3);
    expect(r.zwd).toBeCloseTo(0.085348, 5);
    expect(r.ztd).toBeCloseTo(r.zhd + r.zwd, 12);
  });

  // Hand calculation: elevation 30 deg: sin 30 = 0.5 so the mapping factor is exactly 2.
  it("slant delay at 30 degrees is twice the zenith delay (parts add up to the whole)", () => {
    const r = troposphereDelay(std);
    expect(r.mapping).toBeCloseTo(2, 12);
    expect(r.slantTotal).toBeCloseTo(2 * r.ztd, 12);
    expect(r.slantHydro + r.slantWet).toBeCloseTo(r.slantTotal, 12);
    expect(troposphereDelay({ ...std, elevDeg: 90 }).slantTotal).toBeCloseTo(r.ztd, 12);
  });

  // Hand calculation: equator, H = 1000 m: denominator = 1 - 0.00266 * 1 - 0.00028 * 1 = 0.99706,
  // ZHD = 0.0022768 * 1000 / 0.99706 = 2.28351353 m.
  it("height and latitude terms of the hydrostatic delay", () => {
    expect(zenithHydrostatic(1000, 0, 1000)).toBeCloseTo(2.2835135298, 9);
    const a = troposphereDelay({ ...std, latDeg: 30, heightM: 500 });
    const b = troposphereDelay({ ...std, latDeg: -30, heightM: 500 });
    expect(a.zhd).toBeCloseTo(b.zhd, 12); // cos 2phi is symmetric
  });

  it("edge cases: dry air, below sea level, 90 degrees", () => {
    expect(troposphereDelay({ ...std, rhPercent: 0 }).zwd).toBe(0);
    expect(waterVapourPressure(20, 0)).toBe(0);
    expect(troposphereDelay({ ...std, heightM: -430 }).zhd).toBeGreaterThan(0); // Dead Sea shore
  });

  it("calculator shows the right numbers and warns below 15 degrees", () => {
    const ok = run(ex({ mode: "trop" }));
    expect(ok.blocks.filter((b) => b.kind === "note" && b.tone === "warn")).toHaveLength(0);
    const low = run(ex({ mode: "trop", elev: "10" }));
    const warn = low.blocks.find((b) => b.kind === "note" && b.tone === "warn");
    expect(warn && warn.kind === "note" && warn.text).toMatch(/crude/);
    const chk = low.blocks.find((b) => b.kind === "checks");
    expect(chk && chk.kind === "checks" && chk.items[0].pass).toBe(false);
    const r = run(ex({ mode: "trop", pressure: "1013.25", temp: "15", rh: "50", lat: "45", height: "0", elev: "30" }));
    expect(JSON.stringify(r)).toContain("2.3070");
  });

  it("plain-sentence errors name the field", () => {
    expect(msgOf(() => run(ex({ mode: "trop", pressure: "abc" })))).toMatch(/Pressure.*not a number/);
    expect(msgOf(() => run(ex({ mode: "trop", rh: "120" })))).toMatch(/Relative humidity must be between 0 and 100/);
    expect(msgOf(() => run(ex({ mode: "trop", elev: "0" })))).toMatch(/elevation must be above 0/);
    expect(msgOf(() => run(ex({ mode: "trop", elev: "-5" })))).toMatch(/elevation/);
    expect(msgOf(() => run(ex({ mode: "trop", lat: "95" })))).toMatch(/Latitude/);
    expect(msgOf(() => run(ex({ mode: "trop", pressure: "10" })))).toMatch(/Pressure must be between/);
    expect(msgOf(() => run(ex({ mode: "trop", height: "30000" })))).toMatch(/height/);
    expect(msgOf(() => run(ex({ mode: "trop", temp: "300" })))).toMatch(/Celsius/);
    expect(msgOf(() => run(ex({ mode: "trop", lat: "" })))).toMatch(/Station latitude/);
  });
});

/** Independent re-implementation of IS-GPS-200 20.3.3.5.2.5 written differently (loops, radians, clamps by
 *  min/max, wrapping by while-loops). Not a published test vector; used as a cross-check route. */
function refKlobuchar(a: number[], b: number[], latDeg: number, lonDeg: number, azDeg: number, elDeg: number, t: number) {
  const E = elDeg / 180;
  const psi = 0.0137 / (E + 0.11) - 0.022;
  const az = (azDeg * Math.PI) / 180;
  const phiI = Math.max(-0.416, Math.min(0.416, latDeg / 180 + psi * Math.cos(az)));
  const lamI = lonDeg / 180 + (psi * Math.sin(az)) / Math.cos(phiI * Math.PI);
  const phiM = phiI + 0.064 * Math.cos((lamI - 1.617) * Math.PI);
  let tl = 43200 * lamI + t;
  while (tl >= 86400) tl -= 86400;
  while (tl < 0) tl += 86400;
  let amp = 0, per = 0, pw = 1;
  for (let n = 0; n < 4; n++) { amp += a[n] * pw; per += b[n] * pw; pw *= phiM; }
  amp = Math.max(amp, 0);
  per = Math.max(per, 72000);
  const x = (2 * Math.PI * (tl - 50400)) / per;
  const F = 1 + 16 * (0.53 - E) ** 3;
  const T = Math.abs(x) < 1.57 ? F * (5e-9 + amp * (1 - x ** 2 / 2 + x ** 4 / 24)) : F * 5e-9;
  return T;
}

describe("ionosphere (Klobuchar)", () => {
  // Hand calculation 1 (zenith, local 14:00): E = 90 deg = 0.5 semicircles, azimuth 0 so sin A = 0 and the
  // pierce-point longitude equals the station longitude (0), GPS time 50400 s -> local time 50400 s -> x = 0.
  // Only alpha0 = 1e-8 is non-zero so AMP = 1e-8 whatever phi_m is; betas are 0 so PER is clamped to 72000.
  // F = 1 + 16 (0.53 - 0.5)^3 = 1 + 16 * 2.7e-5 = 1.000432.
  // T = F (5e-9 + 1e-8) = 1.500648e-8 s; range = T * 299792458 = 4.4988295 m.
  it("hand calculation: zenith at local 14:00", () => {
    const r = klobuchar(zen);
    expect(r.x).toBeCloseTo(0, 12);
    expect(r.slantF).toBeCloseTo(1.000432, 12);
    expect(r.delayS).toBeCloseTo(1.500648e-8, 18);
    expect(r.delayM).toBeCloseTo(4.4988295, 6);
    expect(r.night).toBe(false);
    expect(r.perClamped).toBe(true);
  });

  // Hand calculation 2 (night): E = 30 deg = 1/6 semicircle, azimuth 0, longitude 0, GPS time 0 -> local 0 s,
  // x = 2 pi (0 - 50400) / 72000 = -4.398 so |x| > 1.57 and T = F * 5e-9 (alpha and beta irrelevant).
  // F = 1 + 16 (0.53 - 0.1666667)^3 = 1 + 16 * 0.0479641 = 1.7674246; T = 8.837123e-9 s; range 2.649303 m.
  it("hand calculation: night-time constant at 30 degrees elevation", () => {
    const r = klobuchar({ ...zen, elDeg: 30, gpsTimeS: 0 });
    expect(r.night).toBe(true);
    expect(r.slantF).toBeCloseTo(1.7674245926, 9);
    expect(r.delayS).toBeCloseTo(8.837122963e-9, 17);
    expect(r.delayM).toBeCloseTo(2.6493028, 6);
  });

  // Hand calculation 3 (daytime, x != 0): as case 1 but beta0 = 100000 s (PER = 100000 s whatever phi_m is)
  // and GPS time 60400 s: x = 2 pi * 10000 / 100000 = 0.6283185.
  // 1 - x^2/2 + x^4/24 = 1 - 0.1973921 + 0.0064939 = 0.8091018 (the true cosine is 0.8090170, the
  // difference is the truncation of the standard series).
  // T = 1.000432 * (5e-9 + 1e-8 * 0.8091018) = 1.000432 * 1.30910e-8 = 1.309666e-8 s.
  it("hand calculation: daytime half-cosine away from the peak", () => {
    const r = klobuchar({ ...zen, beta: [100000, 0, 0, 0], gpsTimeS: 60400 });
    expect(r.per).toBe(100000);
    expect(r.x).toBeCloseTo(0.6283185307, 9);
    const series = 1 - 0.6283185307 ** 2 / 2 + 0.6283185307 ** 4 / 24;
    expect(series).toBeCloseTo(0.8091018, 6);
    expect(r.delayS).toBeCloseTo(1.000432 * (5e-9 + 1e-8 * series), 18);
    expect(r.delayS).toBeCloseTo(1.309666e-8, 13);
    expect(Math.abs(series - Math.cos(0.6283185307))).toBeLessThan(1e-4);
  });

  // Cross-check against the independent re-implementation above (source: same algorithm, Klobuchar 1987 /
  // IS-GPS-200; no published numeric test vector was available offline, so this is a cross-check only).
  it("agrees with an independent implementation over many geometries (including Nigerian stations)", () => {
    const a = [0.1118e-7, -0.7451e-8, -0.5961e-7, 0.1192e-6];
    const b = [0.1167e6, -0.2294e6, -0.1311e6, 0.1049e7];
    const stations = [
      [6.45, 3.4], // Lagos
      [9.0765, 7.3986], // Abuja
      [12.0, 8.52], // Kano
      [-33.9, 18.4],
      [64.0, -22.0],
    ];
    let n = 0;
    for (const [la, lo] of stations)
      for (const az of [0, 45, 90, 180, 270, 359.5])
        for (const el of [0, 5, 15, 35, 60, 90])
          for (const t of [0, 21600, 43200, 50400, 64800, 86399]) {
            const r = klobuchar({ alpha: a, beta: b, latDeg: la, lonDeg: lo, azDeg: az, elDeg: el, gpsTimeS: t });
            const ref = refKlobuchar(a, b, la, lo, az, el, t);
            expect(Math.abs(r.delayS - ref)).toBeLessThan(1e-18);
            expect(r.delayM).toBeCloseTo(ref * C_LIGHT, 9);
            expect(r.delayS).toBeGreaterThanOrEqual(r.slantF * 5e-9 - 1e-25);
            n++;
          }
    expect(n).toBe(5 * 6 * 6 * 6);
  });

  it("round trip: seconds and metres are tied by the speed of light, L2 by (f1/f2)^2", () => {
    const r = klobuchar({ ...zen, elDeg: 35 });
    expect(r.delayM / r.delayS).toBeCloseTo(299792458, 3);
    expect(r.delayL2M / r.delayM).toBeCloseTo((1575.42 / 1227.6) ** 2, 12);
    expect(r.delayL2M / r.delayM).toBeCloseTo(1.6469, 3);
  });

  it("limits from the specification are applied", () => {
    const lat = klobuchar({ ...zen, latDeg: 74, elDeg: 5 }); // 74/180 + psi > 0.416
    expect(lat.latClamped).toBe(true);
    expect(lat.phiI).toBe(0.416);
    const neg = klobuchar({ ...zen, alpha: [-1e-8, 0, 0, 0] });
    expect(neg.ampClamped).toBe(true);
    expect(neg.amp).toBe(0);
    expect(neg.delayS).toBeCloseTo(1.000432 * 5e-9, 20);
    const per = klobuchar({ ...zen, beta: [50000, 0, 0, 0] });
    expect(per.perClamped).toBe(true);
    expect(per.per).toBe(72000);
  });

  it("time wraps by whole days and the day peaks at 14:00 local time", () => {
    const g = { ...zen, elDeg: 40, azDeg: 0 };
    const a = klobuchar({ ...g, gpsTimeS: 30000 });
    const b = klobuchar({ ...g, gpsTimeS: 30000 + 86400 });
    expect(b.delayS).toBeCloseTo(a.delayS, 18);
    const day = klobucharDay(g, 900);
    expect(day).toHaveLength(97);
    const peak = day.reduce((m, d) => (d.delayM > m.delayM ? d : m));
    expect(peak.timeS).toBe(50400);
    expect(day[0].delayM).toBeCloseTo(day[96].delayM, 9);
  });

  it("elevation 0 and 90 both work and low satellites give larger delays", () => {
    const low = klobuchar({ ...zen, elDeg: 0 });
    const high = klobuchar({ ...zen, elDeg: 90 });
    expect(low.delayM).toBeGreaterThan(high.delayM);
    expect(Number.isFinite(low.delayM)).toBe(true);
  });

  it("time parsing", () => {
    expect(parseGpsTime("46800")).toBe(46800);
    expect(parseGpsTime("13:00:00")).toBe(46800);
    expect(parseGpsTime("13:30")).toBe(48600);
    expect(secondsToHms(46800)).toBe("13:00:00");
    expect(secondsToHms(86400 + 61)).toBe("00:01:01");
    expect(secondsToHms(-1)).toBe("23:59:59");
    expect(msgOf(() => parseGpsTime("25:00:00"))).toMatch(/Hours must be under 24/);
    expect(msgOf(() => parseGpsTime("noon"))).toMatch(/not a number/);
    expect(msgOf(() => parseGpsTime(""))).toMatch(/GPS time is empty/);
  });

  it("calculator: example runs, Fortran D exponents equal E exponents, outputs agree with the library", () => {
    const r = run(ex({ mode: "iono" }));
    const lib = klobuchar({
      alpha: [0.1118e-7, -0.7451e-8, -0.5961e-7, 0.1192e-6],
      beta: [0.1167e6, -0.2294e6, -0.1311e6, 0.1049e7],
      latDeg: 6 + 27 / 60, lonDeg: 3 + 24 / 60, azDeg: 60, elDeg: 35, gpsTimeS: 46800,
    });
    expect(JSON.stringify(r)).toContain(lib.delayM.toFixed(4));
    const d = run(ex({ mode: "iono", alpha: "0.1118D-07 -0.7451D-08 -0.5961D-07 0.1192D-06" }));
    expect(JSON.stringify(d)).toBe(JSON.stringify(r));
    expect(lib.delayM).toBeGreaterThan(1);
    expect(lib.delayM).toBeLessThan(15);
  });

  it("plain-sentence errors name the field", () => {
    expect(msgOf(() => run(ex({ mode: "iono", alpha: "1e-8, 2e-8" })))).toMatch(/exactly four alpha coefficients.*You gave 2/);
    expect(msgOf(() => run(ex({ mode: "iono", beta: "1, 2, x, 4" })))).toMatch(/β2.*not a number/);
    expect(msgOf(() => run(ex({ mode: "iono", iel: "95" })))).toMatch(/elevation must be between 0° and 90°/);
    expect(msgOf(() => run(ex({ mode: "iono", iel: "-3" })))).toMatch(/elevation/);
    expect(msgOf(() => run(ex({ mode: "iono", ilat: "100" })))).toMatch(/Latitude/);
    expect(msgOf(() => run(ex({ mode: "iono", ilon: "400" })))).toMatch(/Longitude/);
    expect(msgOf(() => run(ex({ mode: "iono", iaz: "400" })))).toMatch(/azimuth/);
    expect(msgOf(() => run(ex({ mode: "iono", gpst: "-5" })))).toMatch(/GPS time/);
    expect(msgOf(() => run(ex({ mode: "iono", gpst: "" })))).toMatch(/GPS time is empty/);
    expect(msgOf(() => run(ex({ mode: "iono", ilat: "abc" })))).toMatch(/Station latitude/);
  });
});
