// Module M, Stage M-b calculators (group: Hydrographic surveying).
// Checkpoint M-b1: sounding-position, hydro-planning.

import { DEG, RAD, UserError } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import {
  bodyToNed,
  hms,
  planMultibeam,
  planSingleBeam,
  reducedDepth,
  transducerFix,
  type Attitude,
  type LinesetPlan,
} from "../lib/hydro-b";
import { kv, note, parseAng, reqNum, str } from "./helpers";
import type { Block, Calculator, Ctx, Result, Values } from "./types";

const GROUP = "Hydrographic surveying";

/** Read one line of numbers such as "E, N, H"; the error says what to fix. */
function numbersFromText(text: string, label: string, names: string[], example: string): number[] {
  const rows = splitRows(text);
  if (rows.length === 0 || rows[0].cells.length < names.length)
    throw new UserError(`${label}: enter ${names.join(", ")} separated by commas (for example: ${example}).`);
  return names.map((n, i) => num(rows[0].cells[i], `${label} ${n}`));
}

// ---------------------------------------------------------------------------
// sounding-position
// ---------------------------------------------------------------------------

interface Epoch {
  time: string;
  e: number;
  n: number;
  h: number;
  att: Attitude;
}

function parseEpochs(text: string): Epoch[] {
  return splitRows(text).map((r) => {
    const lbl = `Line ${r.line}`;
    if (r.cells.length < 8)
      throw new UserError(`${lbl}: each epoch needs 8 values separated by commas: time, antenna E, antenna N, antenna height, heading, roll, pitch, heave.`);
    const c = r.cells;
    return {
      time: c[0],
      e: num(c[1], "antenna Easting", lbl),
      n: num(c[2], "antenna Northing", lbl),
      h: num(c[3], "antenna height", lbl),
      att: {
        heading: parseAng(c[4], `${lbl}: heading`) * DEG,
        roll: parseAng(c[5], `${lbl}: roll`) * DEG,
        pitch: parseAng(c[6], `${lbl}: pitch`) * DEG,
        heave: num(c[7], "heave", lbl),
      },
    };
  });
}

