import { UserError } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import {
  computeDischarge,
  countSamplingVerticals,
  minimumVerticals,
  plotExaggeration,
  validateVerticals,
  verticalMeanVelocity,
} from "../lib/river-discharge";
import type { DischargeMethod, Vertical, VelocityMethod } from "../lib/river-discharge";
import { kv, note, str } from "./helpers";
import type { Block, Calculator, Ctx, PlotData, Result, Values } from "./types";

const EXAMPLE_ROWS = [
  "0, 0, 0, 0",
  "15, 2.27, 0.59, 0.45",
  "30, 3.38, 0.74, 0.53",
  "45, 4.83, 0.86, 0.63",
  "60, 5.43, 0.92, 0.69",
  "75, 6.35, 1.00, 0.73",
  "90, 7.18, 1.06, 0.78",
  "105, 7.25, 1.09, 0.80",
  "120, 7.97, 1.13, 0.81",
  "135, 8.34, 1.14, 0.84",
  "150, 8.32, 1.15, 0.86",
  "165, 8.76, 1.17, 0.85",
  "180, 8.60, 1.17, 0.85",
  "195, 8.41, 1.15, 0.83",
  "210, 8.52, 1.14, 0.84",
  "225, 8.39, 1.10, 0.82",
  "240, 7.82, 1.09, 0.78",
  "255, 7.55, 1.04, 0.77",
  "270, 6.73, 0.99, 0.73",
  "285, 6.45, 0.94, 0.68",
  "300, 5.58, 0.87, 0.63",
  "315, 4.53, 0.78, 0.58",
  "330, 3.63, 0.68, 0.49",
  "345, 2.22, 0.56, 0.41",
  "360, 0, 0, 0",
].join("\n");

/** Read the textarea rows into verticals (distance, depth, velocity or v0.2 and v0.8). */
function parseVerticals(text: string, vm: VelocityMethod): { verts: Vertical[]; raw: string[][] } {
  const rows = splitRows(text);
  if (rows.length === 0) {
    throw new UserError(
      "Enter the verticals, one per line: distance, depth, velocity (one-point) or distance, depth, v0.2, v0.8 (two-point).",
    );
  }
  const need = vm === "one-point" ? 3 : 4;
  const shape = vm === "one-point" ? "distance, depth, velocity at 0.6 of the depth" : "distance, depth, v0.2, v0.8";
  const raw: string[][] = [];
  const verts = rows.map((r) => {
    const lbl = `Line ${r.line}`;
    if (r.cells.length !== need) {
      throw new UserError(
        `${lbl}: the ${vm} method needs ${need} values per row (${shape}), but this row has ${r.cells.length}. Check the velocity method above.`,
      );
    }
    const x = num(r.cells[0], "Distance", lbl);
    const depth = num(r.cells[1], "Depth", lbl);
    const a = num(r.cells[2], vm === "one-point" ? "Velocity" : "Velocity v0.2", lbl);
    const b = vm === "two-point" ? num(r.cells[3], "Velocity v0.8", lbl) : undefined;
    if (a < 0 || (b !== undefined && b < 0)) {
      throw new UserError(`${lbl}: the velocity is negative. Enter velocities as positive numbers (flow reversal is not handled here).`);
    }
    raw.push(r.cells.slice(2));
    return { line: r.line, x, depth, v: verticalMeanVelocity(vm, a, b) } as Vertical;
  });
  return { verts, raw };
}

function plotBlock(verts: Vertical[], ctx: Ctx): Block {
  const maxD = Math.max(...verts.map((p) => p.depth));
  const width = verts[verts.length - 1].x - verts[0].x;
  const k = plotExaggeration(width, maxD);
  const data: PlotData = {
    polys: [
      { pts: verts.map((p) => [p.x, -p.depth * k] as [number, number]) },
      { pts: [[verts[0].x, 0], [verts[verts.length - 1].x, 0]], dashed: true },
      ...verts.filter((p) => p.depth > 0).map((p) => ({ pts: [[p.x, 0], [p.x, -p.depth * k]] as [number, number][], dashed: true })),
    ],
    points: verts.filter((p) => p.depth > 0).map((p) => ({ e: p.x, n: -0.6 * p.depth * k, label: ctx.f(p.v, 2) })),
  };
  return {
    kind: "plot",
    title: `Cross-section: x = distance from bank (m), y = depth below water surface (m) × ${k} vertical exaggeration; labels = mean velocity (m/s)`,
    data,
  };
}

