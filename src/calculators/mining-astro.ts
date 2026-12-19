// Stage N-b calculators: weisbach, dip-strike (checkpoint N-b1); astro-azimuth, astro-latitude come at N-b2.
import { UserError, norm360, toQuadrant } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import {
  WEISBACH_GAMMA_6FIG_ARCMIN,
  WEISBACH_GAMMA_7FIG_ARCMIN,
  apparentDip,
  compass8,
  planeFromThreePoints,
  trueDipFromApparent,
  weisbachTransfer,
  type DipPoint,
  type Plane,
  type WeisbachTriangle,
} from "../lib/mining-astro";
import { kv, note, parseAng, reqNum, str } from "./helpers";
import type { Block, Calculator, Ctx, PlotData } from "./types";

const ARCSEC = "″";

// ───────────────────────────── Weisbach ─────────────────────────────

function weisbachTriWorking(label: string, c: number, a: number, b: number, t: WeisbachTriangle, tol: number, ctx: Ctx): string[] {
  const shortIsA = a < b;
  const side = (x: number) => ctx.f(x, 3);
  return [
    `${label}: a = CB = ${side(a)} m, b = CA = ${side(b)} m, c = AB = ${side(c)} m, γ = ${ctx.ang(t.gammaDeg)} (wire B is to the ${t.sign > 0 ? "right, clockwise" : "left, anticlockwise"} of wire A as seen from C, so s = ${t.sign > 0 ? "+1" : "−1"}).`,
    `  sin α = (a / c) · sin γ = (${side(a)} / ${side(c)}) · sin(${ctx.ang(t.gammaDeg)}) = ${t.ratioA.toFixed(9)}`,
    `  sin β = (b / c) · sin γ = (${side(b)} / ${side(c)}) · sin(${ctx.ang(t.gammaDeg)}) = ${t.ratioB.toFixed(9)}`,
    shortIsA
      ? `  a < b, so wire B is the nearer one: the angle α (opposite the shorter side a) is small: α = asin(${t.ratioA.toFixed(9)}) = ${ctx.ang(t.alphaDeg)}; β (opposite the longer side b) is close to 180°: β = 180° − asin(${t.ratioB.toFixed(9)}) = ${ctx.ang(t.betaDeg)}.`
      : `  b < a, so wire A is the nearer one: the angle β (opposite the shorter side b) is small: β = asin(${t.ratioB.toFixed(9)}) = ${ctx.ang(t.betaDeg)}; α (opposite the longer side a) is close to 180°: α = 180° − asin(${t.ratioA.toFixed(9)}) = ${ctx.ang(t.alphaDeg)}.`,
    `  Closure: α + β + γ − 180° = ${ctx.f(t.closureSec, 2)}${ARCSEC} (tolerance ±${ctx.f(tol, 2)}${ARCSEC}): ${Math.abs(t.closureSec) <= tol ? "OK" : "FAILS"}.`,
  ];
}

