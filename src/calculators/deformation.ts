import { UserError } from "../lib/angles";
import { num } from "../lib/parse";
import {
  CHI2_95,
  COLUMN_HELP,
  FT_TO_M,
  autoVectorScale,
  compareEpochs,
  parseEpoch,
  vectorPolylines,
} from "../lib/deformation";
import type { Block, Calculator, Ctx, Values } from "./types";
import { kv, note, sgn, str } from "./helpers";

const GROUP = "Cadastral, construction & mining";

const EPOCH1 = `# Kainji Dam crest monitoring pillars, January 2025 (epoch 1)
# name, E, N, H, sigmaE, sigmaN, sigmaH   (metres)
REF1, 675210.4120, 1090388.2250, 168.4410, 0.0015, 0.0015, 0.0020
CP1, 675246.8810, 1090402.1190, 152.3865, 0.0020, 0.0020, 0.0030
CP2, 675291.3320, 1090421.7740, 152.3790, 0.0020, 0.0020, 0.0030
CP3, 675335.9060, 1090441.5030, 152.3712, 0.0020, 0.0020, 0.0030
CP4, 675380.2150, 1090461.2660, 152.3640, 0.0020, 0.0020, 0.0030
CP5, 675424.7790, 1090481.0380, 152.3588
CP6, 675469.0420, 1090500.7710, 152.3501, 0.0020, 0.0020, 0.0030`;

const EPOCH2 = `# Same pillars, January 2026 (epoch 2)
REF1, 675210.4126, 1090388.2246, 168.4417, 0.0015, 0.0015, 0.0020
CP1, 675246.8821, 1090402.1182, 152.3844, 0.0020, 0.0020, 0.0030
CP2, 675291.3339, 1090421.7752, 152.3746, 0.0020, 0.0020, 0.0030
CP3, 675335.9131, 1090441.4978, 152.3574, 0.0020, 0.0020, 0.0030
CP4, 675380.2208, 1090461.2611, 152.3528, 0.0020, 0.0020, 0.0030
CP5, 675424.7806, 1090481.0367, 152.3549
CP7, 675513.2210, 1090520.5130, 152.3470, 0.0020, 0.0020, 0.0030`;

