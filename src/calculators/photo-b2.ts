// Stage L-b2 calculators: map-accuracy and collinearity.
// NOTE FOR MERGE: in the real project this array also holds the Stage L-b1 calculators
// (world-file, georef-fit, lidar-density). See docs/MERGE_L_B.md.

import { DEG, UserError } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import {
  ASPRS2_MIN_POINTS,
  NSSDA_H_FACTOR,
  NSSDA_MIN_POINTS,
  NSSDA_V_FACTOR,
  accuracyStats,
  groundToImage,
  imageToGround,
  makeCamera,
  orthonormalityError,
  roundTripError,
  type Checkpoint,
} from "../lib/photo-b2";
import { kv, note, parseAng, str } from "./helpers";
import type { Block, Calculator, Ctx, Values } from "./types";

const GROUP = "Photogrammetry, UAV & remote sensing";

/** Untrimmed text, so that reported line numbers match what the user typed (str() trims leading blank lines). */
const raw = (v: Values, k: string) => String(v[k] ?? "");

/* ------------------------------------------------------------------ */
/* map-accuracy                                                         */
/* ------------------------------------------------------------------ */

function parseCheckpoints(text: string): Checkpoint[] {
  const rows = splitRows(text);
  if (rows.length === 0) {
    throw new UserError("Enter at least 2 checkpoints, one per line: name, X_meas, Y_meas, Z_meas, X_ref, Y_ref, Z_ref.");
  }
  return rows.map((r) => {
    const lbl = `Line ${r.line}`;
    if (r.cells.length < 7) {
      throw new UserError(`${lbl}: expected 7 values (name, X_meas, Y_meas, Z_meas, X_ref, Y_ref, Z_ref) but found ${r.cells.length}.`);
    }
    const c = r.cells;
    return {
      name: c[0],
      line: r.line,
      meas: [num(c[1], "X_meas", lbl), num(c[2], "Y_meas", lbl), num(c[3], "Z_meas", lbl)],
      ref: [num(c[4], "X_ref", lbl), num(c[5], "Y_ref", lbl), num(c[6], "Z_ref", lbl)],
    } as Checkpoint;
  });
}

/** A class limit: a number in metres, "-" (skip), or "2g" meaning 2 x GSD. */
function parseLimit(s: string | undefined, gsd: number | undefined, lbl: string, what: string): number | null {
  const t = (s ?? "").trim();
  if (t === "" || t === "-" || t === "–") return null;
  const m = t.match(/^([-+]?(?:\d+\.?\d*|\.\d+))\s*g$/i);
  let v: number;
  if (m) {
    if (gsd === undefined) throw new UserError(`${lbl}: the ${what} "${t}" is given in GSD multiples, so type the GSD in the GSD box.`);
    v = parseFloat(m[1]) * gsd;
  } else {
    v = num(t, what, lbl);
  }
  if (!(v > 0)) throw new UserError(`${lbl}: the ${what} must be greater than zero.`);
  return v;
}

interface ClassRow {
  name: string;
  line: number;
  h: number | null;
  v: number | null;
}

function parseClasses(text: string, gsd: number | undefined): ClassRow[] {
  return splitRows(text).map((r) => {
    const lbl = `Line ${r.line} of the class table`;
    if (r.cells.length < 2) {
      throw new UserError(`${lbl}: expected name, horizontal limit, vertical limit (for example: Class A, 0.10, 0.15). Use - to skip a limit.`);
    }
    return {
      name: r.cells[0],
      line: r.line,
      h: parseLimit(r.cells[1], gsd, lbl, "horizontal limit"),
      v: parseLimit(r.cells[2], gsd, lbl, "vertical limit"),
    };
  });
}

