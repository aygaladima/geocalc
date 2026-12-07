// Hydrographic surveying, Stage M-c: calculators (plain data objects).
// Conventions: depths positive down, heights/tides positive up, chart datum (CD) is the reference.

import {
  cutPanels,
  dredgeVolumes,
  finiteNum,
  makeTemplate,
  parseBedSections,
  templateDepth,
  templateProfile,
} from "../lib/hydro-c";
import type { BedSection, SectionResult } from "../lib/hydro-c";
import { kv, note, str } from "./helpers";
import type { Block, Calculator, Ctx } from "./types";

const GROUP = "Hydrographic surveying";

// ---------------------------------------------------------------------------
// dredging-volume
// ---------------------------------------------------------------------------

const DREDGING_EXAMPLE_SECTIONS = `# Escravos entrance channel (illustrative values): chainage (m), offset (m), depth (m)
0, -120, 5.2
0, -60, 8.1
0, -30, 8.9
0, 0, 9.2
0, 30, 8.7
0, 60, 7.9
0, 120, 5.0
100, -120, 5.0
100, -60, 7.6
100, -30, 8.3
100, 0, 8.6
100, 30, 8.1
100, 60, 7.4
100, 120, 4.8
200, -120, 4.8
200, -60, 7.2
200, -30, 7.8
200, 0, 8.1
200, 30, 7.6
200, 60, 7.0
200, 120, 4.6
300, -120, 5.1
300, -60, 8.4
300, -30, 9.0
300, 0, 9.4
300, 30, 9.1
300, 60, 8.0
300, 120, 5.3`;