function compute(v: Values, ctx: Ctx) {
  const unit = str(v, "units") === "ft" ? "ft" : "m";
  const k = unit === "ft" ? FT_TO_M : 1;

  let defSigma: number | undefined;
  if (str(v, "sigma") !== "") {
    defSigma = num(str(v, "sigma"), "Default σ");
    if (defSigma <= 0) throw new UserError("Default σ must be greater than zero (for example 0.002)");
  }

  const A = parseEpoch(String(v.epoch1 ?? ""), "Epoch 1", defSigma, k);
  const B = parseEpoch(String(v.epoch2 ?? ""), "Epoch 2", defSigma, k);
  const cmp = compareEpochs(A, B);
  const P = cmp.points;

  let scale: number;
  let scaleAuto = false;
  if (str(v, "scale") === "") {
    scale = autoVectorScale(P);
    scaleAuto = true;
  } else {
    scale = num(str(v, "scale"), "Vector scale factor");
    if (!(scale > 0)) throw new UserError("Vector scale factor must be greater than zero (for example 1000), or leave it blank for an automatic scale");
  }

  const nSig3 = P.filter((p) => p.sig3).length;
  const nSigH = P.filter((p) => p.sigH).length;
  const nSigV = P.filter((p) => p.sigV).length;
  const maxH = P.reduce((m, p) => (p.dh > m.dh ? p : m), P[0]);
  const maxV = P.reduce((m, p) => (Math.abs(p.dH) > Math.abs(m.dH) ? p : m), P[0]);
  const flag = (s: boolean) => (s ? "Significant" : "Not significant");
  const T = (t: number) => ctx.f(t, 2);

  const blocks: Block[] = [];
  blocks.push(
    kv(
      [
        ["Points compared", String(P.length)],
        ["Significant (3D test)", `${nSig3} of ${P.length}`],
        ["Significant (horizontal test)", `${nSigH} of ${P.length}`],
        ["Significant (vertical test)", `${nSigV} of ${P.length}`],
        ["Largest horizontal displacement", `${ctx.f(maxH.dh)} m at ${maxH.name}`],
        ["Largest vertical displacement", `${sgn(maxV.dH, ctx)} m at ${maxV.name}`],
        ["Limit, vertical (1 degree of freedom, 95 %)", ctx.f(CHI2_95[1], 3)],
        ["Limit, horizontal (2 degrees of freedom, 95 %)", ctx.f(CHI2_95[2], 3)],
        ["Limit, 3D (3 degrees of freedom, 95 %)", ctx.f(CHI2_95[3], 3)],
        ["Overall flag per point is based on", "the 3D test"],
      ],
      "Summary (displacement = epoch 2 − epoch 1, in metres)",
    ),
  );
  if (nSig3 > 0) {
    blocks.push(
      note(
        `Significant movement at ${P.filter((p) => p.sig3).map((p) => p.name).join(", ")}. Before trusting this, check that the reference points did not move and that both epochs use the same datum and the same σ scale.`,
        "warn",
      ),
    );
  } else {
    blocks.push(note("No point shows a significant displacement at 95 % confidence. This does not prove the points are stable; it means the movement is within what the σ values allow.", "info"));
  }
  if (unit === "ft") blocks.push(note("Coordinates and σ were typed in international feet and converted to metres (1 ft = 0.3048 m exactly). All results are in metres.", "info"));

  blocks.push({
    kind: "table",
    title: "Displacements (metres)",
    columns: ["Point", "dE", "dN", "dH", "Horizontal d", "Direction", "σ dE", "σ dN", "σ dH"],
    rows: P.map((p) => [
      p.name,
      sgn(p.dE, ctx),
      sgn(p.dN, ctx),
      sgn(p.dH, ctx),
      ctx.f(p.dh),
      p.az === null ? "–" : ctx.ang(p.az),
      ctx.f(p.sdE),
      ctx.f(p.sdN),
      ctx.f(p.sdH),
    ]),
    csvName: "deformation_displacements",
  });
  blocks.push({
    kind: "table",
    title: "Significance tests at 95 % (T compared with the chi-square limit)",
    columns: ["Point", "T vertical (df 1)", "T horizontal (df 2)", "T 3D (df 3)", "Vertical", "Horizontal", "3D (overall)"],
    rows: P.map((p) => [p.name, T(p.tV), T(p.tH), T(p.t3), flag(p.sigV), flag(p.sigH), flag(p.sig3)]),
    csvName: "deformation_tests",
  });
  blocks.push({
    kind: "checks",
    items: P.map((p) => ({
      label: `${p.name}: no significant 3D displacement`,
      pass: !p.sig3,
      detail: `T = ${T(p.t3)}, limit ${ctx.f(CHI2_95[3], 3)}`,
    })),
  });

  const polys = vectorPolylines(P, scale).map((x) => ({ pts: x.pts, dashed: x.dashed }));
  blocks.push({
    kind: "plot",
    title: `Horizontal displacement vectors, x = East, y = North (vectors drawn ×${ctx.f(scale, 0)}${scaleAuto ? ", automatic scale" : ""}; solid = significant horizontal test, dashed = not significant)`,
    data: { polys, points: P.map((p) => ({ e: p.e1, n: p.n1, label: p.name })) },
  });

  if (cmp.onlyA.length || cmp.onlyB.length) {
    blocks.push({
      kind: "table",
      title: "Points present in only one epoch (skipped)",
      columns: ["Point", "Found in"],
      rows: [...cmp.onlyA.map((n) => [n, "Epoch 1 only"]), ...cmp.onlyB.map((n) => [n, "Epoch 2 only"])],
      csvName: "deformation_skipped",
    });
    blocks.push(note(`${cmp.onlyA.length + cmp.onlyB.length} point(s) were skipped because they appear in only one epoch.`, "warn"));
  }

  const w: string[] = [];
  w.push("Deformation monitoring: comparison of two epochs");
  w.push("Conventions: plane grid E, N, height H, all in metres. Direction is a bearing clockwise from north.");
  w.push(unit === "ft" ? "Input in international feet, multiplied by 0.3048 (exact) to give metres." : "Input in metres.");
  w.push(defSigma !== undefined ? `Default σ for rows without σ columns: ${ctx.f(defSigma * k, 4)} m.` : "No default σ was given; every row has its own σ.");
  w.push("Displacement d = (epoch 2) − (epoch 1).  σd = √(σ1² + σ2²) (independent epochs).");
  w.push("T vertical = (dH/σH)²  (1 df);  T horizontal = (dE/σE)² + (dN/σN)²  (2 df);  T 3D = T horizontal + T vertical  (3 df).");
  w.push(`Significant when T is greater than the 95 % chi-square limit: ${CHI2_95[1]} (1 df), ${CHI2_95[2]} (2 df), ${CHI2_95[3]} (3 df). Source: NIST/SEMATECH e-Handbook, 1.3.6.7.4.`);
  w.push(`Input columns: ${COLUMN_HELP}.`);
  w.push("");
  const detail = P.slice(0, 12);
  for (const p of detail) {
    w.push(`Point ${p.name}`);
    w.push(`  dE = ${ctx.f(p.e2, 4)} − ${ctx.f(p.e1, 4)} = ${ctx.f(p.dE, 4)} m;  dN = ${ctx.f(p.n2, 4)} − ${ctx.f(p.n1, 4)} = ${ctx.f(p.dN, 4)} m;  dH = ${ctx.f(p.h2, 4)} − ${ctx.f(p.h1, 4)} = ${ctx.f(p.dH, 4)} m`);
    w.push(`  horizontal d = √(${ctx.f(p.dE, 4)}² + ${ctx.f(p.dN, 4)}²) = ${ctx.f(p.dh, 4)} m;  direction = atan2(dE, dN) = ${p.az === null ? "undefined (no horizontal movement)" : ctx.ang(p.az)}`);
    w.push(`  σdE = √(${ctx.f(p.sE1, 4)}² + ${ctx.f(p.sE2, 4)}²) = ${ctx.f(p.sdE, 4)};  σdN = √(${ctx.f(p.sN1, 4)}² + ${ctx.f(p.sN2, 4)}²) = ${ctx.f(p.sdN, 4)};  σdH = √(${ctx.f(p.sH1, 4)}² + ${ctx.f(p.sH2, 4)}²) = ${ctx.f(p.sdH, 4)}`);
    w.push(`  T vertical = (${ctx.f(p.dH, 4)} / ${ctx.f(p.sdH, 4)})² = ${T(p.tV)}  vs ${CHI2_95[1]} → ${flag(p.sigV)}`);
    w.push(`  T horizontal = (${ctx.f(p.dE, 4)} / ${ctx.f(p.sdE, 4)})² + (${ctx.f(p.dN, 4)} / ${ctx.f(p.sdN, 4)})² = ${T(p.tH)}  vs ${CHI2_95[2]} → ${flag(p.sigH)}`);
    w.push(`  T 3D = ${T(p.tH)} + ${T(p.tV)} = ${T(p.t3)}  vs ${CHI2_95[3]} → ${flag(p.sig3)}`);
  }
  if (P.length > detail.length) w.push(`(${P.length - detail.length} more point(s) are in the tables above; the same formulas apply.)`);
  if (cmp.onlyA.length || cmp.onlyB.length) {
    w.push("");
    w.push(`Skipped (in one epoch only): ${[...cmp.onlyA.map((n) => n + " (epoch 1)"), ...cmp.onlyB.map((n) => n + " (epoch 2)")].join(", ")}`);
  }

  return { blocks, working: w };
}

