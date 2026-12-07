import { UserError } from "../lib/angles";
import { num } from "../lib/parse";
import {
  ARCSEC,
  FT_TO_M,
  lateralDisplacement,
  offsetFromAxis,
  plumbCheck,
  tiltErrorApprox,
  tiltErrorExact,
  toMetres,
  type LengthUnit,
  type ToleranceKind,
} from "../lib/plumb-check";
import { kv, note, parseAng, str } from "./helpers";
import type { Block, Calculator, Ctx, Result, Values } from "./types";

const DEG_PER_RAD = 180 / Math.PI;

/** Remove floating-point noise so that "-0.00" is never shown. */
const z = (x: number) => (Math.abs(x) < 1e-12 ? 0 : x);

/** A required number: blank gives a plain "Enter the …" sentence, junk gives the shared "is not a number" sentence. */
function req(v: Values, key: string, label: string): number {
  const s = str(v, key);
  if (s === "") throw new UserError(`Enter the ${label}.`);
  return num(s, label.charAt(0).toUpperCase() + label.slice(1));
}

function fmtRatio(n: number, ctx: Ctx): string {
  if (!Number.isFinite(n)) return "no lean (perfectly plumb)";
  return `1 : ${ctx.f(n, n >= 100 ? 0 : 1)}`;
}

function fmtTol(kind: ToleranceKind, typed: number, unit: LengthUnit, ctx: Ctx): string {
  if (kind === "ratio") return `1 : ${ctx.f(typed, Number.isInteger(typed) ? 0 : 2)}`;
  return `${ctx.f(typed, 4)} ${unit}`;
}

function unitOf(v: Values): LengthUnit {
  const u = str(v, "unit") || "m";
  if (u !== "m" && u !== "ft") throw new UserError('Choose the length unit: "metres" or "international feet".');
  return u;
}

