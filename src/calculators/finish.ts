// Stage F calculators. FINISH_CALCULATORS contains only calculators that are finished and tested.
import { UserError } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import type { Pt } from "../lib/cogo";
import {
  CUT_MAX_DEG,
  CUT_MIN_DEG,
  angleIntersection,
  bearingDeg,
  bearingFromBaseline,
  cutIsStrong,
  dangerWarnDistance,
  rangeRange,
  resectionTienstra,
  type Side,
} from "../lib/finish";
import { kv, note, parseAng, str } from "./helpers";
import type { Block, Calculator, Ctx, PlotData, Values } from "./types";

/* ------------------------------------------------------------------ */
/* shared parsing                                                       */
/* ------------------------------------------------------------------ */

interface Station extends Pt {
  name: string;
  line: number;
  extra: string[];
}

/** Rows of "name, E, N, extra…". Exactly `count` rows are required. */
function parseStations(text: string, count: number, extraCols: number, what: string, example: string): Station[] {
  const rows = splitRows(text);
  const words = count === 2 ? "two" : "three";
  if (rows.length !== count) {
    throw new UserError(
      `Enter exactly ${words} ${what}, one per line (for example: ${example}). You entered ${rows.length}.`,
    );
  }
  return rows.map((r) => {
    const lbl = `Line ${r.line}`;
    if (r.cells.length < 3 + extraCols || !r.cells[0]) {
      throw new UserError(`${lbl}: each row needs ${3 + extraCols} values separated by commas (for example: ${example}).`);
    }
    return {
      name: r.cells[0],
      e: num(r.cells[1], "Easting", lbl),
      n: num(r.cells[2], "Northing", lbl),
      line: r.line,
      extra: r.cells.slice(3),
    };
  });
}

const sideWord = (s: Side) => (s === "port" ? "port (left)" : "starboard (right)");

function cutBlocks(cut: number, ctx: Ctx, label: string): Block[] {
  const ok = cutIsStrong(cut);
  const out: Block[] = [
    {
      kind: "checks",
      items: [
        {
          label: `Angle of cut between ${CUT_MIN_DEG}° and ${CUT_MAX_DEG}° (rule of thumb, not a standard)`,
          pass: ok,
          detail: `${label} ${ctx.ang(cut)}`,
        },
      ],
    },
  ];
  if (!ok) {
    out.push(
      note(
        `Weak geometry: the angle of cut is ${ctx.ang(cut)}. As a common rule of thumb (not a standard), lines of position should cross at between ${CUT_MIN_DEG}° and ${CUT_MAX_DEG}°. Outside that range a small error in a range or bearing moves the fix a long way.`,
        "warn",
      ),
    );
  }
  return out;
}

const PLAN_TITLE = "Plan view (east → x, north ↑ y, metres)";

/* ------------------------------------------------------------------ */
/* hydro-fix                                                            */
/* ------------------------------------------------------------------ */

