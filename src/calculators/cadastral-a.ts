// Stage N-a calculators: Cadastral, construction & mining.
// Calculators only parse inputs, call the pure functions in ../lib/cadastral-a, and format output.
import { UserError } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import {
  ACRE_M2,
  FT_TO_M,
  HECTARE_M2,
  angularLimit,
  deedTraverse,
  letterName,
  levellingLimit,
  subdivideQuad,
  type DeedCall,
} from "../lib/cadastral-a";
import { kv, note, parseAng, parsePoints, sgn, str } from "./helpers";
import type { Block, Calculator, Ctx, Values } from "./types";

const GROUP = "Cadastral, construction & mining";
const fmtRatio = (n: number) => `1 : ${Math.round(n).toLocaleString("en-GB")}`;

// ================================================================ 1. deed-closure

function parseStart(text: string) {
  const rows = splitRows(text);
  if (rows.length === 0) {
    throw new UserError("Start point: enter name, Easting, Northing separated by commas (for example: SC 1, 321450.000, 1003210.000).");
  }
  if (rows.length > 1) throw new UserError(`Line ${rows[1].line}: only one start point is allowed. Remove the extra line.`);
  return parsePoints(text, "start point")[0];
}

function parseCalls(text: string, factor: number) {
  const rows = splitRows(text);
  if (rows.length === 0) {
    throw new UserError("Deed calls: enter one call per line as bearing, distance (for example: N 45 30 E, 120.50).");
  }
  const calls: DeedCall[] = [];
  const typed: number[] = [];
  for (const r of rows) {
    const lbl = `Line ${r.line}`;
    if (r.cells.length !== 2) {
      throw new UserError(`${lbl}: a call needs exactly a bearing and a distance with a comma between them (for example: N 45 30 E, 120.50). Found ${r.cells.length} part(s).`);
    }
    const [b, d] = r.cells;
    if (b === "") throw new UserError(`${lbl}: this call has no bearing. Write it as bearing, distance (for example: N 45 30 E, 120.50).`);
    if (d === "") throw new UserError(`${lbl}: this call has no distance. Write it as bearing, distance (for example: N 45 30 E, 120.50).`);
    const az = parseAng(b, `${lbl} bearing`);
    if (az < -360 || az > 360) throw new UserError(`${lbl}: the bearing "${b}" must be between 0° and 360°.`);
    const dist = num(d, "Distance", lbl);
    if (!(dist > 0)) throw new UserError(`${lbl}: the distance must be more than zero.`);
    calls.push({ az: ((az % 360) + 360) % 360, dist: dist * factor });
    typed.push(dist);
  }
  return { calls, typed };
}

