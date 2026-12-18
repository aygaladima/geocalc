// Hydrographic surveying, Stage M-a: five calculators (plain data objects).
import { UserError } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import {
  DATUM_NAMES, MACKENZIE_RANGE, S44_EDITION, S44_ORDERS,
  barCheck, convertDatum, correctDepth, crossLineStats, datumOffset, formatClock, mackenzie, mackenzieWarnings,
  parseClock, reduceSounding, s44Order, s44Thu, s44Tvu, soundProfile, tideAtPoint,
} from "../lib/hydro-a";
import type { Datum, GaugeRec, S44Order } from "../lib/hydro-a";
import { kv, note, str } from "./helpers";
import type { Block, Calculator, Ctx, Values } from "./types";

const GROUP = "Hydrographic surveying";

// ───────── small private helpers ─────────

function req(v: Values, key: string, label: string): number {
  const s = str(v, key);
  if (s === "") throw new UserError(`${label}: type a number.`);
  return num(s, label);
}

function nonNeg(x: number, label: string, line?: number): number {
  if (x < 0) throw new UserError(`${line ? `Line ${line}: ` : ""}${label} must be zero or more (you typed ${x}).`);
  return x;
}

function positive(x: number, label: string, line?: number): number {
  if (!(x > 0)) throw new UserError(`${line ? `Line ${line}: ` : ""}${label} must be greater than zero (you typed ${x}).`);
  return x;
}

/** Optional numeric cell: blank, "-" or "–" means missing. Anything else must be a number. */
function optCell(c: string | undefined, what: string, line: number): number | undefined {
  const t = (c ?? "").trim();
  if (t === "" || t === "-" || t === "–") return undefined;
  return num(t, what, `Line ${line}`);
}

function rowsOrThrow(text: string, what: string) {
  const rows = splitRows(text);
  if (rows.length === 0) throw new UserError(`${what} is empty. Type at least one line.`);
  return rows;
}

const optionSet = (pairs: [string, string][]) => pairs.map(([value, label]) => ({ value, label }));

const ORDER_OPTIONS = optionSet(S44_ORDERS.map((o) => [o.id, o.label]));

const thuText = (o: S44Order, ctx: Ctx) =>
  o.thuFraction > 0 ? `${ctx.f(o.thuFixed, 0)} m + ${ctx.f(o.thuFraction * 100, 0)} % of depth` : `${ctx.f(o.thuFixed, 0)} m`;

const S44_STATUS =
  `${S44_EDITION}. Values agree with several published reproductions of Table 1; the IHO PDF text itself could not be read here (UNVERIFIED against the primary PDF).`;

// ───────── 1. sounding-reduction ─────────

