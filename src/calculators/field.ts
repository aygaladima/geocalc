import { UserError } from "../lib/angles";
import { solveTriangle, sphericalExcess, type TriKnown } from "../lib/triangle";
import { stadia, tapeCorrections, volumesFromSections, weightedMean } from "../lib/misc";
import { num, numOpt, splitRows } from "../lib/parse";
import { kv, note, parseAng, reqNum, str } from "./helpers";
import type { Block, Calculator } from "./types";

export const triangle: Calculator = {
  id: "triangle-solver",
  group: "Triangles & field",
  title: "Triangle solver (SSS, SAS, ASA, AAS, SSA)",
  hint: "Enter any three of a, b, c, A, B, C. The ambiguous SSA case is flagged.",
  keywords: "triangle sine rule cosine rule SSS SAS ASA SSA ambiguous area spherical excess",
  fields: [
    { key: "a", label: "Side a", type: "text", half: true }, { key: "A", label: "Angle A (opposite a)", type: "text", half: true },
    { key: "b", label: "Side b", type: "text", half: true }, { key: "B", label: "Angle B (opposite b)", type: "text", half: true },
    { key: "c", label: "Side c", type: "text", half: true }, { key: "C", label: "Angle C (opposite c)", type: "text", half: true },
  ],
  example: { a: "5", A: "30", b: "8", B: "", c: "", C: "" },
  compute(v, ctx) {
    const f = ctx.f;
    const k: TriKnown = {};
    for (const s of ["a", "b", "c"] as const) { const x = numOpt(str(v, s)); if (str(v, s) && x === undefined) throw new UserError(`side ${s} is not a number`); if (x !== undefined) k[s] = x; }
    for (const s of ["A", "B", "C"] as const) if (str(v, s)) k[s] = parseAng(str(v, s), `Angle ${s}`);
    const r = solveTriangle(k);
    const blocks: Block[] = [];
    if (r.ambiguous) blocks.push(note("Ambiguous case (SSA): two different triangles fit these values. Both are shown.", "warn"));
    r.solutions.forEach((s, i) => {
      const t = s.tri;
      blocks.push(kv([
        ["Method", s.method], ["a / b / c", `${f(t.a, 4)} / ${f(t.b, 4)} / ${f(t.c, 4)}`],
        ["A / B / C", `${ctx.ang(t.A)} / ${ctx.ang(t.B)} / ${ctx.ang(t.C)}`], ["Area (m²)", f(s.area, 4)],
        ["Perimeter", f(t.a + t.b + t.c, 4)], ["Spherical excess if on the Earth (″)", f(sphericalExcess(s.area), 4)],
      ], r.solutions.length > 1 ? `Solution ${i + 1}` : "Solution"));
    });
    blocks.push({ kind: "checks", items: r.solutions.map((s, i) => ({ label: `Angles sum to 180°${r.solutions.length > 1 ? ` (solution ${i + 1})` : ""}`, pass: Math.abs(s.tri.A + s.tri.B + s.tri.C - 180) < 1e-9 })) });
    return { blocks, working: ["Sine rule: a / sin A = b / sin B = c / sin C", "Cosine rule: a² = b² + c² − 2bc cos A", "Area = ½ a b sin C"] };
  },
};