const deedClosure: Calculator = {
  id: "deed-closure",
  group: GROUP,
  title: "Deed closure from bearings and distances",
  hint: "Turn deed calls (bearing and distance) into beacon coordinates, closing error, precision, area and a Bowditch adjustment.",
  keywords: "deed bearing distance closure misclosure beacon parcel metes bounds bowditch compass rule area acre hectare cadastral title survey plan",
  fields: [
    { key: "start", label: "Start point: name, E, N", type: "text", placeholder: "SC 1, 321450.000, 1003210.000", half: true },
    {
      key: "unit",
      label: "Distance unit in the deed",
      type: "select",
      options: [
        { value: "m", label: "Metres" },
        { value: "ft", label: "International feet (1 ft = 0.3048 m exactly)" },
      ],
      half: true,
    },
    {
      key: "calls",
      label: "Deed calls: bearing, distance (one per line; bearing like N 45 30 E, 135 20 10 or 135.336)",
      type: "textarea",
      rows: 8,
      importColumns: ["bearing", "distance"],
      placeholder: "N 02 10 00 E, 50.12",
    },
    { key: "bowditch", label: "Also apply the Bowditch (compass rule) correction", type: "checkbox" },
  ],
  example: {
    start: "SC 1, 321450.000, 1003210.000",
    unit: "m",
    calls: "# Plot in Gwarinpa, Abuja (example data)\nN 02 10 00 E, 50.12\nS 87 40 30 E, 30.05\nS 01 50 00 W, 49.93\nN 88 05 30 W, 30.33",
    bowditch: true,
  },
  compute(v: Values, ctx: Ctx) {
    const unit = str(v, "unit") === "ft" ? "ft" : "m";
    const factor = unit === "ft" ? FT_TO_M : 1;
    const start = parseStart(str(v, "start"));
    const { calls, typed } = parseCalls(str(v, "calls"), factor);
    const r = deedTraverse(start, calls);
    const n = calls.length;
    const names = calls.map((_, i) => letterName(i));
    const endName = r.exact ? names[0] : `${names[0]}′`;
    const blocks: Block[] = [];

    if (!r.exact && r.precision < 1000) {
      blocks.push(note(`The precision is worse than 1 : 1,000. This is a rule of thumb for spotting typing errors, not a standard. Check the bearings and distances against the deed.`, "warn"));
    }
    if (!r.simple) {
      blocks.push(note("Two or more deed lines cross or touch each other, so the area by coordinates may not be the area you expect. Check the order and bearings of the calls.", "warn"));
    }
    if (r.exact) blocks.push(note("The deed closes exactly: the closing error is under 1 mm.", "info"));

    const errTxt = r.exact ? "exact closure (under 1 mm)" : `${ctx.f(r.closingError)} m`;
    blocks.push(
      kv(
        [
          ["Start point", `${start.name}: E ${ctx.f(start.e)}, N ${ctx.f(start.n)}`],
          ["Number of calls", String(n)],
          ["Misclosure in easting dE (computed end − start)", `${sgn(r.misE, ctx)} m`],
          ["Misclosure in northing dN (computed end − start)", `${sgn(r.misN, ctx)} m`],
          ["Closing error √(dE² + dN²)", errTxt],
          ["Bearing of closing line (computed end back to start)", r.closingAz === null ? "none (exact closure)" : ctx.ang(r.closingAz)],
          ["Perimeter (sum of the calls)", `${ctx.f(r.perimeter)} m`],
          ["Precision (perimeter / closing error)", r.exact ? "exact closure" : fmtRatio(r.precision)],
        ],
        "Closure"
      )
    );
    blocks.push(
      kv(
        [
          ["Area (m²)", ctx.f(r.area)],
          ["Area (hectares)", ctx.f(r.area / HECTARE_M2, 4)],
          ["Area (acres)", ctx.f(r.area / ACRE_M2, 4)],
        ],
        "Area by coordinates, closing line included"
      )
    );

    const rows: string[][] = names.map((nm, i) => [
      nm,
      ctx.ang(calls[i].az),
      ctx.f(calls[i].dist),
      sgn(r.dE[i], ctx),
      sgn(r.dN[i], ctx),
      ctx.f(r.pts[i].e),
      ctx.f(r.pts[i].n),
    ]);
    if (!r.exact) rows.push([endName, "–", "–", "–", "–", ctx.f(r.pts[n].e), ctx.f(r.pts[n].n)]);
    blocks.push({
      kind: "table",
      title: `Beacon coordinates (${endName} is where the last call ends${r.exact ? ", back at the start" : ", not at the start"})`,
      columns: ["Beacon", "Bearing to next", "Distance to next (m)", "ΔE (m)", "ΔN (m)", "E (m)", "N (m)"],
      rows,
      csvName: "deed-beacons",
    });

    const dec1 = ctx.dec + 1;
    if (v.bowditch === true) {
      const b = r.bowditch;
      blocks.push(
        kv(
          [
            ["Closure left after correction (dE, dN)", `${b.residualE.toExponential(2)} m, ${b.residualN.toExponential(2)} m`],
            ["Corrected area (m²)", ctx.f(b.area)],
            ["Corrected area (hectares)", ctx.f(b.area / HECTARE_M2, 4)],
            ["Corrected area (acres)", ctx.f(b.area / ACRE_M2, 4)],
            ["Area change from correction (m²)", sgn(b.area - r.area, ctx)],
          ],
          "Bowditch (compass rule) correction"
        )
      );
      blocks.push({
        kind: "table",
        title: "Bowditch corrections and corrected beacons",
        columns: ["Call (to beacon)", "Correction ΔE (m)", "Correction ΔN (m)", "Corrected bearing", "Corrected distance (m)", "E (m)", "N (m)"],
        rows: names.map((nm, i) => {
          const to = i < n - 1 ? names[i + 1] : names[0];
          return [`${nm} → ${to}`, sgn(b.corrE[i], ctx, dec1), sgn(b.corrN[i], ctx, dec1), ctx.ang(b.calls[i].az), ctx.f(b.calls[i].dist), ctx.f(b.pts[i + 1].e), ctx.f(b.pts[i + 1].n)];
        }),
        csvName: "deed-bowditch",
      });
    }

    const pl: [number, number][] = r.pts.map((p) => [p.e, p.n]);
    const polys = r.exact
      ? [{ pts: pl.slice(0, -1), closed: true }]
      : [{ pts: pl }, { pts: [pl[n], pl[0]] as [number, number][], dashed: true }];
    const points = names.map((nm, i) => ({ e: r.pts[i].e, n: r.pts[i].n, label: nm }));
    if (!r.exact) points.push({ e: r.pts[n].e, n: r.pts[n].n, label: endName });
    blocks.push({ kind: "plot", title: "Parcel outline (east →, north ↑); dashed line = closing line", data: { polys, points } });

    const w: string[] = [
      "Conventions: plane grid coordinates E then N in metres; bearings clockwise from north.",
      `Start ${start.name}: E = ${ctx.f(start.e)}, N = ${ctx.f(start.n)}.`,
    ];
    if (unit === "ft") w.push(`Distances typed in international feet are converted with 1 ft = ${FT_TO_M} m exactly.`);
    calls.forEach((c, i) => {
      const conv = unit === "ft" ? `${ctx.f(typed[i])} ft × ${FT_TO_M} = ${ctx.f(c.dist, 4)} m; ` : "";
      w.push(
        `Call ${i + 1} (${names[i]} → ${i < n - 1 ? names[i + 1] : endName}): ${conv}ΔE = d·sin(az) = ${ctx.f(c.dist, 4)} × sin(${ctx.ang(c.az)}) = ${sgn(r.dE[i], ctx, 4)}; ΔN = d·cos(az) = ${ctx.f(c.dist, 4)} × cos(${ctx.ang(c.az)}) = ${sgn(r.dN[i], ctx, 4)}`
      );
    });
    w.push(
      `Sum of ΔE = ${sgn(r.dE.reduce((s, x) => s + x, 0), ctx, 4)}, sum of ΔN = ${sgn(r.dN.reduce((s, x) => s + x, 0), ctx, 4)}; for a closed figure both would be 0.`,
      `Misclosure: dE = E_end − E_start = ${ctx.f(r.pts[n].e)} − ${ctx.f(start.e)} = ${sgn(r.misE, ctx, 4)} m; dN = N_end − N_start = ${ctx.f(r.pts[n].n)} − ${ctx.f(start.n)} = ${sgn(r.misN, ctx, 4)} m`,
      `Closing error = √(dE² + dN²) = √(${ctx.f(r.misE, 4)}² + ${ctx.f(r.misN, 4)}²) = ${r.exact ? "under 1 mm (exact closure)" : ctx.f(r.closingError, 4) + " m"}`
    );
    if (r.closingAz !== null) w.push(`Bearing of closing line from computed end to start = atan2(−dE, −dN) = ${ctx.ang(r.closingAz)}`);
    w.push(
      `Perimeter P = sum of call distances = ${ctx.f(r.perimeter, 4)} m`,
      r.exact ? "Precision: exact closure (closing error under 1 mm)." : `Precision = P / closing error = ${ctx.f(r.perimeter, 4)} / ${ctx.f(r.closingError, 4)} = ${fmtRatio(r.precision)} (the 1 : 1,000 warning level is a rule of thumb, not a standard)`,
      `Area by coordinates: A = ½ |Σ (E_i·N_(i+1) − E_(i+1)·N_i)| with the closing line from the last point back to the start (worked relative to the first beacon to avoid rounding loss) = ${ctx.f(r.area, 4)} m²`,
      `Hectares = m² / ${HECTARE_M2} = ${ctx.f(r.area / HECTARE_M2, 6)} ha; acres = m² / ${ACRE_M2} = ${ctx.f(r.area / ACRE_M2, 6)} ac (1 acre = 43 560 ft² = ${ACRE_M2} m²)`
    );
    if (v.bowditch === true) {
      const b = r.bowditch;
      w.push("Bowditch (compass rule): correction to call i: vE_i = −dE × d_i / P and vN_i = −dN × d_i / P (each call takes a share of the misclosure in proportion to its length).");
      calls.forEach((c, i) =>
        w.push(`Call ${i + 1}: vE = −(${ctx.f(r.misE, 4)}) × ${ctx.f(c.dist, 4)} / ${ctx.f(r.perimeter, 4)} = ${sgn(b.corrE[i], ctx, 5)}; vN = −(${ctx.f(r.misN, 4)}) × ${ctx.f(c.dist, 4)} / ${ctx.f(r.perimeter, 4)} = ${sgn(b.corrN[i], ctx, 5)}`)
      );
      w.push(
        `Corrected coordinates are rebuilt from the start with ΔE + vE and ΔN + vN; the remaining closure is ${b.residualE.toExponential(2)} m in E and ${b.residualN.toExponential(2)} m in N.`,
        `Corrected area = ${ctx.f(b.area, 4)} m² (change ${sgn(b.area - r.area, ctx, 4)} m²).`
      );
    }
    return { blocks, working: w };
  },
};