const soundingReduction: Calculator = {
  id: "sounding-reduction",
  group: GROUP,
  title: "Sounding reduction to chart datum",
  hint: "Turn echo-sounder readings into depths below chart datum using draft, squat, settlement, heave and tide.",
  keywords: "sounding reduction chart datum tide draft squat settlement heave echo sounder depth bathymetry hydrographic",
  fields: [
    { key: "draft", label: "Transducer draft (m, below the water surface)", type: "text", half: true, placeholder: "0.45" },
    { key: "squat", label: "Squat (m, constant, entered as a positive number)", type: "text", half: true, placeholder: "0.10" },
    { key: "settlement", label: "Settlement (m, constant, entered as a positive number)", type: "text", half: true, placeholder: "0.05" },
    {
      key: "rows", label: "Soundings: id, observed depth, tide height above CD, heave (optional, positive up) (one per line)", type: "textarea", rows: 9,
      importColumns: ["id", "depth", "tide", "heave"], hint: "Leave the tide blank (or type -) if it is not known yet; that row is then not reduced.",
    },
  ],
  example: {
    draft: "0.45", squat: "0.10", settlement: "0.05",
    rows: "# Lagos Lagoon, Apapa approach, line L01\nS001, 5.20, 1.30, 0.10\nS002, 5.45, 1.32, -0.05\nS003, 5.80, 1.35, 0.08\nS004, 6.10, 1.37, 0.00\nS005, 3.20, 3.90, 0.02\nS006, 5.95, 1.41",
  },
  compute(v, ctx) {
    const draft = nonNeg(req(v, "draft", "Transducer draft"), "Transducer draft");
    const squat = nonNeg(req(v, "squat", "Squat"), "Squat (enter the sinkage as a positive number)");
    const settle = nonNeg(req(v, "settlement", "Settlement"), "Settlement (enter the sinkage as a positive number)");
    const rows = rowsOrThrow(str(v, "rows"), "The sounding list");
    const f = ctx.f;

    const out = rows.map((r) => {
      const c = r.cells;
      if (c.length < 2) throw new UserError(`Line ${r.line}: each sounding needs at least an id and an observed depth, separated by commas (for example: S001, 5.20, 1.30).`);
      const reading = nonNeg(num(c[1], "Observed depth", `Line ${r.line}`), "Observed depth", r.line);
      const tide = optCell(c[2], "Tide", r.line);
      const heave = optCell(c[3], "Heave", r.line) ?? 0;
      const res = reduceSounding({ draft, squat, settlement: settle, reading, tide: tide ?? null, heave });
      return { id: c[0], line: r.line, reading, tide, heave, res };
    });

    const missing = out.filter((o) => o.tide === undefined);
    const drying = out.filter((o) => o.res.drying);
    const done = out.filter((o) => o.res.reducedDepth !== null);
    const reduced = done.map((o) => o.res.reducedDepth as number);

    const blocks: Block[] = [];
    const summary: [string, string][] = [
      ["Soundings", String(out.length)],
      ["Constant correction (draft + squat + settlement)", `${f(draft + squat + settle)} m`],
    ];
    if (reduced.length) {
      summary.push(["Shallowest reduced depth", `${f(Math.min(...reduced))} m`]);
      summary.push(["Deepest reduced depth", `${f(Math.max(...reduced))} m`]);
      summary.push(["Mean reduced depth", `${f(reduced.reduce((a, b) => a + b, 0) / reduced.length)} m`]);
    }
    blocks.push(kv(summary, "Summary"));
    if (missing.length)
      blocks.push(note(`Tide is missing for ${missing.length} sounding(s): ${missing.map((m) => m.id).join(", ")}. These rows are NOT reduced to chart datum. Add a tide height for them.`, "warn"));
    if (drying.length)
      blocks.push(note(`Negative reduced depth (the seabed dries above chart datum) at: ${drying.map((m) => m.id).join(", ")}. Check the tide and readings; if correct, these are drying heights.`, "warn"));
    blocks.push(note("Convention: depths positive down; tide and heave positive up; squat and settlement are the distances the vessel sinks, typed as positive numbers. Source of the convention: IHO Manual on Hydrography (C-13), citation of the exact chapter UNVERIFIED.", "info"));

    const dash = "–";
    blocks.push({
      kind: "table", title: "Reduced soundings", csvName: "reduced-soundings.csv",
      columns: ["ID", "Reading", "+ Draft", "+ Squat", "+ Settlement", "− Heave", "Depth below surface", "Tide (CD)", "Reduced depth (CD)", "Seabed height (CD)"],
      rows: out.map((o) => [
        o.id, f(o.reading), f(draft), f(squat), f(settle), f(o.heave), f(o.res.depthBelowSurface),
        o.tide === undefined ? "missing" : f(o.tide),
        o.res.reducedDepth === null ? dash : f(o.res.reducedDepth),
        o.res.seabedHeight === null ? dash : f(o.res.seabedHeight),
      ]),
    });

    if (done.length >= 1) {
      const pts = done.map((o, i) => [i + 1, -(o.res.reducedDepth as number)] as [number, number]);
      blocks.push({
        kind: "plot", title: "Reduced depth against row number (east axis = row number; north axis = seabed height above CD in m, i.e. minus reduced depth)",
        data: { polys: pts.length > 1 ? [{ pts }] : [], points: pts.map(([e, n]) => ({ e, n })) },
      });
    }

    const working = [
      "Convention: depths positive down, tide and heave positive up, chart datum (CD) is the reference.",
      "Depth below the water surface = reading + draft + squat + settlement − heave.",
      "Reduced depth (below CD) = depth below the water surface − tide height.",
      "Seabed height above CD = −(reduced depth).",
      `Constants: draft ${f(draft)} m, squat ${f(squat)} m, settlement ${f(settle)} m.`,
      ...out.slice(0, 12).map((o) =>
        o.res.reducedDepth === null
          ? `${o.id}: ${f(o.reading)} + ${f(draft)} + ${f(squat)} + ${f(settle)} − (${f(o.heave)}) = ${f(o.res.depthBelowSurface)}; tide missing, not reduced.`
          : `${o.id}: ${f(o.reading)} + ${f(draft)} + ${f(squat)} + ${f(settle)} − (${f(o.heave)}) = ${f(o.res.depthBelowSurface)}; − tide ${f(o.tide as number)} = ${f(o.res.reducedDepth)} m; seabed height ${f(o.res.seabedHeight as number)} m.`),
      ...(out.length > 12 ? [`(${out.length - 12} more rows are in the table.)`] : []),
    ];
    return { blocks, working };
  },
};

// ───────── 2. tide-datum ─────────

