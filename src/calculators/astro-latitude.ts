import { DEG, UserError } from "../lib/angles";
import { num } from "../lib/parse";
import {
  ARCSEC,
  REFRACTION_COEFF_ARCSEC,
  REFRACTION_COEFF_STATUS,
  REFRACTION_FORMULA_WARN_Z_DEG,
  latitudeFromMeridian,
  reduceAltitude,
  type Body,
  type Culmination,
} from "../lib/astro-latitude";
import { kv, note, parseAng, str } from "./helpers";
import type { Block, Calculator, Ctx, Values } from "./types";

const BODIES: Body[] = ["star", "sun_lower", "sun_upper"];
const CASES: Culmination[] = ["upper_south", "upper_north", "lower"];

const BODY_LABEL: Record<Body, string> = {
  star: "Star (no semi-diameter)",
  sun_lower: "Sun, lower limb",
  sun_upper: "Sun, upper limb",
};

const CASE_LABEL: Record<Culmination, string> = {
  upper_south: "Upper culmination, body south of the zenith (φ = δ + z)",
  upper_north: "Upper culmination, body north of the zenith (φ = δ − z)",
  lower: "Lower culmination (φ = h + 90° − δ)",
};

const CASE_FORMULA: Record<Culmination, string> = {
  upper_south: "φ = δ + z",
  upper_north: "φ = δ − z",
  lower: "φ = h + 90° − δ",
};

/** Number typed in arc-seconds. */
function arcsecField(v: Values, key: string, label: string): number {
  return num(str(v, key), label);
}

function hemi(phiDeg: number): string {
  return phiDeg > 0 ? "North" : phiDeg < 0 ? "South" : "on the equator";
}