function mapAccuracy(v: Values, ctx: Ctx) {
  const pts = parseCheckpoints(raw(v, "pts"));
  let gsd: number | undefined;
  if (str(v, "gsd") !== "") {
    gsd = num(str(v, "gsd"), "GSD");
    if (!(gsd > 0)) throw new UserError("The GSD must be greater than zero (or leave the box empty).");
  }
  const classes = parseClasses(raw(v, "classes"), gsd);
  const s = accuracyStats(pts);
  const f = ctx.f;

  const blocks: Block[] = [];

  blocks.push(
    kv(
      [
        ["Checkpoints used", String(s.n)],
        ["RMSEx", f(s.rmseX)],
        ["RMSEy", f(s.rmseY)],
        ["RMSEr = √(RMSEx² + RMSEy²)", f(s.rmseR)],
        ["RMSEmin / RMSEmax", f(s.ratio, 3)],
        [`Horizontal accuracy at 95 % (${s.hCase === "equal-ish" ? `${NSSDA_H_FACTOR.toFixed(4)} × RMSEr` : "unequal-axes formula"})`, f(s.accR95)],
        ["Cross-check 2.4477 × 0.5 × (RMSEx + RMSEy)", f(s.accR95Approx)],
      ],
      "Horizontal accuracy (NSSDA, FGDC-STD-007.3-1998)",
    ),
  );
  blocks.push(
    kv(
      [
        ["RMSEz", f(s.rmseZ)],
        [`Vertical accuracy at 95 % (${NSSDA_V_FACTOR.toFixed(4)} × RMSEz)`, f(s.accZ95)],
      ],
      "Vertical accuracy (NSSDA)",
    ),
  );
  blocks.push({
    kind: "table",
    title: "Error statistics per axis (error = measured − reference)",
    columns: ["Axis", "Mean", "Std dev (n−1)", "RMSE", "Min", "Max"],
    rows: [
      ["X", s.x],
      ["Y", s.y],
      ["Z", s.z],
      ["Radial (horizontal)", s.r],
    ].map(([name, a]) => {
      const st = a as typeof s.x;
      return [name as string, f(st.mean), f(st.sd), f(st.rmse), f(st.min), f(st.max)];
    }),
    csvName: "accuracy_axis_stats",
  });
  blocks.push(
    kv(
      [
        ["Largest horizontal error", `${s.worstR.name} (line ${s.worstR.line}): ${f(s.worstR.dr)}`],
        ["Largest vertical error", `${s.worstZ.name} (line ${s.worstZ.line}): ${f(s.worstZ.dz)}`],
      ],
      "Worst points",
    ),
  );

  // warnings
  if (s.hCase === "unequal") {
    blocks.push(
      note(
        `RMSEx and RMSEy differ a lot (the smaller is only ${f(s.ratio, 2)} of the larger, below the 0.6 limit NSSDA gives for its approximations). The 1.7308 factor assumes RMSEx ≈ RMSEy, so it does not apply. The horizontal 95 % value shown is the radius that contains 95 % of independent normal errors with σx = RMSEx and σy = RMSEy, solved numerically by this tool. It is not a tabulated NSSDA value, so check it before quoting it.`,
        "warn",
      ),
    );
  } else if (s.ratio < 0.999) {
    blocks.push(
      note(
        `RMSEx and RMSEy are not identical (ratio ${f(s.ratio, 3)}) but the ratio is 0.6 or more, so the headline value uses 1.7308 × RMSEr. This is slightly on the safe (larger) side compared with 2.4477 × 0.5 × (RMSEx + RMSEy), which is shown as a cross-check.`,
        "info",
      ),
    );
  }
  if (s.n < NSSDA_MIN_POINTS) {
    blocks.push(
      note(
        `Only ${s.n} checkpoints: NSSDA asks for at least ${NSSDA_MIN_POINTS} and ASPRS Edition 2 asks for at least ${ASPRS2_MIN_POINTS}. The result is only indicative and the standard's reduced-checkpoint reporting statement should be used.`,
        "warn",
      ),
    );
  } else if (s.n < ASPRS2_MIN_POINTS) {
    blocks.push(
      note(`${s.n} checkpoints meets the NSSDA minimum of ${NSSDA_MIN_POINTS} but not the ASPRS Edition 2 minimum of ${ASPRS2_MIN_POINTS}.`, "warn"),
    );
  }
  blocks.push(
    note(
      "NSSDA assumes systematic errors (bias) were removed first; look at the mean error per axis above. ASPRS Edition 2 (2023/2024) no longer uses a 95 % figure: it grades by RMSE only, so classes below are compared with RMSE, not with the 95 % value. Checkpoints should be at least twice as accurate as the product being tested.",
      "info",
    ),
  );

  if (gsd !== undefined) {
    blocks.push(
      kv(
        [
          ["GSD you typed", f(gsd)],
          ["RMSEr / GSD", f(s.rmseR / gsd, 2)],
          ["RMSEz / GSD", f(s.rmseZ / gsd, 2)],
        ],
        "Comparison with the ground sample distance",
      ),
    );
  }

  if (classes.length > 0) {
    const items: { label: string; pass: boolean; detail?: string }[] = [];
    classes.forEach((c) => {
      if (c.h !== null)
        items.push({
          label: `${c.name}: horizontal RMSEr ≤ ${f(c.h)}`,
          pass: s.rmseR <= c.h,
          detail: `RMSEr = ${f(s.rmseR)}`,
        });
      if (c.v !== null)
        items.push({
          label: `${c.name}: vertical RMSEz ≤ ${f(c.v)}`,
          pass: s.rmseZ <= c.v,
          detail: `RMSEz = ${f(s.rmseZ)}`,
        });
    });
    if (items.length > 0) blocks.push({ kind: "checks", items });
    blocks.push(note("Class limits come only from the class table you typed. No limits are built in. Any limits pre-filled in the example are marked UNVERIFIED and are not taken from a standard.", "info"));
  }

  blocks.push({
    kind: "table",
    title: "Residuals per checkpoint (measured − reference)",
    columns: ["Point", "ΔX", "ΔY", "ΔZ", "Radial ΔH"],
    rows: s.errors.map((e) => [e.name, f(e.dx), f(e.dy), f(e.dz), f(e.dr)]),
    csvName: "checkpoint_residuals",
  });
  blocks.push({
    kind: "plot",
    title: "Horizontal errors: ΔX → east (x), ΔY → north (y), same units as the input; circle = 95 % radius",
    data: {
      points: [
        { e: 0, n: 0, label: "0", fixed: true },
        ...s.errors.map((e) => ({ e: e.dx, n: e.dy, label: e.name })),
      ],
      circles: s.accR95 > 0 ? [{ e: 0, n: 0, r: s.accR95 }] : [],
    },
  });

  const working: string[] = [
    "Error of each checkpoint = measured − reference:  dX = X_meas − X_ref,  dY = Y_meas − Y_ref,  dZ = Z_meas − Z_ref",
    `Number of checkpoints n = ${s.n}`,
    `RMSEx = √(Σ dX² / n) = ${f(s.rmseX, 6)}`,
    `RMSEy = √(Σ dY² / n) = ${f(s.rmseY, 6)}`,
    `RMSEr = √(RMSEx² + RMSEy²) = √(${f(s.rmseX, 6)}² + ${f(s.rmseY, 6)}²) = ${f(s.rmseR, 6)}`,
    `RMSEz = √(Σ dZ² / n) = ${f(s.rmseZ, 6)}`,
    `Mean error: X ${f(s.x.mean, 6)}, Y ${f(s.y.mean, 6)}, Z ${f(s.z.mean, 6)};  standard deviation (n−1): X ${f(s.x.sd, 6)}, Y ${f(s.y.sd, 6)}, Z ${f(s.z.sd, 6)}`,
    `RMSEmin / RMSEmax = ${f(Math.min(s.rmseX, s.rmseY), 6)} / ${f(Math.max(s.rmseX, s.rmseY), 6)} = ${f(s.ratio, 4)}`,
    s.hCase === "equal-ish"
      ? `Ratio ≥ 0.6, so Accuracy_r = 1.7308 × RMSEr = 1.7308 × ${f(s.rmseR, 6)} = ${f(s.accR95, 6)}   (FGDC-STD-007.3-1998: 1.7308 = 2.4477 / 1.4142, exact for RMSEx = RMSEy)`
      : `Ratio < 0.6, so 1.7308 × RMSEr does not apply. Accuracy_r = radius R with P(radial error ≤ R) = 0.95 for independent normal errors, σx = ${f(s.rmseX, 6)}, σy = ${f(s.rmseY, 6)}  →  ${f(s.accR95, 6)}`,
    `Cross-check: 2.4477 × 0.5 × (RMSEx + RMSEy) = 2.4477 × 0.5 × (${f(s.rmseX, 6)} + ${f(s.rmseY, 6)}) = ${f(s.accR95Approx, 6)}`,
    `Accuracy_z = 1.9600 × RMSEz = 1.9600 × ${f(s.rmseZ, 6)} = ${f(s.accZ95, 6)}`,
    "Assumptions: errors are independent and normally distributed, systematic errors removed, checkpoints independent of the control used for the product.",
  ];
  if (classes.length > 0) {
    working.push("Class test: pass when RMSEr ≤ horizontal limit and RMSEz ≤ vertical limit (RMSE, not the 95 % value).");
    classes.forEach((c) =>
      working.push(`  ${c.name}: horizontal limit ${c.h === null ? "–" : f(c.h, 6)}, vertical limit ${c.v === null ? "–" : f(c.v, 6)}`),
    );
  }
  return { blocks, working };
}