function soundingPosition(v: Values, ctx: Ctx): Result {
  const [ae, an, ah] = numbersFromText(str(v, "antenna"), "Antenna position", ["Easting", "Northing", "height"], "543210.45, 712845.90, 4.30");
  const [lx, ly, lz] = numbersFromText(str(v, "lever"), "Lever arm", ["x starboard", "y forward", "z down"], "0.60, 3.50, 5.10");
  const headingDeg = parseAng(str(v, "heading"), "Heading");
  const rollDeg = parseAng(str(v, "roll"), "Roll");
  const pitchDeg = parseAng(str(v, "pitch"), "Pitch");
  const heave = reqNum(v, "heave", "Heave");
  const heaveInHeight = v.heaveIncluded === true;
  const att: Attitude = { heading: headingDeg * DEG, roll: rollDeg * DEG, pitch: pitchDeg * DEG, heave };
  const lever = { x: lx, y: ly, z: lz };
  const fix = transducerFix({ e: ae, n: an, h: ah, att, lever, heaveInHeight });

  const depthText = str(v, "depth");
  const measured = depthText === "" ? undefined : num(depthText, "Measured depth below the transducer");
  const epochs = parseEpochs(str(v, "epochs"));

  const blocks: Block[] = [];
  const rows: [string, string][] = [
    ["Transducer Easting", ctx.f(fix.e)],
    ["Transducer Northing", ctx.f(fix.n)],
    ["Transducer height above chart datum", ctx.f(fix.h)],
    ["Vertical drop of the transducer below the antenna (lever arm + attitude)", ctx.f(fix.dropBelowAntenna)],
    ["Depth correction (add to the depth below the transducer to get the depth below the antenna level)", ctx.f(fix.dropBelowAntenna)],
    ["Offset antenna → transducer: East, North", `${ctx.f(fix.offset.east)}, ${ctx.f(fix.offset.north)}`],
    ["Horizontal distance antenna → transducer", ctx.f(fix.horizontalOffset)],
    ["Heave added to the height", ctx.f(fix.heaveAdded)],
  ];
  let depthCd: number | undefined;
  if (measured !== undefined) {
    depthCd = reducedDepth(fix.h, measured);
    rows.push(["Depth below chart datum (positive down)", ctx.f(depthCd)]);
  }
  blocks.push(kv(rows, "Transducer position and height"));

  const lenIn = Math.hypot(lx, ly, lz);
  const lenOut = Math.hypot(fix.offset.north, fix.offset.east, fix.offset.down);
  blocks.push({
    kind: "checks",
    items: [
      {
        label: "The rotation keeps the lever-arm length unchanged",
        pass: Math.abs(lenIn - lenOut) < 1e-9 * Math.max(1, lenIn),
        detail: `|lever| = ${ctx.f(lenIn, 4)} m before and ${ctx.f(lenOut, 4)} m after`,
      },
    ],
  });

  const epochRows: string[][] = [];
  const track: [number, number][] = [];
  const antTrack: [number, number][] = [];
  epochs.forEach((ep) => {
    const f = transducerFix({ e: ep.e, n: ep.n, h: ep.h, att: ep.att, lever, heaveInHeight });
    epochRows.push([
      ep.time,
      ctx.ang(ep.att.heading * RAD),
      ctx.ang(ep.att.roll * RAD),
      ctx.ang(ep.att.pitch * RAD),
      ctx.f(ep.att.heave),
      ctx.f(f.e),
      ctx.f(f.n),
      ctx.f(f.h),
    ]);
    track.push([f.e, f.n]);
    antTrack.push([ep.e, ep.n]);
  });
  if (epochRows.length > 0) {
    blocks.push({
      kind: "table",
      title: "Transducer position at each epoch",
      columns: ["Time", "Heading", "Roll", "Pitch", "Heave (m)", "Transducer E", "Transducer N", "Transducer height (m)"],
      rows: epochRows,
      csvName: "transducer_positions",
    });
  }

  if (epochs.length > 0) {
    blocks.push({
      kind: "plot",
      title: "Plan view, East → x, North ↑ y (metres): antenna track (dashed) and transducer track",
      data: {
        polys: [
          { pts: antTrack, dashed: true },
          { pts: track },
        ],
        points: [
          ...antTrack.map(([e, n], i) => ({ e, n, label: i === 0 ? "antenna" : undefined })),
          ...track.map(([e, n], i) => ({ e, n, label: i === 0 ? "transducer" : undefined })),
        ],
      },
    });
  } else {
    blocks.push({
      kind: "plot",
      title: "Plan view, East → x, North ↑ y (metres): antenna (A) and transducer (T)",
      data: {
        polys: [{ pts: [[ae, an], [fix.e, fix.n]] }],
        points: [
          { e: ae, n: an, label: "A", fixed: true },
          { e: fix.e, n: fix.n, label: "T" },
        ],
      },
    });
  }

  blocks.push(
    note(
      "Heave: tick the box only when your antenna height already contains the vessel heave (for example an RTK height). Otherwise the heave is added to the antenna height. The beam tilt caused by roll and pitch is not applied here; this tool positions the transducer, not the sounding footprint.",
      "info",
    ),
  );

  // ---- working ----
  const C = bodyToNed(att.heading, att.roll, att.pitch);
  const m = (r: number[]) => `[ ${r.map((x) => x.toFixed(6).padStart(10)).join("  ")} ]`;
  const working: string[] = [
    "Conventions: depths positive down, heights and tides positive up, chart datum (CD) is the reference.",
    "Vessel frame as typed: x starboard, y forward, z down. Heading from north clockwise; roll positive starboard down; pitch positive bow up; heave positive up.",
    "That x-y-z triple is left-handed, so the lever arm is re-labelled into the right-handed body frame (forward, starboard, down) = (y, x, z) before rotating.",
    "Rotation order (Titterton & Weston, Strapdown Inertial Navigation Technology, 2nd ed., 2004): yaw about the down axis, then pitch about the new starboard axis, then roll about the new forward axis.",
    "C (body → north-east-down) = Rz(heading) · Ry(pitch) · Rx(roll)",
    `heading = ${ctx.ang(headingDeg)}, roll = ${ctx.ang(rollDeg)}, pitch = ${ctx.ang(pitchDeg)}, heave = ${ctx.f(heave)} m`,
    "C rows (north, east, down):",
    `  ${m(C[0])}`,
    `  ${m(C[1])}`,
    `  ${m(C[2])}`,
    `Lever arm (x stbd, y fwd, z down) = (${ctx.f(lx)}, ${ctx.f(ly)}, ${ctx.f(lz)}) m → body (fwd, stbd, down) = (${ctx.f(ly)}, ${ctx.f(lx)}, ${ctx.f(lz)})`,
    `Offset (north, east, down) = C · body = (${ctx.f(fix.offset.north, 4)}, ${ctx.f(fix.offset.east, 4)}, ${ctx.f(fix.offset.down, 4)}) m`,
    `Transducer E = ${ctx.f(ae)} + (${ctx.f(fix.offset.east, 4)}) = ${ctx.f(fix.e)}`,
    `Transducer N = ${ctx.f(an)} + (${ctx.f(fix.offset.north, 4)}) = ${ctx.f(fix.n)}`,
    heaveInHeight
      ? `Transducer height = antenna height − down offset = ${ctx.f(ah)} − ${ctx.f(fix.offset.down, 4)} = ${ctx.f(fix.h)} m (heave already in the antenna height)`
      : `Transducer height = antenna height + heave − down offset = ${ctx.f(ah)} + ${ctx.f(heave)} − ${ctx.f(fix.offset.down, 4)} = ${ctx.f(fix.h)} m`,
    `Depth correction = down offset = ${ctx.f(fix.dropBelowAntenna, 4)} m (the transducer sits this far below the antenna)`,
  ];
  if (measured !== undefined && depthCd !== undefined)
    working.push(`Depth below CD = measured depth − transducer height = ${ctx.f(measured)} − (${ctx.f(fix.h)}) = ${ctx.f(depthCd)} m`);
  if (epochs.length > 0) working.push(`${epochs.length} epoch(s) computed with the same lever arm and the same formulas; see the table.`);

  return { blocks, working };
}