function compute(v: Values, ctx: Ctx): Result {
  const f = ctx.f;
  const vm = (str(v, "velMethod") || "two-point") as VelocityMethod;
  const cm = (str(v, "computation") || "mid-section") as DischargeMethod;
  if (vm !== "one-point" && vm !== "two-point") throw new UserError("Choose the velocity method: one-point or two-point.");
  if (cm !== "mid-section" && cm !== "mean-section") throw new UserError("Choose the computation: mid-section or mean-section.");
  const site = str(v, "site");

  const { verts, raw } = parseVerticals(String(v.rows ?? ""), vm);
  validateVerticals(verts);
  const res = computeDischarge(verts, cm);
  const seg = res.segments;
  const mid = cm === "mid-section";
  const sampling = countSamplingVerticals(verts);
  const minV = minimumVerticals(res.width);
  const unit = mid ? "vertical" : "panel";

  const blocks: Block[] = [];
  blocks.push(
    kv(
      [
        ...(site ? ([["Site", site]] as [string, string][]) : []),
        ["Method", `${cm}, ${vm} velocities`],
        ["Verticals (rows)", String(verts.length)],
        ["Channel width", `${f(res.width)} m`],
        ["Total area", `${f(res.totalArea)} m²`],
        ["Mean velocity (Q / area)", `${f(res.meanVelocity)} m/s`],
        ["Total discharge Q", `${f(res.totalQ)} m³/s`],
        ["Largest share", `${f(res.maxPct, 1)} % (${unit} ${res.maxIndex + 1})`],
      ],
      "River discharge",
    ),
  );

  blocks.push({
    kind: "checks",
    items: [
      {
        label: "No segment carries more than 10 % of the total",
        pass: res.over10.length === 0,
        detail: `largest ${f(res.maxPct, 1)} %`,
      },
      {
        label: `At least ${minV} sampling verticals (ISO 748:2021 for this width)`,
        pass: sampling >= minV,
        detail: `${sampling} with depth above zero`,
      },
    ],
  });

  if (res.over10.length > 0) {
    const list = res.over10.map((i) => `${i + 1} (${f(seg[i].pct, 1)} %)`).join(", ");
    blocks.push(
      note(
        `Warning: ${unit} ${list} carries more than 10 % of the total discharge. ISO 748:2021 says no segment shall exceed 10 % and, as far as possible, each should be under 5 %. Add verticals where the depth or velocity changes quickly.`,
        "warn",
      ),
    );
  } else if (res.over5.length > 0) {
    blocks.push(
      note(
        `${res.over5.length} ${unit}(s) carry between 5 % and 10 % each. That is allowed, but ISO 748:2021 prefers each segment under 5 % where possible.`,
        "info",
      ),
    );
  }
  if (sampling < minV) {
    blocks.push(
      note(
        `Warning: only ${sampling} sampling verticals (depth above zero) for a channel ${f(res.width)} m wide. ISO 748:2021 recommends at least ${minV}; a smaller number gives a larger uncertainty.`,
        "warn",
      ),
    );
  }
  if (res.totalQ === 0) blocks.push(note("All velocities are zero, so the discharge is zero. Check the velocity columns.", "warn"));
  if (!mid && (verts[0].depth > 0 || verts[verts.length - 1].depth > 0)) {
    blocks.push(note("An end vertical has a depth above zero. Mean-section gives no flow outside the first and last verticals.", "info"));
  }

  blocks.push({
    kind: "table",
    title: mid ? "Verticals (mid-section)" : "Panels (mean-section)",
    csvName: `river-discharge-${cm}`,
    columns: [
      mid ? "Vertical" : "Panel",
      mid ? "Distance (m)" : "From – to (m)",
      "Width (m)",
      "Depth (m)",
      "Velocity (m/s)",
      "Area (m²)",
      "Discharge (m³/s)",
      "% of total",
    ],
    rows: seg.map((s, i) => [
      String(i + 1),
      mid ? f(s.x0) : `${f(s.x0)} – ${f(s.x1)}`,
      f(s.width),
      f(s.depth),
      f(s.velocity),
      f(s.area),
      f(s.q),
      f(s.pct, 1),
    ]),
    totals: ["Total", "", f(seg.reduce((a, s) => a + s.width, 0)), "", "", f(res.totalArea), f(res.totalQ), f(seg.reduce((a, s) => a + s.pct, 0), 1)],
  });

  blocks.push(plotBlock(verts, ctx));

  const w: string[] = [];
  w.push("River discharge by the velocity-area method (ISO 748:2021; USGS mid-section practice).");
  w.push("Conventions: distances from the bank datum in m; depths positive downwards; velocities in m/s.");
  w.push(`Velocity method: ${vm}. ` + (vm === "one-point" ? "Mean velocity in a vertical = velocity at 0.6 of the depth." : "Mean velocity in a vertical = (v0.2 + v0.8) / 2."));
  w.push(`Computation: ${cm}. ${verts.length} verticals, width = ${f(verts[verts.length - 1].x)} − ${f(verts[0].x)} = ${f(res.width)} m.`);
  w.push("");
  w.push("Step 1 – mean velocity of each vertical:");
  verts.forEach((p, i) => {
    const r = raw[i];
    w.push(
      vm === "one-point"
        ? `  Row ${i + 1} (x = ${f(p.x)} m): v = ${r[0]} = ${f(p.v)} m/s, depth = ${f(p.depth)} m`
        : `  Row ${i + 1} (x = ${f(p.x)} m): v = (${r[0]} + ${r[1]}) / 2 = ${f(p.v)} m/s, depth = ${f(p.depth)} m`,
    );
  });
  w.push("");
  if (mid) {
    w.push("Step 2 – mid-section: q_i = v_i × d_i × w_i, with w_i = (x_i+1 − x_i−1) / 2 (end verticals: half the adjacent interval).");
    seg.forEach((s, i) => {
      const wtxt =
        i === 0
          ? `(${f(verts[1].x)} − ${f(verts[0].x)}) / 2`
          : i === seg.length - 1
            ? `(${f(verts[i].x)} − ${f(verts[i - 1].x)}) / 2`
            : `(${f(verts[i + 1].x)} − ${f(verts[i - 1].x)}) / 2`;
      w.push(
        `  ${i + 1}: w = ${wtxt} = ${f(s.width)} m; area = ${f(s.depth)} × ${f(s.width)} = ${f(s.area)} m²; q = ${f(s.velocity)} × ${f(s.area)} = ${f(s.q)} m³/s (${f(s.pct, 1)} %)`,
      );
    });
  } else {
    w.push("Step 2 – mean-section: area = (d_i + d_i+1)/2 × Δx, velocity = (v_i + v_i+1)/2, q = area × velocity.");
    seg.forEach((s, i) => {
      const a = verts[i];
      const b = verts[i + 1];
      w.push(
        `  ${i + 1}: Δx = ${f(b.x)} − ${f(a.x)} = ${f(s.width)} m; depth = (${f(a.depth)} + ${f(b.depth)}) / 2 = ${f(s.depth)} m; area = ${f(s.area)} m²; velocity = (${f(a.v)} + ${f(b.v)}) / 2 = ${f(s.velocity)} m/s; q = ${f(s.area)} × ${f(s.velocity)} = ${f(s.q)} m³/s (${f(s.pct, 1)} %)`,
      );
    });
  }
  w.push("");
  w.push("Step 3 – totals:");
  w.push(`  Area A = Σ area = ${f(res.totalArea)} m²`);
  w.push(`  Discharge Q = Σ q = ${f(res.totalQ)} m³/s`);
  w.push(`  Mean velocity = Q / A = ${f(res.totalQ)} / ${f(res.totalArea)} = ${f(res.meanVelocity)} m/s`);
  w.push("");
  w.push("Checks: ISO 748:2021 – no segment above 10 % of the total (under 5 % where possible); minimum verticals by width: 15 (< 0.5 m), 20 (0.5 to 5 m), 22 (> 5 m).");
  w.push(`  Largest share = ${f(res.maxPct, 1)} %; sampling verticals = ${sampling}; recommended minimum for ${f(res.width)} m = ${minV}.`);

  return { blocks, working: w };
}

