import { UserError, formatDMS } from "../lib/angles";
import { deflectionTable, simpleCurve, verticalCurve } from "../lib/curves";
import { kv, reqNum } from "./helpers";
import type { Calculator } from "./types";

export const circularCurve: Calculator = {
  id: "curve-simple",
  group: "Curves & alignment",
  title: "Simple circular curve",
  hint: "Tangent length, curve length, chainages and a deflection-angle setting-out table.",
  keywords: "curve circular tangent radius deflection setting out PC PT PI long chord",
  fields: [
    { key: "R", label: "Radius R (m)", type: "text", half: true },
    { key: "delta", label: "Deflection angle Δ (decimal degrees)", type: "text", half: true },
    { key: "pi", label: "Chainage of the intersection point PI (m)", type: "text", half: true },
    { key: "interval", label: "Peg interval (m)", type: "text", half: true },
  ],
  example: { R: "300", delta: "40", pi: "1000", interval: "20" },
  compute(v, ctx) {
    const f = ctx.f;
    const c = simpleCurve(reqNum(v, "R", "Radius"), reqNum(v, "delta", "Deflection angle"), reqNum(v, "pi", "PI chainage"));
    const rows = deflectionTable(c, reqNum(v, "interval", "Peg interval"));
    return {
      blocks: [
        kv([
          ["Tangent length T = R tan(Δ/2)", f(c.T)], ["Curve length L = RΔ", f(c.L)], ["Long chord 2R sin(Δ/2)", f(c.LC)],
          ["External distance E = R(sec(Δ/2) − 1)", f(c.E)], ["Mid-ordinate M = R(1 − cos(Δ/2))", f(c.M)],
          ["Chainage of PC", f(c.pc)], ["Chainage of PI", f(c.pi)], ["Chainage of PT", f(c.pt)],
          ["Degree of curve (30 m arc)", formatDMS(c.degreeOfCurve, 1)],
        ]),
        {
          kind: "table", title: "Setting out by deflection angles from the PC",
          columns: ["Chainage", "Arc from PC", "Deflection angle", "Chord from PC", "Chord from previous"],
          rows: rows.map((r) => [f(r.chainage, 3), f(r.arc, 3), formatDMS(r.deflection, 0), f(r.chordFromPC, 3), f(r.subChord, 3)]),
          csvName: "curve-setting-out",
        },
        { kind: "checks", items: [{ label: "Last deflection angle equals Δ/2", pass: Math.abs(rows[rows.length - 1].deflection - c.delta / 2) < 1e-9 }, { label: "Last chord from PC equals the long chord", pass: Math.abs(rows[rows.length - 1].chordFromPC - c.LC) < 1e-6 }] },
      ],
      working: [
        `T = R tan(Δ/2) = ${v.R} × tan(${c.delta / 2}°) = ${f(c.T, 4)}`,
        `L = R × Δ(rad) = ${f(c.L, 4)}`,
        `PC = PI − T = ${f(c.pi, 3)} − ${f(c.T, 3)} = ${f(c.pc, 3)};  PT = PC + L = ${f(c.pt, 3)}`,
        "Deflection angle δ = l / 2R (radians) for arc length l from the PC; chord = 2R sin δ",
      ],
    };
  },
};

export const vertCurve: Calculator = {
  id: "curve-vertical",
  group: "Curves & alignment",
  title: "Vertical parabolic curve",
  hint: "PVC, PVT, levels at stations, high or low point and K-value.",
  keywords: "vertical curve parabola grade PVC PVI PVT crest sag K value high point",
  fields: [
    { key: "pi", label: "Chainage of PVI (m)", type: "text", half: true },
    { key: "rl", label: "Level at PVI (m)", type: "text", half: true },
    { key: "g1", label: "Entry grade g₁ (%)", type: "text", half: true },
    { key: "g2", label: "Exit grade g₂ (%)", type: "text", half: true },
    { key: "L", label: "Curve length L (m)", type: "text", half: true },
    { key: "interval", label: "Station interval (m)", type: "text", half: true },
  ],
  example: { pi: "500", rl: "100", g1: "2", g2: "-3", L: "100", interval: "10" },
  compute(v, ctx) {
    const f = ctx.f;
    const L = reqNum(v, "L", "Curve length");
    const interval = reqNum(v, "interval", "Station interval");
    if (!(interval > 0)) throw new UserError("the station interval must be greater than zero");
    const g1 = reqNum(v, "g1", "g₁"), g2 = reqNum(v, "g2", "g₂");
    const c = verticalCurve(reqNum(v, "pi", "PVI chainage"), reqNum(v, "rl", "PVI level"), g1, g2, L);
    const chains = [c.pvc];
    for (let ch = Math.ceil(c.pvc / interval) * interval; ch < c.pvt - 1e-9; ch += interval) if (ch > c.pvc + 1e-9) chains.push(ch);
    chains.push(c.pvt);
    return {
      blocks: [
        kv([
          ["PVC chainage / level", `${f(c.pvc, 3)} / ${f(c.pvcRL, 3)}`], ["PVT chainage / level", `${f(c.pvt, 3)} / ${f(c.pvtRL, 3)}`],
          ["Algebraic grade difference A (%)", f(c.A, 3)], ["K = L / |A|", f(c.K, 2)], ["Middle ordinate e = |A|L / 800", f(c.e, 4)],
          ["Type", g2 < g1 ? "crest" : "sag"],
          ...(c.turning ? [["High/low point chainage / level", `${f(c.turning.chainage, 3)} / ${f(c.turning.rl, 3)}`] as [string, string]] : []),
        ]),
        { kind: "table", title: "Levels at stations", columns: ["Chainage", "x from PVC", "Tangent level", "Offset", "Curve level"], rows: chains.map((ch) => { const x = ch - c.pvc; const tan = c.pvcRL + (g1 / 100) * x; return [f(ch, 3), f(x, 3), f(tan, 3), f(c.levelAt(ch) - tan, 4), f(c.levelAt(ch), 3)]; }), csvName: "vertical-curve" },
      ],
      working: ["Level at x from the PVC: y = RL_PVC + (g₁/100)·x + ((g₂ − g₁)/(200·L))·x²", `RL_PVC = RL_PVI − (g₁/100)(L/2) = ${f(c.pvcRL, 4)}`, c.turning ? "Turning point at x = −g₁·L / (g₂ − g₁)" : "The grades have the same sign, so there is no turning point."],
    };
  },
};
