import { UserError, backBearing, degToGon, degToMil, formatDMS, norm360, toQuadrant } from "../lib/angles";
import { AREA_UNITS, LENGTH_UNITS, convertArea, convertLength, slopeFromAngle } from "../lib/units";
import { splitRows } from "../lib/parse";
import { kv, parseAng, ratio, reqNum, str } from "./helpers";
import type { Calculator } from "./types";

export const anglesTool: Calculator = {
  id: "angles",
  group: "Basics & units",
  title: "Angles & bearings",
  hint: "Convert between DMS, decimal degrees, gon, radians and mils; quadrant bearings and back bearings.",
  keywords: "angle conversion dms decimal degrees gon radian mil bearing quadrant back bearing sum mean",
  fields: [{ key: "rows", label: "Angles, one per line (45 30 15, 45°30′15″, 45.504, N 45 30 E, -12 30)", importColumns: ["Angle"], type: "textarea", rows: 6 }],
  example: { rows: "45 30 15\nN 45 30 E\nS 20 15 W\n270\n-12 30 00\n359 59 59.9" },
  compute(v) {
    const rows = splitRows(str(v, "rows"));
    if (!rows.length) throw new UserError("enter at least one angle");
    const vals = rows.map((r) => ({ text: r.cells.join(" "), deg: parseAng(r.cells.join(" "), `Line ${r.line}`) }));
    const sum = vals.reduce((s, x) => s + x.deg, 0);
    return {
      blocks: [
        { kind: "table", columns: ["Input", "DMS", "Decimal °", "Gon", "Radians", "Mils (6400)", "Whole-circle", "Quadrant", "Back bearing"], rows: vals.map((x) => [x.text, formatDMS(x.deg, 2), x.deg.toFixed(6), degToGon(x.deg).toFixed(5), ((x.deg * Math.PI) / 180).toFixed(8), degToMil(x.deg).toFixed(2), formatDMS(norm360(x.deg), 2), toQuadrant(x.deg, 0), formatDMS(backBearing(x.deg), 2)]), csvName: "angles" },
        kv([["Sum", `${formatDMS(sum, 2)}  (${sum.toFixed(6)}°)`], ["Arithmetic mean", `${formatDMS(sum / vals.length, 2)}  (${(sum / vals.length).toFixed(6)}°)`]]),
      ],
      working: ["decimal = D + M/60 + S/3600;  gon = degrees × 400/360;  mil = degrees × 6400/360", "back bearing = bearing ± 180° (kept between 0° and 360°)"],
    };
  },
};

export const unitsTool: Calculator = {
  id: "units",
  group: "Basics & units",
  title: "Length, area & slope units",
  hint: "Metre, foot, US survey foot, chain, link, yard; hectare, acre; slope as percent and ratio.",
  keywords: "units convert length area foot us survey foot chain link yard hectare acre slope percent ratio",
  fields: [
    { key: "kind", label: "Quantity", type: "select", options: [{ value: "length", label: "Length" }, { value: "area", label: "Area" }, { value: "slope", label: "Slope (from angle)" }], half: true },
    { key: "unit", label: "Unit of the value", type: "select", options: [...Object.entries(LENGTH_UNITS).map(([k, u]) => ({ value: k, label: `${u.label}` })), ...Object.entries(AREA_UNITS).map(([k, u]) => ({ value: k, label: `${u.label}` }))], half: true, showIf: (v) => v.kind !== "slope" },
    { key: "value", label: "Value (slope: angle)", type: "text", half: true },
  ],
  example: { kind: "length", unit: "usft", value: "1000" },
  compute(v, ctx) {
    if (v.kind === "slope") {
      const a = parseAng(str(v, "value"), "Angle");
      if (Math.abs(a) >= 90) throw new UserError("the slope angle must be less than 90°");
      const s = slopeFromAngle(a);
      return { blocks: [kv([["Gradient (percent)", ctx.f(s.percent, 4)], ["Ratio (1 : n)", Number.isFinite(s.ratio) ? `1 : ${ctx.f(Math.abs(s.ratio), 3)}` : "level"]])], working: ["percent = 100 tan(angle);  ratio n = 1 / tan(angle)"] };
    }
    const value = reqNum(v, "value", "Value");
    const unit = str(v, "unit");
    if (v.kind === "area") {
      if (!(unit in AREA_UNITS)) throw new UserError("choose an area unit (square metre, hectare, acre …) for an area conversion");
      return { blocks: [kv(Object.entries(AREA_UNITS).map(([k, u]) => [u.label, convertArea(value, unit, k).toPrecision(10).replace(/\.?0+$/, "")] as [string, string]))], working: ["Factors to m²: ha 10 000; acre 4 046.8564224; ft² 0.09290304; yd² 0.83612736"] };
    }
    if (!(unit in LENGTH_UNITS)) throw new UserError("choose a length unit for a length conversion");
    return { blocks: [kv(Object.entries(LENGTH_UNITS).map(([k, u]) => [u.label, convertLength(value, unit, k).toPrecision(12).replace(/\.?0+$/, "")] as [string, string]))], working: ["Factors to metres: international foot 0.3048; US survey foot 1200/3937; chain 66 ft; link 0.66 ft; yard 0.9144; mile 1609.344"] };
  },
};

export const mapScale: Calculator = {
  id: "map-scale",
  group: "Basics & units",
  title: "Map scale & precision ratio",
  hint: "Ground and map distances and areas from a scale 1 : n, and the accuracy ratio of a measurement.",
  keywords: "map scale representative fraction area precision ratio accuracy",
  fields: [
    { key: "n", label: "Scale denominator n (1 : n)", type: "text", half: true },
    { key: "mapMm", label: "Distance measured on the map (mm)", type: "text", half: true },
    { key: "mapCm2", label: "Area measured on the map (cm²)", type: "text", half: true },
    { key: "err", label: "Error in a measurement (m)", type: "text", half: true },
    { key: "len", label: "Length of that measurement (m)", type: "text", half: true },
  ],
  example: { n: "2500", mapMm: "84.6", mapCm2: "12.4", err: "0.025", len: "480" },
  compute(v, ctx) {
    const n = reqNum(v, "n", "Scale denominator");
    if (!(n > 0)) throw new UserError("the scale denominator must be greater than zero");
    const mm = reqNum(v, "mapMm", "Map distance"), cm2 = reqNum(v, "mapCm2", "Map area");
    const err = reqNum(v, "err", "Error"), len = reqNum(v, "len", "Length");
    if (!(err > 0) || !(len > 0)) throw new UserError("the error and the length must both be greater than zero");
    return {
      blocks: [kv([
        ["Representative fraction", `1 / ${n}`], ["Ground distance (m)", ctx.f((mm / 1000) * n, 3)], ["Ground area (m²)", ctx.f((cm2 / 10000) * n * n, 2)], ["Ground area (hectares)", ctx.f(((cm2 / 10000) * n * n) / 10000, 4)],
        ["Precision ratio of the measurement", ratio(len / err)],
        ["Smallest plottable ground distance at 0.25 mm", `${ctx.f(0.00025 * n, 3)} m`],
      ])],
      working: ["ground = map × n;  ground area = map area × n²", "precision = length / error, written 1 : n"],
    };
  },
};
