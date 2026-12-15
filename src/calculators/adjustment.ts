import { UserError, parseAngle } from "../lib/angles";
import { adjustLevelNetwork, adjustNetwork2D, type Obs2D } from "../lib/network";
import { fitTransform, type Common } from "../lib/transform2d";
import { num, splitRows } from "../lib/parse";
import { kv, note, parsePoints, str } from "./helpers";
import type { Block, Calculator, Ctx } from "./types";

function testBlock(test: { applicable: boolean; pass: boolean; lo: number; hi: number; statistic: number }, dof: number, ctx: Ctx): Block {
  if (!test.applicable) return note("There is no redundancy (0 degrees of freedom), so the adjustment cannot be tested: add observations.", "warn");
  return {
    kind: "checks",
    items: [{ label: "Global chi-square test of the variance factor (95 %, two-sided)", pass: test.pass, detail: `vᵀPv = ${ctx.f(test.statistic, 3)} against ${ctx.f(test.lo, 3)} to ${ctx.f(test.hi, 3)} for ${dof} degrees of freedom` }],
  };
}

export const levelNetwork: Calculator = {
  id: "lsq-levelling",
  group: "Adjustment & transformation",
  title: "Least squares: levelling network",
  hint: "Weighted adjustment of height differences with residuals, standard deviations and chi-square test.",
  keywords: "least squares levelling network adjustment weights residuals chi square baarda",
  fields: [
    { key: "fixed", label: "Fixed benchmarks: name, height", importColumns: ["Point", "Height"], type: "textarea", rows: 3 },
    { key: "sig", label: "A-priori σ of a 1 km line (mm per √km)", type: "text", half: true },
    { key: "obs", label: "Height differences: from, to, Δh, distance (m). Weight = 1 / (σ² × distance in km)", type: "textarea", rows: 8, importColumns: ["From", "To", "Δh", "Distance"] },
  ],
  example: { fixed: "BM1, 100.000", sig: "10", obs: "BM1, A, 1.254, 800\nA, B, -0.482, 650\nB, C, 2.103, 900\nC, BM1, -2.862, 1100\nA, C, 1.628, 1200" },
  compute(v, ctx) {
    const f = ctx.f;
    const fixed: Record<string, number> = {};
    splitRows(str(v, "fixed")).forEach((r) => {
      if (r.cells.length < 2) throw new UserError(`Fixed line ${r.line}: give name and height`);
      fixed[r.cells[0]] = num(r.cells[1], "height", `Fixed line ${r.line}`);
    });
    const obs = splitRows(str(v, "obs")).map((r) => {
      if (r.cells.length < 4) throw new UserError(`Line ${r.line}: give from, to, Δh and distance separated by commas`);
      return { from: r.cells[0], to: r.cells[1], dh: num(r.cells[2], "Δh", `Line ${r.line}`), dist: num(r.cells[3], "distance", `Line ${r.line}`) };
    });
    const r = adjustLevelNetwork(obs, fixed, num(str(v, "sig"), "a-priori σ per √km") / 1000);
    return {
      blocks: [
        kv([["Observations / unknowns", `${obs.length} / ${r.names.length}`], ["Degrees of freedom", String(r.dof)], ["A-posteriori variance factor s₀² (expect about 1)", Number.isFinite(r.s0) ? f(r.s0 ** 2, 3) : "–"], ["Implied σ per √km (mm)", Number.isFinite(r.s0) ? f(r.s0 * num(str(v, "sig"), "σ"), 2) : "–"]]),
        testBlock(r.test, r.dof, ctx),
        { kind: "table", title: "Adjusted heights", columns: ["Point", "Height", "Std dev (mm)"], rows: r.names.map((n, i) => [n, f(r.heights[i], 4), f(r.sigma[i] * 1000, 2)]), csvName: "adjusted-heights" },
        { kind: "table", title: "Residuals", columns: ["From", "To", "Observed Δh", "Residual (mm)", "Adjusted Δh", "Redundancy r", "Standardised |w|"], rows: obs.map((o, i) => [o.from, o.to, f(o.dh, 4), f(r.residuals[i] * 1000, 2), f(o.dh + r.residuals[i], 4), f(r.redundancy[i], 3), Number.isFinite(r.stdRes[i]) ? f(r.stdRes[i], 2) : "–"]), csvName: "level-residuals" },
        note("Standardised residuals above about 3.29 (99.9 %) point to a possible blunder (Baarda data snooping); look at the largest first and remove one observation at a time.", "info"),
      ],
      working: ["Observation equation: h_to − h_from = Δh + v;  weight p = 1/σ² with σ² = σ₀² × distance (km)", "x̂ = (AᵀPA)⁻¹ AᵀP l,  v = A x̂ − l,  s₀² = vᵀPv / (m − n)", "σ_x = s₀ √(Qₓₓ),  redundancy rᵢ = 1 − pᵢ aᵢ Qₓₓ aᵢᵀ,  wᵢ = |vᵢ| / (σᵢ √rᵢ)"],
    };
  },
};