function computePlumb(v: Values, ctx: Ctx): Result {
  const unit = unitOf(v);
  const name = str(v, "structure") || "Structure";
  const heightTyped = req(v, "height", "structure height");
  const height = toMetres(heightTyped, unit);
  if (!(height > 0)) throw new UserError("The structure height must be greater than zero.");

  const mode = str(v, "offsetMode") || "en";
  if (mode !== "en" && mode !== "axis") throw new UserError("Choose how the offset is given: east/north, or along/across an axis.");

  const working: string[] = [];
  working.push("Conventions: plane grid E then N in metres; azimuths clockwise from north; 1 ft = 0.3048 m exactly.");
  working.push(
    unit === "ft"
      ? `Height H = ${ctx.f(heightTyped, 4)} ft × ${FT_TO_M} = ${ctx.f(height, 6)} m`
      : `Height H = ${ctx.f(height, 6)} m`,
  );

  let dE: number;
  let dN: number;
  let axisAz = 0;
  let alongM = 0;
  let acrossM = 0;
  if (mode === "en") {
    const dxT = req(v, "dx", "east offset dx");
    const dyT = req(v, "dy", "north offset dy");
    dE = toMetres(dxT, unit);
    dN = toMetres(dyT, unit);
    working.push(`Offset of top relative to base: dx = ${ctx.f(dE, 6)} m (east), dy = ${ctx.f(dN, 6)} m (north)`);
  } else {
    const aT = req(v, "along", "offset along the axis");
    const cT = req(v, "across", "offset across the axis");
    axisAz = parseAng(str(v, "axisAz"), "Axis azimuth");
    alongM = toMetres(aT, unit);
    acrossM = toMetres(cT, unit);
    const o = offsetFromAxis(alongM, acrossM, axisAz);
    dE = z(o.dE);
    dN = z(o.dN);
    working.push(`Axis azimuth A = ${ctx.ang(axisAz)}; "along" points along the axis, "across" points 90° clockwise from it.`);
    working.push(`along = ${ctx.f(alongM, 6)} m, across = ${ctx.f(acrossM, 6)} m`);
    working.push(`dx = along·sin A + across·cos A = ${ctx.f(alongM, 6)}·${ctx.f(Math.sin((axisAz * Math.PI) / 180), 6)} + ${ctx.f(acrossM, 6)}·${ctx.f(Math.cos((axisAz * Math.PI) / 180), 6)} = ${ctx.f(dE, 6)} m`);
    working.push(`dy = along·cos A − across·sin A = ${ctx.f(alongM, 6)}·${ctx.f(Math.cos((axisAz * Math.PI) / 180), 6)} − ${ctx.f(acrossM, 6)}·${ctx.f(Math.sin((axisAz * Math.PI) / 180), 6)} = ${ctx.f(dN, 6)} m`);
  }

  const tolKind = (str(v, "tolKind") || "ratio") as ToleranceKind;
  if (tolKind !== "ratio" && tolKind !== "distance") throw new UserError("Choose how the tolerance is given: as a ratio 1 : n or as a distance.");
  const tolTyped = req(v, "tolValue", tolKind === "ratio" ? "tolerance n (as in 1 : n)" : "tolerance distance");
  if (!(tolTyped > 0)) {
    throw new UserError(tolKind === "ratio" ? "The tolerance n (as in 1 : n) must be greater than zero." : "The tolerance distance must be greater than zero.");
  }
  const tolValue = tolKind === "distance" ? toMetres(tolTyped, unit) : tolTyped;

  const r = plumbCheck(height, dE, dN, tolKind, tolValue);

  working.push(`Resultant out-of-plumb d = √(dx² + dy²) = √(${ctx.f(dE, 6)}² + ${ctx.f(dN, 6)}²) = ${ctx.f(r.resultant, 6)} m`);
  if (r.azimuthDeg === null) working.push("Direction of lean: not defined because the offset is zero.");
  else working.push(`Direction of lean = atan2(dx, dy) = atan2(${ctx.f(dE, 6)}, ${ctx.f(dN, 6)}) = ${ctx.ang(r.azimuthDeg)} (clockwise from north)`);
  working.push(`Tilt angle θ = atan(d / H) = atan(${ctx.f(r.resultant, 6)} / ${ctx.f(height, 6)}) = ${ctx.ang(r.tiltRad * DEG_PER_RAD)}`);
  working.push(
    Number.isFinite(r.ratioN)
      ? `Ratio 1 : n with n = H / d = ${ctx.f(height, 6)} / ${ctx.f(r.resultant, 6)} = ${ctx.f(r.ratioN, 2)}`
      : "Ratio 1 : n is not defined because d = 0 (perfectly plumb).",
  );
  if (tolKind === "ratio") {
    working.push(`Allowed offset = H / n_tol = ${ctx.f(height, 6)} / ${ctx.f(tolValue, 4)} = ${ctx.f(r.allowed, 6)} m`);
  } else {
    working.push(
      unit === "ft"
        ? `Allowed offset = ${ctx.f(tolTyped, 4)} ft × ${FT_TO_M} = ${ctx.f(r.allowed, 6)} m`
        : `Allowed offset = ${ctx.f(r.allowed, 6)} m (typed distance)`,
    );
  }
  working.push(`Test: d ≤ allowed → ${ctx.f(r.resultant, 6)} ≤ ${ctx.f(r.allowed, 6)} → ${r.pass ? "Passes" : "Fails"} (${ctx.f(r.utilisation * 100, 1)} % of the tolerance used)`);

  const rows: [string, string][] = [
    ["Structure", name],
    ["Height H (m)", ctx.f(height)],
    ["Offset of top, east dx (m)", ctx.f(dE, 4)],
    ["Offset of top, north dy (m)", ctx.f(dN, 4)],
  ];
  if (mode === "axis") {
    rows.push([`Typed along the axis at azimuth ${ctx.ang(axisAz)} (m)`, ctx.f(alongM, 4)]);
    rows.push(["Typed across the axis, to the right (m)", ctx.f(acrossM, 4)]);
  }
  rows.push(
    ["Resultant out of plumb d (m)", ctx.f(r.resultant, 4)],
    ["Resultant out of plumb d (mm)", ctx.f(r.resultant * 1000, 1)],
    ["Direction of lean (azimuth)", r.azimuthDeg === null ? "none (no offset)" : ctx.ang(r.azimuthDeg)],
    ["Tilt angle", ctx.ang(r.tiltRad * DEG_PER_RAD)],
    ["Tilt angle (arc-seconds)", ctx.f(r.tiltRad / ARCSEC, 1)],
    ["Ratio 1 : n (n = H / d)", fmtRatio(r.ratioN, ctx)],
    ["Lean per metre of height (mm/m)", ctx.f((r.resultant / height) * 1000, 3)],
    ["Tolerance typed", fmtTol(tolKind, tolTyped, unit, ctx)],
    ["Allowed offset (m)", ctx.f(r.allowed, 4)],
    ["Tolerance used", `${ctx.f(r.utilisation * 100, 1)} %`],
    ["Result", r.pass ? "Passes" : "Fails"],
  );

  const ext = Math.max(r.allowed, r.resultant) * 1.15;
  const blocks: Block[] = [
    kv(rows, `Structure plumb check: ${name}`),
    {
      kind: "checks",
      items: [
        {
          label: "Out of plumb is within the tolerance",
          pass: r.pass,
          detail: `${ctx.f(r.resultant, 4)} m measured, ${ctx.f(r.allowed, 4)} m allowed`,
        },
      ],
    },
    note(
      "The tolerance is whatever you typed. The example value 1 : 1000 is an UNVERIFIED placeholder, not a figure from a standard. Use the value in your project specification.",
      "warn",
    ),
  ];
  if (r.resultant > height * 0.1) {
    blocks.push(note("The offset is more than 10 % of the height. That is a very large lean; check that the units and the height are right.", "warn"));
  }
  blocks.push({
    kind: "plot",
    title: "Plan view of the top relative to the base: x = east (m), y = north (m). Circle = allowed offset",
    data: {
      polys: [
        { pts: [[0, 0], [dE, dN]] },
        { pts: [[-ext, 0], [ext, 0]], dashed: true },
        { pts: [[0, -ext], [0, ext]], dashed: true },
      ],
      circles: [{ e: 0, n: 0, r: r.allowed }],
      points: [
        { e: 0, n: 0, label: "Base", fixed: true },
        { e: dE, n: dN, label: "Top" },
      ],
    },
  });
  return { blocks, working };
}