const mapAccuracyCalc: Calculator = {
  id: "map-accuracy",
  group: GROUP,
  title: "Map accuracy against checkpoints",
  hint: "Compares measured and reference coordinates and reports RMSE and the NSSDA 95 % accuracy.",
  keywords: "nssda asprs rmse rmsez rmser checkpoint accuracy orthophoto dem ground control 95 percent fgdc",
  fields: [
    {
      key: "pts",
      label: "Checkpoints: name, X_meas, Y_meas, Z_meas, X_ref, Y_ref, Z_ref (one per line)",
      type: "textarea",
      rows: 10,
      importColumns: ["name", "X_meas", "Y_meas", "Z_meas", "X_ref", "Y_ref", "Z_ref"],
      hint: "Measured = from your map, orthophoto or model. Reference = surveyed value of higher accuracy.",
    },
    { key: "gsd", label: "GSD in metres (optional)", type: "text", half: true, placeholder: "0.03" },
    {
      key: "classes",
      label: "Class table (optional): name, horizontal RMSEr limit, vertical RMSEz limit (one per line)", importColumns: ["Class", "Horizontal RMSEr limit", "Vertical RMSEz limit"],
      type: "textarea",
      rows: 4,
      hint: "Limits in metres. Write 2g for 2 × GSD. Use - to skip a limit. The limits in the example are UNVERIFIED examples, not from a standard.",
    },
  ],
  example: {
    pts: `# name, X_meas, Y_meas, Z_meas, X_ref, Y_ref, Z_ref  (UTM zone 32N, Abuja area, metres)
CP01, 335812.043, 1001420.058, 468.322, 335812.000, 1001420.000, 468.290
CP02, 336045.971, 1001633.964, 471.108, 336046.000, 1001634.000, 471.050
CP03, 336290.512, 1001390.047, 475.640, 336290.500, 1001390.000, 475.710
CP04, 336534.036, 1001712.981, 480.215, 336534.000, 1001713.000, 480.150
CP05, 336770.944, 1001505.061, 483.907, 336771.000, 1001505.000, 483.980
CP06, 337012.039, 1001840.972, 488.530, 337012.000, 1001841.000, 488.470
CP07, 335905.987, 1001905.040, 472.846, 335906.000, 1001905.000, 472.790
CP08, 336188.062, 1002010.955, 477.381, 336188.000, 1002011.000, 477.440
CP09, 336422.958, 1002144.043, 481.026, 336423.000, 1002144.000, 480.960
CP10, 336690.031, 1002080.047, 486.774, 336690.000, 1002080.000, 486.840
CP11, 336935.049, 1002215.962, 491.302, 336935.000, 1002216.000, 491.230
CP12, 337150.018, 1001612.057, 494.118, 337150.000, 1001612.000, 494.190`,
    gsd: "0.03",
    classes: `Example class A (UNVERIFIED example limit), 0.10, 0.15
Example class B (UNVERIFIED example limit), 0.05, 0.10
Example 2 x GSD (UNVERIFIED example limit), 2g, 3g`,
  },
  compute: mapAccuracy,
};