const tideDatum: Calculator = {
  id: "tide-datum",
  group: GROUP,
  title: "Tide interpolation and datum conversion",
  hint: "Interpolate tide between two gauges at sounding times, or convert heights between chart datum, MSL and a local datum.",
  keywords: "tide interpolation gauge datum conversion chart datum mean sea level msl levelling co-tidal lag sounding time",
  fields: [
    { key: "task", label: "Task", type: "select", options: optionSet([["tide", "Tide at sounding times (two gauges)"], ["datum", "Datum conversion (CD, MSL, local)"]]) },
    {
      key: "gauge", label: "Gauge records: time hh:mm[:ss], height at gauge A, height at gauge B (one per line, times increasing)", type: "textarea", rows: 6,
      showIf: (v) => v.task === "tide", importColumns: ["time", "heightA", "heightB"],
    },
    { key: "times", label: "Sounding times: hh:mm[:ss] (one per line)", importColumns: ["Time"], type: "textarea", rows: 5, showIf: (v) => v.task === "tide" },
    {
      key: "posMode", label: "Position of the survey point on the line from gauge A to gauge B", type: "select", half: true, showIf: (v) => v.task === "tide",
      options: optionSet([["fraction", "As a fraction (0 = at A, 1 = at B)"], ["distance", "As distances to each gauge"]]),
    },
    { key: "fraction", label: "Fraction from A towards B (0 to 1)", type: "text", half: true, showIf: (v) => v.task === "tide" && v.posMode === "fraction" },
    { key: "distA", label: "Distance to gauge A (m)", type: "text", half: true, showIf: (v) => v.task === "tide" && v.posMode === "distance" },
    { key: "distB", label: "Distance to gauge B (m)", type: "text", half: true, showIf: (v) => v.task === "tide" && v.posMode === "distance" },
    { key: "lag", label: "Co-tidal time lag (minutes by which the tide at B is later than at A; 0 or blank = none)", type: "text", half: true, showIf: (v) => v.task === "tide" },
    { key: "extrap", label: "Allow extrapolation (continue the first or last gauge segment beyond the record)", type: "checkbox", showIf: (v) => v.task === "tide" },
    { key: "from", label: "Convert from", type: "select", half: true, showIf: (v) => v.task === "datum", options: optionSet([["cd", "Chart datum (CD)"], ["msl", "Mean sea level (MSL)"], ["local", "Local levelling datum"]]) },
    { key: "to", label: "Convert to", type: "select", half: true, showIf: (v) => v.task === "datum", options: optionSet([["cd", "Chart datum (CD)"], ["msl", "Mean sea level (MSL)"], ["local", "Local levelling datum"]]) },
    { key: "off1", label: "Offset CD → MSL (m): height above MSL = height above CD + offset", type: "text", half: true, showIf: (v) => v.task === "datum" },
    { key: "off2", label: "Offset MSL → local datum (m): height above local = height above MSL + offset", type: "text", half: true, showIf: (v) => v.task === "datum" },
    { key: "heights", label: "Heights: [id,] height in the 'from' datum (one per line)", importColumns: ["Id (optional)", "Height"], type: "textarea", rows: 5, showIf: (v) => v.task === "datum" },
  ],
  example: {
    task: "tide",
    gauge: "# Lagos Lagoon: gauge A = Apapa, gauge B = Lekki (illustrative readings)\n06:00, 0.62, 0.70\n07:00, 0.85, 0.93\n08:00, 1.08, 1.14\n09:00, 1.21, 1.25",
    times: "06:20\n07:05\n07:40\n08:15\n08:50",
    posMode: "fraction", fraction: "0.35", distA: "3500", distB: "6500", lag: "0", extrap: false,
    from: "cd", to: "local", off1: "-0.76", off2: "3.214",
    heights: "# illustrative offsets only: replace with your own datum offsets\nTBM1, 1.45\nTBM2, 0.80\nP3, -0.20",
  },
  compute(v, ctx) {
    const f = ctx.f;
    if (v.task === "datum") return computeDatum(v, ctx);

    const grows = rowsOrThrow(str(v, "gauge"), "The gauge record list");
    const g: GaugeRec[] = grows.map((r, i) => {
      if (r.cells.length < 3) throw new UserError(`Line ${r.line}: each gauge record needs a time, the height at gauge A and the height at gauge B (for example: 06:00, 0.62, 0.70).`);
      const rec = { t: parseClock(r.cells[0], `Line ${r.line}`), a: num(r.cells[1], "Height at gauge A", `Line ${r.line}`), b: num(r.cells[2], "Height at gauge B", `Line ${r.line}`) };
      if (i > 0 && rec.t <= parseClock(grows[i - 1].cells[0], `Line ${grows[i - 1].line}`))
        throw new UserError(`Line ${r.line}: time ${r.cells[0]} is not later than the line above. Gauge times must increase.`);
      return rec;
    });
    if (g.length < 2) throw new UserError("The gauge record needs at least two lines so the tide can be interpolated.");

    let frac: number;
    let posText: string;
    if (str(v, "posMode") === "distance") {
      const dA = nonNeg(req(v, "distA", "Distance to gauge A"), "Distance to gauge A");
      const dB = nonNeg(req(v, "distB", "Distance to gauge B"), "Distance to gauge B");
      if (dA + dB === 0) throw new UserError("The distances to gauge A and gauge B cannot both be zero.");
      frac = dA / (dA + dB);
      posText = `distances ${f(dA)} m to A and ${f(dB)} m to B, fraction = ${f(dA)} / (${f(dA)} + ${f(dB)}) = ${f(frac, 4)}`;
    } else {
      frac = req(v, "fraction", "Position fraction");
      if (frac < 0 || frac > 1) throw new UserError(`The position fraction must be between 0 (at gauge A) and 1 (at gauge B); you typed ${frac}.`);
      posText = `fraction ${f(frac, 4)}`;
    }
    const lagStr = str(v, "lag");
    const lag = lagStr === "" ? 0 : num(lagStr, "Co-tidal time lag");
    const allow = v.extrap === true;

    const trows = rowsOrThrow(str(v, "times"), "The sounding time list");
    const t0 = g[0].t, t1 = g[g.length - 1].t;
    const res = trows.map((r) => {
      const t = parseClock(r.cells[0], `Line ${r.line}`);
      const tp = tideAtPoint(g, t, frac, lag, allow);
      if (!tp)
        throw new UserError(
          `Line ${r.line}: time ${r.cells[0]} needs gauge readings outside the record (${formatClock(t0)} to ${formatClock(t1)}${lag ? ", allowing for the lag" : ""}). Add gauge readings that cover it, or tick "allow extrapolation".`);
      return { line: r.line, t, tp };
    });
    const nExtra = res.filter((r) => r.tp.extrapolated).length;

    const blocks: Block[] = [
      kv([
        ["Gauge records", `${g.length} (${formatClock(t0)} to ${formatClock(t1)})`],
        ["Survey point position", posText],
        ["Co-tidal time lag (B later than A)", lag === 0 ? "none assumed (0 min)" : `${f(lag)} min`],
        ["Sounding times", String(res.length)],
      ], "Settings"),
    ];
    if (lag === 0) blocks.push(note("Assumption: no co-tidal time lag, so high and low water occur at the same clock time at both gauges. Type a lag in minutes if the tide at B is later than at A.", "info"));
    if (nExtra)
      blocks.push(note(`${nExtra} time(s) lie outside the gauge records and were extrapolated. Extrapolation continues the first or last straight segment beyond the record; the real tide may turn, so treat these tides with caution.`, "warn"));
    blocks.push({
      kind: "table", title: "Tide at each sounding time", csvName: "tide-at-soundings.csv",
      columns: ["Time", "Tide at A", "Tide at B", "Tide at point", "Extrapolated"],
      rows: res.map((r) => [formatClock(r.t), f(r.tp.hA), f(r.tp.hB), f(r.tp.h), r.tp.extrapolated ? "yes" : "no"]),
    });

    const hr = (s: number) => s / 3600;
    const sorted = [...res].sort((a, b) => a.t - b.t);
    blocks.push({
      kind: "plot", title: "Tide curve (east axis = time in hours; north axis = tide height above CD in m). Dashed = gauges, solid = point, dots = sounding times",
      data: {
        polys: [
          { pts: g.map((r) => [hr(r.t), r.a] as [number, number]), dashed: true },
          { pts: g.map((r) => [hr(r.t), r.b] as [number, number]), dashed: true },
          ...(sorted.length > 1 ? [{ pts: sorted.map((r) => [hr(r.t), r.tp.h] as [number, number]) }] : []),
        ],
        points: sorted.map((r) => ({ e: hr(r.t), n: r.tp.h, label: formatClock(r.t) })),
      },
    });

    const working = [
      "Step 1: at each gauge, linear interpolation in time between the two readings that surround the time.",
      "Step 2: linear interpolation in space between the gauges: h = (1 − f)·hA(t − f·lag) + f·hB(t + (1 − f)·lag), f = fraction from A towards B.",
      lag === 0 ? "No co-tidal lag is assumed (lag = 0), so h = (1 − f)·hA(t) + f·hB(t)." : `Lag = ${f(lag)} min: the tide at B is later than at A, and the point lags A by f × lag.`,
      `Position: ${posText}.`,
      ...res.slice(0, 10).map((r) =>
        `${formatClock(r.t)}: hA(${formatClock(r.tp.tA)}) = ${f(r.tp.hA, 4)}, hB(${formatClock(r.tp.tB)}) = ${f(r.tp.hB, 4)}; h = ${f(1 - frac, 4)} × ${f(r.tp.hA, 4)} + ${f(frac, 4)} × ${f(r.tp.hB, 4)} = ${f(r.tp.h, 4)} m`),
    ];
    return { blocks, working };
  },
};

