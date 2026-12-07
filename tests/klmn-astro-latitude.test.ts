import { describe, expect, it } from "vitest";
import { formatAngle, UserError, DEG } from "../src/lib/angles";
import type { Block, Ctx, Values } from "../src/calculators/types";
import { ASTRO_LATITUDE_CALCULATORS } from "../src/calculators/astro-latitude";
import { CALCULATORS } from "../src/calculators/index";
import {
  ARCSEC,
  altitudeFromHourAngle,
  latitudeFromMeridian,
  meanRefraction,
  meridianAltitude,
  reduceAltitude,
  sideOfZenith,
  type Culmination,
} from "../src/lib/astro-latitude";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

const calc = ASTRO_LATITUDE_CALCULATORS[0];
const run = (over: Values = {}) => calc.compute({ ...calc.example, ...over }, ctx);

function kvRow(blocks: Block[], label: string): string {
  for (const b of blocks) {
    if (b.kind === "kv") {
      const r = b.rows.find((x) => x[0] === label);
      if (r) return r[1];
    }
  }
  throw new Error("row not found: " + label);
}

function msgOf(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(UserError);
    return (e as Error).message;
  }
  throw new Error("expected a UserError");
}

describe("astro-latitude: registration and shape", () => {
  it("is registered in the right group with a unique id", () => {
    expect(calc.id).toBe("astro-latitude");
    expect(calc.group).toBe("Astronomy (optional)");
    expect(CALCULATORS.some((c) => c.id === "astro-latitude")).toBe(true);
    expect(calc.keywords).toMatch(/astronomical/);
    expect(calc.keywords).toMatch(/latitude/);
    expect(calc.keywords).toMatch(/meridian/);
  });

  it("every field key is in the example and select values are valid", () => {
    for (const f of calc.fields) {
      expect(Object.prototype.hasOwnProperty.call(calc.example, f.key)).toBe(true);
      if (f.type === "select") expect(f.options!.map((o) => o.value)).toContain(calc.example[f.key]);
    }
  });
});

describe("astro-latitude: worked example (hand calculation)", () => {
  // Hand calculation in whole arc-seconds, Sun lower limb, station near Kano (illustrative values):
  //   reading 67°36′20″ = 67*3600 + 36*60 + 20 = 243380″
  //   index error +10″ is subtracted, refraction 24″ is subtracted, semi-diameter 965″ is added (lower limb)
  //   h = 243380 − 10 − 24 + 965 = 244311″ = 67°51′51″
  //   z = 324000 − 244311 = 79689″ = 22°08′09″
  //   delta = −(10*3600 + 8*60 + 18) = −36498″ = −10°08′18″
  //   upper culmination, body south of zenith: phi = delta + z = 79689 − 36498 = 43191″ = 11°59′51″
  it("gives phi = 11°59′51″ and the right h and z", () => {
    const r = run();
    expect(kvRow(r.blocks, "Corrected altitude h")).toBe("67°51′51.0″");
    expect(kvRow(r.blocks, "Zenith distance z = 90° − h")).toBe("22°08′09.0″");
    expect(kvRow(r.blocks, "Latitude φ")).toBe("11°59′51.0″");
    expect(parseFloat(kvRow(r.blocks, "Latitude φ (decimal degrees)"))).toBeCloseTo(43191 / 3600, 6);
    expect(kvRow(r.blocks, "Hemisphere")).toBe("North");
  });

  it("lib gives the same latitude to 1e-9 degrees", () => {
    const red = reduceAltitude({
      observedAlt: (243380 / 3600) * DEG,
      indexError: 10 * ARCSEC,
      body: "sun_lower",
      semiDiameter: 965 * ARCSEC,
      refraction: 24 * ARCSEC,
      useFormula: false,
    });
    expect(red.correctedAlt / DEG).toBeCloseTo(244311 / 3600, 9);
    expect(red.zenithDistance / DEG).toBeCloseTo(79689 / 3600, 9);
    const phi = latitudeFromMeridian(red.correctedAlt, (-36498 / 3600) * DEG, "upper_south");
    expect(phi / DEG).toBeCloseTo(43191 / 3600, 9);
  });

  it("working is non-empty and holds the user's numbers", () => {
    const w = run().working!.join("\n");
    expect(w).toContain("67°36′20.0″");
    expect(w).toContain("965.000″");
    expect(w).toContain("11°59′51.0″");
  });
});