export const network2D: Calculator = {
  id: "lsq-network2d",
  group: "Adjustment & transformation",
  title: "Least squares: 2D network (distances & bearings)",
  hint: "Adjust unknown points from weighted distances and azimuths, with 95 % error ellipses.",
  keywords: "least squares network trilateration adjustment error ellipse coordinates distances bearings azimuth",
  fields: [
    { key: "fixed", label: "Fixed points: name, Easting, Northing", importColumns: ["Point", "Easting", "Northing"], type: "textarea", rows: 3 },
    { key: "approx", label: "Unknown points, approximate: name, Easting, Northing", importColumns: ["Point", "Easting", "Northing"], type: "textarea", rows: 3 },
    { key: "obs", label: "Observations: from, to, type (D = distance in m, B = azimuth), value, σ (m for D, arc-seconds for B)", type: "textarea", rows: 8, importColumns: ["From", "To", "Type", "Value", "Sigma"] },
  ],
  example: {
    fixed: "A, 1000.000, 1000.000\nB, 1200.000, 1000.000",
    approx: "P, 1105.0, 1145.0\nQ, 1285.0, 1155.0",
    obs: "A, P, D, 180.281, 0.005\nB, P, D, 180.274, 0.005\nB, Q, D, 178.889, 0.005\nP, Q, D, 180.275, 0.005\nA, P, B, 33 41 27, 5\nP, Q, B, 86 49 10, 5",
  },
  compute(v, ctx) {
    const f = ctx.f;
    const fixed: Record<string, { e: number; n: number }> = {};
    parsePoints(str(v, "fixed")).forEach((p) => (fixed[p.name] = { e: p.e, n: p.n }));
    const approx: Record<string, { e: number; n: number }> = {};
    parsePoints(str(v, "approx")).forEach((p) => (approx[p.name] = { e: p.e, n: p.n }));
    const obs: Obs2D[] = splitRows(str(v, "obs")).map((r) => {
      const lbl = `Line ${r.line}`;
      if (r.cells.length < 5) throw new UserError(`${lbl}: give from, to, type, value and σ separated by commas`);
      const type = r.cells[2].toUpperCase();
      if (type !== "D" && type !== "B") throw new UserError(`${lbl}: the type must be D (distance) or B (azimuth)`);
      let value: number;
      if (type === "B") {
        value = parseAngleSafe(r.cells[3], lbl);
      } else value = num(r.cells[3], "value", lbl);
      return { from: r.cells[0], to: r.cells[1], type, value, sigma: num(r.cells[4], "σ", lbl) } as Obs2D;
    });
    const r = adjustNetwork2D(fixed, approx, obs);
    const sc = Number.isFinite(r.s0) ? f(r.s0, 3) : "–";
    const plotPts = [...Object.entries(fixed).map(([k, p]) => ({ ...p, label: k, fixed: true })), ...r.points.map((p) => ({ e: p.e, n: p.n, label: p.name }))];
    return {
      blocks: [
        kv([["Observations / unknowns", `${obs.length} / ${r.points.length * 2}`], ["Degrees of freedom", String(r.dof)], ["Iterations", String(r.iterations)], ["A-posteriori s₀ (a-priori = 1)", sc]]),
        testBlock(r.test, r.dof, ctx),
        { kind: "table", title: "Adjusted coordinates", columns: ["Point", "Easting", "Northing", "σE", "σN", "Ellipse a (95 %)", "Ellipse b (95 %)", "Azimuth of a"], rows: r.points.map((p) => [p.name, f(p.e), f(p.n), f(p.sE, 4), f(p.sN, 4), f(p.ellipse.a, 4), f(p.ellipse.b, 4), ctx.ang(p.ellipse.azimuth)]), csvName: "adjusted-coordinates" },
        { kind: "table", title: "Residuals", columns: ["From", "To", "Type", "Observed", "Residual", "Redundancy r", "Standardised |w|"], rows: r.residuals.map((o) => [o.from, o.to, o.type, o.type === "D" ? f(o.value, 4) : ctx.ang(o.value), o.type === "D" ? `${f(o.residual * 1000, 2)} mm` : `${f(o.residual, 2)}″`, f(o.redundancy, 3), Number.isFinite(o.stdRes) ? f(o.stdRes, 2) : "–"]), csvName: "network-residuals" },
        { kind: "plot", title: "Network and 95 % error ellipses (ellipses are magnified so they can be seen)", data: { points: plotPts, polys: obs.map((o) => ({ pts: [[r.positions[o.from].e, r.positions[o.from].n], [r.positions[o.to].e, r.positions[o.to].n]] as [number, number][], dashed: o.type === "B" })), ellipses: r.points.map((p) => ({ e: p.e, n: p.n, a: p.ellipse.a, b: p.ellipse.b, az: p.ellipse.azimuth })) } },
      ],
      working: ["Distance: ∂d/∂E_to = ΔE/d, ∂d/∂N_to = ΔN/d (negated for the from point)", "Azimuth: ∂α/∂E_to = ΔN/d², ∂α/∂N_to = −ΔE/d²", "Iterated until the largest coordinate correction is below 1 nm. Weights = 1/σ². Covariance = s₀² Qₓₓ (or Qₓₓ when there is no redundancy).", "Error ellipse semi-axes = 2.4477 × √eigenvalues of the 2×2 covariance (95 % for 2 degrees of freedom with σ₀ known)."],
    };
  },
};