const soundingPositionCalc: Calculator = {
  id: "sounding-position",
  group: GROUP,
  title: "Transducer position from GNSS antenna",
  hint: "Moves a GNSS antenna position down to the echo-sounder transducer using the lever arm, heading, roll, pitch and heave.",
  keywords: "sounding position transducer lever arm offset antenna gnss roll pitch heave heading attitude hydrographic echo sounder vessel frame",
  fields: [
    { key: "antenna", label: "Antenna position: E, N, height above chart datum (m)", type: "text", placeholder: "543210.45, 712845.90, 4.30", half: true },
    { key: "lever", label: "Lever arm antenna → transducer in the vessel frame: x starboard, y forward, z down (m)", type: "text", placeholder: "0.60, 3.50, 5.10", half: true },
    { key: "heading", label: "Heading (from north, clockwise)", type: "text", placeholder: "132 30", half: true },
    { key: "roll", label: "Roll (positive starboard down)", type: "text", placeholder: "2 15", half: true },
    { key: "pitch", label: "Pitch (positive bow up)", type: "text", placeholder: "-1 10", half: true },
    { key: "heave", label: "Heave (m, positive up)", type: "text", placeholder: "0.12", half: true },
    { key: "heaveIncluded", label: "The antenna height already contains the heave (tick for RTK heights)", type: "checkbox" },
    { key: "depth", label: "Measured depth below the transducer (m, optional)", type: "text", placeholder: "9.35", half: true },
    {
      key: "epochs",
      label: "Epochs (optional): time, antenna E, antenna N, antenna height, heading, roll, pitch, heave (one per line)",
      type: "textarea",
      rows: 6,
      placeholder: "10:15:00, 543210.45, 712845.90, 4.30, 132 30, 2 15, -1 10, 0.12",
      importColumns: ["time", "E", "N", "height", "heading", "roll", "pitch", "heave"],
    },
  ],
  example: {
    antenna: "543210.45, 712845.90, 4.30",
    lever: "0.60, 3.50, 5.10",
    heading: "132 30",
    roll: "2 15",
    pitch: "-1 10",
    heave: "0.12",
    heaveIncluded: false,
    depth: "9.35",
    epochs: [
      "# Lagos Lagoon, line 4, UTM zone 31N (Minna datum)",
      "10:15:00, 543210.45, 712845.90, 4.30, 132 30, 2 15, -1 10, 0.12",
      "10:15:01, 543212.12, 712844.28, 4.34, 132 31, 1 40, -0 45, 0.16",
      "10:15:02, 543213.79, 712842.66, 4.41, 132 29, -0 50, 0 20, 0.24",
      "10:15:03, 543215.46, 712841.04, 4.37, 132 30, -2 05, 1 05, 0.19",
      "10:15:04, 543217.13, 712839.42, 4.29, 132 32, -1 10, 0 30, 0.08",
    ].join("\n"),
  },
  compute: soundingPosition,
};