const SENS_ALPHAS = [0, 10, 20, 30, 40, 50, 60, 70, 80];

function computeTilt(v: Values, ctx: Ctx): Result {
  const unit = unitOf(v);
  const iArcsec = req(v, "tiltI", "standing-axis tilt i (arc-seconds)");
  if (iArcsec < 0) throw new UserError("The tilt i is a size, so it cannot be negative. Enter it as a positive number of arc-seconds.");
  const alpha = parseAng(str(v, "tiltAlpha"), "Vertical angle α");
  const beta = parseAng(str(v, "tiltBeta"), "Angle β");
  if (Math.abs(alpha) >= 90) {
    throw new UserError("The vertical angle α must be between -90° and +90° (it is measured up from the horizon, not from the zenith).");
  }
  const distStr = str(v, "tiltDist");
  let distM: number | undefined;
  if (distStr !== "") {
    const d = num(distStr, "Horizontal distance to the point");
    if (d < 0) throw new UserError("The horizontal distance to the point cannot be negative.");
    distM = toMetres(d, unit);
  }

  const approx = z(tiltErrorApprox(iArcsec, alpha, beta));
  const exact = z(tiltErrorExact(iArcsec, alpha, beta));
  const maxErr = z(tiltErrorApprox(iArcsec, alpha, 90));
  const tanA = Math.tan((alpha * Math.PI) / 180);
  const sinB = Math.sin((beta * Math.PI) / 180);
  const diffPct = approx !== 0 ? (Math.abs(exact - approx) / Math.abs(approx)) * 100 : 0;

  const rows: [string, string][] = [
    ["Standing-axis tilt i (″)", ctx.f(iArcsec, 2)],
    ["Vertical angle α to the point", ctx.ang(alpha)],
    ["Angle β, sight direction to tilt direction", ctx.ang(beta)],
    ["Error in horizontal angle, i·tanα·sinβ (″)", ctx.f(approx, 2)],
    ["Error in horizontal angle (angle format)", ctx.ang(approx / 3600)],
    ["Largest possible error for this i and α (β = 90°) (″)", ctx.f(Math.abs(maxErr), 2)],
    ["Rigorous (no small-angle step) error (″)", ctx.f(exact, 2)],
    ["Formula differs from rigorous by", `${ctx.f(diffPct, 3)} %`],
  ];
  const working: string[] = [
    "Formula: error in horizontal angle ≈ i · tan α · sin β",
    "Assumption: i is small (arc-seconds, not degrees), so sin i ≈ i in radians and second-order terms are dropped.",
    "Standing-axis tilt is a set-up error: measuring on both faces does NOT remove it.",
    `i = ${ctx.f(iArcsec, 4)}″; α = ${ctx.ang(alpha)}; β = ${ctx.ang(beta)}`,
    `tan α = ${ctx.f(tanA, 6)}; sin β = ${ctx.f(sinB, 6)}`,
    `Error = ${ctx.f(iArcsec, 4)} × ${ctx.f(tanA, 6)} × ${ctx.f(sinB, 6)} = ${ctx.f(approx, 4)}″`,
    `Largest case (β = 90°): ${ctx.f(iArcsec, 4)} × ${ctx.f(tanA, 6)} × 1 = ${ctx.f(maxErr, 4)}″`,
    `Rigorous check (vector solution, no small-angle step) = ${ctx.f(exact, 4)}″, which differs from the formula by ${ctx.f(diffPct, 4)} %`,
  ];
  if (distM !== undefined) {
    const lat = lateralDisplacement(approx, distM);
    rows.push(["Horizontal distance to the point (m)", ctx.f(distM)]);
    rows.push(["Sideways shift of the pointing at that distance (mm)", ctx.f(lat * 1000, 2)]);
    working.push(`Sideways shift = D × error in radians = ${ctx.f(distM, 4)} × ${ctx.f(approx, 4)} × ${ARCSEC.toExponential(6)} = ${ctx.f(lat * 1000, 4)} mm  (1″ = ${ARCSEC.toExponential(6)} rad)`);
  }

  const table: Block = {
    kind: "table",
    title: `Error in the horizontal angle (″) for i = ${ctx.f(iArcsec, 2)}″, by vertical angle`,
    columns: ["Vertical angle α", "Error at your β (″)", "Largest error, β = 90° (″)"],
    rows: SENS_ALPHAS.map((a) => [
      ctx.ang(a),
      ctx.f(z(tiltErrorApprox(iArcsec, a, beta)), 2),
      ctx.f(z(tiltErrorApprox(iArcsec, a, 90)), 2),
    ]),
    csvName: "plumb-check-tilt-sensitivity",
  };

  const blocks: Block[] = [kv(rows, "Effect of standing-axis tilt on a sight to a high point"), table];
  if (diffPct > 1) {
    blocks.push(note(`The small-angle formula differs from the rigorous value by ${ctx.f(diffPct, 2)} %. The tilt or the vertical angle is large, so use the rigorous value.`, "warn"));
  }
  if (Math.abs(alpha) > 60) {
    blocks.push(note("Very steep sight: the error grows fast as α approaches 90°. Level the instrument very carefully.", "warn"));
  }
  blocks.push(
    note(
      "Formula: error in horizontal angle ≈ i · tan α · sin β, where β is the angle between the direction of the sight and the direction of the tilt. Small-angle assumption: i is a few arc-seconds. It is not removed by two-face observation. Source: W. Schofield and M. Breach, Engineering Surveying, 6th ed. (2007), chapter 5, section 'Effect of non-verticality of the instrument axis' (written there as e · cos δ · tan α with δ = 90° − β). Page number UNVERIFIED: checked against an online excerpt of the text, not the printed book.",
      "info",
    ),
  );
  return { blocks, working };
}