/* ------------------------------------------------------------------ */
/* collinearity                                                         */
/* ------------------------------------------------------------------ */

function cells3(text: string, what: string, count: number, example: string): number[] {
  const rows = splitRows(text);
  if (rows.length === 0 || rows[0].cells.length < count) {
    throw new UserError(`${what}: enter ${count} values separated by commas (for example: ${example}).`);
  }
  return rows[0].cells.slice(0, count).map((c, i) => num(c, `${what} value ${i + 1}`));
}

function collinearity(v: Values, ctx: Ctx) {
  const mode = str(v, "mode") === "i2g" ? "i2g" : "g2i";
  const f = ctx.f;
  const focal = num(str(v, "focal"), "Focal length");
  if (!(focal > 0)) throw new UserError("The focal length must be greater than zero.");
  const [xp, yp] = cells3(raw(v, "pp"), "Principal point", 2, "0.010, -0.005");
  const [X0, Y0, Z0] = cells3(raw(v, "camera"), "Camera position", 3, "336500.000, 1001800.000, 1250.000");

  const attRows = splitRows(raw(v, "attitude"));
  if (attRows.length === 0 || attRows[0].cells.length < 3) {
    throw new UserError("Attitude: enter ω, φ, κ separated by commas (for example: 1 15 00, -0 45 00, 92 30 00 or 1.25, -0.75, 92.5).");
  }
  const [omDeg, phDeg, kaDeg] = [
    parseAng(attRows[0].cells[0], "Attitude ω"),
    parseAng(attRows[0].cells[1], "Attitude φ"),
    parseAng(attRows[0].cells[2], "Attitude κ"),
  ];
  const cam = makeCamera(focal, xp, yp, X0, Y0, Z0, omDeg * DEG, phDeg * DEG, kaDeg * DEG);
  const M = cam.M;

  const ptsText = raw(v, mode === "g2i" ? "ptsG" : "ptsI");
  const rows = splitRows(ptsText);
  if (rows.length === 0) {
    throw new UserError(
      mode === "g2i"
        ? "Enter at least one ground point per line: name, X, Y, Z."
        : "Enter at least one image point per line: name, x (mm), y (mm), ground elevation Z.",
    );
  }

  const blocks: Block[] = [];
  const working: string[] = [
    "Collinearity equations, convention of Wolf, Dewitt & Wilkinson, Elements of Photogrammetry with Applications in GIS, 4th ed. (2014):",
    "  x − xp = −f · [m11(X−X0) + m12(Y−Y0) + m13(Z−Z0)] / [m31(X−X0) + m32(Y−Y0) + m33(Z−Z0)]",
    "  y − yp = −f · [m21(X−X0) + m22(Y−Y0) + m23(Z−Z0)] / [m31(X−X0) + m32(Y−Y0) + m33(Z−Z0)]",
    "Rotation matrix M = Rκ · Rφ · Rω  (rotates ground-space vectors into image space):",
    "  m11 = cosφ cosκ;  m12 = sinω sinφ cosκ + cosω sinκ;  m13 = −cosω sinφ cosκ + sinω sinκ",
    "  m21 = −cosφ sinκ;  m22 = −sinω sinφ sinκ + cosω cosκ;  m23 = cosω sinφ sinκ + sinω cosκ",
    "  m31 = sinφ;  m32 = −sinω cosφ;  m33 = cosω cosφ",
    "Inverse (ground elevation Z known), from the transpose of M:",
    "  X − X0 = (Z−Z0) · [m11 x′ + m21 y′ − m31 f] / [m13 x′ + m23 y′ − m33 f],   Y − Y0 = (Z−Z0) · [m12 x′ + m22 y′ − m32 f] / [m13 x′ + m23 y′ − m33 f]",
    "  with x′ = x − xp and y′ = y − yp. Image x, y and f are in mm; X, Y, Z in metres; the photo is assumed to look down (points lie below the camera).",
    `Inputs: f = ${f(focal)}, principal point (${f(xp)}, ${f(yp)}), camera (${f(X0)}, ${f(Y0)}, ${f(Z0)}), ω = ${ctx.ang(omDeg)}, φ = ${ctx.ang(phDeg)}, κ = ${ctx.ang(kaDeg)}`,
    `  ω = ${f(omDeg, 6)}°, φ = ${f(phDeg, 6)}°, κ = ${f(kaDeg, 6)}°`,
    `M = [ ${f(M[0][0], 8)} ${f(M[0][1], 8)} ${f(M[0][2], 8)} ]`,
    `    [ ${f(M[1][0], 8)} ${f(M[1][1], 8)} ${f(M[1][2], 8)} ]`,
    `    [ ${f(M[2][0], 8)} ${f(M[2][1], 8)} ${f(M[2][2], 8)} ]`,
  ];

  const orth = orthonormalityError(M);
  const tableRows: string[][] = [];
  const plotPts: { e: number; n: number; label?: string; fixed?: boolean }[] = [];
  let worstLoop = 0;

  rows.forEach((r, idx) => {
    const lbl = `Line ${r.line}`;
    if (r.cells.length < 4) {
      throw new UserError(
        mode === "g2i"
          ? `${lbl}: expected 4 values (name, X, Y, Z) but found ${r.cells.length}.`
          : `${lbl}: expected 4 values (name, x in mm, y in mm, ground elevation Z) but found ${r.cells.length}.`,
      );
    }
    const name = r.cells[0];
    const a = num(r.cells[1], mode === "g2i" ? "X" : "x", lbl);
    const b = num(r.cells[2], mode === "g2i" ? "Y" : "y", lbl);
    const z = num(r.cells[3], "Z", lbl);
    const label = `${lbl} (${name})`;
    if (mode === "g2i") {
      const im = groundToImage(cam, a, b, z, label);
      const loop = roundTripError(cam, a, b, z);
      worstLoop = Math.max(worstLoop, loop);
      tableRows.push([name, f(a), f(b), f(z), f(im.x), f(im.y), f(im.range), f(loop * 1000, 6)]);
      plotPts.push({ e: im.x, n: im.y, label: name });
      if (idx < 3) {
        const dX = a - X0, dY = b - Y0, dZ = z - Z0;
        working.push(
          `${name}: dX = ${f(dX)}, dY = ${f(dY)}, dZ = ${f(dZ)};  denominator = ${f(im.depth, 6)}`,
          `  x = ${f(xp)} − ${f(focal)} × (${f(M[0][0] * dX + M[0][1] * dY + M[0][2] * dZ, 6)}) / (${f(im.depth, 6)}) = ${f(im.x, 6)} mm;  y = ${f(im.y, 6)} mm`,
        );
      }
    } else {
      const g = imageToGround(cam, a, b, z, label);
      const loop = roundTripError(cam, g.X, g.Y, z);
      worstLoop = Math.max(worstLoop, loop);
      const back = groundToImage(cam, g.X, g.Y, z, label);
      tableRows.push([name, f(a), f(b), f(z), f(g.X), f(g.Y), f(back.range), f(loop * 1000, 6)]);
      plotPts.push({ e: g.X, n: g.Y, label: name });
      if (idx < 3) {
        working.push(
          `${name}: x′ = ${f(a - xp)}, y′ = ${f(b - yp)}, dZ = Z − Z0 = ${f(z - Z0)};  scale along the ray λ = ${f(g.lambda, 6)}`,
          `  X = ${f(X0)} + λ·(m11 x′ + m21 y′ − m31 f) = ${f(g.X, 6)};  Y = ${f(g.Y, 6)}`,
        );
      }
    }
  });
  if (rows.length > 3) working.push(`… and ${rows.length - 3} more point(s) computed the same way (see the table).`);

  blocks.push(
    kv(
      [
        ["Mode", mode === "g2i" ? "Ground point → image coordinates" : "Image point + ground elevation → ground X, Y"],
        ["ω (omega)", ctx.ang(omDeg)],
        ["φ (phi)", ctx.ang(phDeg)],
        ["κ (kappa)", ctx.ang(kaDeg)],
        ["Rotation convention", "M = Rκ·Rφ·Rω (Wolf, Dewitt & Wilkinson, 4th ed.)"],
      ],
      "Camera",
    ),
  );
  blocks.push({
    kind: "table",
    title: "Rotation matrix M",
    columns: ["", "col 1", "col 2", "col 3"],
    rows: M.map((row, i) => [`row ${i + 1}`, ...row.map((x) => f(x, 8))]),
    csvName: "rotation_matrix",
  });
  blocks.push(
    mode === "g2i"
      ? {
          kind: "table",
          title: "Image coordinates (x, y in mm, same unit as the focal length)",
          columns: ["Point", "X", "Y", "Z", "x (mm)", "y (mm)", "Distance to camera", "Round trip (mm)"],
          rows: tableRows,
          csvName: "collinearity_ground_to_image",
        }
      : {
          kind: "table",
          title: "Ground coordinates",
          columns: ["Point", "x (mm)", "y (mm)", "Z (given)", "X", "Y", "Distance to camera", "Round trip (mm)"],
          rows: tableRows,
          csvName: "collinearity_image_to_ground",
        },
  );
  blocks.push({
    kind: "checks",
    items: [
      { label: "Rotation matrix is orthonormal (M·Mᵀ = I)", pass: orth < 1e-12, detail: `largest deviation ${orth.toExponential(2)}` },
      {
        label: "Round trip (ground → image → ground at the same elevation) agrees to better than 1 mm",
        pass: worstLoop < 0.001,
        detail: `worst difference ${f(worstLoop * 1000, 6)} mm`,
      },
    ],
  });
  blocks.push({
    kind: "plot",
    title:
      mode === "g2i"
        ? "Image plane: x → east (x axis), y → north (y axis), in mm; the principal point is shown fixed"
        : "Ground plan: X → east, Y → north, in metres; the camera position is shown fixed",
    data: {
      points:
        mode === "g2i"
          ? [{ e: xp, n: yp, label: "pp", fixed: true }, ...plotPts]
          : [{ e: X0, n: Y0, label: "camera", fixed: true }, ...plotPts],
    },
  });
  blocks.push(
    note(
      "This tool is for photos that look down (aerial or UAV, points below the camera). A point behind the camera or at the camera height is refused. Lens distortion is not applied: correct the image coordinates first.",
      "info",
    ),
  );
  return { blocks, working };
}