const weisbach: Calculator = {
  id: "weisbach",
  group: "Cadastral, construction & mining",
  title: "Shaft plumbing – Weisbach triangle",
  hint: "Carry an azimuth down a shaft using two plumb wires and a Weisbach triangle at the top and at the bottom.",
  keywords: "weisbach shaft plumb wires orientation mine underground azimuth transfer correlation triangle",
  fields: [
    { key: "c", label: "Wire separation c = AB (m)", type: "text", half: true },
    { key: "tol", label: "Closure tolerance for α + β + γ − 180° (arc-seconds)", type: "text", half: true, hint: "Your own limit. The default of 10″ is a choice made for this tool (UNVERIFIED), not a published standard." },
    { key: "sGamma", label: "SURFACE: angle γ at the instrument between the two wires (+ if wire B is to the right/clockwise of wire A, − if to the left)", type: "text", half: true },
    { key: "sA", label: "SURFACE: a = distance instrument to wire B (m)", type: "text", half: true },
    { key: "sB", label: "SURFACE: b = distance instrument to wire A (m)", type: "text", half: true },
    { key: "sAzRef", label: "SURFACE: azimuth of the reference line, instrument → reference object", type: "text", half: true },
    { key: "sAng", label: "SURFACE: measured angle from the reference object to wire A (clockwise)", type: "text", half: true },
    { key: "uGamma", label: "UNDERGROUND: angle γ at the instrument between the two wires (+ if wire B is to the right/clockwise of wire A, − if to the left)", type: "text", half: true },
    { key: "uA", label: "UNDERGROUND: a = distance instrument to wire B (m)", type: "text", half: true },
    { key: "uB", label: "UNDERGROUND: b = distance instrument to wire A (m)", type: "text", half: true },
    { key: "uAng", label: "UNDERGROUND: measured angle from the underground reference object to wire A (clockwise)", type: "text", half: true },
  ],
  // Onyeama-type coal mine shaft, Enugu. Values built from known geometry (wire line azimuth 123°27′24″).
  example: {
    c: "3.250",
    tol: "10",
    sGamma: "0 07 15",
    sA: "6.050",
    sB: "2.800",
    sAzRef: "201 15 00",
    sAng: "281 58 54",
    uGamma: "-0 07 12",
    uA: "2.450",
    uB: "5.700",
    uAng: "2 45 58",
  },
  compute(v, ctx) {
    const c = reqNum(v, "c", "Wire separation c");
    const tol = reqNum(v, "tol", "Closure tolerance");
    const sGamma = parseAng(str(v, "sGamma"), "Surface angle γ");
    const sA = reqNum(v, "sA", "Surface distance a");
    const sB = reqNum(v, "sB", "Surface distance b");
    const sAzRef = parseAng(str(v, "sAzRef"), "Surface reference azimuth");
    const sAng = parseAng(str(v, "sAng"), "Surface angle reference object to wire A");
    const uGamma = parseAng(str(v, "uGamma"), "Underground angle γ");
    const uA = reqNum(v, "uA", "Underground distance a");
    const uB = reqNum(v, "uB", "Underground distance b");
    const uAng = parseAng(str(v, "uAng"), "Underground angle reference object to wire A");

    const r = weisbachTransfer({
      c,
      tolSec: tol,
      surface: { gammaDeg: sGamma, a: sA, b: sB, azRefDeg: sAzRef, angRefToADeg: sAng },
      under: { gammaDeg: uGamma, a: uA, b: uB, angRefToADeg: uAng },
    });
    const s = r.surfaceTri;
    const u = r.underTri;

    const blocks: Block[] = [];
    blocks.push(
      kv(
        [
          ["Azimuth of wire line A → B (from the surface)", ctx.ang(r.azAB)],
          ["Azimuth of wire line B → A", ctx.ang(norm360(r.azAB + 180))],
          ["Azimuth of the underground reference line (instrument → reference object)", ctx.ang(r.azRef2)],
          ["Azimuth underground, instrument → wire A", ctx.ang(r.azCA2)],
          ["Azimuth on the surface, instrument → wire A", ctx.ang(r.azCA1)],
        ],
        "Azimuth transfer",
      ),
    );
    const row = (lab: string, t: WeisbachTriangle, a: number, b: number): string[] => [
      lab,
      ctx.ang(t.gammaDeg),
      ctx.f(a, 3),
      ctx.f(b, 3),
      ctx.ang(t.alphaDeg),
      ctx.ang(t.betaDeg),
      ctx.f(t.closureSec, 2),
      ctx.f(t.offset, 3),
    ];
    blocks.push({
      kind: "table",
      title: "Weisbach triangles",
      columns: ["Set-up", "γ", "a (m)", "b (m)", "α at wire A", "β at wire B", "Closure (″)", "Offset of instrument from line AB (m)"],
      rows: [row("Surface", s, sA, sB), row("Underground", u, uA, uB)],
      csvName: "weisbach-triangles",
    });
    blocks.push({
      kind: "checks",
      items: [
        { label: "Surface triangle closes (α + β + γ = 180°)", pass: r.surfaceClosureOk, detail: `${ctx.f(s.closureSec, 2)}${ARCSEC} against ±${ctx.f(tol, 2)}${ARCSEC}` },
        { label: "Underground triangle closes (α + β + γ = 180°)", pass: r.underClosureOk, detail: `${ctx.f(u.closureSec, 2)}${ARCSEC} against ±${ctx.f(tol, 2)}${ARCSEC}` },
        { label: "Surface: γ is under 45′ (rule of thumb, UNVERIFIED)", pass: s.gammaDeg * 60 <= WEISBACH_GAMMA_6FIG_ARCMIN, detail: `γ = ${ctx.f(s.gammaDeg * 60, 2)}′` },
        { label: "Underground: γ is under 45′ (rule of thumb, UNVERIFIED)", pass: u.gammaDeg * 60 <= WEISBACH_GAMMA_6FIG_ARCMIN, detail: `γ = ${ctx.f(u.gammaDeg * 60, 2)}′` },
        { label: "Surface: nearer wire is no farther than c from the instrument (rule of thumb, UNVERIFIED)", pass: s.nearOverC <= 1, detail: `nearer distance / c = ${ctx.f(s.nearOverC, 2)}` },
        { label: "Underground: nearer wire is no farther than c from the instrument (rule of thumb, UNVERIFIED)", pass: u.nearOverC <= 1, detail: `nearer distance / c = ${ctx.f(u.nearOverC, 2)}` },
      ],
    });
    if (!r.surfaceClosureOk || !r.underClosureOk)
      blocks.push(
        note(
          "A triangle does not close within your tolerance. Re-measure a, b, c and γ, and check that the instrument stands on the line through the wires (so that one distance is about the other plus c).",
          "warn",
        ),
      );
    if (r.gammaWarnings.length > 0)
      blocks.push(
        note(
          `Poorly shaped triangle: ${r.gammaWarnings.join("; ")}. A small γ (a few minutes) and an instrument close to the nearer wire keep the error in the transferred azimuth small. Rule of thumb from lecture notes, UNVERIFIED against a textbook: γ below ${WEISBACH_GAMMA_7FIG_ARCMIN}′ for 7-figure work, below ${WEISBACH_GAMMA_6FIG_ARCMIN}′ for 6-figure work, and the nearer wire closer to the instrument than c. Set up again closer to the line through the wires.`,
          "warn",
        ),
      );
    else
      blocks.push(
        note(
          `Triangle shape is acceptable by the rule of thumb (UNVERIFIED, from lecture notes): γ below ${WEISBACH_GAMMA_6FIG_ARCMIN}′ and the nearer wire closer than c.`,
          "info",
        ),
      );
    const { A, B, C1, C2 } = r.coords;
    const plot: PlotData = {
      polys: [
        { pts: [C1, A, B] },
        { pts: [C2, A, B], dashed: true },
      ],
      points: [
        { e: A[0], n: A[1], label: "Wire A", fixed: true },
        { e: B[0], n: B[1], label: "Wire B", fixed: true },
        { e: C1[0], n: C1[1], label: "C surface" },
        { e: C2[0], n: C2[1], label: "C underground" },
      ],
    };
    blocks.push({ kind: "plot", title: "Plan, east (x) and north (y), metres, wire A at the origin. Solid: surface set-up. Dashed: underground set-up. True scale (the triangles are very slender).", data: plot });

    const working: string[] = [
      "Weisbach triangle. Names: A and B are the wires, c = AB; C is the instrument near the line AB extended; a = CB, b = CA; γ is the small angle at C between the wires; α is the angle at A and β the angle at B.",
      "Sine rule: sin α = (a / c) · sin γ and sin β = (b / c) · sin γ. The angle opposite the shorter of a and b is small; the angle opposite the longer is 180° minus the asin value.",
      "Azimuths are clockwise from north. s = +1 if wire B is clockwise (to the right) of wire A seen from C, else −1.",
      "",
      ...weisbachTriWorking("Surface", c, sA, sB, s, tol, ctx),
      `Az(C→A) = Az(C→RO) + angle(RO→A) = ${ctx.ang(sAzRef)} + ${ctx.ang(sAng)} = ${ctx.ang(r.azCA1)}`,
      `Az(A→B) = Az(C→A) + 180° − s·α = ${ctx.ang(r.azCA1)} + 180° − (${s.sign > 0 ? "+1" : "−1"}) · ${ctx.ang(s.alphaDeg)} = ${ctx.ang(r.azAB)}`,
      "",
      ...weisbachTriWorking("Underground", c, uA, uB, u, tol, ctx),
      `Az(C₂→A) = Az(A→B) − 180° + s₂·α₂ = ${ctx.ang(r.azAB)} − 180° + (${u.sign > 0 ? "+1" : "−1"}) · ${ctx.ang(u.alphaDeg)} = ${ctx.ang(r.azCA2)}`,
      `Az(C₂→RO₂) = Az(C₂→A) − angle(RO₂→A) = ${ctx.ang(r.azCA2)} − ${ctx.ang(uAng)} = ${ctx.ang(r.azRef2)}`,
      "",
      "The wires hang in the same vertical plane at the surface and underground, so the wire line AB has the same azimuth at both levels.",
      "Formula source: sine rule applied to the Weisbach triangle as in mining-surveying lecture notes (see docs/sources_N_B.md; textbook page UNVERIFIED).",
    ];
    return { blocks, working };
  },
};