// ---------------------------------------------------------------------------
// hydro-planning
// ---------------------------------------------------------------------------

const LINE_TABLE_CAP = 3000;
const PLOT_LINE_CAP = 150;

function lineRows(set: LinesetPlan, label: string, ctx: Ctx, acrossName: string): string[][] {
  return set.positions.map((p, i) => [`${label}${i + 1}`, ctx.f(p), ctx.f(set.lineLength), acrossName]);
}

function planning(v: Values, ctx: Ctx): Result {
  const sounder = str(v, "sounder");
  if (sounder !== "multibeam" && sounder !== "single") throw new UserError("Choose the sounder type: multibeam or single beam.");
  const length = reqNum(v, "length", "Area length");
  const width = reqNum(v, "width", "Area width");
  const speed = reqNum(v, "speed", "Vessel speed");
  const turn = reqNum(v, "turn", "Turn time");
  const blocks: Block[] = [];
  const working: string[] = [
    "Conventions: distances in metres, speed in m/s, time in seconds. Lines run along the area length; they are spaced across the area width.",
    "Number of lines = 1 if one swath covers the width, otherwise ceil((width − swath) / spacing) + 1.",
  ];

  const plotPolys: { pts: [number, number][]; closed?: boolean; dashed?: boolean }[] = [
    {
      pts: [
        [0, 0],
        [width, 0],
        [width, length],
        [0, length],
      ],
      closed: true,
    },
  ];

  const pushLines = (set: LinesetPlan, across: "main" | "cross") => {
    const step = Math.max(1, Math.ceil(set.count / PLOT_LINE_CAP));
    for (let i = 0; i < set.count; i += step) {
      const p = set.positions[i];
      plotPolys.push(across === "main" ? { pts: [[p, 0], [p, length]] } : { pts: [[0, p], [width, p]], dashed: true });
    }
    return step;
  };
  let plotStep = 1;

  if (sounder === "multibeam") {
    const depth = reqNum(v, "depth", "Depth");
    const thetaDeg = parseAng(str(v, "theta"), "Swath opening angle");
    const overlap = reqNum(v, "overlap", "Overlap");
    const usable = reqNum(v, "usable", "Usable swath");
    const plan = planMultibeam({ depth, openingAngle: thetaDeg * DEG, overlapPct: overlap, usablePct: usable, length, width, speed, turnTime: turn });

    blocks.push(
      kv(
        [
          ["Swath width on the sea bed, 2·d·tan(θ/2)", ctx.f(plan.swath)],
          ["Effective swath", ctx.f(plan.effectiveSwath)],
          ["Line spacing, effective swath × (1 − overlap)", ctx.f(plan.spacing)],
          ["Number of lines", String(plan.count)],
          ["Length of one line", ctx.f(plan.lineLength)],
          ["Total line length", ctx.f(plan.totalLength)],
          ["Time on line", `${hms(plan.timeOnLine)} (${ctx.f(plan.timeOnLine / 3600)} h)`],
          [`Time for ${plan.turns} turn(s)`, hms(plan.turnTime)],
          ["Total time", `${hms(plan.totalTime)} (${ctx.f(plan.totalTime / 3600)} h)`],
          ["Width covered with this spacing", ctx.f(plan.coveredWidth)],
          ["Even spacing that fits the width exactly", plan.count > 1 ? ctx.f(plan.evenSpacing) : "one line only"],
        ],
        "Multibeam line plan",
      ),
    );
    blocks.push({
      kind: "checks",
      items: [
        {
          label: "The planned lines cover the whole area width",
          pass: plan.coveredWidth >= width - 1e-6,
          detail: `${ctx.f(plan.coveredWidth)} m covered, ${ctx.f(width)} m needed`,
        },
      ],
    });
    plotStep = pushLines(plan, "main");
    blocks.push(
      note(
        "Assumptions: flat sea bed at the given depth, so the swath is 2·d·tan(θ/2); straight parallel lines with the same depth along each line; no run-in or run-out; constant speed on line; one turn between neighbouring lines. Because the swath changes with depth, run the planning again for the shallow and the deep parts of the area. The usable-swath and overlap values are your own choices, not a standard.",
        "info",
      ),
    );

    working.push(
      `Swath = 2 × d × tan(θ/2) = 2 × ${ctx.f(depth)} × tan(${ctx.ang(thetaDeg / 2)}) = ${ctx.f(plan.swath)} m`,
      `Effective swath = swath × usable% = ${ctx.f(plan.swath)} × ${ctx.f(usable, 1)}/100 = ${ctx.f(plan.effectiveSwath)} m`,
      `Spacing = effective swath × (1 − overlap%) = ${ctx.f(plan.effectiveSwath)} × (1 − ${ctx.f(overlap, 1)}/100) = ${ctx.f(plan.spacing)} m`,
      width <= plan.effectiveSwath
        ? `Width ${ctx.f(width)} m ≤ effective swath ${ctx.f(plan.effectiveSwath)} m, so one line is enough`
        : `Lines = ceil((${ctx.f(width)} − ${ctx.f(plan.effectiveSwath)}) / ${ctx.f(plan.spacing)}) + 1 = ceil(${ctx.f((width - plan.effectiveSwath) / plan.spacing, 4)}) + 1 = ${plan.count}`,
      `Total length = ${plan.count} × ${ctx.f(length)} = ${ctx.f(plan.totalLength)} m`,
      `Time on line = ${ctx.f(plan.totalLength)} / ${ctx.f(speed)} = ${ctx.f(plan.timeOnLine)} s`,
      `Turns = ${plan.turns} × ${ctx.f(turn)} s = ${ctx.f(plan.turnTime)} s`,
      `Total time = ${ctx.f(plan.timeOnLine)} + ${ctx.f(plan.turnTime)} = ${ctx.f(plan.totalTime)} s = ${hms(plan.totalTime)}`,
      "Source: line-spacing relation Ls = 2·D·tan(θu/2)·(1 − p) as in Appl. Sci. 2023, 13, 10139; planning practice in IHO C-13 (Manual on Hydrography), chapter 7.",
    );

    if (plan.count <= LINE_TABLE_CAP)
      blocks.push({
        kind: "table",
        title: "Line list (offset measured across the area from its west edge to the line centre)",
        columns: ["Line", "Offset across area (m)", "Length (m)", "Set"],
        rows: lineRows(plan, "L", ctx, "main"),
        csvName: "survey_lines",
      });
  } else {
    const mm = reqNum(v, "mapmm", "Main-line spacing on the map (mm)");
    const scale = reqNum(v, "scale", "Scale denominator");
    const ratio = reqNum(v, "ratio", "Cross-line spacing ratio");
    const plan = planSingleBeam({ mapSpacingMm: mm, scale, crossRatio: ratio, length, width, speed, turnTime: turn });
    const { main, cross } = plan;
    blocks.push(
      kv(
        [
          ["Main-line spacing on the ground, mm × scale / 1000", ctx.f(main.spacing)],
          ["Cross-line spacing, ratio × main spacing", ctx.f(cross.spacing)],
          ["Number of main lines", String(main.count)],
          ["Number of cross lines", String(cross.count)],
          ["Main lines: length of one line", ctx.f(main.lineLength)],
          ["Cross lines: length of one line", ctx.f(cross.lineLength)],
          ["Main lines: total length", ctx.f(main.totalLength)],
          ["Cross lines: total length", ctx.f(cross.totalLength)],
          ["Total line length", ctx.f(plan.totalLength)],
          ["Main lines: time on line", hms(main.timeOnLine)],
          ["Cross lines: time on line", hms(cross.timeOnLine)],
          [`Main lines: ${main.turns} turn(s)`, hms(main.turnTime)],
          [`Cross lines: ${cross.turns} turn(s)`, hms(cross.turnTime)],
          ["Change from main to cross lines (one turn)", hms(plan.changeoverTime)],
          ["Total time", `${hms(plan.totalTime)} (${ctx.f(plan.totalTime / 3600)} h)`],
        ],
        "Single-beam line plan",
      ),
    );
    const s1 = pushLines(main, "main");
    const s2 = pushLines(cross, "cross");
    plotStep = Math.max(s1, s2);
    blocks.push(
      note(
        "Assumptions: main lines run along the area length and are spaced across its width; cross lines run along the width and are spaced along the length. A line is placed on each edge of the area and the rest are spread evenly, using the same count rule as multibeam with a swath of zero. Line length is the area length (or width) only, with no run-in or run-out. Constant speed on line, one turn between neighbouring lines and one turn between the main and cross sets. The cross-line ratio is your own choice: the value in the example is an example, not a standard.",
        "info",
      ),
    );
    working.push(
      `Main spacing on the ground = mm × scale / 1000 = ${ctx.f(mm)} × ${ctx.f(scale, 0)} / 1000 = ${ctx.f(main.spacing)} m`,
      `Cross spacing = ratio × main spacing = ${ctx.f(ratio)} × ${ctx.f(main.spacing)} = ${ctx.f(cross.spacing)} m`,
      `Main lines (spaced across width ${ctx.f(width)} m, swath 0) = ceil(${ctx.f(width)} / ${ctx.f(main.spacing)}) + 1 = ${main.count}`,
      `Cross lines (spaced along length ${ctx.f(length)} m, swath 0) = ceil(${ctx.f(length)} / ${ctx.f(cross.spacing)}) + 1 = ${cross.count}`,
      `Main length = ${main.count} × ${ctx.f(length)} = ${ctx.f(main.totalLength)} m; cross length = ${cross.count} × ${ctx.f(width)} = ${ctx.f(cross.totalLength)} m`,
      `Main time = ${ctx.f(main.totalLength)} / ${ctx.f(speed)} + ${main.turns} × ${ctx.f(turn)} = ${ctx.f(main.totalTime)} s`,
      `Cross time = ${ctx.f(cross.totalLength)} / ${ctx.f(speed)} + ${cross.turns} × ${ctx.f(turn)} = ${ctx.f(cross.totalTime)} s`,
      `Total time = main + cross + one changeover turn = ${ctx.f(main.totalTime)} + ${ctx.f(cross.totalTime)} + ${ctx.f(plan.changeoverTime)} = ${ctx.f(plan.totalTime)} s = ${hms(plan.totalTime)}`,
      "Line spacing on the ground follows from the map scale (ground distance = map distance × scale denominator). The cross-line ratio is a user choice, not a standard. Planning practice: IHO C-13 (Manual on Hydrography), chapter 7.",
    );
    if (main.count + cross.count <= LINE_TABLE_CAP)
      blocks.push({
        kind: "table",
        title: "Line list (offset across the area from its west edge for main lines, from its south edge for cross lines)",
        columns: ["Line", "Offset (m)", "Length (m)", "Set"],
        rows: [...lineRows(main, "M", ctx, "main"), ...lineRows(cross, "X", ctx, "cross")],
        csvName: "survey_lines",
      });
  }

  blocks.splice(1, 0, {
    kind: "plot",
    title: `Plan of the survey lines, across the area → x, along the area ↑ y (metres)${plotStep > 1 ? `, drawing every ${plotStep}th line` : ""}`,
    data: { polys: plotPolys },
  });

  return { blocks, working };
}