const collinearityCalc: Calculator = {
  id: "collinearity",
  group: GROUP,
  title: "Collinearity equations",
  hint: "Converts a ground point to photo coordinates, or a photo point at a known elevation to ground X and Y.",
  keywords: "collinearity photogrammetry exterior orientation omega phi kappa rotation matrix image ground projection resection",
  fields: [
    {
      key: "mode",
      label: "Direction",
      type: "select",
      options: [
        { value: "g2i", label: "Ground point → image coordinates" },
        { value: "i2g", label: "Image point + known elevation → ground X, Y" },
      ],
    },
    { key: "focal", label: "Focal length f (mm)", type: "text", half: true },
    { key: "pp", label: "Principal point: xp, yp (mm)", type: "text", half: true },
    { key: "camera", label: "Camera position: X0, Y0, Z0 (m)", type: "text", half: true },
    {
      key: "attitude",
      label: "Attitude: ω, φ, κ (degrees, or 45 30 15 style)",
      type: "text",
      half: true,
      hint: "Rotation convention M = Rκ·Rφ·Rω (Wolf, Dewitt & Wilkinson).",
    },
    {
      key: "ptsG",
      label: "Ground points: name, X, Y, Z (one per line)",
      type: "textarea",
      rows: 6,
      showIf: (x) => x.mode !== "i2g",
      importColumns: ["name", "X", "Y", "Z"],
    },
    {
      key: "ptsI",
      label: "Image points: name, x (mm), y (mm), ground elevation Z (one per line)",
      type: "textarea",
      rows: 6,
      showIf: (x) => x.mode === "i2g",
      importColumns: ["name", "x", "y", "Z"],
    },
  ],
  example: {
    mode: "g2i",
    focal: "152.000",
    pp: "0.010, -0.005",
    camera: "336500.000, 1001800.000, 1250.000",
    attitude: "1 15 00, -0 45 00, 92 30 00",
    ptsG: `GCP1, 336200.000, 1001500.000, 495.200
GCP2, 336780.000, 1001540.000, 502.450
GCP3, 336450.000, 1002010.000, 488.900
GCP4, 336120.000, 1002080.000, 491.300
GCP5, 336690.000, 1002150.000, 497.800`,
    ptsI: `P1, 12.345, -45.678, 495.200
P2, -60.120, 33.480, 502.450
P3, 41.002, 70.115, 488.900`,
  },
  compute: collinearity,
};

export const PHOTO_B2_CALCULATORS: Calculator[] = [mapAccuracyCalc, collinearityCalc];