export const tape: Calculator = {
  id: "tape-corrections",
  group: "Triangles & field",
  title: "Tape corrections",
  hint: "Temperature, tension, sag, slope and sea-level corrections to a taped distance.",
  keywords: "tape baseline temperature tension sag slope sea level correction",
  fields: [
    { key: "L", label: "Measured length (m)", type: "text", half: true }, { key: "T", label: "Field temperature (°C)", type: "text", half: true },
    { key: "T0", label: "Standard temperature (°C)", type: "text", half: true }, { key: "alpha", label: "Expansion coefficient α (per °C)", type: "text", half: true },
    { key: "P", label: "Applied tension (N)", type: "text", half: true }, { key: "P0", label: "Standard tension (N)", type: "text", half: true },
    { key: "A", label: "Tape cross-section (mm²)", type: "text", half: true }, { key: "E", label: "Young's modulus E (N/mm²)", type: "text", half: true },
    { key: "w", label: "Tape weight (N per m)", type: "text", half: true }, { key: "spans", label: "Number of unsupported spans", type: "text", half: true },
    { key: "h", label: "Height difference between ends (m)", type: "text", half: true }, { key: "H", label: "Mean height above sea level (m)", type: "text", half: true },
  ],
  example: { L: "150.000", T: "28", T0: "20", alpha: "0.0000115", P: "100", P0: "50", A: "3.0", E: "200000", w: "0.15", spans: "3", h: "1.250", H: "450" },
  compute(v, ctx) {
    const f = ctx.f;
    const r = tapeCorrections({
      measured: reqNum(v, "L", "Measured length"), tempC: reqNum(v, "T", "Temperature"), stdTempC: reqNum(v, "T0", "Standard temperature"), alpha: reqNum(v, "alpha", "α"),
      tension: reqNum(v, "P", "Tension"), stdTension: reqNum(v, "P0", "Standard tension"), area: reqNum(v, "A", "Cross-section"), youngs: reqNum(v, "E", "E"),
      weightPerM: reqNum(v, "w", "Tape weight"), spans: reqNum(v, "spans", "Spans"), heightDiff: reqNum(v, "h", "Height difference"), heightMSL: reqNum(v, "H", "Height above sea level"),
    });
    const L = reqNum(v, "L", "L");
    return {
      blocks: [kv([
        ["Temperature Cₜ = α(T − T₀)L", f(r.temperature, 4)], ["Tension Cₚ = (P − P₀)L / AE", f(r.tension, 4)], ["Sag C_s = −n w² l³ / 24P² (per span l)", f(r.sag, 4)],
        ["Slope C_h = −(L − √(L² − h²))", f(r.slope, 4)], ["Sea level C = −L H / (R + H)", f(r.sea, 4)], ["Corrected length", f(r.corrected, 4)], ["Total correction", f(r.corrected - L, 4)],
      ])],
      working: ["Corrections are added algebraically to the measured length; sag and slope are always negative.", "Sea-level correction uses R = 6 378 000 m and the length after the other corrections."],
    };
  },
};

export const tacheometry: Calculator = {
  id: "tacheometry",
  group: "Triangles & field",
  title: "Stadia tacheometry",
  hint: "Horizontal distance, vertical component and reduced level from stadia readings.",
  keywords: "tacheometry stadia tacheometer horizontal distance vertical angle staff intercept",
  fields: [
    { key: "K", label: "Multiplying constant K", type: "text", half: true }, { key: "C", label: "Additive constant C (m)", type: "text", half: true },
    { key: "hi", label: "Height of instrument (m)", type: "text", half: true }, { key: "rl", label: "Reduced level of station (m)", type: "text", half: true },
    { key: "rows", label: "Observations: point, top hair, middle hair, bottom hair, vertical angle (elevation +)", importColumns: ["Point", "Top hair", "Middle hair", "Bottom hair", "Vertical angle"], type: "textarea", rows: 5 },
  ],
  example: { K: "100", C: "0", hi: "1.450", rl: "100.000", rows: "P1, 2.350, 1.800, 1.250, 3 20 00\nP2, 1.920, 1.450, 0.980, -2 10 30\nP3, 2.100, 1.600, 1.100, 0 00 00" },
  compute(v, ctx) {
    const f = ctx.f;
    const K = reqNum(v, "K", "K"), C = reqNum(v, "C", "C"), hi = reqNum(v, "hi", "Instrument height"), rl = reqNum(v, "rl", "Station level");
    const rows = splitRows(str(v, "rows"));
    if (!rows.length) throw new UserError("enter at least one observation");
    const out = rows.map((r) => {
      if (r.cells.length < 5) throw new UserError(`Line ${r.line}: give point, top, middle, bottom and vertical angle`);
      const lbl = `Line ${r.line}`;
      const top = num(r.cells[1], "top hair", lbl), mid = num(r.cells[2], "middle hair", lbl), bot = num(r.cells[3], "bottom hair", lbl);
      if (!(top > bot)) throw new UserError(`${lbl}: the top hair reading must be greater than the bottom hair reading`);
      if (Math.abs((top + bot) / 2 - mid) > 0.01) throw new UserError(`${lbl}: the middle hair is not midway between top and bottom (check the readings)`);
      const th = parseAng(r.cells[4], `${lbl} vertical angle`);
      const s = top - bot;
      const x = stadia(K, C, s, th, hi, mid, rl);
      return [r.cells[0], f(s, 3), ctx.ang(th), f(x.H, 3), f(x.V, 3), f(x.rl, 3)];
    });
    return {
      blocks: [{ kind: "table", columns: ["Point", "Intercept s", "Vertical angle θ", "Horizontal D", "Vertical V", "Reduced level"], rows: out, csvName: "tacheometry" }],
      working: ["s = top − bottom;  D = K s cos²θ + C cosθ;  V = ½ K s sin 2θ + C sinθ", "RL = station RL + HI + V − middle hair"],
    };
  },
};