describe("astro-latitude: the three meridian relations from known geometry", () => {
  // Textbook relations (Smart; Mueller; sources in docs/sources_LAT.md):
  //   upper, south: h = 90° − (phi − delta);  upper, north: h = 90° − (delta − phi);
  //   lower: h = phi + delta − 90°.
  // Independent route: sin h = sin phi sin delta + cos phi cos delta cos H with H = 0 (upper) or 180° (lower).
  it("upper culmination south of zenith: phi 12°, delta −10° gives h = 68°", () => {
    const phi = 12 * DEG, dec = -10 * DEG;
    const h = meridianAltitude(phi, dec, "upper_south");
    expect(h / DEG).toBeCloseTo(68, 12);
    expect(altitudeFromHourAngle(phi, dec, 0) / DEG).toBeCloseTo(68, 10);
    expect(latitudeFromMeridian(h, dec, "upper_south") / DEG).toBeCloseTo(12, 12);
  });

  it("upper culmination north of zenith: phi 12°, delta +20° gives h = 82°", () => {
    const phi = 12 * DEG, dec = 20 * DEG;
    const h = meridianAltitude(phi, dec, "upper_north");
    expect(h / DEG).toBeCloseTo(82, 12);
    expect(altitudeFromHourAngle(phi, dec, 0) / DEG).toBeCloseTo(82, 10);
    expect(latitudeFromMeridian(h, dec, "upper_north") / DEG).toBeCloseTo(12, 12);
  });

  it("lower culmination: phi 50°, delta +80° gives h = 40°", () => {
    const phi = 50 * DEG, dec = 80 * DEG;
    const h = meridianAltitude(phi, dec, "lower");
    expect(h / DEG).toBeCloseTo(40, 12);
    expect(altitudeFromHourAngle(phi, dec, Math.PI) / DEG).toBeCloseTo(40, 10);
    expect(latitudeFromMeridian(h, dec, "lower") / DEG).toBeCloseTo(50, 12);
  });

  it("round trip over a grid of latitudes and declinations (upper culmination, brute force)", () => {
    let n = 0;
    for (let phiD = -80; phiD <= 80; phiD += 10) {
      for (let decD = -85; decD <= 85; decD += 7.5) {
        const phi = phiD * DEG, dec = decD * DEG;
        const h = altitudeFromHourAngle(phi, dec, 0); // independent route
        if (h <= 0) continue;
        // asin() of a value within ~1e-10 of 1 loses digits (error about 1e-8 rad) in THIS independent
        // route, so grid points within 1° of the zenith are skipped. The zenith case itself is tested
        // exactly above (altitude 90°).
        if (Math.abs(phiD - decD) < 1) continue;
        const side = sideOfZenith(phi, dec);
        const culm: Culmination = side === "north" ? "upper_north" : "upper_south";
        expect(latitudeFromMeridian(h, dec, culm) / DEG).toBeCloseTo(phiD, 8);
        n++;
      }
    }
    expect(n).toBeGreaterThan(100);
  });

  it("round trip for the lower culmination over a grid (circumpolar bodies)", () => {
    let n = 0;
    for (let phiD = 5; phiD <= 85; phiD += 10) {
      for (let decD = 5; decD <= 85; decD += 10) {
        const phi = phiD * DEG, dec = decD * DEG;
        if (phiD + decD <= 90) continue; // lower culmination below the horizon
        const h = altitudeFromHourAngle(phi, dec, Math.PI);
        expect(latitudeFromMeridian(h, dec, "lower") / DEG).toBeCloseTo(phiD, 8);
        n++;
      }
    }
    expect(n).toBeGreaterThan(10);
  });

  it("through the calculator: star, north of zenith, h = 82°, delta = +20° gives 12°", () => {
    const r = run({ body: "star", culmination: "upper_north", obs_alt: "82", index_error: "0", refraction: "0", declination: "20" });
    expect(parseFloat(kvRow(r.blocks, "Latitude φ (decimal degrees)"))).toBeCloseTo(12, 9);
  });

  it("through the calculator: lower culmination, h = 40°, delta = +80° gives 50°", () => {
    const r = run({ body: "star", culmination: "lower", obs_alt: "40", index_error: "0", refraction: "0", declination: "80" });
    expect(parseFloat(kvRow(r.blocks, "Latitude φ (decimal degrees)"))).toBeCloseTo(50, 9);
    expect(kvRow(r.blocks, "Body bearing at the observation (clockwise from north)")).toContain("0°");
  });
});