function computeRangeRange(v: Values, ctx: Ctx) {
  const st = parseStations(str(v, "rrStations"), 2, 1, "stations with their measured range", "Apapa Beacon, 539600.00, 711200.00, 3640.05");
  const ranges = st.map((s) => {
    const r = num(s.extra[0], "Range", `Line ${s.line}`);
    if (r <= 0) throw new UserError(`Line ${s.line}: Range must be greater than zero.`);
    return r;
  });
  const side: Side = str(v, "rrSide") === "port" ? "port" : "starboard";
  const [s1, s2] = st;
  const res = rangeRange(s1, s2, ranges[0], ranges[1], side);
  const f = ctx.f;
  const ue = (s2.e - s1.e) / res.baseline, un = (s2.n - s1.n) / res.baseline;

  const blocks: Block[] = [
    kv(
      [
        ["Fix Easting", f(res.fix.e)],
        ["Fix Northing", f(res.fix.n)],
        ["Side of the line station 1 → station 2", sideWord(side)],
        ["Angle of cut at the fix", ctx.ang(res.cutDeg)],
        ["Distance between the stations", f(res.baseline)],
      ],
      "Range-range fix",
    ),
    ...cutBlocks(res.cutDeg, ctx, "Angle at the fix between the two stations:"),
  ];
  if (res.tangent) {
    blocks.push(note("The two circles only just touch, so the two solutions are the same point and the fix lies on the line between the stations. This is a very weak fix.", "warn"));
  }
  blocks.push({
    kind: "table",
    title: "Both intersection points",
    columns: ["Solution", "Side", "Easting", "Northing"],
    rows: [
      ["Selected fix", sideWord(side), f(res.fix.e), f(res.fix.n)],
      ["Other point", sideWord(side === "port" ? "starboard" : "port"), f(res.other.e), f(res.other.n)],
    ],
    csvName: "range-range-fix.csv",
  });
  const plot: PlotData = {
    circles: [
      { e: s1.e, n: s1.n, r: ranges[0] },
      { e: s2.e, n: s2.n, r: ranges[1] },
    ],
    polys: [
      { pts: [[s1.e, s1.n], [s2.e, s2.n]], dashed: true },
      { pts: [[s1.e, s1.n], [res.fix.e, res.fix.n]] },
      { pts: [[s2.e, s2.n], [res.fix.e, res.fix.n]] },
    ],
    points: [
      { e: s1.e, n: s1.n, label: s1.name, fixed: true },
      { e: s2.e, n: s2.n, label: s2.name, fixed: true },
      { e: res.fix.e, n: res.fix.n, label: "Fix" },
      { e: res.other.e, n: res.other.n, label: "Other point" },
    ],
  };
  blocks.push({ kind: "plot", title: `Range-range: circles and fix. ${PLAN_TITLE}`, data: plot });

  const working = [
    "METHOD: range-range fix (intersection of two circles). Conventions: E then N; bearings clockwise from north; distances in metres.",
    `Station 1 = ${s1.name} (E ${f(s1.e)}, N ${f(s1.n)}), measured range r1 = ${f(ranges[0])}`,
    `Station 2 = ${s2.name} (E ${f(s2.e)}, N ${f(s2.n)}), measured range r2 = ${f(ranges[1])}`,
    `Baseline d = √((E2−E1)² + (N2−N1)²) = √((${f(s2.e - s1.e)})² + (${f(s2.n - s1.n)})²) = ${f(res.baseline)}`,
    `a = (r1² − r2² + d²) / (2d) = (${f(ranges[0] ** 2)} − ${f(ranges[1] ** 2)} + ${f(res.baseline ** 2)}) / (2 × ${f(res.baseline)}) = ${f(res.a)}`,
    `h = √(r1² − a²) = √(${f(ranges[0] ** 2)} − ${f(res.a ** 2)}) = ${f(res.h)}`,
    `Unit vector from station 1 to station 2: u = (${f(ue, 6)}, ${f(un, 6)})`,
    `Foot of the common chord = station 1 + a·u = (${f(res.foot.e)}, ${f(res.foot.n)})`,
    "SIDE RULE: stand at station 1 and look towards station 2. Port is on your left, starboard on your right.",
    `Port point = foot + h·(−uN, uE) = (${f(res.port.e)}, ${f(res.port.n)})`,
    `Starboard point = foot + h·(uN, −uE) = (${f(res.starboard.e)}, ${f(res.starboard.n)})`,
    `Selected side: ${sideWord(side)}, so the fix is E ${f(res.fix.e)}, N ${f(res.fix.n)}`,
    `Angle of cut = angle station 1 – fix – station 2 = ${ctx.ang(res.cutDeg)} (the two circles cross at this angle)`,
    `Quality rule of thumb (not a standard): the cut should be between ${CUT_MIN_DEG}° and ${CUT_MAX_DEG}° (IHO Manual on Hydrography C-13, chapter 6).`,
  ];
  return { blocks, working };
}