function computeDatum(v: Values, ctx: Ctx) {
  const f = ctx.f;
  const from = str(v, "from") as Datum, to = str(v, "to") as Datum;
  if (!(from in DATUM_NAMES) || !(to in DATUM_NAMES)) throw new UserError("Choose the datum to convert from and the datum to convert to.");
  const o1 = req(v, "off1", "Offset CD → MSL");
  const o2 = req(v, "off2", "Offset MSL → local datum");
  const rows = rowsOrThrow(str(v, "heights"), "The height list");
  const items = rows.map((r, i) => {
    const c = r.cells;
    const id = c.length >= 2 ? c[0] : `H${i + 1}`;
    const h = num(c.length >= 2 ? c[1] : c[0], "Height", `Line ${r.line}`);
    return { id, h, out: convertDatum(h, from, to, o1, o2) };
  });
  const net = datumOffset(from, to, o1, o2);
  const blocks: Block[] = [
    kv([
      ["From", DATUM_NAMES[from]],
      ["To", DATUM_NAMES[to]],
      ["Offset CD → MSL", `${f(o1)} m`],
      ["Offset MSL → local", `${f(o2)} m`],
      ["Net offset applied", `${f(net)} m`],
    ], "Datum conversion"),
    note("Sign convention: height above new datum = height above old datum + offset. Offsets are typed by you; the program has no built-in datum values.", "info"),
    {
      kind: "table", title: "Converted heights", csvName: "datum-conversion.csv",
      columns: ["ID", `Height above ${DATUM_NAMES[from]}`, `Height above ${DATUM_NAMES[to]}`],
      rows: items.map((x) => [x.id, f(x.h), f(x.out)]),
    },
  ];
  const working = [
    "Rule: height above new datum = height above old datum + offset.",
    `CD → MSL offset = ${f(o1, 4)} m; MSL → local offset = ${f(o2, 4)} m; local → CD offset = −(${f(o1, 4)} + ${f(o2, 4)}) = ${f(-(o1 + o2), 4)} m.`,
    `Net offset from ${DATUM_NAMES[from]} to ${DATUM_NAMES[to]} = ${f(net, 4)} m.`,
    ...items.slice(0, 10).map((x) => `${x.id}: ${f(x.h, 4)} + (${f(net, 4)}) = ${f(x.out, 4)} m`),
  ];
  return { blocks, working };
}

// ───────── 3. sound-velocity ─────────

const MACK_SOURCE =
  "Mackenzie (1981), J. Acoust. Soc. Am. 70(3), 807–812. Coefficients agree with several published reproductions and the published check value 1550.744 m/s (T = 25 °C, S = 35, D = 1000 m); the original paper could not be opened here (UNVERIFIED against the paper itself).";

