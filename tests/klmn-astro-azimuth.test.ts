import { describe, expect, it } from "vitest";
import { ASTRO_AZIMUTH_CALCULATORS } from "../src/calculators/astro-azimuth";
import { UserError, formatAngle, norm180, norm360, parseAngle } from "../src/lib/angles";
import { mul } from "../src/lib/matrix";
import {
  bodyAltitude,
  bodyAzimuth,
  localHourAngle,
  solveAstroAzimuth,
} from "../src/lib/astro-azimuth";
import type { AzimRowInput } from "../src/lib/astro-azimuth";
import type { Block, Ctx, Result } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const calc = ASTRO_AZIMUTH_CALCULATORS[0];
const D = Math.PI / 180;
const R = 180 / Math.PI;

function row(id: string, gha: number, dec: number, horiz: number, line = 1): AzimRowInput {
  return { id, line, gha, dec, horiz };
}
const kvOf = (res: Result, label: string): string => {
  for (const b of res.blocks) if (b.kind === "kv") for (const [k, val] of b.rows) if (k.startsWith(label)) return val;
  throw new Error(`no kv row starting with ${label}`);
};
const tableOf = (res: Result): Extract<Block, { kind: "table" }> => res.blocks.find((b) => b.kind === "table") as Extract<Block, { kind: "table" }>;
const run = (over: Record<string, string | boolean>) => calc.compute({ ...calc.example, ...over }, ctx);
const msgOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError but nothing was thrown");
};