function computeIntersection(v: Values, ctx: Ctx) {
  const mode = str(v, "aiMode") === "baseline" ? "baseline" : "bearing";
  const st = parseStations(
    str(v, "aiStations"),
    2,
    1,
    "shore stations with their observation",
    mode === "bearing" ? "Apapa Beacon, 539600.00, 711200.00, 142 48 55" : "Apapa Beacon, 539600.00, 711200.00, 41 53 33",
  );
  const [s1, s2] = st;
  const f = ctx.f;
  const obs = st.map((s) => {
    const text = s.extra.join(" ").trim();
    const what = mode === "bearing" ? "Bearing" : "Angle from the baseline";
    return parseAng(text, `Line ${s.line}: ${what}`);
  });
  const brg1 = mode === "bearing" ? obs[0] : bearingFromBaseline(s1, s2, obs[0]);
  const brg2 = mode === "bearing" ? obs[1] : bearingFromBaseline(s2, s1, obs[1]);
  const res = angleIntersection(s1, s2, brg1, brg2);

  const blocks: Block[] = [
    kv(
      [
        ["Fix Easting", f(res.fix.e)],
        ["Fix Northing", f(res.fix.n)],
        ["Angle of cut at the fix", ctx.ang(res.cutDeg)],
        [`Bearing from ${s1.name}`, ctx.ang(brg1)],
        [`Bearing from ${s2.name}`, ctx.ang(brg2)],
        [`Distance ${s1.name} → fix`, f(res.range1)],
        [`Distance ${s2.name} → fix`, f(res.range2)],
      ],
      "Angle intersection fix",
    ),
    ...cutBlocks(res.cutDeg, ctx, "Angle between the two lines of sight:"),
    {
      kind: "table",
      title: "Lines of sight",
      columns: ["Station", "Easting", "Northing", "Bearing to boat", "Distance to boat"],
      rows: [
        [s1.name, f(s1.e), f(s1.n), ctx.ang(brg1), f(res.range1)],
        [s2.name, f(s2.e), f(s2.n), ctx.ang(brg2), f(res.range2)],
      ],
      csvName: "angle-intersection-fix.csv",
    },
    {
      kind: "plot",
      title: `Angle intersection: lines of sight and fix. ${PLAN_TITLE}`,
      data: {
        polys: [
          { pts: [[s1.e, s1.n], [s2.e, s2.n]], dashed: true },
          { pts: [[s1.e, s1.n], [res.fix.e, res.fix.n]] },
          { pts: [[s2.e, s2.n], [res.fix.e, res.fix.n]] },
        ],
        points: [
          { e: s1.e, n: s1.n, label: s1.name, fixed: true },
          { e: s2.e, n: s2.n, label: s2.name, fixed: true },
          { e: res.fix.e, n: res.fix.n, label: "Fix" },
        ],
      },
    },
  ];
  const b1 = (brg1 * Math.PI) / 180, b2 = (brg2 * Math.PI) / 180;
  const working = [
    "METHOD: angle intersection from two shore stations. Conventions: E then N; bearings clockwise from north; distances in metres.",
    `Station 1 = ${s1.name} (E ${f(s1.e)}, N ${f(s1.n)}); station 2 = ${s2.name} (E ${f(s2.e)}, N ${f(s2.n)}); baseline = ${f(res.baseline)}`,
    mode === "bearing"
      ? `Observations are bearings: θ1 = ${ctx.ang(obs[0])}, θ2 = ${ctx.ang(obs[1])}`
      : `Observations are clockwise angles from the baseline: ${ctx.ang(obs[0])} at station 1 (from the direction to station 2), ${ctx.ang(obs[1])} at station 2 (from the direction to station 1).`,
    mode === "baseline"
      ? `θ1 = bearing(1→2) + angle1 = ${ctx.ang(bearingDeg(s1, s2))} + ${ctx.ang(obs[0])} = ${ctx.ang(brg1)}; θ2 = bearing(2→1) + angle2 = ${ctx.ang(bearingDeg(s2, s1))} + ${ctx.ang(obs[1])} = ${ctx.ang(brg2)}`
      : `Bearings used: θ1 = ${ctx.ang(brg1)}, θ2 = ${ctx.ang(brg2)}`,
    `Direction vectors: d1 = (sin θ1, cos θ1) = (${f(Math.sin(b1), 6)}, ${f(Math.cos(b1), 6)}); d2 = (${f(Math.sin(b2), 6)}, ${f(Math.cos(b2), 6)})`,
    `Solve station1 + t1·d1 = station2 + t2·d2 (2 × 2 system; its determinant is sin(θ1 − θ2) = ${f(Math.sin(b1 - b2), 6)}, never zero because parallel lines are refused)`,
    `t1 = ${f(res.range1)} m, t2 = ${f(res.range2)} m (both must be positive: the boat is in front of both stations)`,
    `Fix = station 1 + t1·d1 = E ${f(res.fix.e)}, N ${f(res.fix.n)}`,
    `Angle of cut = |θ1 − θ2| (taken to 0°–180°) = ${ctx.ang(res.cutDeg)}`,
    `Quality rule of thumb (not a standard): the cut should be between ${CUT_MIN_DEG}° and ${CUT_MAX_DEG}° (IHO Manual on Hydrography C-13, chapter 6).`,
  ];
  return { blocks, working };
}