const soundVelocity: Calculator = {
  id: "sound-velocity",
  group: GROUP,
  title: "Sound velocity tools",
  hint: "Mean sound speed from a profile, speed from temperature and salinity, bar check, and depth correction.",
  keywords: "sound velocity speed profile mackenzie bar check depth correction echo sounder temperature salinity sv svp",
  fields: [
    {
      key: "mode", label: "Task", type: "select",
      options: optionSet([
        ["profile", "Mean sound speed and travel times from a profile"],
        ["mackenzie", "Sound speed from temperature, salinity and depth (Mackenzie 1981)"],
        ["bar", "Bar check (true sound speed)"],
        ["depth", "Correct measured depths for sound speed"],
      ]),
    },
    { key: "profile", label: "Profile: depth (m), sound speed (m/s) (one per line, depths increasing)", type: "textarea", rows: 8, showIf: (v) => v.mode === "profile", importColumns: ["depth", "speed"] },
    { key: "samples", label: "Samples: [id,] temperature (°C), salinity (ppt), depth (m) (one per line)", type: "textarea", rows: 6, showIf: (v) => v.mode === "mackenzie", importColumns: ["id", "T", "S", "depth"] },
    { key: "barDepth", label: "Bar depth below the transducer (m)", type: "text", half: true, showIf: (v) => v.mode === "bar" },
    { key: "barAssumed", label: "Sound speed set in the echo sounder (m/s)", type: "text", half: true, showIf: (v) => v.mode === "bar" },
    { key: "barMeasured", label: "Depth read by the echo sounder on the bar (m)", type: "text", half: true, showIf: (v) => v.mode === "bar" },
    { key: "dcAssumed", label: "Assumed sound speed used when measuring (m/s)", type: "text", half: true, showIf: (v) => v.mode === "depth" },
    { key: "dcTrue", label: "True sound speed (m/s)", type: "text", half: true, showIf: (v) => v.mode === "depth" },
    { key: "dcDepths", label: "Measured depths: [id,] depth (m) (one per line)", type: "textarea", rows: 6, showIf: (v) => v.mode === "depth", importColumns: ["id", "depth"] },
  ],
  example: {
    mode: "profile",
    profile: "# Escravos channel, sound-velocity cast (illustrative)\n0.5, 1524.6\n2, 1524.9\n4, 1525.3\n6, 1523.8\n8, 1521.9\n10, 1520.7\n12, 1520.9",
    samples: "Bar 1, 28.4, 33.5, 2\nBar 2, 27.9, 34.2, 8\nOffshore, 24.5, 35.1, 40",
    barDepth: "6.00", barAssumed: "1500", barMeasured: "5.88",
    dcAssumed: "1500", dcTrue: "1522.4", dcDepths: "# River Niger at Lokoja\nL1, 5.40\nL2, 7.85\nL3, 9.10",
  },
  compute(v, ctx) {
    const f = ctx.f;
    const mode = str(v, "mode");

    if (mode === "profile") {
      const rows = rowsOrThrow(str(v, "profile"), "The profile");
      const z: number[] = [], c: number[] = [];
      rows.forEach((r) => {
        if (r.cells.length < 2) throw new UserError(`Line ${r.line}: each profile row needs a depth and a sound speed (for example: 2, 1524.9).`);
        const d = nonNeg(num(r.cells[0], "Depth", `Line ${r.line}`), "Depth", r.line);
        const s = positive(num(r.cells[1], "Sound speed", `Line ${r.line}`), "Sound speed", r.line);
        if (z.length && d <= z[z.length - 1]) throw new UserError(`Line ${r.line}: depth ${d} is not deeper than the line above. Depths must increase.`);
        z.push(d);
        c.push(s);
      });
      if (z.length < 2) throw new UserError("The profile needs at least two rows (depth, speed).");
      const p = soundProfile(z, c);
      const blocks: Block[] = [
        kv([
          ["Mean sound speed (harmonic)", `${f(p.meanSpeed)} m/s`],
          ["Total depth", `${f(p.totalDepth)} m`],
          ["One-way travel time", `${f(p.totalTime, 6)} s`],
          ["Two-way travel time", `${f(2 * p.totalTime, 6)} s`],
        ], "Result"),
      ];
      if (p.addedSurfacePoint) blocks.push(note(`The profile starts at ${f(z[0])} m, so a surface point with the first speed (${f(c[0])} m/s) was added at 0 m.`, "info"));
      blocks.push({
        kind: "table", title: "Layers and travel times", csvName: "sound-profile.csv",
        columns: ["From (m)", "To (m)", "Thickness (m)", "Layer speed (m/s)", "Layer time (s)", "Time to depth (s)", "Mean speed to depth (m/s)"],
        rows: p.layers.map((l) => [f(l.z0), f(l.z1), f(l.thickness), f(l.layerSpeed), f(l.time, 6), f(l.cumTime, 6), f(l.meanToHere)]),
      });
      blocks.push({
        kind: "plot", title: "Sound-speed profile (east axis = speed in m/s; north axis = minus depth in m)",
        data: { polys: [{ pts: z.map((d, i) => [c[i], -d] as [number, number]) }], points: z.map((d, i) => ({ e: c[i], n: -d })) },
      });
      return {
        blocks,
        working: [
          "Layer speed = mean of the speeds at the top and bottom of the layer.",
          "Mean sound speed c = Σh / Σ(h / c_layer) (layer-thickness-weighted harmonic mean).",
          ...p.layers.slice(0, 12).map((l) => `Layer ${f(l.z0)}–${f(l.z1)} m: c = (${f(l.c0)} + ${f(l.c1)}) / 2 = ${f(l.layerSpeed, 4)} m/s; h/c = ${f(l.thickness)} / ${f(l.layerSpeed, 4)} = ${f(l.time, 7)} s`),
          `Σh = ${f(p.totalDepth)} m; Σ(h/c) = ${f(p.totalTime, 7)} s; c = ${f(p.totalDepth)} / ${f(p.totalTime, 7)} = ${f(p.meanSpeed, 4)} m/s`,
        ],
      };
    }

    if (mode === "mackenzie") {
      const rows = rowsOrThrow(str(v, "samples"), "The sample list");
      const items = rows.map((r, i) => {
        const c = r.cells;
        if (c.length < 3) throw new UserError(`Line ${r.line}: each sample needs temperature, salinity and depth separated by commas (for example: Bar 1, 28.4, 33.5, 2).`);
        const o = c.length >= 4 ? 1 : 0;
        const id = c.length >= 4 ? c[0] : `P${i + 1}`;
        const T = num(c[o], "Temperature", `Line ${r.line}`);
        const S = nonNeg(num(c[o + 1], "Salinity", `Line ${r.line}`), "Salinity", r.line);
        const D = nonNeg(num(c[o + 2], "Depth", `Line ${r.line}`), "Depth", r.line);
        return { id, T, S, D, c: mackenzie(T, S, D), warn: mackenzieWarnings(T, S, D), line: r.line };
      });
      const R = MACKENZIE_RANGE;
      const blocks: Block[] = [
        kv([
          ["Equation", "Mackenzie (1981), nine terms"],
          ["Validity (paper)", `T ${R.T[0]} to ${R.T[1]} °C, S ${R.S[0]} to ${R.S[1]} ppt, D ${R.D[0]} to ${R.D[1]} m`],
          ["Source status", MACK_SOURCE],
        ], "About this equation"),
      ];
      const bad = items.filter((x) => x.warn.length);
      if (bad.length) blocks.push(note(`Outside the stated range, so the result is less reliable: ${bad.map((x) => `${x.id} (${x.warn.join("; ")})`).join(" | ")}.`, "warn"));
      blocks.push({
        kind: "table", title: "Sound speed", csvName: "mackenzie-sound-speed.csv",
        columns: ["ID", "T (°C)", "S (ppt)", "Depth (m)", "Sound speed (m/s)", "In range"],
        rows: items.map((x) => [x.id, f(x.T), f(x.S), f(x.D), f(x.c), x.warn.length ? "no" : "yes"]),
      });
      return {
        blocks,
        working: [
          "c = 1448.96 + 4.591 T − 5.304e-2 T² + 2.374e-4 T³ + 1.340 (S − 35) + 1.630e-2 D + 1.675e-7 D² − 1.025e-2 T (S − 35) − 7.139e-13 T D³",
          ...items.slice(0, 10).map((x) => `${x.id}: T = ${f(x.T)}, S = ${f(x.S)}, D = ${f(x.D)} → c = ${f(x.c, 4)} m/s`),
        ],
      };
    }

    if (mode === "bar") {
      const bar = positive(req(v, "barDepth", "Bar depth"), "Bar depth");
      const ca = positive(req(v, "barAssumed", "Assumed sound speed"), "Assumed sound speed");
      const dm = positive(req(v, "barMeasured", "Measured depth"), "Measured depth");
      const r = barCheck(bar, ca, dm);
      return {
        blocks: [
          kv([
            ["True sound speed", `${f(r.cTrue)} m/s`],
            ["Correction factor (true / measured depth)", f(r.factor, 5)],
            ["Percentage correction", `${r.percent >= 0 ? "+" : ""}${f(r.percent, 3)} %`],
          ], "Bar check"),
          note("Measure the bar depth and the sounder reading from the same level (the transducer face), or add the draft to both.", "info"),
        ],
        working: [
          "The bar is lowered to a known depth, so the true depth = bar depth.",
          "c_true = c_assumed × bar depth / measured depth",
          `c_true = ${f(ca)} × ${f(bar)} / ${f(dm)} = ${f(r.cTrue, 4)} m/s`,
          `Factor = ${f(bar)} / ${f(dm)} = ${f(r.factor, 6)}; percentage = (factor − 1) × 100 = ${f(r.percent, 4)} %`,
        ],
      };
    }

    if (mode === "depth") {
      const ca = positive(req(v, "dcAssumed", "Assumed sound speed"), "Assumed sound speed");
      const ct = positive(req(v, "dcTrue", "True sound speed"), "True sound speed");
      const rows = rowsOrThrow(str(v, "dcDepths"), "The depth list");
      const items = rows.map((r, i) => {
        const c = r.cells;
        const id = c.length >= 2 ? c[0] : `D${i + 1}`;
        const d = nonNeg(num(c.length >= 2 ? c[1] : c[0], "Measured depth", `Line ${r.line}`), "Measured depth", r.line);
        return { id, d, t: correctDepth(d, ca, ct) };
      });
      return {
        blocks: [
          kv([["Scale factor c_true / c_assumed", f(ct / ca, 6)], ["Depths corrected", String(items.length)]], "Settings"),
          { kind: "table", title: "Corrected depths", csvName: "sound-speed-corrected-depths.csv", columns: ["ID", "Measured depth", "True depth", "Correction"], rows: items.map((x) => [x.id, f(x.d), f(x.t), f(x.t - x.d)]) },
        ],
        working: [
          "d_true = d_measured × c_true / c_assumed",
          `Factor = ${f(ct, 4)} / ${f(ca, 4)} = ${f(ct / ca, 6)}`,
          ...items.slice(0, 10).map((x) => `${x.id}: ${f(x.d, 4)} × ${f(ct / ca, 6)} = ${f(x.t, 4)} m`),
        ],
      };
    }
    throw new UserError("Choose a task from the list.");
  },
};