export const DEFORMATION_CALCULATORS: Calculator[] = [
  {
    id: "deformation",
    group: GROUP,
    title: "Deformation monitoring (two epochs)",
    hint: "Compare two survey epochs and test each point's displacement for significance at 95 % confidence.",
    keywords: "deformation monitoring displacement movement settlement epoch comparison dam bridge building subsidence chi-square significance",
    fields: [
      {
        key: "epoch1",
        label: `Epoch 1 (earlier): ${COLUMN_HELP} (one per line)`,
        type: "textarea",
        rows: 9,
        importColumns: ["name", "E", "N", "H", "sigmaE", "sigmaN", "sigmaH"],
        hint: "σ columns may be left out (4 columns only); then type a default σ below.",
      },
      {
        key: "epoch2",
        label: `Epoch 2 (later): ${COLUMN_HELP} (one per line)`,
        type: "textarea",
        rows: 9,
        importColumns: ["name", "E", "N", "H", "sigmaE", "sigmaN", "sigmaH"],
      },
      {
        key: "units",
        label: "Units of the typed coordinates and σ",
        type: "select",
        options: [
          { value: "m", label: "Metres" },
          { value: "ft", label: "International feet (converted to metres)" },
        ],
        half: true,
      },
      {
        key: "sigma",
        label: "Default σ for rows without σ columns (same unit as the coordinates)",
        type: "text",
        placeholder: "0.002",
        half: true,
      },
      {
        key: "scale",
        label: "Vector scale factor for the plot (blank = automatic)",
        type: "text",
        placeholder: "2000",
        half: true,
      },
    ],
    example: { epoch1: EPOCH1, epoch2: EPOCH2, units: "m", sigma: "0.002", scale: "2000" },
    compute,
  },
];