describe("astro-azimuth: maths", () => {
  it("hand calculation: φ=30°, δ=30°, H=60° gives A = 360° − atan(2√3)", () => {
    // sin H = √3/2, cos H = 1/2; cos φ · tan δ = (√3/2)(1/√3) = 1/2; sin φ · cos H = 1/4
    // denominator = 1/2 − 1/4 = 1/4; numerator = −sin H = −√3/2
    // tan A = (−√3/2)/(1/4) = −2√3 with the denominator positive, so A is in quadrant IV:
    // A = 360° − atan(2√3) = 360° − 73.89788624801399° = 286.102113751986°
    expect(bodyAzimuth(30, 60, 30)).toBeCloseTo(286.102113751986, 9);
  });

  it("published example: Moon seen from 52° N, H = −73.5169°, δ = +2.9258°", () => {
    // Astronomy Answers, "Phenomena in the Horizontal Coordinate System" (aa.quae.nl), worked example:
    // their azimuth from SOUTH is −78.671°, so from NORTH it is −78.671° + 180° = 101.329°.
    // Their inputs are rounded to 4 decimals, so the tolerance is 0.002°.
    const a = bodyAzimuth(52, norm360(-73.5169), 2.9258);
    expect(Math.abs(a - 101.329)).toBeLessThan(0.002);
  });

  it("body on the meridian: 180° when south of the zenith, 0° when north (northern observer)", () => {
    expect(bodyAzimuth(40, 0, 10)).toBeCloseTo(180, 9); // δ < φ: south of zenith
    expect(bodyAzimuth(40, 0, 70)).toBeCloseTo(0, 9); // δ > φ: north of zenith
    expect(bodyAzimuth(40, 0, -20)).toBeCloseTo(180, 9);
  });

  it("body on the meridian for a southern observer", () => {
    expect(bodyAzimuth(-30, 0, -60)).toBeCloseTo(180, 9); // more southerly than the observer
    expect(bodyAzimuth(-30, 0, -10)).toBeCloseTo(0, 9); // north of the observer's zenith
  });

  it("lower culmination (H = 180°) is due north for a northern observer", () => {
    expect(bodyAzimuth(40, 180, 70)).toBeCloseTo(0, 9);
    expect(norm180(bodyAzimuth(40, 180, 50))).toBeCloseTo(0, 9);
  });

  it("rising body is due east and setting body is due west when δ = 0", () => {
    expect(bodyAzimuth(12, 270, 0)).toBeCloseTo(90, 9);
    expect(bodyAzimuth(12, 90, 0)).toBeCloseTo(270, 9);
    expect(bodyAzimuth(-33, 270, 0)).toBeCloseTo(90, 9);
  });

  it("body at the celestial pole is due north from a northern latitude (δ = +90°)", () => {
    expect(norm180(bodyAzimuth(12, 123, 90))).toBeCloseTo(0, 9);
  });

  it("agrees with an independent vector/rotation-matrix route on a grid", () => {
    // Independent route: unit vector of the body in the equatorial frame (X to the meridian
    // point on the equator, Y to the west, Z to the north pole) is rotated into the horizon
    // frame (north, east, up) by an orthonormal matrix built from the latitude.
    let worst = 0;
    for (const lat of [-75, -33.3, -5, 0, 4.5, 12.002, 45, 80]) {
      for (const dec of [-89, -60, -22.4, 0, 10, 23.4, 60, 89]) {
        for (let H = 0; H < 360; H += 17) {
          const p = lat * D;
          const rot = [
            [-Math.sin(p), 0, Math.cos(p)], // north
            [0, -1, 0], // east (= −west)
            [Math.cos(p), 0, Math.sin(p)], // up (zenith)
          ];
          const d = dec * D;
          const h = H * D;
          const vec = [[Math.cos(d) * Math.cos(h)], [Math.cos(d) * Math.sin(h)], [Math.sin(d)]];
          const out = mul(rot, vec);
          const [north, east, up] = [out[0][0], out[1][0], out[2][0]];
          if (Math.hypot(north, east) < 1e-6) continue; // near zenith: azimuth ill-conditioned
          const azVec = norm360(Math.atan2(east, north) * R);
          const altVec = Math.asin(up) * R;
          worst = Math.max(worst, Math.abs(norm180(bodyAzimuth(lat, H, dec) - azVec)));
          expect(Math.abs(bodyAltitude(lat, H, dec) - altVec)).toBeLessThan(1e-9);
        }
      }
    }
    expect(worst).toBeLessThan(1e-8);
  });

  it("local hour angle = GHA + east longitude, reduced to 0°–360°", () => {
    expect(localHourAngle(47.2, 8.6)).toBeCloseTo(55.8, 12);
    expect(localHourAngle(350, 20)).toBeCloseTo(10, 12);
    expect(localHourAngle(10, -20)).toBeCloseTo(350, 12);
    expect(localHourAngle(0, 0)).toBe(0);
  });

  it("zenith passage throws a plain UserError", () => {
    const m = msgOf(() => bodyAzimuth(20, 0, 20));
    expect(m).toMatch(/zenith/);
    expect(m).not.toMatch(/NaN|undefined/);
  });
});