function dredgingVolume(v: Record<string, string | boolean>, ctx: Ctx) {
  const bottom = finiteNum(str(v, "bottom_width"), "Bottom width");
  const slope = finiteNum(str(v, "side_slope"), "Side slope");
  const design = finiteNum(str(v, "design_depth"), "Design depth");
  const over = finiteNum(str(v, "over_depth"), "Allowable over-depth");
  const t = makeTemplate(bottom, slope, design, over);
  const sections = parseBedSections(str(v, "sections"));
  const r = dredgeVolumes(sections, t);
  const f = ctx.f;
  const half = bottom / 2;
  const nPts = sections.reduce((s, x) => s + x.pts.length, 0);

  // Section that is plotted and shown in detail: the one with the largest required area.
  let big = 0;
  r.sections.forEach((s, i) => {
    if (s.reqArea > r.sections[big].reqArea) big = i;
  });
  const bigSec: BedSection = sections[big];
  const bigRes: SectionResult = r.sections[big];

  const blocks: Block[] = [];
  blocks.push(
    kv(
      [
        ["Required volume (to design depth)", `${f(r.totalReq)} m³`],
        ["Allowable over-depth volume", `${f(r.totalOd)} m³`],
        ["Maximum payable volume (to design + over-depth)", `${f(r.totalPay)} m³`],
        ["Length covered", `${f(r.segments.reduce((s, x) => s + x.length, 0))} m (${sections.length} sections, ${nPts} soundings)`],
        ["Largest shoal above design depth", `${f(Math.max(...r.sections.map((s) => s.maxShoal)))} m`],
      ],
      "Dredging volume summary"
    )
  );

  const uncovered = r.sections.filter((s) => !s.coversBottom);
  blocks.push({
    kind: "checks",
    items: [
      {
        label: `Every section covers the full flat bottom (${f(-half)} to +${f(half)} m offset)`,
        pass: uncovered.length === 0,
        detail: uncovered.length === 0 ? undefined : `Short at chainage ${uncovered.map((s) => f(s.chainage)).join(", ")}`,
      },
    ],
  });
  if (uncovered.length > 0) {
    blocks.push(
      note(
        `Chainage ${uncovered.map((s) => f(s.chainage)).join(", ")}: the survey does not reach across the full template bottom. Material outside the surveyed offsets is not counted, so these volumes are too small. Re-survey or extend the offsets.`,
        "warn"
      )
    );
  }
  if (r.totalReq === 0) {
    blocks.push(note("The bed is already at or deeper than the design depth everywhere, so no dredging is required.", "info"));
  }

  blocks.push({
    kind: "table",
    title: "End areas at each chainage",
    columns: ["Chainage (m)", "Surveyed offsets (m)", "Required area (m²)", "Over-depth area (m²)", "Payable area (m²)", "Largest shoal (m)"],
    rows: r.sections.map((s) => [
      f(s.chainage),
      `${f(s.minOffset)} to ${f(s.maxOffset)}`,
      f(s.reqArea),
      f(s.odArea),
      f(s.payArea),
      f(s.maxShoal),
    ]),
    csvName: "dredging-end-areas.csv",
  });

  blocks.push({
    kind: "table",
    title: "Volumes between sections (average end area)",
    columns: ["From (m)", "To (m)", "Length (m)", "Required (m³)", "Over-depth (m³)", "Payable (m³)"],
    rows: r.segments.map((s) => [f(s.from), f(s.to), f(s.length), f(s.reqVol), f(s.odVol), f(s.payVol)]),
    totals: [
      "Total",
      "",
      f(r.segments.reduce((s, x) => s + x.length, 0)),
      f(r.totalReq),
      f(r.totalOd),
      f(r.totalPay),
    ],
    csvName: "dredging-volumes.csv",
  });

  // Plot: bed, design template, over-depth template for the largest section. Not a map:
  // x = offset (m), y = minus depth (m), stretched vertically so the shapes can be seen.
  const xmin = bigSec.pts[0].offset;
  const xmax = bigSec.pts[bigSec.pts.length - 1].offset;
  const depths = bigSec.pts.map((p) => p.depth);
  const top = Math.min(0, ...depths);
  const bottomMost = Math.max(design + over, ...depths);
  const ve = Math.min(20, Math.max(1, Math.floor((xmax - xmin) / (4 * (bottomMost - top)))));
  const toXY = (pts: [number, number][]): [number, number][] => pts.map(([x, d]) => [x, -d * ve] as [number, number]);
  const polys = [
    { pts: toXY([[xmin, 0], [xmax, 0]]), dashed: true },
    { pts: toXY(bigSec.pts.map((p) => [p.offset, p.depth] as [number, number])) },
    { pts: toXY(templateProfile(t, xmin, xmax, 0, top)) },
    { pts: toXY(templateProfile(t, xmin, xmax, over, top)), dashed: true },
  ].filter((p) => p.pts.length >= 2);
  blocks.push({
    kind: "plot",
    title: `Cross-section at chainage ${f(bigRes.chainage)} (largest required area). x = offset in m (− port, + starboard); y = −depth in m below datum, stretched ×${ve} vertically.`,
    data: {
      polys,
      points: [
        { e: half, n: -design * ve, label: "design depth" },
        { e: 0, n: -(design + over) * ve, label: "with over-depth" },
        { e: xmin, n: -bigSec.pts[0].depth * ve, label: "existing bed" },
        { e: xmin, n: 0, label: "datum" },
      ],
    },
  });

  blocks.push(
    note(
      "Convention used (UNVERIFIED against any one contract standard): the allowable over-depth template is the design template moved straight down by the over-depth, with the same bottom width and side slopes. Contracts differ on how over-depth is measured at the side slopes, so check your specification. Volumes between sections use the average-end-area method, which slightly over-states volume where end areas differ a lot; use closer sections or a surface model for payment.",
      "info"
    )
  );

  // ----- working -----
  const w: string[] = [];
  w.push("Conventions: depths positive down from chart datum; offsets in m from the centreline (− port, + starboard); chainage in m.");
  w.push(`Template (symmetric): flat bottom width B = ${f(bottom)} m, so half-width B/2 = ${f(half)} m; side slope s = ${f(slope)} H : 1 V; design depth D = ${f(design)} m; allowable over-depth = ${f(over)} m.`);
  w.push("Template depth at offset x: T(x) = D − max(0, |x| − B/2) / s   (the sides rise outward at 1 V per s H).");
  w.push("Over-depth template: T_od(x) = T(x) + over-depth (same width and slopes, moved down).");
  w.push(`Example: T(${f(half + slope)}) = ${f(design)} − (${f(half + slope)} − ${f(half)}) / ${f(slope)} = ${f(templateDepth(t, half + slope))} m.`);
  w.push("Cut thickness at an offset: c(x) = T(x) − bed depth(x). Material is removed only where c(x) > 0 (the bed is shallower than the template).");
  w.push("End area A = ∫ max(0, c(x)) dx over the surveyed offsets. The bed is joined by straight lines between soundings, so c(x) is linear between the soundings and the template shoulders; each panel is integrated exactly (trapezoid, or a triangle where c changes sign).");
  w.push(`Input understood: ${sections.length} chainages, ${nPts} soundings (rows are sorted by chainage and offset).`);
  w.push("");
  const showPanels = (label: string, extra: number) => {
    const panels = cutPanels(bigSec.pts, t, extra);
    w.push(`${label} at chainage ${f(bigRes.chainage)} (largest section), panel by panel:`);
    panels.slice(0, 40).forEach((p, i) => {
      const width = p.x2 - p.x1;
      const expl =
        p.f1 >= 0 && p.f2 >= 0
          ? `${f(width)} × (${f(p.f1)} + ${f(p.f2)}) / 2`
          : p.f1 <= 0 && p.f2 <= 0
            ? "bed already deeper than template, no cut"
            : `triangle, ${f(width)} × p² / (2 (p − n)) with p = ${f(Math.max(p.f1, p.f2))}, n = ${f(Math.min(p.f1, p.f2))}`;
      w.push(`  ${i + 1}. x ${f(p.x1)} to ${f(p.x2)}: c = ${f(p.f1)} → ${f(p.f2)}; ${expl} = ${f(p.area)} m²`);
    });
    if (panels.length > 40) w.push(`  … ${panels.length - 40} more panels not listed.`);
    w.push(`  Sum = ${f(panels.reduce((s, p) => s + p.area, 0))} m²`);
  };
  showPanels("Required area (to design depth)", 0);
  showPanels(`Payable area (to design depth + ${f(over)} m)`, over);
  w.push("");
  w.push("All sections: required area, over-depth area (= payable − required), payable area:");
  r.sections.forEach((s) => w.push(`  Chainage ${f(s.chainage)}: ${f(s.reqArea)} m², ${f(s.odArea)} m², ${f(s.payArea)} m²`));
  w.push("");
  w.push("Volume between adjacent sections (average end area): V = (A1 + A2) / 2 × L");
  r.segments.forEach((s, i) => {
    const a = r.sections[i];
    const b = r.sections[i + 1];
    w.push(`  ${f(s.from)} to ${f(s.to)}: required = (${f(a.reqArea)} + ${f(b.reqArea)}) / 2 × ${f(s.length)} = ${f(s.reqVol)} m³; payable = (${f(a.payArea)} + ${f(b.payArea)}) / 2 × ${f(s.length)} = ${f(s.payVol)} m³`);
  });
  w.push(`Total required = ${f(r.totalReq)} m³; total payable = ${f(r.totalPay)} m³; over-depth volume = payable − required = ${f(r.totalOd)} m³.`);

  return { blocks, working: w };
}