function computeResection(v: Values, ctx: Ctx) {
  const st = parseStations(str(v, "resStations"), 3, 0, "known stations (A, B, C)", "A, 741200.00, 622500.00");
  const [A, B, C] = st;
  const alpha = parseAng(str(v, "resAlpha"), "Angle α (A to B)");
  const beta = parseAng(str(v, "resBeta"), "Angle β (B to C)");
  const dangerText = str(v, "resDanger");
  let userTol: number | undefined;
  if (dangerText !== "") {
    userTol = num(dangerText, "Danger-circle warning distance");
    if (userTol <= 0) throw new UserError("The danger-circle warning distance must be greater than zero, or leave it blank for 10 % of the circle radius.");
  }
  const f = ctx.f;
  const res = resectionTienstra(A, B, C, alpha, beta);
  const warnDist = dangerWarnDistance(res.circle.radius, userTol);
  const nearCircle = res.dangerDistance < warnDist;

  const blocks: Block[] = [
    kv(
      [
        ["Fix Easting", f(res.fix.e)],
        ["Fix Northing", f(res.fix.n)],
        ["Third angle γ (C to A) = 360° − α − β", ctx.ang(res.gamma)],
        ["Distance to A", f(res.ranges.A)],
        ["Distance to B", f(res.ranges.B)],
        ["Distance to C", f(res.ranges.C)],
      ],
      "Three-point resection (Tienstra)",
    ),
    kv(
      [
        ["Centre Easting", f(res.circle.centre.e)],
        ["Centre Northing", f(res.circle.centre.n)],
        ["Radius", f(res.circle.radius)],
        ["Distance of the fix from the circle", f(res.dangerDistance)],
        ["Warning distance", `${f(warnDist)}${userTol === undefined ? " (10 % of the radius, a rule of thumb, UNVERIFIED default)" : ""}`],
      ],
      "Danger circle (circle through A, B and C)",
    ),
    {
      kind: "checks",
      items: [
        {
          label: "Boat is clear of the danger circle",
          pass: !nearCircle,
          detail: `${f(res.dangerDistance)} m from the circle; warning distance ${f(warnDist)} m`,
        },
        {
          label: "Angles recomputed from the fix match the observed α and β",
          pass: Math.abs(res.residual.alpha) < 1e-6 && Math.abs(res.residual.beta) < 1e-6,
          detail: `differences ${f(res.residual.alpha * 3600, 3)}″ and ${f(res.residual.beta * 3600, 3)}″`,
        },
      ],
    },
  ];
  if (nearCircle) {
    blocks.push(
      note(
        `Danger circle: the boat is only ${f(res.dangerDistance)} m from the circle through the three stations (warning distance ${f(warnDist)} m). Every point on that circle sees A, B and C at the same angles, so the fix is weak or indeterminate. Choose different stations or move the vessel.`,
        "warn",
      ),
    );
  }
  blocks.push({
    kind: "table",
    title: "Stations seen from the fix",
    columns: ["Station", "Easting", "Northing", "Distance from fix", "Bearing from fix", "Interior angle of ABC"],
    rows: [
      [A.name, f(A.e), f(A.n), f(res.ranges.A), ctx.ang(bearingDeg(res.fix, A)), ctx.ang(res.interior.A)],
      [B.name, f(B.e), f(B.n), f(res.ranges.B), ctx.ang(bearingDeg(res.fix, B)), ctx.ang(res.interior.B)],
      [C.name, f(C.e), f(C.n), f(res.ranges.C), ctx.ang(bearingDeg(res.fix, C)), ctx.ang(res.interior.C)],
    ],
    csvName: "resection-fix.csv",
  });
  blocks.push({
    kind: "plot",
    title: `Resection: stations, rays, fix and danger circle. ${PLAN_TITLE}`,
    data: {
      circles: [{ e: res.circle.centre.e, n: res.circle.centre.n, r: res.circle.radius }],
      polys: [
        { pts: [[A.e, A.n], [B.e, B.n], [C.e, C.n]], closed: true, dashed: true },
        { pts: [[res.fix.e, res.fix.n], [A.e, A.n]] },
        { pts: [[res.fix.e, res.fix.n], [B.e, B.n]] },
        { pts: [[res.fix.e, res.fix.n], [C.e, C.n]] },
      ],
      points: [
        { e: A.e, n: A.n, label: A.name, fixed: true },
        { e: B.e, n: B.n, label: B.name, fixed: true },
        { e: C.e, n: C.n, label: C.name, fixed: true },
        { e: res.fix.e, n: res.fix.n, label: "Fix" },
      ],
    },
  });

  const s = res.orientation;
  const cotv = (deg: number) => Math.cos((deg * Math.PI) / 180) / Math.sin((deg * Math.PI) / 180);
  const cA = cotv(s * res.interior.A), cB = cotv(s * res.interior.B), cC = cotv(s * res.interior.C);
  const cAl = cotv(alpha), cBe = cotv(beta), cGa = cotv(res.gamma);
  const sum = res.K.A + res.K.B + res.K.C;
  const working = [
    "METHOD: three-point resection by Tienstra's formula (barycentric weights). Conventions: E then N; angles are measured clockwise at the boat, with A, B and C seen from left to right.",
    `Stations: A = ${A.name} (${f(A.e)}, ${f(A.n)}); B = ${B.name} (${f(B.e)}, ${f(B.n)}); C = ${C.name} (${f(C.e)}, ${f(C.n)})`,
    `Observed: α (A to B) = ${ctx.ang(alpha)}; β (B to C) = ${ctx.ang(beta)}`,
    `Third angle: γ (C to A) = 360° − α − β = 360° − ${ctx.ang(alpha)} − ${ctx.ang(beta)} = ${ctx.ang(res.gamma)}`,
    `Interior angles of triangle ABC: A = ${ctx.ang(res.interior.A)}, B = ${ctx.ang(res.interior.B)}, C = ${ctx.ang(res.interior.C)}`,
    `A → B → C runs ${s === 1 ? "clockwise" : "anticlockwise"} on the plan, so the interior angles carry the sign ${s === 1 ? "+" : "−"} (this keeps the formula valid when the boat is outside the triangle).`,
    "Weights: K_A = 1/(cot A − cot β), K_B = 1/(cot B − cot γ), K_C = 1/(cot C − cot α)  (the angle at the boat that sees side BC is β, side CA is γ, side AB is α)",
    `K_A = 1/(${f(cA, 6)} − (${f(cBe, 6)})) = ${f(res.K.A, 6)}`,
    `K_B = 1/(${f(cB, 6)} − (${f(cGa, 6)})) = ${f(res.K.B, 6)}`,
    `K_C = 1/(${f(cC, 6)} − (${f(cAl, 6)})) = ${f(res.K.C, 6)}`,
    `ΣK = ${f(sum, 6)}`,
    `E = (K_A·E_A + K_B·E_B + K_C·E_C) / ΣK = ${f(res.fix.e)}`,
    `N = (K_A·N_A + K_B·N_B + K_C·N_C) / ΣK = ${f(res.fix.n)}`,
    `Back-check: angles recomputed from the fix differ from α and β by ${f(res.residual.alpha * 3600, 4)}″ and ${f(res.residual.beta * 3600, 4)}″`,
    `Danger circle (through A, B, C): centre (${f(res.circle.centre.e)}, ${f(res.circle.centre.n)}), radius R = ${f(res.circle.radius)}`,
    `Distance fix → centre = ${f(Math.hypot(res.fix.e - res.circle.centre.e, res.fix.n - res.circle.centre.n))}; |that − R| = ${f(res.dangerDistance)}; warning distance = ${f(warnDist)}${userTol === undefined ? " (10 % of R, a rule of thumb, not a standard, UNVERIFIED default)" : " (your value)"}`,
    "If the boat is on that circle, K_A, K_B and K_C are all infinite: the fix is indeterminate, and the tool refuses it.",
  ];
  return { blocks, working };
}