function compute(v: Values, ctx: Ctx) {
  const bodyRaw = str(v, "body");
  const caseRaw = str(v, "culmination");
  if (!BODIES.includes(bodyRaw as Body)) throw new UserError("Choose the body: star, Sun lower limb or Sun upper limb.");
  if (!CASES.includes(caseRaw as Culmination)) throw new UserError("Choose the case: upper culmination south of zenith, upper culmination north of zenith, or lower culmination.");
  const body = bodyRaw as Body;
  const culm = caseRaw as Culmination;
  const sun = body !== "star";
  const useFormula = v.refr_auto === true;

  const obsDeg = parseAng(str(v, "obs_alt"), "Observed altitude");
  const decDeg = parseAng(str(v, "declination"), "Declination");
  const indexArc = arcsecField(v, "index_error", "Index error (arc-seconds)");
  const sdArc = sun ? arcsecField(v, "semi_diameter", "Semi-diameter (arc-seconds)") : 0;
  const refrArc = useFormula ? 0 : arcsecField(v, "refraction", "Refraction (arc-seconds)");

  if (decDeg < -90 || decDeg > 90) throw new UserError("Declination must be from -90° to +90°. Check the value typed from the almanac.");

  const red = reduceAltitude({
    observedAlt: obsDeg * DEG,
    indexError: indexArc * ARCSEC,
    body,
    semiDiameter: sdArc * ARCSEC,
    refraction: refrArc * ARCSEC,
    useFormula,
  });
  const phi = latitudeFromMeridian(red.correctedAlt, decDeg * DEG, culm);

  const hDeg = red.correctedAlt / DEG;
  const zDeg = red.zenithDistance / DEG;
  const phiDeg = phi / DEG;
  const apparentDeg = red.apparentAlt / DEG;
  const refrArcUsed = red.refraction / ARCSEC;
  const sdSigned = red.sdCorrection / ARCSEC;
  const bodyAz = culm === "upper_south" ? 180 : 0;

  const blocks: Block[] = [];
  blocks.push(
    kv(
      [
        ["Corrected altitude h", ctx.ang(hDeg)],
        ["Zenith distance z = 90° − h", ctx.ang(zDeg)],
        ["Latitude φ", ctx.ang(phiDeg)],
        ["Latitude φ (decimal degrees)", ctx.f(phiDeg, 6) + "°"],
        ["Hemisphere", hemi(phiDeg)],
        ["Case used", CASE_LABEL[culm]],
        ["Body bearing at the observation (clockwise from north)", `${bodyAz}° (${bodyAz === 180 ? "south" : "north"})`],
      ],
      "Astronomical latitude",
    ),
  );

  const rows: string[][] = [
    ["Instrument reading", "", ctx.ang(obsDeg)],
    ["Index error (subtracted)", ctx.f(-indexArc) + "″", ctx.ang(apparentDeg)],
    [
      useFormula ? `Refraction (formula, ${REFRACTION_COEFF_STATUS})` : "Refraction (typed, subtracted)",
      ctx.f(-refrArcUsed) + "″",
      ctx.ang(apparentDeg - refrArcUsed / 3600),
    ],
    [
      body === "sun_lower" ? "Semi-diameter (lower limb, added)" : body === "sun_upper" ? "Semi-diameter (upper limb, subtracted)" : "Semi-diameter (star: none)",
      ctx.f(sdSigned) + "″",
      ctx.ang(hDeg),
    ],
  ];
  blocks.push({
    kind: "table",
    title: "Altitude corrections, step by step",
    columns: ["Step", "Correction", "Altitude after step"],
    rows,
    csvName: "astro-latitude-corrections.csv",
  });

  const checks: { label: string; pass: boolean; detail?: string }[] = [
    { label: "Corrected altitude is from 0° to 90°", pass: hDeg >= 0 && hDeg <= 90, detail: ctx.ang(hDeg) },
    { label: "Latitude is from −90° to +90°", pass: Math.abs(phiDeg) <= 90, detail: ctx.ang(phiDeg) },
  ];
  if (useFormula) {
    checks.push({
      label: `Apparent zenith distance is within ${REFRACTION_FORMULA_WARN_Z_DEG}° for the refraction formula`,
      pass: !red.formulaOutsideRange,
      detail: ctx.ang(90 - apparentDeg),
    });
  }
  blocks.push({ kind: "checks", items: checks });

  if (useFormula) {
    blocks.push(
      note(
        `Refraction used the mean formula R = ${REFRACTION_COEFF_ARCSEC}″ × tan z′ for 760 mm Hg and 10 °C. Formula: ${REFRACTION_COEFF_STATUS}. Correct it for the local pressure and temperature if you need better than a few arc-seconds.`,
        "warn",
      ),
    );
  }
  if (red.formulaOutsideRange) {
    blocks.push(note(`The apparent zenith distance is above ${REFRACTION_FORMULA_WARN_Z_DEG}°, where the simple refraction formula is poor. Prefer a tabulated refraction.`, "warn"));
  }
  if (sun) {
    blocks.push(note("Sun parallax in altitude (at most about 9″) is not applied. Add it into the refraction value if you need it.", "info"));
  }
  if (culm === "lower") {
    blocks.push(note("The lower-culmination relation φ = h + 90° − δ is written for an observer north of the equator (the body is seen below the north celestial pole).", "info"));
  }
  blocks.push(note("Declination is typed by you from an almanac for the exact date and time. This tool contains no ephemeris and no almanac data.", "info"));

  // Meridian section: x (east column) = horizontal distance toward the SOUTH, y (north column) = up. Unit circle.
  const bodyX = culm === "upper_south" ? Math.cos(red.correctedAlt) : -Math.cos(red.correctedAlt);
  const bodyY = Math.sin(red.correctedAlt);
  const poleX = phi >= 0 ? -Math.cos(phi) : Math.cos(-phi);
  const poleY = Math.sin(Math.abs(phi));
  blocks.push({
    kind: "plot",
    title: "Meridian section (x = horizontal, positive toward the south; y = up; unit circle, not to scale)",
    data: {
      circles: [{ e: 0, n: 0, r: 1 }],
      polys: [
        { pts: [[-1.15, 0], [1.15, 0]] },
        { pts: [[0, 0], [bodyX, bodyY]], dashed: true },
        { pts: [[0, 0], [poleX, poleY]], dashed: true },
      ],
      points: [
        { e: 0, n: 0, label: "Observer", fixed: true },
        { e: 0, n: 1, label: "Zenith" },
        { e: bodyX, n: bodyY, label: `Body h = ${ctx.ang(hDeg)}` },
        { e: poleX, n: poleY, label: `${phi >= 0 ? "North" : "South"} pole (altitude = |φ|)` },
        { e: -1.15, n: 0, label: "N" },
        { e: 1.15, n: 0, label: "S" },
      ],
    },
  });

  // Working: formula chain with the user's numbers.
  const w: string[] = [];
  w.push("Conventions: altitude h is measured up from the horizon, z = 90° − h; declination δ and latitude φ are positive north; bearings run clockwise from north.");
  w.push(`Body: ${BODY_LABEL[body]}.   Case: ${CASE_LABEL[culm]}.`);
  w.push(`1. Instrument reading h_obs = ${ctx.ang(obsDeg)}`);
  w.push(`2. Index error i = ${ctx.f(indexArc)}″ (reading minus true value, so it is subtracted):`);
  w.push(`   h′ = h_obs − i = ${ctx.ang(obsDeg)} − (${ctx.f(indexArc)}″) = ${ctx.ang(apparentDeg)}`);
  if (useFormula) {
    w.push(`3. Refraction from the mean formula (${REFRACTION_COEFF_STATUS}): z′ = 90° − h′ = ${ctx.ang(90 - apparentDeg)}`);
    w.push(`   R = ${REFRACTION_COEFF_ARCSEC}″ × tan z′ = ${REFRACTION_COEFF_ARCSEC}″ × tan(${ctx.ang(90 - apparentDeg)}) = ${ctx.f(refrArcUsed)}″`);
  } else {
    w.push(`3. Refraction R (typed) = ${ctx.f(refrArcUsed)}″, subtracted because refraction raises the apparent altitude.`);
  }
  if (body === "sun_lower") {
    w.push(`4. Sun lower limb: add the semi-diameter SD = ${ctx.f(sdArc)}″ to reach the centre.`);
    w.push(`   h = h′ − R + SD = ${ctx.ang(apparentDeg)} − ${ctx.f(refrArcUsed)}″ + ${ctx.f(sdArc)}″ = ${ctx.ang(hDeg)}`);
  } else if (body === "sun_upper") {
    w.push(`4. Sun upper limb: subtract the semi-diameter SD = ${ctx.f(sdArc)}″ to reach the centre.`);
    w.push(`   h = h′ − R − SD = ${ctx.ang(apparentDeg)} − ${ctx.f(refrArcUsed)}″ − ${ctx.f(sdArc)}″ = ${ctx.ang(hDeg)}`);
  } else {
    w.push("4. Star: no semi-diameter correction.");
    w.push(`   h = h′ − R = ${ctx.ang(apparentDeg)} − ${ctx.f(refrArcUsed)}″ = ${ctx.ang(hDeg)}`);
  }
  w.push(`5. Zenith distance z = 90° − h = 90° − ${ctx.ang(hDeg)} = ${ctx.ang(zDeg)}`);
  w.push(`6. Declination from the almanac δ = ${ctx.ang(decDeg)}`);
  if (culm === "upper_south") {
    w.push(`7. ${CASE_FORMULA[culm]} = (${ctx.ang(decDeg)}) + ${ctx.ang(zDeg)} = ${ctx.ang(phiDeg)}`);
  } else if (culm === "upper_north") {
    w.push(`7. ${CASE_FORMULA[culm]} = (${ctx.ang(decDeg)}) − ${ctx.ang(zDeg)} = ${ctx.ang(phiDeg)}`);
  } else {
    w.push(`7. ${CASE_FORMULA[culm]} = ${ctx.ang(hDeg)} + 90° − (${ctx.ang(decDeg)}) = ${ctx.ang(phiDeg)}`);
  }
  w.push(`8. Latitude φ = ${ctx.ang(phiDeg)} = ${ctx.f(phiDeg, 6)}° (${hemi(phiDeg)}).`);
  w.push(`   Body bearing at the observation: ${bodyAz}° clockwise from north.`);

  return { blocks, working: w };
}