const dredgingVolumeCalc: Calculator = {
  id: "dredging-volume",
  group: GROUP,
  title: "Dredging and channel volumes",
  hint: "Volume to dredge a channel to its design depth from bed cross-sections, with and without allowable over-depth.",
  keywords:
    "dredging dredge volume channel cross section template over-depth overdepth pay payable quantity average end area side slope hydrographic sounding iho navigation bar escravos lagos",
  fields: [
    {
      key: "sections",
      label: "Bed sections: chainage, offset, depth (one sounding per line; offset in m, − port / + starboard of centreline; depth in m, positive down)",
      type: "textarea",
      rows: 12,
      importColumns: ["chainage", "offset", "depth"],
      hint: "At least two chainages with at least three offsets each. Chainage may be written 1250 or 1+250. Lines starting with # are ignored.",
    },
    { key: "bottom_width", label: "Bottom width of channel (m)", type: "text", half: true },
    { key: "side_slope", label: "Side slope (horizontal run per 1 vertical, for example 3 for 3H:1V)", type: "text", half: true },
    { key: "design_depth", label: "Design depth below datum (m)", type: "text", half: true },
    { key: "over_depth", label: "Allowable over-depth (m, 0 if none is paid)", type: "text", half: true },
  ],
  example: {
    sections: DREDGING_EXAMPLE_SECTIONS,
    bottom_width: "120",
    side_slope: "4",
    design_depth: "9.5",
    over_depth: "0.3",
  },
  compute: dredgingVolume,
};

export const HYDRO_C_CALCULATORS: Calculator[] = [dredgingVolumeCalc];