// ───────── 4. iho-s44 ─────────

function parseDepthList(text: string): number[] {
  const out: number[] = [];
  splitRows(text).forEach((r) => r.cells.forEach((c) => c !== "" && out.push(nonNeg(num(c, "Depth", `Line ${r.line}`), "Depth", r.line))));
  return out;
}

const ihoS44: Calculator = {
  id: "iho-s44",
  group: GROUP,
  title: "IHO S-44 order limits",
  hint: "Maximum allowable TVU and THU for an IHO survey order at a depth, with pass/fail for your achieved values.",
  keywords: "iho s-44 s44 order exclusive special 1a 1b 2 tvu thu total vertical uncertainty horizontal uncertainty standard hydrographic",
  fields: [
    { key: "depth", label: "Depth (m)", type: "text", half: true },
    { key: "order", label: "Survey order", type: "select", half: true, options: ORDER_OPTIONS },
    { key: "achTvu", label: "Achieved TVU, 95 % (m, optional)", type: "text", half: true },
    { key: "achThu", label: "Achieved THU, 95 % (m, optional)", type: "text", half: true },
    {
      key: "depths", label: "Depths for the limit table: depth (m), several per line or one per line", type: "textarea", rows: 5,
      dynamicColumns: (width) => Array.from({ length: width }, (_, i) => ({ name: `Depth ${i + 1}`, unit: "m", kind: "number" })),
    },
  ],
  example: { depth: "12.5", order: "special", achTvu: "0.31", achThu: "1.4", depths: "2\n5\n10\n20\n30\n50" },
  compute(v, ctx) {
    const f = ctx.f;
    const d = nonNeg(req(v, "depth", "Depth"), "Depth");
    const o = s44Order(str(v, "order"));
    const optPos = (key: string, label: string) => {
      const s = str(v, key);
      return s === "" ? undefined : nonNeg(num(s, label), label);
    };
    const aT = optPos("achTvu", "Achieved TVU");
    const aH = optPos("achThu", "Achieved THU");
    const list = parseDepthList(str(v, "depths"));

    const tvu = s44Tvu(o, d), thu = s44Thu(o, d);
    const blocks: Block[] = [
      kv([
        ["Order", o.label],
        ["Depth", `${f(d)} m`],
        ["Maximum allowable TVU (95 %)", `${f(tvu)} m`],
        ["Maximum allowable THU (95 %)", `${f(thu)} m`],
        ["TVU parameters", `a = ${f(o.a, 2)} m, b = ${f(o.b, 4)}`],
        ["THU rule", thuText(o, ctx)],
      ], "Limits for the chosen order"),
      note(S44_STATUS, "info"),
    ];
    const items: { label: string; pass: boolean; detail?: string }[] = [];
    if (aT !== undefined) items.push({ label: "Achieved TVU within the limit", pass: aT <= tvu, detail: `${f(aT)} m against ${f(tvu)} m` });
    if (aH !== undefined) items.push({ label: "Achieved THU within the limit", pass: aH <= thu, detail: `${f(aH)} m against ${f(thu)} m` });
    if (items.length) blocks.push({ kind: "checks", items });
    else blocks.push(note("Type an achieved TVU and/or THU to see Passes / Fails.", "info"));

    blocks.push({
      kind: "table", title: `All orders at ${f(d)} m`, csvName: "s44-all-orders.csv",
      columns: ["Order", "a (m)", "b", "Max TVU (m)", "THU rule", "Max THU (m)"],
      rows: S44_ORDERS.map((x) => [x.label, f(x.a, 2), f(x.b, 4), f(s44Tvu(x, d)), thuText(x, ctx), f(s44Thu(x, d))]),
    });
    if (list.length)
      blocks.push({
        kind: "table", title: `${o.label}: limits at your depths`, csvName: "s44-limits-by-depth.csv",
        columns: ["Depth (m)", "Max TVU (m)", "Max THU (m)"],
        rows: list.map((x) => [f(x), f(s44Tvu(o, x)), f(s44Thu(o, x))]),
      });

    return {
      blocks,
      working: [
        S44_EDITION + ". TVU and THU limits are at the 95 % confidence level.",
        "Maximum TVU = √(a² + (b·d)²)",
        `= √(${f(o.a, 4)}² + (${f(o.b, 4)} × ${f(d)})²) = √(${f(o.a * o.a, 6)} + ${f((o.b * d) ** 2, 6)}) = ${f(tvu, 4)} m`,
        `Maximum THU = ${f(o.thuFixed)} + ${f(o.thuFraction, 3)} × ${f(d)} = ${f(thu, 4)} m`,
        ...(aT !== undefined ? [`Achieved TVU ${f(aT, 4)} m ${aT <= tvu ? "≤" : ">"} ${f(tvu, 4)} m → ${aT <= tvu ? "passes" : "fails"}`] : []),
        ...(aH !== undefined ? [`Achieved THU ${f(aH, 4)} m ${aH <= thu ? "≤" : ">"} ${f(thu, 4)} m → ${aH <= thu ? "passes" : "fails"}`] : []),
      ],
    };
  },
};