export const ASTRO_LATITUDE: Calculator = {
  id: "astro-latitude",
  group: "Astronomy (optional)",
  title: "Astronomical latitude from a meridian altitude",
  hint: "Correct a meridian altitude of the Sun or a star and combine it with the almanac declination to get the latitude.",
  keywords: "astronomical latitude meridian altitude sun star culmination declination zenith distance refraction semi-diameter index error observation noon sight",
  fields: [
    {
      key: "body",
      label: "Body observed",
      type: "select",
      options: BODIES.map((b) => ({ value: b, label: BODY_LABEL[b] })),
      half: true,
    },
    {
      key: "culmination",
      label: "Case",
      type: "select",
      options: CASES.map((c) => ({ value: c, label: CASE_LABEL[c] })),
      half: true,
    },
    {
      key: "obs_alt",
      label: "Observed altitude at the meridian (degrees: decimal or DMS, e.g. 67 36 20)",
      type: "text",
      placeholder: "67 36 20",
      half: true,
    },
    {
      key: "index_error",
      label: "Index error (arc-seconds; reading minus true value, subtracted; type 0 if none)",
      type: "text",
      placeholder: "10",
      half: true,
    },
    {
      key: "semi_diameter",
      label: "Sun semi-diameter (arc-seconds, from the almanac; 16′ 05″ = 965)",
      type: "text",
      placeholder: "965",
      half: true,
      showIf: (v) => str(v, "body") !== "star",
    },
    {
      key: "refr_auto",
      label: `Compute refraction from R = ${REFRACTION_COEFF_ARCSEC}″ × tan z′ instead of typing it (${REFRACTION_COEFF_STATUS})`,
      type: "checkbox",
    },
    {
      key: "refraction",
      label: "Refraction (arc-seconds, positive number, subtracted)",
      type: "text",
      placeholder: "24",
      half: true,
      showIf: (v) => v.refr_auto !== true,
    },
    {
      key: "declination",
      label: "Declination δ from the almanac (degrees, negative = south)",
      type: "text",
      placeholder: "-10 08 18",
      half: true,
      hint: "Example values (a station near Kano) are illustrative, not almanac data.",
    },
  ],
  example: {
    body: "sun_lower",
    culmination: "upper_south",
    obs_alt: "67 36 20",
    index_error: "10",
    semi_diameter: "965",
    refr_auto: false,
    refraction: "24",
    declination: "-10 08 18",
  },
  compute,
};

export const ASTRO_LATITUDE_CALCULATORS: Calculator[] = [ASTRO_LATITUDE];