// ================================================================ 2. beacon-subdivision

const beaconSubdivision: Calculator = {
  id: "beacon-subdivision",
  group: GROUP,
  title: "Plot subdivision and beacon list",
  hint: "Divide a four-corner parcel into equal-frontage plots and list every beacon with its coordinates.",
  keywords: "subdivision plot layout beacon list equal frontage lots parcel split cadastral estate layout areas new boundaries",
  fields: [
    {
      key: "corners",
      label: "Corners: name, E, N (exactly 4 lines, in order round the parcel)",
      type: "textarea",
      rows: 4,
      importColumns: ["name", "E", "N"],
      placeholder: "C1, 447210.00, 1327850.00",
    },
    { key: "plots", label: "Number of plots", type: "text", placeholder: "6", half: true },
    {
      key: "pair",
      label: "Which pair of opposite sides is divided",
      type: "select",
      options: [
        { value: "12", label: "Sides 1–2 and 3–4 (corner 1 to 2, and 3 to 4)" },
        { value: "23", label: "Sides 2–3 and 4–1 (corner 2 to 3, and 4 to 1)" },
      ],
      half: true,
    },
  ],
  example: {
    corners: "# Parcel at Sabon Gari, Kano (example data)\nC1, 447210.00, 1327850.00\nC2, 447330.00, 1327846.00\nC3, 447336.00, 1327946.00\nC4, 447214.00, 1327950.00",
    plots: "6",
    pair: "12",
  },
  compute(v: Values, ctx: Ctx) {
    const pts = parsePoints(str(v, "corners"), "corner");
    if (pts.length !== 4) throw new UserError(`Corners: enter exactly 4 corners, one per line (name, E, N). You entered ${pts.length}.`);
    const nPlots = num(str(v, "plots"), "Number of plots");
    const pair = str(v, "pair") === "23" ? 1 : 0;
    const s = subdivideQuad(pts, nPlots, pair);
    const blocks: Block[] = [];

    const ok = Math.abs(s.difference) <= 1e-6;
    blocks.push(
      kv(
        [
          ["Parcel area (m²)", ctx.f(s.parcelArea)],
          ["Parcel area (hectares)", ctx.f(s.parcelArea / HECTARE_M2, 4)],
          ["Sum of plot areas (m²)", ctx.f(s.sumAreas)],
          ["Difference, plots minus parcel (mm²)", ctx.f(s.difference * 1e6, 3)],
          ["Number of plots", String(s.plots.length)],
          ["Sides divided", pair === 0 ? "1–2 and 3–4" : "2–3 and 4–1"],
        ],
        "Summary"
      )
    );
    blocks.push({
      kind: "checks",
      items: [{ label: "Plot areas add up to the parcel area (to 1 mm²)", pass: ok, detail: `difference ${ctx.f(s.difference * 1e6, 3)} mm²` }],
    });

    blocks.push({
      kind: "table",
      title: "Beacon list (B1… numbered round the perimeter starting at corner 1)",
      columns: ["Beacon", "Type", "E (m)", "N (m)"],
      rows: s.beacons.map((b) => [b.name, b.kind === "corner" ? `Corner (${pts[b.cornerIndex!].name})` : "New division point", ctx.f(b.e), ctx.f(b.n)]),
      csvName: "beacons",
    });
    blocks.push({
      kind: "table",
      title: "Plot areas",
      columns: ["Plot", "Beacons (round the plot)", "Area (m²)", "Area (ha)", "Side on first divided side (m)", "Side on opposite divided side (m)"],
      rows: s.plots.map((p) => [String(p.no), p.beacons.join("–"), ctx.f(p.area), ctx.f(p.area / HECTARE_M2, 4), ctx.f(p.lenFirst), ctx.f(p.lenSecond)]),
      totals: ["Total", "", ctx.f(s.sumAreas), ctx.f(s.sumAreas / HECTARE_M2, 4), "", ""],
      csvName: "plots",
    });
    blocks.push({
      kind: "table",
      title: "New boundaries (bearing and length, first beacon to second)",
      columns: ["From", "To", "Bearing", "Length (m)"],
      rows: s.boundaries.map((b) => [b.from, b.to, ctx.ang(b.az), ctx.f(b.dist)]),
      csvName: "new-boundaries",
    });
    const outline = s.beacons.filter((b) => b.kind === "corner").map((b) => [b.e, b.n] as [number, number]);
    blocks.push({
      kind: "plot",
      title: "Subdivision layout (east →, north ↑)",
      data: {
        polys: [
          { pts: outline, closed: true },
          ...s.boundaries.map((_, i) => {
            const u = s.beacons.find((b) => b.name === s.boundaries[i].from)!;
            const w2 = s.beacons.find((b) => b.name === s.boundaries[i].to)!;
            return { pts: [[u.e, u.n], [w2.e, w2.n]] as [number, number][] };
          }),
        ],
        points: s.beacons.map((b) => ({ e: b.e, n: b.n, label: b.name })),
      },
    });

    const q = s.beacons;
    const w: string[] = [
      "Conventions: plane grid coordinates E then N in metres; bearings clockwise from north.",
      `Corners in order: ${pts.map((p, i) => `${i + 1} ${p.name} (${ctx.f(p.e)}, ${ctx.f(p.n)})`).join("; ")}.`,
      `The ${pair === 0 ? "sides 1–2 and 3–4" : "sides 2–3 and 4–1"} are each divided into ${s.plots.length} equal parts. With Q1..Q4 the corners starting at the first corner of the divided pair: U_k = Q1 + (k/N)(Q2 − Q1) and V_k = Q4 + (k/N)(Q3 − Q4), k = 1…N−1. Each new boundary joins U_k to V_k.`,
      `Beacons are named B1…B${q.length} walking round the perimeter from corner 1.`,
      ...s.plots.map((p) => `Plot ${p.no} (${p.beacons.join("–")}): shoelace area = ½ |Σ (E_i·N_(i+1) − E_(i+1)·N_i)| = ${ctx.f(p.area, 4)} m²`),
      `Total of plots = ${ctx.f(s.sumAreas, 4)} m²; parcel by shoelace = ${ctx.f(s.parcelArea, 4)} m²; difference = ${ctx.f(s.difference * 1e6, 3)} mm² (must be within 1 mm²).`,
      ...s.boundaries.map((b) => `Boundary ${b.from}–${b.to}: bearing = atan2(ΔE, ΔN) = ${ctx.ang(b.az)}, length = √(ΔE² + ΔN²) = ${ctx.f(b.dist)} m`),
    ];
    return { blocks, working: w };
  },
};