describe("astro-azimuth: statistics", () => {
  it("round trip: horizontal angles made from a known mark azimuth recover it with zero scatter", () => {
    const lat = 9.0765, lon = 7.3986; // Abuja
    const truth = 213.456789;
    const rows = [0, 1, 2, 3].map((i) => {
      const gha = 20 + i * 0.75;
      const dec = -22.4 + i * 0.001;
      const lha = localHourAngle(gha, lon);
      return row(`R${i}`, gha, dec, norm360(truth - bodyAzimuth(lat, lha, dec)), i + 1);
    });
    const s = solveAstroAzimuth(lat, lon, rows);
    expect(s.mean).toBeCloseTo(truth, 9);
    expect(s.sd!).toBeLessThan(1e-9);
    expect(s.rows.every((r) => !r.flagged)).toBe(true);
  });

  it("hand calculation of mean, SD (n−1) and range", () => {
    // Target azimuths 100° + {+2″, −2″, +4″, −4″}: mean = 100°, v = +2, −2, +4, −4 arcseconds
    // Σv² = 4+4+16+16 = 40 ″²; SD = √(40/3) = 3.651484″; SD of mean = 3.651484/2 = 1.825742″; range = 8″
    const lat = 12, lon = 8.5;
    const offs = [2, -2, 4, -4];
    const rows = offs.map((o, i) => {
      const gha = 30 + i;
      const lha = localHourAngle(gha, lon);
      return row(`R${i}`, gha, -20, norm360(100 + o / 3600 - bodyAzimuth(lat, lha, -20)), i + 1);
    });
    const s = solveAstroAzimuth(lat, lon, rows);
    expect(s.mean).toBeCloseTo(100, 9);
    expect(s.sd! * 3600).toBeCloseTo(Math.sqrt(40 / 3), 6);
    expect(s.sdMean! * 3600).toBeCloseTo(Math.sqrt(40 / 3) / 2, 6);
    expect(s.range * 3600).toBeCloseTo(8, 6);
    expect(s.rows.map((r) => r.residual * 3600).map((x) => Math.round(x * 1e6) / 1e6)).toEqual(offs);
  });

  it("averages correctly across north (359°59′58″ and 0°00′02″ give 0°)", () => {
    const lat = 12, lon = 8.5, gha = 40;
    const bz = bodyAzimuth(lat, localHourAngle(gha, lon), -20);
    const rows = [
      row("A", gha, -20, norm360(-2 / 3600 - bz), 1),
      row("B", gha, -20, norm360(2 / 3600 - bz), 2),
    ];
    const s = solveAstroAzimuth(lat, lon, rows);
    expect(Math.abs(norm180(s.mean))).toBeLessThan(1e-9);
    expect(s.sd! * 3600).toBeCloseTo(Math.sqrt(8), 6); // v = ±2″, Σv² = 8, n−1 = 1
    expect(s.range * 3600).toBeCloseTo(4, 6);
  });

  it("flags an outlier beyond 3 SD when there are enough rows (12 rows, one off by 60″)", () => {
    // others at 0″, one at +60″: mean 5″; v = +55″ and −5″ (×11); SD = √((55²+11·25)/11) = √300 = 17.32″;
    // 3 SD = 51.96″ < 55″, so exactly that row is flagged.
    const lat = 12, lon = 8.5;
    const rows = Array.from({ length: 12 }, (_, i) => {
      const gha = 30 + i * 0.5;
      const o = i === 4 ? 60 : 0;
      return row(`R${i}`, gha, -20, norm360(150 + o / 3600 - bodyAzimuth(lat, localHourAngle(gha, lon), -20)), i + 1);
    });
    const s = solveAstroAzimuth(lat, lon, rows);
    expect(s.sd! * 3600).toBeCloseTo(Math.sqrt(300), 6);
    expect(s.rows.filter((r) => r.flagged).map((r) => r.id)).toEqual(["R4"]);
  });

  it("with 10 rows even a huge outlier cannot reach 3 SD (ratio is at most (n−1)/√n = 2.846)", () => {
    const lat = 12, lon = 8.5;
    const rows = Array.from({ length: 10 }, (_, i) => {
      const gha = 30 + i * 0.5;
      const o = i === 0 ? 3600 : 0;
      return row(`R${i}`, gha, -20, norm360(150 + o / 3600 - bodyAzimuth(lat, localHourAngle(gha, lon), -20)), i + 1);
    });
    const s = solveAstroAzimuth(lat, lon, rows);
    const ratio = Math.abs(s.rows[0].residual) / s.sd!;
    expect(ratio).toBeCloseTo(9 / Math.sqrt(10), 6);
    expect(s.rows.some((r) => r.flagged)).toBe(false);
  });

  it("a single row has no standard deviation (null), not NaN", () => {
    const s = solveAstroAzimuth(12, 8.5, [row("A", 30, -20, 100)]);
    expect(s.sd).toBeNull();
    expect(s.sdMean).toBeNull();
    expect(s.range).toBe(0);
    expect(s.rows[0].flagged).toBe(false);
  });

  it("identical rows give zero SD and no flags", () => {
    const s = solveAstroAzimuth(12, 8.5, [row("A", 30, -20, 100), row("B", 30, -20, 100), row("C", 30, -20, 100)]);
    expect(s.sd!).toBeLessThan(1e-9);
    expect(s.rows.some((r) => r.flagged)).toBe(false);
  });

  it("rejects bad latitude, bad longitude and no rows with plain sentences", () => {
    expect(msgOf(() => solveAstroAzimuth(90, 0, [row("A", 1, 1, 1)]))).toMatch(/Latitude/);
    expect(msgOf(() => solveAstroAzimuth(-120, 0, [row("A", 1, 1, 1)]))).toMatch(/Latitude/);
    expect(msgOf(() => solveAstroAzimuth(12, 400, [row("A", 1, 1, 1)]))).toMatch(/Longitude/);
    expect(msgOf(() => solveAstroAzimuth(12, 8, []))).toMatch(/at least one row/);
    expect(msgOf(() => solveAstroAzimuth(20, 0, [row("A", 0, 10, 0, 1), row("B", 0, 20, 0, 7)]))).toMatch(/^Line 7:/);
  });
});