const planningCalc: Calculator = {
  id: "hydro-planning",
  group: GROUP,
  title: "Survey line planning",
  hint: "Works out line spacing, number of lines, line length and survey time for a multibeam or single-beam survey.",
  keywords: "hydro planning survey line spacing swath multibeam single beam overlap cross line sounding time sounder iho",
  fields: [
    {
      key: "sounder",
      label: "Sounder type",
      type: "select",
      options: [
        { value: "multibeam", label: "Multibeam / swath" },
        { value: "single", label: "Single beam" },
      ],
    },
    { key: "depth", label: "Depth (m)", type: "text", half: true, showIf: (v) => v.sounder === "multibeam" },
    { key: "theta", label: "Swath opening angle θ (full angle)", type: "text", half: true, showIf: (v) => v.sounder === "multibeam" },
    { key: "overlap", label: "Required overlap between swaths (%)", type: "text", half: true, showIf: (v) => v.sounder === "multibeam" },
    {
      key: "usable",
      label: "Usable part of the swath (%; 100 uses the whole swath; your own choice)",
      type: "text",
      half: true,
      showIf: (v) => v.sounder === "multibeam",
    },
    { key: "mapmm", label: "Main-line spacing on the map (mm)", type: "text", half: true, showIf: (v) => v.sounder === "single" },
    { key: "scale", label: "Map scale denominator (5000 means 1:5000)", type: "text", half: true, showIf: (v) => v.sounder === "single" },
    {
      key: "ratio",
      label: "Cross-line spacing ratio = cross-line spacing ÷ main-line spacing (example, not a standard)",
      type: "text",
      half: true,
      showIf: (v) => v.sounder === "single",
    },
    { key: "length", label: "Area length (m), the direction the main lines run", type: "text", half: true },
    { key: "width", label: "Area width (m), across the main lines", type: "text", half: true },
    { key: "speed", label: "Vessel speed on line (m/s)", type: "text", half: true },
    { key: "turn", label: "Turn time between lines (s)", type: "text", half: true },
  ],
  example: {
    sounder: "multibeam",
    depth: "12",
    theta: "120",
    overlap: "20",
    usable: "90",
    mapmm: "10",
    scale: "5000",
    ratio: "10",
    length: "4000",
    width: "900",
    speed: "2.6",
    turn: "180",
  },
  compute: planning,
};

export const HYDRO_B_CALCULATORS: Calculator[] = [soundingPositionCalc, planningCalc];