const hydroFix: Calculator = {
  id: "hydro-fix",
  group: "Hydrographic surveying",
  title: "Position fixing (range-range, intersection, resection)",
  hint: "Fix a boat from two ranges, two bearings, or two sextant angles to three known shore stations, with a check on the geometry.",
  keywords:
    "fix position fixing hydrographic boat vessel range-range circles intersection bearing resection three-point tienstra danger circle sextant angle of cut",
  fields: [
    {
      key: "method",
      label: "Method",
      type: "select",
      options: [
        { value: "rr", label: "Range-range (two known stations, two measured ranges)" },
        { value: "ai", label: "Angle intersection (two shore stations, two bearings or angles)" },
        { value: "res", label: "Three-point resection (three known stations, two angles at the boat)" },
      ],
    },
    {
      key: "rrStations",
      label: "Stations: name, Easting, Northing, measured range to the boat (two lines, station 1 first)",
      type: "textarea",
      rows: 3,
      importColumns: ["name", "E", "N", "range"],
      placeholder: "Apapa Beacon, 539600.00, 711200.00, 3640.05",
      showIf: (v) => v.method === "rr",
    },
    {
      key: "rrSide",
      label: "Side of the line from station 1 to station 2",
      type: "select",
      hint: "Stand at station 1 and look towards station 2: port is on your left, starboard on your right.",
      options: [
        { value: "port", label: "Port (left)" },
        { value: "starboard", label: "Starboard (right)" },
      ],
      showIf: (v) => v.method === "rr",
      half: true,
    },
    {
      key: "aiMode",
      label: "What was observed at the shore stations",
      type: "select",
      options: [
        { value: "bearing", label: "Bearings (clockwise from grid north)" },
        { value: "baseline", label: "Horizontal angles clockwise from the other station" },
      ],
      showIf: (v) => v.method === "ai",
      half: true,
    },
    {
      key: "aiStations",
      label: "Stations: name, Easting, Northing, bearing or angle to the boat (two lines, station 1 first)",
      type: "textarea",
      rows: 3,
      importColumns: ["name", "E", "N", "angle"],
      hint: "Angles accept 142 48 55, 142°48′55″ or 142.815. With the baseline option the angle is measured clockwise from the direction to the other station.",
      placeholder: "Apapa Beacon, 539600.00, 711200.00, 142 48 55",
      showIf: (v) => v.method === "ai",
    },
    {
      key: "resStations",
      label: "Stations: name, Easting, Northing (three lines: A, B, C, seen from left to right from the boat)",
      type: "textarea",
      rows: 4,
      importColumns: ["name", "E", "N"],
      placeholder: "Beacon A, 741200.00, 622500.00",
      showIf: (v) => v.method === "res",
    },
    {
      key: "resAlpha",
      label: "Angle α at the boat between A and B (clockwise)",
      type: "text",
      placeholder: "37 14 27",
      showIf: (v) => v.method === "res",
      half: true,
    },
    {
      key: "resBeta",
      label: "Angle β at the boat between B and C (clockwise)",
      type: "text",
      placeholder: "34 25 37",
      showIf: (v) => v.method === "res",
      half: true,
    },
    {
      key: "resDanger",
      label: "Danger-circle warning distance in metres (blank = 10 % of the circle radius)",
      type: "text",
      placeholder: "blank",
      showIf: (v) => v.method === "res",
    },
  ],
  example: {
    method: "rr",
    rrStations: "Apapa Beacon, 539600.00, 711200.00, 3640.05\nTarkwa Bay Light, 545300.00, 710100.00, 3935.73",
    rrSide: "starboard",
    aiMode: "bearing",
    aiStations: "Apapa Beacon, 539600.00, 711200.00, 142 48 55\nTarkwa Bay Light, 545300.00, 710100.00, 242 47 02",
    resStations: "Beacon A, 741200.00, 622500.00\nBeacon B, 743900.00, 623800.00\nBeacon C, 746100.00, 622100.00",
    resAlpha: "37 14 27",
    resBeta: "34 25 37",
    resDanger: "",
  },
  compute(v, ctx) {
    const method = str(v, "method");
    if (method === "ai") return computeIntersection(v, ctx);
    if (method === "res") return computeResection(v, ctx);
    return computeRangeRange(v, ctx);
  },
};

export const FINISH_CALCULATORS: Calculator[] = [hydroFix];