describe("astro-azimuth: calculator", () => {
  it("is registered correctly", () => {
    expect(ASTRO_AZIMUTH_CALCULATORS).toHaveLength(1);
    expect(calc.id).toBe("astro-azimuth");
    expect(calc.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(calc.group).toBe("Astronomy (optional)");
    for (const w of ["astronomical", "azimuth", "hour angle"]) expect(calc.keywords!.toLowerCase()).toContain(w);
    for (const fld of calc.fields) expect(calc.example).toHaveProperty(fld.key);
    expect(calc.fields.find((x) => x.key === "rows")!.label).toMatch(/id, GHA, declination, horizontal angle/);
  });

  it("the example runs and gives the expected mean azimuth", () => {
    const res = calc.compute(calc.example, ctx);
    expect(res.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
    expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
    expect(res.working && res.working.length).toBeGreaterThan(0);
    // The example rows were generated for a mark at 137°42′10″ with ±8″ noise averaging 0, then rounded to 1″.
    const mean = parseAngle(kvOf(res, "Mean azimuth of the mark"));
    expect(Math.abs(mean - parseAngle("137 42 10")) * 3600).toBeLessThan(2);
    expect(tableOf(res).rows).toHaveLength(5);
    expect(tableOf(res).csvName).toBe("astro-azimuth");
    expect(kvOf(res, "Rows used")).toBe("5");
    expect(kvOf(res, "Mean azimuth as quadrant")).toMatch(/^S /);
  });

  it("working shows the user's numbers", () => {
    const w = calc.compute(calc.example, ctx).working!.join("\n");
    expect(w).toContain("47°12′40.0″"); // S1 GHA
    expect(w).toContain("Σv²");
    expect(w).toContain("tan A");
  });

  it("works in other angle formats and with a single row", () => {
    const deg: Ctx = { ...ctx, angle: "deg", ang: (d) => formatAngle(d, "deg", 4) };
    const one = calc.compute({ ...calc.example, rows: "S1, 47 12 40, -22 24 54, 259 52 30" }, deg);
    expect(JSON.stringify(one)).not.toMatch(/NaN|undefined|Infinity/);
    expect(kvOf(one, "Standard deviation of one row")).toMatch(/needs at least 2 rows/);
  });

  it("accepts decimal degrees, comments and tab/semicolon separators", () => {
    const rows = "# comment\nA; 47.2111; -22.4150; 259.875\n\nB\t47.9611\t-22.4153\t259.540";
    const res = run({ rows });
    expect(kvOf(res, "Rows used")).toBe("2");
  });

  it("raises a note that the 3 SD flag cannot fire for fewer than 11 rows", () => {
    const res = calc.compute(calc.example, ctx);
    expect(res.blocks.some((b) => b.kind === "note" && /11 or more/.test(b.text))).toBe(true);
  });

  it("12 rows produce a checks block (Passes/Fails) and no NaN", () => {
    const lines = Array.from({ length: 12 }, (_, i) => `R${i + 1}, ${40 + i * 0.5}, -20, 150`).join("\n");
    // identical horizontal angles but changing GHA make the mark azimuth drift, so only the shape of the output is checked
    const res = run({ rows: lines });
    expect(res.blocks.some((b) => b.kind === "checks")).toBe(true);
    expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("warns when the body is below the horizon", () => {
    const res = run({ rows: "A, 200, -22, 100" }); // H ≈ 208.6° at 12° N: sun far below the horizon
    expect(res.blocks.some((b) => b.kind === "note" && /below the horizon/.test(b.text))).toBe(true);
  });

  it("empty input throws or returns without NaN/undefined (smoke test)", () => {
    const empty: Record<string, string | boolean> = {};
    for (const f of calc.fields) {
      if (f.type === "textarea" || f.type === "text") empty[f.key] = "";
      else if (f.type === "checkbox") empty[f.key] = false;
      else empty[f.key] = calc.example[f.key];
    }
    let out = "";
    try {
      out = JSON.stringify(calc.compute(empty, ctx));
    } catch (e) {
      expect(e).toBeInstanceOf(UserError);
      out = (e as Error).message;
    }
    expect(out).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("empty fields give plain sentences that name the field", () => {
    expect(msgOf(() => run({ lat: "" }))).toMatch(/latitude/);
    expect(msgOf(() => run({ lon: "" }))).toMatch(/longitude/);
    expect(msgOf(() => run({ rows: "" }))).toMatch(/at least one observation row/);
    expect(msgOf(() => run({ rows: "# only a comment" }))).toMatch(/at least one observation row/);
  });

  it("bad input names the line and the column", () => {
    const base = "S1, 47 12 40, -22 24 54, 259 52 30";
    const m3 = msgOf(() => run({ rows: `${base}\n${base}\nS3, abc, -22 24 54, 259 52 30` }));
    expect(m3).toMatch(/^Line 3:/);
    expect(m3).toMatch(/GHA/);
    expect(m3).not.toMatch(/NaN|undefined/);

    const m2 = msgOf(() => run({ rows: `${base}\nS2, 47 12 40, -22 24 54` }));
    expect(m2).toMatch(/^Line 2:/);
    expect(m2).toMatch(/4 values/);

    const m4 = msgOf(() => run({ rows: "S1, 47 12 40, -95, 259 52 30" }));
    expect(m4).toMatch(/Line 1: declination must be between/);

    const m5 = msgOf(() => run({ rows: "S1, 400, -22, 100" }));
    expect(m5).toMatch(/Line 1: GHA must be between/);

    const m6 = msgOf(() => run({ rows: "S1, 47 12 40, -22 24 54, x" }));
    expect(m6).toMatch(/Line 1: horizontal angle/);

    const m7 = msgOf(() => run({ rows: "# header\n\n, 47 12 40, -22 24 54, 100" }));
    expect(m7).toMatch(/^Line 3:/);
    expect(m7).toMatch(/id/);

    expect(msgOf(() => run({ lat: "abc" }))).toMatch(/^Latitude:/);
    expect(msgOf(() => run({ lat: "95" }))).toMatch(/Latitude must be between/);
    expect(msgOf(() => run({ lon: "1 2 3 4" }))).toMatch(/^Longitude:/);
  });

  it("reports the zenith case with the line number", () => {
    const m = msgOf(() => run({ lat: "20", lon: "0", rows: "Z1, 0, 20, 100" }));
    expect(m).toMatch(/^Line 1:/);
    expect(m).toMatch(/zenith/);
  });

  it("south latitude and west longitude work (Cape Town-like station)", () => {
    const res = run({ lat: "-33 55", lon: "-18 25", rows: "A, 300, -20, 90\nB, 300 45, -20, 89 50" });
    expect(JSON.stringify(res)).not.toMatch(/NaN|undefined|Infinity/);
    expect(kvOf(res, "Observer latitude")).toMatch(/^-33/);
  });
});