function parseAngleSafe(s: string, lbl: string): number {
  try {
    return parseAngle(s);
  } catch (e) {
    throw new UserError(`${lbl}: ${(e as Error).message}`);
  }
}

export const transform2D: Calculator = {
  id: "transform-2d",
  group: "Adjustment & transformation",
  title: "2D conformal & affine transformation from common points",
  hint: "Estimate a 4-parameter (conformal) or 6-parameter (affine) fit and transform other points with residuals.",
  keywords: "transformation conformal affine helmert 2d common points localisation calibration rotation scale translation residuals",
  fields: [
    { key: "kind", label: "Model", type: "select", group: "Model", options: [{ value: "conformal", label: "Conformal (translation, rotation, one scale): 4 parameters" }, { value: "affine", label: "Affine (two scales, rotation, skew): 6 parameters" }] },
    {
      key: "common",
      group: "Common points",
      label: "Common points, from system then to system",
      type: "textarea",
      rows: 6,
      importColumns: ["Name", "E from", "N from", "E to", "N to"],
      columns: [
        { name: "Point", kind: "text" },
        { name: "E from", unit: "m", kind: "number" },
        { name: "N from", unit: "m", kind: "number" },
        { name: "E to", unit: "m", kind: "number" },
        { name: "N to", unit: "m", kind: "number" },
      ],
    },
    {
      key: "pts",
      group: "Points to transform",
      label: "Points to transform (optional)",
      type: "textarea",
      rows: 3,
      columns: [
        { name: "Point", kind: "text" },
        { name: "E from", unit: "m", kind: "number" },
        { name: "N from", unit: "m", kind: "number" },
      ],
    },
  ],
  example: {
    kind: "conformal",
    common: "C1, 0.000, 0.000, 1000.002, 2000.001\nC2, 100.000, 0.000, 1129.907, 2075.004\nC3, 100.000, 100.000, 1054.898, 2204.909\nC4, 0.000, 100.000, 924.998, 2129.901",
    pts: "X1, 50.000, 50.000\nX2, 20.000, 80.000",
  },
  compute(v, ctx) {
    const f = ctx.f;
    const common: Common[] = splitRows(str(v, "common")).map((r) => {
      const lbl = `Line ${r.line}`;
      if (r.cells.length < 5) throw new UserError(`${lbl}: give name, E₁, N₁, E₂, N₂ separated by commas`);
      return { name: r.cells[0], from: { e: num(r.cells[1], "E₁", lbl), n: num(r.cells[2], "N₁", lbl) }, to: { e: num(r.cells[3], "E₂", lbl), n: num(r.cells[4], "N₂", lbl) } };
    });
    const kind = v.kind === "affine" ? "affine" : "conformal";
    const t = fitTransform(kind, common);
    const m = t.m;
    const blocks: Block[] = [];
    const rows: [string, string][] = [["Equations", "E′ = a·E + b·N + c;  N′ = d·E + e·N + f"], ["a, b, c", `${f(m[0], 9)}, ${f(m[1], 9)}, ${f(m[2], 4)}`], ["d, e, f", `${f(m[3], 9)}, ${f(m[4], 9)}, ${f(m[5], 4)}`]];
    if (t.scale !== undefined) rows.push(["Scale", f(t.scale, 9)], ["Rotation", ctx.ang(t.rotationDeg!)]);
    else {
      const sx = Math.hypot(m[0], m[3]), sy = Math.hypot(m[1], m[4]);
      rows.push(["Scale along E / N axes", `${f(sx, 9)} / ${f(sy, 9)}`]);
    }
    rows.push(["Degrees of freedom", String(t.dof)], ["RMSE of fit (per coordinate)", Number.isFinite(t.rmse) ? f(t.rmse, 4) : "– (no redundancy)"]);
    blocks.push(kv(rows, "Parameters"));
    blocks.push({ kind: "table", title: "Residuals at common points", columns: ["Point", "vE", "vN", "Radial"], rows: t.residuals.map((r) => [r.name, f(r.vE, 4), f(r.vN, 4), f(Math.hypot(r.vE, r.vN), 4)]), csvName: "transform-residuals" });
    const pts = splitRows(str(v, "pts"));
    if (pts.length) {
      blocks.push({ kind: "table", title: "Transformed points", columns: ["Point", "E₁", "N₁", "E₂", "N₂"], rows: pts.map((r) => {
        if (r.cells.length < 3) throw new UserError(`Line ${r.line}: give name, E, N`);
        const p = { e: num(r.cells[1], "E", `Line ${r.line}`), n: num(r.cells[2], "N", `Line ${r.line}`) };
        const q = t.apply(p);
        return [r.cells[0], f(p.e), f(p.n), f(q.e), f(q.n)];
      }), csvName: "transformed" });
    }
    if (t.dof === 0) blocks.push(note("The fit has no redundancy, so residuals are zero and nothing checks the common points. Use more common points.", "warn"));
    return { blocks, working: ["Coordinates are centred on the centroids before solving (better numerical conditioning).", "Conformal: E′ = aE − bN + c, N′ = bE + aN + f, scale = √(a² + b²), rotation = atan2(b, a)", "Solved by least squares (AᵀA)x = Aᵀl; translation recovered from the centroids."] };
  },
};