describe("astro-latitude: corrections", () => {
  it("lower limb minus upper limb differs by exactly twice the semi-diameter", () => {
    const base = { observedAlt: 60 * DEG, indexError: 0, semiDiameter: 960 * ARCSEC, refraction: 30 * ARCSEC, useFormula: false };
    const lo = reduceAltitude({ ...base, body: "sun_lower" });
    const up = reduceAltitude({ ...base, body: "sun_upper" });
    const st = reduceAltitude({ ...base, body: "star" });
    expect((lo.correctedAlt - up.correctedAlt) / ARCSEC).toBeCloseTo(1920, 6);
    expect((st.correctedAlt - (60 * DEG - 30 * ARCSEC)) / ARCSEC).toBeCloseTo(0, 9);
  });

  it("a star ignores the semi-diameter", () => {
    const r = reduceAltitude({ observedAlt: 50 * DEG, indexError: 0, body: "star", semiDiameter: 5000 * ARCSEC, refraction: 0, useFormula: false });
    expect(r.correctedAlt / DEG).toBeCloseTo(50, 12);
  });

  it("mean refraction: hand values 58.3″·tan(45°) = 58.3″, 58.3″·tan(30°) = 33.6598″, zero at the zenith", () => {
    expect(meanRefraction(45 * DEG) / ARCSEC).toBeCloseTo(58.3, 9);
    expect(meanRefraction(30 * DEG) / ARCSEC).toBeCloseTo(58.3 * 0.5773502691896257, 9);
    expect(meanRefraction(0)).toBe(0);
  });

  it("formula option uses the apparent zenith distance after the index error", () => {
    // reading 67°36′20″, index 10″ -> h' = 67°36′10″, z' = 22°23′50″
    const zApp = (90 - (243380 - 10) / 3600) * DEG;
    const expected = 58.3 * Math.tan(zApp);
    const r = reduceAltitude({ observedAlt: (243380 / 3600) * DEG, indexError: 10 * ARCSEC, body: "star", semiDiameter: 0, refraction: 999 * ARCSEC, useFormula: true });
    expect(r.refraction / ARCSEC).toBeCloseTo(expected, 9);
    const c = run({ refr_auto: true, refraction: "999" });
    expect(JSON.stringify(c)).toMatch(/UNVERIFIED/);
    expect(c.working!.join("\n")).toContain("tan");
  });
});