const isPlumb = (v: Values) => str(v, "task") !== "tilt";
const isTilt = (v: Values) => str(v, "task") === "tilt";

const plumbCheckCalculator: Calculator = {
  id: "plumb-check",
  group: "Cadastral, construction & mining",
  title: "Plumb check (verticality)",
  hint: "Checks how far a structure leans out of plumb, or how much a tilted instrument spoils a sight to a high point.",
  keywords:
    "plumb vertical verticality tilt lean out of plumb inclination standing axis vertical axis total station theodolite tower mast silo column building chimney tolerance",
  fields: [
    {
      key: "task",
      label: "Task",
      type: "select",
      options: [
        { value: "plumb", label: "Structure plumb check (lean of a building, mast, silo…)" },
        { value: "tilt", label: "Effect of instrument tilt on a sight to a high point" },
      ],
    },
    {
      key: "unit",
      label: "Length unit typed below",
      type: "select",
      half: true,
      options: [
        { value: "m", label: "Metres" },
        { value: "ft", label: "International feet (1 ft = 0.3048 m); results are always in metres" },
      ],
    },
    { key: "structure", label: "Structure name (optional)", type: "text", showIf: isPlumb, half: true },
    { key: "height", label: "Height of the structure, base to top", type: "text", showIf: isPlumb, half: true, placeholder: "125.000" },
    {
      key: "offsetMode",
      label: "How is the offset of the top given?",
      type: "select",
      showIf: isPlumb,
      half: true,
      options: [
        { value: "en", label: "East and north (dx, dy)" },
        { value: "axis", label: "Along and across an axis (azimuth typed)" },
      ],
    },
    {
      key: "dx",
      label: "dx: offset of the top relative to the base towards EAST (negative = west)",
      type: "text",
      showIf: (v) => isPlumb(v) && str(v, "offsetMode") !== "axis",
      half: true,
    },
    {
      key: "dy",
      label: "dy: offset of the top relative to the base towards NORTH (negative = south)",
      type: "text",
      showIf: (v) => isPlumb(v) && str(v, "offsetMode") !== "axis",
      half: true,
    },
    {
      key: "axisAz",
      label: "Azimuth of the axis, clockwise from north (for example 35 00 00)",
      type: "text",
      showIf: (v) => isPlumb(v) && str(v, "offsetMode") === "axis",
      half: true,
    },
    {
      key: "along",
      label: "Offset of the top ALONG the axis (negative = backwards)",
      type: "text",
      showIf: (v) => isPlumb(v) && str(v, "offsetMode") === "axis",
      half: true,
    },
    {
      key: "across",
      label: "Offset of the top ACROSS the axis (positive = to the right, 90° clockwise)",
      type: "text",
      showIf: (v) => isPlumb(v) && str(v, "offsetMode") === "axis",
      half: true,
    },
    {
      key: "tolKind",
      label: "Tolerance is given as",
      type: "select",
      showIf: isPlumb,
      half: true,
      options: [
        { value: "ratio", label: "A ratio 1 : n (type n)" },
        { value: "distance", label: "A distance (largest allowed offset of the top)" },
      ],
    },
    {
      key: "tolValue",
      label: "Tolerance value: n for 1 : n, or the distance (example 1000 is UNVERIFIED, use your specification)",
      type: "text",
      showIf: isPlumb,
      half: true,
      placeholder: "1000",
    },
    { key: "tiltI", label: "Standing-axis tilt i of the instrument (arc-seconds)", type: "text", showIf: isTilt, half: true, placeholder: "30" },
    {
      key: "tiltAlpha",
      label: "Vertical angle α to the point, up from the horizon (negative if below)",
      type: "text",
      showIf: isTilt,
      half: true,
      placeholder: "40 00 00",
    },
    {
      key: "tiltBeta",
      label: "Angle β between the direction of the sight and the direction of the tilt",
      type: "text",
      showIf: isTilt,
      half: true,
      placeholder: "60 00 00",
    },
    {
      key: "tiltDist",
      label: "Horizontal distance to the point (optional, gives the sideways shift)",
      type: "text",
      showIf: isTilt,
      half: true,
    },
  ],
  example: {
    task: "plumb",
    unit: "m",
    structure: "Tower B, Victoria Island, Lagos",
    height: "125.000",
    offsetMode: "en",
    dx: "0.030",
    dy: "-0.040",
    axisAz: "35 00 00",
    along: "0.025",
    across: "-0.010",
    tolKind: "ratio",
    tolValue: "1000",
    tiltI: "30",
    tiltAlpha: "40 00 00",
    tiltBeta: "60 00 00",
    tiltDist: "85.000",
  },
  compute(v, ctx) {
    const task = str(v, "task") || "plumb";
    if (task === "plumb") return computePlumb(v, ctx);
    if (task === "tilt") return computeTilt(v, ctx);
    throw new UserError("Choose a task: structure plumb check, or effect of instrument tilt.");
  },
};

export const PLUMB_CHECK_CALCULATORS: Calculator[] = [plumbCheckCalculator];