// ───────── 5. cross-line ─────────

const crossLine: Calculator = {
  id: "cross-line",
  group: GROUP,
  title: "Cross-line analysis",
  hint: "Compare main-line and cross-line depths at crossings and test them against the IHO S-44 TVU limit.",
  keywords: "cross line crosscheck crossing main line difference bias rms standard deviation iho s-44 tvu bathymetry quality",
  fields: [
    { key: "order", label: "IHO order for the limit", type: "select", half: true, options: ORDER_OPTIONS },
    { key: "root2", label: "Allow √2 × limit (a difference of two independent soundings is √2 noisier)", type: "checkbox" },
    {
      key: "rows", label: "Crossings: main depth, cross depth, crossing id (optional) (one per line)", type: "textarea", rows: 10,
      importColumns: ["main", "cross", "id"],
    },
  ],
  example: {
    order: "special", root2: false,
    rows: "# Escravos channel, main line vs cross line\n8.42, 8.35, X1\n9.10, 9.31, X2\n10.25, 10.18, X3\n11.80, 11.52, X4\n12.35, 12.40, X5\n13.02, 13.30, X6\n9.88, 9.85, X7\n11.15, 11.30, X8",
  },
  compute(v, ctx) {
    const f = ctx.f;
    const o = s44Order(str(v, "order"));
    const root2 = v.root2 === true;
    const rows = rowsOrThrow(str(v, "rows"), "The crossing list");
    const main: number[] = [], cross: number[] = [], ids: string[] = [];
    rows.forEach((r, i) => {
      if (r.cells.length < 2) throw new UserError(`Line ${r.line}: each crossing needs a main depth and a cross depth separated by a comma (for example: 8.42, 8.35).`);
      main.push(nonNeg(num(r.cells[0], "Main depth", `Line ${r.line}`), "Main depth", r.line));
      cross.push(nonNeg(num(r.cells[1], "Cross depth", `Line ${r.line}`), "Cross depth", r.line));
      ids.push(r.cells[2] ? r.cells[2] : `X${i + 1}`);
    });
    if (main.length < 2) throw new UserError("Cross-line analysis needs at least two crossings (one is not enough for a standard deviation).");
    const s = crossLineStats(main, cross, o, root2);
    const fails = s.rows.map((r, i) => ({ r, id: ids[i] })).filter((x) => !x.r.pass);
    const rule = root2
      ? `limit = √2 × TVU(${o.label}) at the mean of the two depths`
      : `limit = TVU(${o.label}) at the mean of the two depths (no √2 allowance)`;

    const blocks: Block[] = [
      kv([
        ["Crossings", String(s.rows.length)],
        ["Mean difference (bias, main − cross)", `${f(s.mean)} m`],
        ["Standard deviation (n − 1)", `${f(s.sd)} m`],
        ["RMS of differences", `${f(s.rms)} m`],
        ["Maximum absolute difference", `${f(s.maxAbs)} m`],
        ["Within the limit", `${f(s.percentWithin, 1)} % (${s.nPass} of ${s.rows.length})`],
        ["Rule applied", rule],
      ], "Cross-line statistics"),
      { kind: "checks", items: [{ label: "Every crossing within the limit", pass: fails.length === 0, detail: fails.length ? `${fails.length} crossing(s) fail` : undefined }] },
    ];
    if (fails.length)
      blocks.push(note(`Crossings outside the limit: ${fails.map((x) => `${x.id} (difference ${f(x.r.diff)} m, limit ${f(x.r.limit)} m)`).join("; ")}.`, "warn"));
    blocks.push(note(S44_STATUS, "info"));
    blocks.push({
      kind: "table", title: "Crossings", csvName: "cross-line.csv",
      columns: ["ID", "Main", "Cross", "Difference", "Mean depth", "Limit (±)", "Result"],
      rows: s.rows.map((r, i) => [ids[i], f(r.main), f(r.cross), f(r.diff), f(r.depth), f(r.limit), r.pass ? "pass" : "FAIL"]),
    });

    const maxD = Math.max(...s.rows.map((r) => r.depth)) * 1.1;
    const curve: [number, number][] = Array.from({ length: 21 }, (_, k) => {
      const d = (maxD * k) / 20;
      return [d, s.factor * s44Tvu(o, d)] as [number, number];
    });
    blocks.push({
      kind: "plot", title: "Differences against depth (east axis = mean depth in m; north axis = main − cross in m). Dashed = ± limit",
      data: {
        polys: [{ pts: curve, dashed: true }, { pts: curve.map(([d, l]) => [d, -l] as [number, number]), dashed: true }],
        points: s.rows.map((r, i) => ({ e: r.depth, n: r.diff, label: r.pass ? undefined : ids[i] })),
      },
    });

    return {
      blocks,
      working: [
        "Difference = main depth − cross depth. Bias = mean of the differences.",
        "Standard deviation (n − 1) = √(Σ(d − mean)² / (n − 1)); RMS = √(Σd² / n).",
        `Rule applied: ${rule}. S-44 TVU = √(a² + (b·d)²) with a = ${f(o.a, 3)} m and b = ${f(o.b, 4)}${root2 ? "; multiplied by √2 = 1.41421" : ""}.`,
        `n = ${s.rows.length}; mean = ${f(s.mean, 4)} m; SD = ${f(s.sd, 4)} m; RMS = ${f(s.rms, 4)} m; max |d| = ${f(s.maxAbs, 4)} m.`,
        ...s.rows.slice(0, 10).map((r, i) => `${ids[i]}: ${f(r.main, 3)} − ${f(r.cross, 3)} = ${f(r.diff, 3)}; mean depth ${f(r.depth, 3)} → limit ${f(r.limit, 4)} → ${r.pass ? "pass" : "FAIL"}`),
        `Within the limit: ${s.nPass} / ${s.rows.length} = ${f(s.percentWithin, 1)} %.`,
      ],
    };
  },
};

export const HYDRO_A_CALCULATORS: Calculator[] = [soundingReduction, tideDatum, soundVelocity, ihoS44, crossLine];