export const RIVER_DISCHARGE_CALCULATORS: Calculator[] = [
  {
    id: "river-discharge",
    group: "Hydrographic surveying",
    title: "River discharge (velocity-area)",
    hint: "Work out the flow of a river from depth and velocity readings at verticals across the channel.",
    keywords: "discharge river flow stream gauging velocity area mid-section mean-section current meter cumecs hydrometry ISO 748",
    fields: [
      { key: "site", label: "Site name (optional)", type: "text", placeholder: "River Benue at Makurdi", half: true },
      {
        key: "velMethod",
        label: "Velocity method",
        type: "select",
        half: true,
        options: [
          { value: "one-point", label: "One-point (velocity at 0.6 of the depth)" },
          { value: "two-point", label: "Two-point (mean of 0.2 and 0.8 of the depth)" },
        ],
      },
      {
        key: "computation",
        label: "Computation",
        type: "select",
        half: true,
        options: [
          { value: "mid-section", label: "Mid-section" },
          { value: "mean-section", label: "Mean-section" },
        ],
      },
      {
        key: "rows",
        label:
          "Verticals: distance from bank, depth, velocity at 0.6 (one-point) or distance, depth, v0.2, v0.8 (two-point), one per line, in order of distance",
        type: "textarea",
        rows: 12,
        placeholder: "0, 0, 0, 0\n15, 2.27, 0.59, 0.45\n…",
        hint: "The first and last rows are the water's edges (depth 0 and velocity 0 are allowed). Metres and m/s.",
        importColumns: ["distance", "depth", "velocity"],
      },
    ],
    example: {
      site: "River Benue at Makurdi (example data)",
      velMethod: "two-point",
      computation: "mid-section",
      rows: EXAMPLE_ROWS,
    },
    compute,
  },
];