// ================================================================ 3. tolerance-check

function parseRatioDenominator(text: string, what: string): number {
  const m = text.replace(/\s+/g, "").match(/^1:(.+)$/);
  const n = num(m ? m[1] : text, what);
  if (!(n > 0)) throw new UserError(`${what} must be more than zero.`);
  return n;
}

function posNum(v: Values, key: string, what: string): number {
  const x = num(str(v, key), what);
  if (!(x > 0)) throw new UserError(`${what} must be more than zero.`);
  return x;
}

const toleranceCheck: Calculator = {
  id: "tolerance-check",
  group: GROUP,
  title: "Tolerance check (editable profile)",
  hint: "Type your own tolerance profile, enter the survey results, and see which checks pass or fail.",
  keywords: "tolerance specification limit angular misclosure linear precision levelling misclosure c root n root k pass fail accuracy class profile check",
  fields: [
    { key: "profile", label: "Profile name", type: "text", placeholder: "My specification" },
    { key: "cAng", label: "Angular constant c (seconds): limit = c·√n", type: "text", half: true },
    { key: "minRatio", label: "Minimum linear precision: the n in 1 : n", type: "text", half: true },
    { key: "cLev", label: "Levelling constant c (mm): limit = c·√K, K in km", type: "text", half: true },
    { key: "stations", label: "Survey result: number of stations n", type: "text", half: true },
    { key: "angMis", label: "Survey result: angular misclosure (seconds of arc, sign ignored)", type: "text", half: true },
    { key: "linPrec", label: "Survey result: linear precision (type n for 1 : n, or 1:n)", type: "text", half: true },
    { key: "levK", label: "Survey result: levelled distance K (km)", type: "text", half: true },
    { key: "levMis", label: "Survey result: levelling misclosure (mm, sign ignored)", type: "text", half: true },
  ],
  example: {
    profile: "EXAMPLE, NOT AN OFFICIAL NIGERIAN LIMIT (UNVERIFIED)",
    cAng: "10",
    minRatio: "5000",
    cLev: "12",
    stations: "6",
    angMis: "18",
    linPrec: "1:7400",
    levK: "6.2",
    levMis: "31",
  },
  compute(v: Values, ctx: Ctx) {
    const profile = str(v, "profile") || "Unnamed profile";
    const hasAng = str(v, "stations") !== "" || str(v, "angMis") !== "";
    const hasLin = str(v, "linPrec") !== "";
    const hasLev = str(v, "levK") !== "" || str(v, "levMis") !== "";
    if (!hasAng && !hasLin && !hasLev) {
      throw new UserError("Enter the results of at least one survey test: stations and angular misclosure, linear precision, or levelling distance K and misclosure.");
    }
    const items: { label: string; pass: boolean; detail?: string }[] = [];
    const rows: string[][] = [];
    const w: string[] = [
      `Profile: ${profile}`,
      "The limits are exactly the numbers you typed. This tool contains no official tolerance. The example profile is labelled EXAMPLE, NOT AN OFFICIAL NIGERIAN LIMIT (UNVERIFIED).",
    ];

    if (hasAng) {
      const c = posNum(v, "cAng", "Angular constant c");
      const n = num(str(v, "stations"), "Number of stations");
      if (!Number.isInteger(n) || n < 1) throw new UserError("Number of stations must be a whole number of 1 or more.");
      const mis = Math.abs(num(str(v, "angMis"), "Angular misclosure"));
      const lim = angularLimit(c, n);
      const pass = mis <= lim;
      rows.push(["Angular misclosure", `c√n = ${ctx.f(c, 2)}″ × √${n} = ${ctx.f(lim, 2)}″`, `${ctx.f(mis, 2)}″`, `${sgn(lim - mis, ctx, 2)}″`, pass ? "Passes" : "Fails"]);
      items.push({ label: "Angular misclosure within c√n", pass, detail: `${ctx.f(mis, 2)}″ against ${ctx.f(lim, 2)}″` });
      w.push(`Angular: limit = c·√n = ${ctx.f(c, 4)} × √${n} = ${ctx.f(lim, 4)}″. Misclosure |${ctx.f(mis, 4)}″| ${pass ? "≤" : ">"} limit, so it ${pass ? "passes" : "fails"}.`);
    }
    if (hasLin) {
      const minN = parseRatioDenominator(str(v, "minRatio"), "Minimum linear precision n");
      const gotN = parseRatioDenominator(str(v, "linPrec"), "Linear precision n");
      const pass = gotN >= minN;
      rows.push(["Linear precision", `at least ${fmtRatio(minN)}`, fmtRatio(gotN), `${sgn(gotN - minN, ctx, 0)} in n`, pass ? "Passes" : "Fails"]);
      items.push({ label: "Linear precision at least the minimum ratio", pass, detail: `${fmtRatio(gotN)} against ${fmtRatio(minN)}` });
      w.push(`Linear: achieved ${fmtRatio(gotN)} against minimum ${fmtRatio(minN)}. A larger n means a better precision, so ${gotN} ${pass ? "≥" : "<"} ${minN} ${pass ? "passes" : "fails"}.`);
    }
    if (hasLev) {
      const c = posNum(v, "cLev", "Levelling constant c");
      const k = num(str(v, "levK"), "Levelled distance K");
      if (!(k > 0)) throw new UserError("Levelled distance K must be more than zero.");
      const mis = Math.abs(num(str(v, "levMis"), "Levelling misclosure"));
      const lim = levellingLimit(c, k);
      const pass = mis <= lim;
      rows.push(["Levelling misclosure", `c√K = ${ctx.f(c, 2)} mm × √${ctx.f(k, 2)} = ${ctx.f(lim, 2)} mm`, `${ctx.f(mis, 2)} mm`, `${sgn(lim - mis, ctx, 2)} mm`, pass ? "Passes" : "Fails"]);
      items.push({ label: "Levelling misclosure within c√K", pass, detail: `${ctx.f(mis, 2)} mm against ${ctx.f(lim, 2)} mm` });
      w.push(`Levelling: limit = c·√K = ${ctx.f(c, 4)} × √${ctx.f(k, 4)} = ${ctx.f(lim, 4)} mm. Misclosure |${ctx.f(mis, 4)}| mm ${pass ? "≤" : ">"} limit, so it ${pass ? "passes" : "fails"}.`);
    }

    const blocks: Block[] = [
      note(`Profile "${profile}": the limits below are only the numbers you typed. This tool holds no official tolerance. The example profile is labelled EXAMPLE, NOT AN OFFICIAL NIGERIAN LIMIT (UNVERIFIED). Replace it with the limits in your own specification.`, "warn"),
      kv([["Profile", profile], ["Tests run", String(rows.length)], ["Tests passed", String(items.filter((i) => i.pass).length)]], "Profile"),
      { kind: "table", title: "Limits and results", columns: ["Test", "Limit", "Your result", "Margin", "Result"], rows, csvName: "tolerance-check" },
      { kind: "checks", items },
    ];
    return { blocks, working: w };
  },
};

export const CADASTRAL_A_CALCULATORS: Calculator[] = [deedClosure, beaconSubdivision, toleranceCheck];