describe("astro-latitude: edge cases and plain-sentence errors", () => {
  it("accepts an altitude of exactly 90° (zenith star): z = 0 and phi = delta", () => {
    const r = run({ body: "star", obs_alt: "90", index_error: "0", refraction: "0", declination: "12 00 00", culmination: "upper_south" });
    expect(parseFloat(kvRow(r.blocks, "Latitude φ (decimal degrees)"))).toBeCloseTo(12, 9);
    expect(kvRow(r.blocks, "Zenith distance z = 90° − h")).toBe("0°00′00.0″");
  });

  it("refuses an altitude above 90°", () => {
    const m = msgOf(() => run({ obs_alt: "91 00 00" }));
    expect(m).toMatch(/above 90/);
  });

  it("refuses a corrected altitude below 0°", () => {
    const m = msgOf(() => run({ body: "star", obs_alt: "0 00 10", refraction: "100", index_error: "0" }));
    expect(m).toMatch(/below the horizon/);
  });

  it("refuses a negative observed altitude", () => {
    expect(msgOf(() => run({ body: "star", obs_alt: "-5", refraction: "0", index_error: "0" }))).toMatch(/below the horizon/);
  });

  it("refuses a latitude outside ±90° and says what to check", () => {
    const m = msgOf(() => run({ body: "star", culmination: "upper_south", obs_alt: "10", refraction: "0", index_error: "0", declination: "20" }));
    expect(m).toMatch(/outside -90° to \+90°/);
    expect(m).toMatch(/Check the declination/);
  });

  it("refuses a declination beyond ±90°", () => {
    expect(msgOf(() => run({ declination: "95" }))).toMatch(/Declination must be/);
  });

  it("refuses the refraction formula very close to the horizon", () => {
    const m = msgOf(() => run({ body: "star", obs_alt: "3", refr_auto: true, index_error: "0", declination: "-80", culmination: "upper_south" }));
    expect(m).toMatch(/too low for the refraction formula/);
  });

  it("refuses a Sun semi-diameter of zero or a blank one", () => {
    expect(msgOf(() => run({ semi_diameter: "0" }))).toMatch(/semi-diameter/i);
    expect(msgOf(() => run({ semi_diameter: "" }))).toMatch(/Semi-diameter/);
  });

  it("negative declination and northern/southern hemisphere text", () => {
    // Upper culmination south of zenith, observer in the south: phi = delta + z = −30° + 10° = −20°.
    const r = run({ body: "star", obs_alt: "80", refraction: "0", index_error: "0", declination: "-30", culmination: "upper_south" });
    expect(parseFloat(kvRow(r.blocks, "Latitude φ (decimal degrees)"))).toBeCloseTo(-20, 9);
    expect(kvRow(r.blocks, "Hemisphere")).toBe("South");
  });

  it("bad input names the field and contains no NaN or undefined", () => {
    const m1 = msgOf(() => run({ obs_alt: "abc" }));
    expect(m1).toMatch(/Observed altitude/);
    const m2 = msgOf(() => run({ refraction: "abc" }));
    expect(m2).toMatch(/Refraction/);
    expect(m2).toMatch(/not a number/);
    const m3 = msgOf(() => run({ index_error: "x1" }));
    expect(m3).toMatch(/Index error/);
    const m4 = msgOf(() => run({ declination: "" }));
    expect(m4).toMatch(/Declination/);
    for (const m of [m1, m2, m3, m4]) expect(m).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("a bad select value gives a plain sentence", () => {
    expect(msgOf(() => run({ body: "moon" }))).toMatch(/Choose the body/);
    expect(msgOf(() => run({ culmination: "x" }))).toMatch(/Choose the case/);
  });
});

describe("astro-latitude: generic smoke checks", () => {
  it("the example runs and has a kv or table block, no NaN/undefined/Infinity, non-empty working", () => {
    const r = run();
    expect(r.blocks.some((b) => b.kind === "kv" || b.kind === "table")).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
    expect(r.working && r.working.length).toBeGreaterThan(0);
    expect(r.blocks.some((b) => b.kind === "checks")).toBe(true);
    expect(r.blocks.some((b) => b.kind === "plot")).toBe(true);
  });

  it("all three bodies and all three cases run cleanly on the example geometry", () => {
    for (const body of ["star", "sun_lower", "sun_upper"]) {
      const r = run({ body });
      expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
    }
    const r2 = run({ body: "star", culmination: "upper_north", obs_alt: "82", declination: "20", refraction: "0", index_error: "0" });
    expect(JSON.stringify(r2)).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("empty input throws or returns without NaN/undefined in the message", () => {
    const v: Values = {};
    for (const f of calc.fields) {
      if (f.type === "textarea" || f.type === "text") v[f.key] = "";
      else if (f.type === "checkbox") v[f.key] = false;
      else v[f.key] = calc.example[f.key];
    }
    let text = "";
    try {
      text = JSON.stringify(calc.compute(v, ctx));
    } catch (e) {
      expect(e).toBeInstanceOf(UserError);
      text = (e as Error).message;
    }
    expect(text).not.toMatch(/NaN|undefined/);
  });
});