// ───────────────────────────── Dip and strike ─────────────────────────────

function parseDipPoints(text: string): DipPoint[] {
  const rows = splitRows(text);
  if (rows.length === 0) throw new UserError("Enter three points, one per line: name, E, N, elevation (for example: BH-1, 335210.00, 713640.00, 141.82).");
  if (rows.length !== 3) throw new UserError(`The three-point problem needs exactly 3 points, one per line, but ${rows.length} were entered.`);
  return rows.map((r, i) => {
    const lbl = `Line ${r.line}`;
    const c = r.cells;
    if (c.length < 3) throw new UserError(`${lbl}: each point needs a name, E, N and elevation separated by commas (for example: BH-1, 335210.00, 713640.00, 141.82).`);
    const named = c.length >= 4;
    const k = named ? 1 : 0;
    return {
      name: named ? c[0] : `P${i + 1}`,
      e: num(c[k], "Easting", lbl),
      n: num(c[k + 1], "Northing", lbl),
      z: num(c[k + 2], "Elevation", lbl),
    };
  });
}

function planeKv(p: Plane, ctx: Ctx): [string, string][] {
  if (p.flat || p.strikeDeg === null || p.dipDirDeg === null)
    return [
      ["True dip", ctx.ang(0)],
      ["Strike", "not defined (horizontal plane)"],
      ["Dip direction", "not defined (horizontal plane)"],
    ];
  return [
    ["Strike, azimuth (right-hand rule)", ctx.ang(p.strikeDeg)],
    ["Strike, quadrant bearing", toQuadrant(p.strikeDeg, 0)],
    ["True dip", ctx.ang(p.dipDeg)],
    ["Dip direction, azimuth", ctx.ang(p.dipDirDeg)],
    ["Dip direction, compass", compass8(p.dipDirDeg)],
    ["Dip / dip direction", `${ctx.ang(p.dipDeg)} toward ${ctx.ang(p.dipDirDeg)}`],
  ];
}