export const volumes: Calculator = {
  id: "volumes-sections",
  group: "Areas & volumes",
  title: "Volumes from cross-sections",
  hint: "Average end area and prismoidal (Simpson) volumes between sections.",
  keywords: "earthworks volume cross section end area prismoidal cut fill",
  fields: [{ key: "rows", label: "Sections: chainage, area (m²)", type: "textarea", rows: 7, importColumns: ["Chainage", "Area"] }],
  example: { rows: "0, 0\n20, 12.5\n40, 30.2\n60, 28.4\n80, 9.6" },
  compute(v, ctx) {
    const rows = splitRows(str(v, "rows"));
    const ch: number[] = [], ar: number[] = [];
    rows.forEach((r) => {
      if (r.cells.length < 2) throw new UserError(`Line ${r.line}: give chainage and area separated by a comma`);
      ch.push(num(r.cells[0], "chainage", `Line ${r.line}`));
      const a = num(r.cells[1], "area", `Line ${r.line}`);
      if (a < 0) throw new UserError(`Line ${r.line}: the area cannot be negative`);
      ar.push(a);
    });
    const r = volumesFromSections(ch, ar);
    let cum = 0;
    const blocks: Block[] = [
      { kind: "table", title: "Average end area", columns: ["From", "To", "Volume", "Cumulative"], rows: r.parts.map((p) => { cum += p.vol; return [ctx.f(p.from, 2), ctx.f(p.to, 2), ctx.f(p.vol, 2), ctx.f(cum, 2)]; }), totals: ["Σ", "", ctx.f(r.endArea, 2), ""], csvName: "volumes" },
      kv([["Volume, average end area (m³)", ctx.f(r.endArea, 2)], ...(r.prismoidal !== undefined ? [["Volume, prismoidal / Simpson (m³)", ctx.f(r.prismoidal, 2)] as [string, string], ["Prismoidal correction (m³)", ctx.f(r.prismoidal - r.endArea, 2)] as [string, string]] : [])]),
    ];
    if (r.prismoidal === undefined) blocks.push(note("The prismoidal rule needs an odd number of equally spaced sections, so it is not shown.", "info"));
    return { blocks, working: ["Average end area: V = Σ (A₁ + A₂)/2 × d", "Prismoidal (Simpson): V = (d/3)[A₀ + Aₙ + 4ΣA_odd + 2ΣA_even]"] };
  },
};

export const wmean: Calculator = {
  id: "weighted-mean",
  group: "Adjustment & transformation",
  title: "Weighted mean & standard error",
  hint: "Mean of repeated observations with standard deviations as weights.",
  keywords: "weighted mean standard deviation standard error observations residual",
  fields: [{ key: "rows", label: "Observations: value, standard deviation (σ)", importColumns: ["Value", "Standard deviation"], type: "textarea", rows: 6 }],
  example: { rows: "152.347, 0.004\n152.351, 0.003\n152.344, 0.005\n152.349, 0.004" },
  compute(v, ctx) {
    const rows = splitRows(str(v, "rows"));
    const vals: number[] = [], sig: number[] = [];
    rows.forEach((r) => {
      vals.push(num(r.cells[0], "value", `Line ${r.line}`));
      const s = num(r.cells[1], "standard deviation", `Line ${r.line}`);
      if (!(s > 0)) throw new UserError(`Line ${r.line}: the standard deviation must be greater than zero`);
      sig.push(s);
    });
    const r = weightedMean(vals, sig);
    return {
      blocks: [
        kv([["Weighted mean", ctx.f(r.mean, 5)], ["Standard error of the mean (a priori)", ctx.f(r.sigma, 5)], ...(Number.isFinite(r.s0) ? [["Unit-weight s₀ (should be near 1)", ctx.f(r.s0, 3)] as [string, string], ["Standard error (a posteriori)", ctx.f(r.sigmaPosterior, 5)] as [string, string]] : [])]),
        { kind: "table", columns: ["#", "Value", "σ", "Weight 1/σ²", "Residual"], rows: vals.map((x, i) => [String(i + 1), ctx.f(x, 4), ctx.f(sig[i], 4), ctx.f(1 / sig[i] ** 2, 1), ctx.f(r.residuals[i], 5)]) },
      ],
      working: ["w = 1/σ²;  mean = Σ(w·x) / Σw;  σ_mean = 1/√Σw"],
    };
  },
};