function planePlot(p: Plane, centre: [number, number], half: number, pts: { e: number; n: number; label?: string }[]): PlotData {
  const polys: NonNullable<PlotData["polys"]> = [];
  if (!p.flat && p.strikeDeg !== null && p.dipDirDeg !== null) {
    const sx = Math.sin((p.strikeDeg * Math.PI) / 180), sy = Math.cos((p.strikeDeg * Math.PI) / 180);
    const dx = Math.sin((p.dipDirDeg * Math.PI) / 180), dy = Math.cos((p.dipDirDeg * Math.PI) / 180);
    polys.push({ pts: [[centre[0] - half * sx, centre[1] - half * sy], [centre[0] + half * sx, centre[1] + half * sy]] });
    polys.push({ pts: [centre, [centre[0] + 0.5 * half * dx, centre[1] + 0.5 * half * dy]], dashed: true });
  }
  return { polys, points: pts };
}

function planeWorking(p: Plane, ctx: Ctx): string[] {
  if (p.flat || p.strikeDeg === null || p.dipDirDeg === null) return ["The fall of the plane is zero in every direction, so the dip is 0° and the strike and dip direction are not defined."];
  return [
    `Fall per metre toward east = ${p.descentE.toFixed(8)}, toward north = ${p.descentN.toFixed(8)}.`,
    `Dip direction = atan2(east fall, north fall) = ${ctx.ang(p.dipDirDeg)}.`,
    `True dip = atan( √(${p.descentE.toFixed(8)}² + ${p.descentN.toFixed(8)}²) ) = ${ctx.ang(p.dipDeg)}.`,
    `Strike (right-hand rule) = dip direction − 90° = ${ctx.ang(p.strikeDeg)} = ${toQuadrant(p.strikeDeg, 0)}.`,
  ];
}

const dipStrike: Calculator = {
  id: "dip-strike",
  group: "Cadastral, construction & mining",
  title: "Dip and strike",
  hint: "Find strike, dip and dip direction from three borehole points, an apparent dip, or two apparent dips.",
  keywords: "dip strike geology borehole three-point apparent dip seam coal bed orientation plane azimuth",
  fields: [
    {
      key: "mode",
      label: "What do you want to solve?",
      type: "select",
      options: [
        { value: "three", label: "Three-point problem (three points with E, N and elevation)" },
        { value: "apparent", label: "Apparent dip from true dip, strike and section azimuth" },
        { value: "two", label: "True dip from two apparent dips" },
      ],
    },
    {
      key: "pts",
      label: "Points: name, E, N, elevation of the bed (one per line, exactly 3 lines)", importColumns: ["Point", "Easting", "Northing", "Elevation"],
      type: "textarea",
      rows: 4,
      showIf: (v) => v.mode === "three",
    },
    { key: "trueDip", label: "True dip (0° to 90°)", type: "text", half: true, showIf: (v) => v.mode === "apparent" },
    { key: "strike", label: "Strike azimuth (right-hand rule: the bed dips to the right when you face along the strike; dip direction = strike + 90°)", type: "text", half: true, showIf: (v) => v.mode === "apparent" },
    { key: "section", label: "Azimuth of the vertical section", type: "text", half: true, showIf: (v) => v.mode === "apparent" },
    {
      key: "app",
      label: "Apparent dips: apparent dip, azimuth of its section (the direction in which it dips; negative dip if the bed rises that way). Exactly 2 lines.", importColumns: ["Apparent dip", "Azimuth"],
      type: "textarea",
      rows: 3,
      showIf: (v) => v.mode === "two",
    },
  ],
  // Coal seam intersected by three boreholes near Enugu (plane: strike 028°, dip 7.5° toward 118°).
  example: {
    mode: "three",
    pts: "BH-1, 335210.00, 713640.00, 141.82\nBH-2, 335590.00, 713455.00, 86.21\nBH-3, 335395.00, 713120.00, 88.18",
    trueDip: "32 15 00",
    strike: "45 00 00",
    section: "90 00 00",
    app: "13 07 30, 100\n14 58 30, 215",
  },
  compute(v, ctx) {
    const mode = str(v, "mode");
    const blocks: Block[] = [];
    let working: string[];

    if (mode === "three") {
      const pts = parseDipPoints(str(v, "pts"));
      const p = planeFromThreePoints(pts);
      blocks.push(kv(planeKv(p, ctx), "Plane through the three points"));
      if (p.flat) blocks.push(note("The three elevations define a horizontal plane: the dip is 0° and the strike has no direction.", "info"));
      const cE = (pts[0].e + pts[1].e + pts[2].e) / 3;
      const cN = (pts[0].n + pts[1].n + pts[2].n) / 3;
      const cZ = (pts[0].z + pts[1].z + pts[2].z) / 3;
      const half = Math.max(1, 1.2 * Math.max(...pts.map((q) => Math.hypot(q.e - cE, q.n - cN))));
      blocks.push({
        kind: "table",
        title: "Points used",
        columns: ["Point", "Easting", "Northing", "Elevation"],
        rows: pts.map((q) => [q.name, ctx.f(q.e), ctx.f(q.n), ctx.f(q.z)]),
        csvName: "dip-strike-points",
      });
      blocks.push(kv([["Centroid easting", ctx.f(cE)], ["Centroid northing", ctx.f(cN)], ["Bed elevation at the centroid", ctx.f(cZ)]], "Centre of the three points"));
      blocks.push({
        kind: "plot",
        title: "Plan, east (x) and north (y), metres. Solid: strike line through the centroid. Dashed arrow: dip direction.",
        data: planePlot(p, [cE, cN], half, pts.map((q) => ({ e: q.e, n: q.n, label: q.name }))),
      });
      working = [
        "Three-point problem. Strike by the right-hand rule: dip direction = strike + 90°. Azimuths are clockwise from north.",
        ...pts.map((q) => `${q.name}: E = ${ctx.f(q.e)}, N = ${ctx.f(q.n)}, elevation = ${ctx.f(q.z)}`),
        `Vectors from ${pts[0].name}: v1 = (${ctx.f(pts[1].e - pts[0].e)}, ${ctx.f(pts[1].n - pts[0].n)}, ${ctx.f(pts[1].z - pts[0].z)}), v2 = (${ctx.f(pts[2].e - pts[0].e)}, ${ctx.f(pts[2].n - pts[0].n)}, ${ctx.f(pts[2].z - pts[0].z)}).`,
        "Plane normal n = v1 × v2, turned to point upward (nz > 0). The fall per metre toward east and north is (nx / nz, ny / nz).",
        ...planeWorking(p, ctx),
      ];
    } else if (mode === "apparent") {
      const trueDip = parseAng(str(v, "trueDip"), "True dip");
      const strike = parseAng(str(v, "strike"), "Strike");
      const section = parseAng(str(v, "section"), "Section azimuth");
      const a = apparentDip(trueDip, strike, section);
      const rows: [string, string][] = [
        ["Strike, azimuth", ctx.ang(norm360(strike))],
        ["Strike, quadrant bearing", toQuadrant(strike, 0)],
        ["True dip", ctx.ang(trueDip)],
        ["Dip direction", ctx.ang(norm360(strike + 90))],
        ["Section azimuth", ctx.ang(norm360(section))],
        ["Angle from the strike to the section", ctx.ang(a.betweenDeg)],
        ["Apparent dip in the section", ctx.ang(a.apparentDeg)],
        ["Apparent dip direction", a.directionDeg === null ? "none (the section runs along the strike, so the bed looks level)" : `${ctx.ang(a.directionDeg)} (${compass8(a.directionDeg)})`],
      ];
      blocks.push(kv(rows, "Apparent dip"));
      if (a.directionDeg === null) blocks.push(note("The section runs along the strike, so the bed appears horizontal (apparent dip 0°).", "info"));
      const ddir = norm360(strike + 90);
      const plane: Plane = { flat: trueDip === 0, dipDeg: trueDip, dipDirDeg: trueDip === 0 ? null : ddir, strikeDeg: trueDip === 0 ? null : norm360(strike), descentE: 0, descentN: 0 };
      const sec = (az: number): [number, number] => [Math.sin((az * Math.PI) / 180), Math.cos((az * Math.PI) / 180)];
      const sv = sec(section);
      const pd = planePlot(plane, [0, 0], 1, []);
      pd.polys = [...(pd.polys ?? []), { pts: [[-sv[0], -sv[1]], [sv[0], sv[1]]], dashed: true }];
      pd.points = [{ e: 0, n: 0, label: "Origin" }];
      blocks.push({ kind: "plot", title: "Plan, east (x) and north (y), unit length. Solid: strike. Short dashed arrow: dip direction. Long dashed line: the section.", data: pd });
      working = [
        "Apparent dip: tan(apparent) = tan(true dip) · sin(angle between the strike and the section). Azimuths are clockwise from north.",
        `Angle between strike and section = ${ctx.ang(section)} − ${ctx.ang(strike)} = ${ctx.ang(a.betweenDeg)}`,
        `tan(apparent) = tan(${ctx.ang(trueDip)}) · sin(${ctx.ang(a.betweenDeg)}) → signed apparent dip = ${ctx.ang(a.signedDeg)}`,
        a.directionDeg === null
          ? "The sine is zero, so the apparent dip is 0°."
          : `The bed descends toward azimuth ${ctx.ang(a.directionDeg)} along the section (positive sine: toward the section azimuth; negative: the opposite way).`,
      ];
    } else if (mode === "two") {
      const rows = splitRows(str(v, "app"));
      if (rows.length === 0) throw new UserError("Enter two apparent dips, one per line: apparent dip, section azimuth (for example: 13 07 30, 100).");
      if (rows.length !== 2) throw new UserError(`Two apparent dips are needed, one per line, but ${rows.length} line(s) were entered.`);
      const obs = rows.map((r) => {
        const lbl = `Line ${r.line}`;
        if (r.cells.length < 2) throw new UserError(`${lbl}: each line needs an apparent dip and a section azimuth separated by a comma (for example: 13 07 30, 100).`);
        return { dipDeg: parseAng(r.cells[0], `${lbl}: apparent dip`), azDeg: parseAng(r.cells[1], `${lbl}: section azimuth`) };
      });
      const p = trueDipFromApparent(obs[0], obs[1]);
      blocks.push(kv(planeKv(p, ctx), "True dip from two apparent dips"));
      if (p.flat) blocks.push(note("Both apparent dips are zero, so the bed is horizontal: the dip is 0° and the strike has no direction.", "info"));
      blocks.push({
        kind: "table",
        title: "Check: apparent dips recomputed from the answer",
        columns: ["Section azimuth", "Apparent dip entered", "Apparent dip recomputed"],
        rows: obs.map((o) => {
          const re = p.flat || p.strikeDeg === null ? 0 : apparentDip(p.dipDeg, p.strikeDeg, o.azDeg).signedDeg;
          return [ctx.ang(norm360(o.azDeg)), ctx.ang(o.dipDeg), ctx.ang(re)];
        }),
        csvName: "dip-two-apparent-check",
      });
      blocks.push({ kind: "plot", title: "Plan, east (x) and north (y), unit length. Solid: strike. Dashed arrow: dip direction.", data: planePlot(p, [0, 0], 1, [{ e: 0, n: 0, label: "Origin" }]) });
      working = [
        "Two apparent dips: the fall vector g = (ge, gn) of the bed satisfies g · (sin az, cos az) = tan(apparent dip) for each section.",
        ...obs.map((o, i) => `Section ${i + 1}: azimuth ${ctx.ang(o.azDeg)}, apparent dip ${ctx.ang(o.dipDeg)}, tan = ${Math.tan((o.dipDeg * Math.PI) / 180).toFixed(8)}`),
        "Solve the 2 × 2 system for (ge, gn); the determinant is sin(az₁ − az₂), so parallel sections are refused.",
        ...planeWorking(p, ctx),
      ];
    } else {
      throw new UserError("Choose what to solve: the three-point problem, an apparent dip, or a true dip from two apparent dips.");
    }
    return { blocks, working };
  },
};

export const MINING_ASTRO_CALCULATORS: Calculator[] = [weisbach, dipStrike];
