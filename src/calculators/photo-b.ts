// Photogrammetry, UAV & remote sensing, Stage L-b calculators.
// Stage L-b1: world-file, georef-fit, lidar-density.  (map-accuracy and collinearity follow in Stage L-b2.)
// Calculators only parse inputs, call the pure maths in src/lib/photo-b.ts and src/lib/remote-b.ts, and format output.

import { UserError } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import { lidarPlan } from "../lib/photo-b";
import {
  affineWorld,
  buildWorld,
  describeWorld,
  fitPolynomial,
  imageGeometry,
  mapToPixel,
  minPoints,
  pixelToMap,
  termName,
  worldDet,
  worldFileLines,
  worldFromLines,
} from "../lib/remote-b";
import type { GcpPoint, Origin, PolyOrder, WorldParams } from "../lib/remote-b";
import { kv, note, optNum, parseAng, parseEN, reqNum, str } from "./helpers";
import type { Block, Calculator, Ctx, PlotData, Values } from "./types";

const GROUP = "Photogrammetry, UAV & remote sensing";

function wholePixels(v: Values, key: string, label: string): number {
  const n = reqNum(v, key, label);
  if (!Number.isInteger(n) || n < 1) throw new UserError(`${label} must be a whole number of pixels, 1 or more.`);
  return n;
}

/** Coefficients can be very small (for example the col³ term), so tiny values use scientific notation. */
function coef(n: number, ctx: Ctx): string {
  if (!Number.isFinite(n)) return "–";
  if (n === 0 || Math.abs(n) >= 1e-3) return ctx.f(n, 10);
  return n.toExponential(8);
}

/** Format a residual without showing a meaningless minus sign on zero ("-0.0000"). */
function fr(n: number, ctx: Ctx, d: number): string {
  return ctx.f(n, d).replace(/^-(0\.?0*)$/, "$1");
}

/* ================================================================== world-file */

const WF_ROWS: [string, string, string][] = [
  ["1", "A", "pixel size in x (map units per pixel)"],
  ["2", "D", "rotation term (y-component of the pixel width)"],
  ["3", "B", "rotation term (x-component of the pixel height)"],
  ["4", "E", "pixel size in y (negative for a north-up image)"],
  ["5", "C", "x (Easting) of the CENTRE of the upper-left pixel"],
  ["6", "F", "y (Northing) of the CENTRE of the upper-left pixel"],
];

function worldFileCalc(v: Values, ctx: Ctx) {
  const mode = str(v, "mode");
  if (mode !== "forward" && mode !== "reverse") throw new UserError("Choose a direction: values to world file, or world file to values.");
  const width = wholePixels(v, "imgW", "Image width");
  const height = wholePixels(v, "imgH", "Image height");
  const working: string[] = [
    "Esri world-file convention: x' = A·col + B·row + C   y' = D·col + E·row + F",
    "col and row are counted from 0 at the CENTRE of the upper-left pixel; (C, F) is the map position of that pixel centre.",
    "File line order: 1 = A, 2 = D, 3 = B, 4 = E, 5 = C, 6 = F. For a north-up image D = B = 0 and E is negative.",
  ];

  let p: WorldParams;
  if (mode === "forward") {
    const A = reqNum(v, "px", "Pixel size in x (A)");
    const E = reqNum(v, "py", "Pixel size in y (E)");
    const D = reqNum(v, "rotD", "Rotation term D");
    const B = reqNum(v, "rotB", "Rotation term B");
    const ul = parseEN(str(v, "ul"), "Upper-left coordinates");
    const origin = str(v, "origin");
    if (origin !== "centre" && origin !== "corner") throw new UserError("Choose whether the upper-left coordinates are of the pixel centre or of the image corner.");
    p = buildWorld(A, E, D, B, ul.e, ul.n, origin as Origin);
    working.push(`Inputs: A = ${ctx.f(A, 10)}, E = ${ctx.f(E, 10)}, D = ${ctx.f(D, 10)}, B = ${ctx.f(B, 10)}`);
    if (origin === "corner") {
      working.push(
        `Upper-left CORNER given (${ctx.f(ul.e)}, ${ctx.f(ul.n)}); the file needs the pixel centre, half a pixel along each image axis:`,
        `C = x0 + 0.5·(A + B) = ${ctx.f(ul.e)} + 0.5·(${ctx.f(A, 10)} + ${ctx.f(B, 10)}) = ${ctx.f(p.C, 10)}`,
        `F = y0 + 0.5·(D + E) = ${ctx.f(ul.n)} + 0.5·(${ctx.f(D, 10)} + ${ctx.f(E, 10)}) = ${ctx.f(p.F, 10)}`,
      );
    } else {
      working.push(`Upper-left PIXEL CENTRE given, so C = ${ctx.f(p.C, 10)} and F = ${ctx.f(p.F, 10)} are used as typed.`);
    }
  } else {
    const rows = splitRows(str(v, "wf"));
    if (rows.length === 0) throw new UserError("Paste the six world-file lines (A, D, B, E, C, F), one number per line.");
    const vals: number[] = [];
    rows.forEach((r) =>
      r.cells.forEach((c) => {
        vals.push(num(c, `World-file value ${vals.length + 1}`, `Line ${r.line}`));
      }),
    );
    p = worldFromLines(vals);
    working.push(`Read from the file: A = ${ctx.f(p.A, 10)}, D = ${ctx.f(p.D, 10)}, B = ${ctx.f(p.B, 10)}, E = ${ctx.f(p.E, 10)}, C = ${ctx.f(p.C, 10)}, F = ${ctx.f(p.F, 10)}`);
  }

  const d = describeWorld(p);
  const g = imageGeometry(p, width, height);
  working.push(
    `Determinant A·E − D·B = ${ctx.f(p.A, 10)}·${ctx.f(p.E, 10)} − ${ctx.f(p.D, 10)}·${ctx.f(p.B, 10)} = ${ctx.f(worldDet(p), 12)}`,
    `Pixel width = √(A² + D²) = ${ctx.f(d.pixelWidth, 10)};  pixel height = √(B² + E²) = ${ctx.f(d.pixelHeight, 10)}`,
    `Rotation of the image x-axis = atan2(D, A) = ${ctx.ang(d.rotationDeg)} (counter-clockwise from East)`,
    `Image corners are the OUTER corners of the outer pixels, at pixel coordinates −0.5 and (size − 0.5), because pixel centres are at whole numbers.`,
  );
  g.corners.forEach((c) =>
    working.push(
      `${c.name}: col = ${ctx.f(c.col, 1)}, row = ${ctx.f(c.row, 1)} → x' = ${ctx.f(p.A, 10)}·${ctx.f(c.col, 1)} + ${ctx.f(p.B, 10)}·${ctx.f(c.row, 1)} + ${ctx.f(p.C, 10)} = ${ctx.f(c.e)};  y' = ${ctx.f(c.n)}`,
    ),
  );

  // round trip: values -> six lines -> values, and map -> pixel -> map
  const lines = worldFileLines(p);
  const back = worldFromLines(lines);
  const lineDiff = Math.max(...worldFileLines(back).map((x, i) => Math.abs(x - lines[i])));
  let pixDiff = 0;
  g.corners.forEach((c) => {
    const [col, row] = mapToPixel(p, c.e, c.n);
    pixDiff = Math.max(pixDiff, Math.abs(col - c.col), Math.abs(row - c.row));
  });
  const [cc, rr] = mapToPixel(p, ...pixelToMap(p, width - 1, height - 1));
  pixDiff = Math.max(pixDiff, Math.abs(cc - (width - 1)), Math.abs(rr - (height - 1)));
  working.push(`Round trip: world-file lines read back differ by ${lineDiff.toExponential(2)}; map → pixel → map differs by ${pixDiff.toExponential(2)} pixel.`);

  const blocks: Block[] = [
    {
      kind: "table",
      title: "World file (six lines, dot as the decimal separator)",
      columns: ["Line", "Symbol", "Meaning", "Value"],
      rows: WF_ROWS.map((r, i) => [r[0], r[1], r[2], ctx.f(lines[i], 10)]),
      csvName: "world_file",
    },
    kv(
      [
        ["Pixel width", ctx.f(d.pixelWidth, 6)],
        ["Pixel height", ctx.f(d.pixelHeight, 6)],
        ["Rotation of image x-axis (counter-clockwise from East)", ctx.ang(d.rotationDeg)],
        ["Axes depart from a right angle by", ctx.ang(d.skewDeg)],
        ["Pixel area", ctx.f(d.pixelArea, 6)],
        ["Image size", `${width} × ${height} pixels`],
      ],
      "Image geometry",
    ),
    {
      kind: "table",
      title: "Image corners (outer corners of the outer pixels)",
      columns: ["Corner", "col", "row", "E", "N"],
      rows: g.corners.map((c) => [c.name, ctx.f(c.col, 1), ctx.f(c.row, 1), ctx.f(c.e), ctx.f(c.n)]),
      csvName: "image_corners",
    },
    kv(
      [
        ["Min Easting", ctx.f(g.minE)],
        ["Max Easting", ctx.f(g.maxE)],
        ["Min Northing", ctx.f(g.minN)],
        ["Max Northing", ctx.f(g.maxN)],
        ["Extent in Easting", ctx.f(g.maxE - g.minE)],
        ["Extent in Northing", ctx.f(g.maxN - g.minN)],
        ["Image centre", `${ctx.f(g.centre[0])}, ${ctx.f(g.centre[1])}`],
        ["Ground area covered", ctx.f(g.area)],
      ],
      "Extent (bounding box of the image)",
    ),
    {
      kind: "checks",
      items: [
        { label: "Round trip: the six lines read back unchanged", pass: lineDiff < 1e-9 },
        { label: "Round trip: map → pixel → map agrees to 1e-6 pixel", pass: pixDiff < 1e-6, detail: `${pixDiff.toExponential(2)} pixel` },
      ],
    },
  ];
  if (d.flipped) {
    blocks.push(note("A·E − D·B is positive, so the image is stored upside down or mirrored. A normal north-up image has a NEGATIVE y pixel size (E). Check the sign of E.", "warn"));
  }
  if (d.rotationDeg !== 0 && (p.D !== 0 || p.B !== 0)) {
    blocks.push(note("The image is rotated, so A and E are not the pixel sizes; use the pixel width and height above. The extent is the bounding box of the rotated image.", "info"));
  }
  const plot: PlotData = {
    polys: [{ pts: g.corners.map((c) => [c.e, c.n] as [number, number]), closed: true }],
    points: [
      { e: g.corners[0].e, n: g.corners[0].n, label: "UL" },
      { e: g.corners[2].e, n: g.corners[2].n, label: "LR" },
    ],
  };
  blocks.push({ kind: "plot", title: "Image footprint (x = Easting, y = Northing)", data: plot });
  return { blocks, working };
}

const worldFile: Calculator = {
  id: "world-file",
  group: GROUP,
  title: "World file (.jgw / .tfw / .pgw)",
  hint: "Make the six world-file lines for an image, or read a world file back into pixel size, rotation, corners and extent.",
  keywords: "worldfile world file jgw tfw pgw wld esri georeference raster image pixel size rotation extent corner orthophoto",
  fields: [
    {
      key: "mode",
      label: "Direction",
      type: "select",
      options: [
        { value: "forward", label: "Values → world file" },
        { value: "reverse", label: "World file → values" },
      ],
    },
    { key: "px", label: "Pixel size in x, A (map units per pixel)", type: "text", half: true, showIf: (v) => v.mode === "forward" },
    { key: "py", label: "Pixel size in y, E (negative for a north-up image)", type: "text", half: true, showIf: (v) => v.mode === "forward" },
    { key: "rotD", label: "Rotation term D (0 for a north-up image)", type: "text", half: true, showIf: (v) => v.mode === "forward" },
    { key: "rotB", label: "Rotation term B (0 for a north-up image)", type: "text", half: true, showIf: (v) => v.mode === "forward" },
    { key: "ul", label: "Upper-left coordinates: Easting, Northing", type: "text", placeholder: "555000.000, 713500.000", showIf: (v) => v.mode === "forward" },
    {
      key: "origin",
      label: "The upper-left coordinates above are of",
      type: "select",
      options: [
        { value: "centre", label: "the centre of the upper-left pixel (what the file stores)" },
        { value: "corner", label: "the outer upper-left corner of the image (half a pixel is added)" },
      ],
      showIf: (v) => v.mode === "forward",
    },
    {
      key: "wf",
      label: "World file: six numbers, one per line, in the order A, D, B, E, C, F",
      type: "textarea",
      rows: 6,
      columns: [{ name: "Value", kind: "number" }],
      showIf: (v) => v.mode === "reverse",
    },
    { key: "imgW", label: "Image width (pixels)", type: "text", half: true },
    { key: "imgH", label: "Image height (pixels)", type: "text", half: true },
  ],
  example: {
    mode: "forward",
    px: "0.05",
    py: "-0.05",
    rotD: "0",
    rotB: "0",
    ul: "555000.000, 713500.000",
    origin: "centre",
    wf: "0.05\n0\n0\n-0.05\n555000.000\n713500.000",
    imgW: "6000",
    imgH: "4000",
  },
  compute: worldFileCalc,
};

/* ================================================================== georef-fit */

const MODELS: Record<string, { order: PolyOrder; name: string }> = {
  affine: { order: 1, name: "2D affine (6 parameters)" },
  poly1: { order: 1, name: "Polynomial, order 1" },
  poly2: { order: 2, name: "Polynomial, order 2" },
  poly3: { order: 3, name: "Polynomial, order 3" },
};

function parseGcps(text: string): GcpPoint[] {
  const rows = splitRows(text);
  if (rows.length === 0) throw new UserError("Enter the control points, one per line: name, col, row, E, N.");
  return rows.map((r) => {
    const lbl = `Line ${r.line}`;
    if (r.cells.length < 5) {
      throw new UserError(`${lbl}: each control point needs name, col, row, E, N separated by commas (for example: GCP1, 250, 300, 555012.512, 713484.992).`);
    }
    return {
      name: r.cells[0],
      col: num(r.cells[1], "Column", lbl),
      row: num(r.cells[2], "Row", lbl),
      e: num(r.cells[3], "Easting", lbl),
      n: num(r.cells[4], "Northing", lbl),
      line: r.line,
    };
  });
}

function niceScale(raw: number): number {
  const p10 = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p10;
  return p10 * (m >= 5 ? 5 : m >= 2 ? 2 : 1);
}

function georefFitCalc(v: Values, ctx: Ctx) {
  const modelKey = str(v, "model");
  const model = MODELS[modelKey];
  if (!model) throw new UserError("Choose a model: 2D affine or polynomial order 1, 2 or 3.");
  const pixelRef = str(v, "pixref");
  if (pixelRef !== "centre" && pixelRef !== "corner") throw new UserError("Choose what the pixel coordinates 0, 0 refer to (pixel centre or image corner).");
  const pts = parseGcps(str(v, "pts"));
  const n = pts.length;
  const need = minPoints(model.order);
  const fit = fitPolynomial(pts, model.order);
  const p = need;
  const isAffine = model.order === 1;

  const working: string[] = [
    `Model: ${model.name}. E = Σ aᵢⱼ·col^i·row^j and N = Σ bᵢⱼ·col^i·row^j over all terms with i + j ≤ ${model.order} (${p} terms per axis).`,
    `Points: ${n}. Unknowns: ${2 * p}. Redundancy r = 2·(${n} − ${p}) = ${fit.dof}.`,
    `Centring: col0 = mean(col) = ${ctx.f(fit.centreCol, 6)}, row0 = mean(row) = ${ctx.f(fit.centreRow, 6)}; scale s = largest |offset| = ${ctx.f(fit.scale, 6)} pixels.`,
    `Fit in u = (col − col0)/s, v = (row − row0)/s with Householder QR (least squares), once for E and once for N.`,
    `Coefficients are then converted back to the original col, row by expanding the powers of (col − col0) and (row − row0).`,
    `Residual = computed − given, for E and N. Horizontal residual = √(vE² + vN²).`,
  ];
  pts.forEach((q, k) => {
    const r = fit.residuals[k];
    working.push(
      `${q.name}: computed (${ctx.f(fit.fitted[k].e)}, ${ctx.f(fit.fitted[k].n)}) − given (${ctx.f(q.e)}, ${ctx.f(q.n)}) = vE ${fr(r.vE, ctx, 4)}, vN ${fr(r.vN, ctx, 4)}`,
    );
  });
  const sumsq = fit.residuals.reduce((s, r) => s + r.vE * r.vE + r.vN * r.vN, 0);
  working.push(
    `RMSE_r = √(Σ(vE² + vN²)/n) = √(${ctx.f(sumsq, 8)}/${n}) = ${ctx.f(fit.rmseR, 4)}  (this is the figure most GIS software reports)`,
    fit.sigma0 !== undefined
      ? `σ0 = √(Σ(vE² + vN²)/r) = √(${ctx.f(sumsq, 8)}/${fit.dof}) = ${ctx.f(fit.sigma0, 4)}  (uses the redundancy, so it is not made too small by the fit)`
      : "σ0 cannot be computed because there is no redundancy.",
  );

  const blocks: Block[] = [];
  if (fit.dof === 0) {
    blocks.push(note(`There is no redundancy: ${n} points for ${p} unknowns per axis. The fit passes exactly through every point, so the residuals are zero and say nothing about accuracy. Add more control points.`, "warn"));
  }
  const worst = pts[fit.worst];
  const wr = fit.residuals[fit.worst];
  blocks.push(
    kv(
      [
        ["Model", model.name],
        ["Control points", String(n)],
        ["Unknowns / redundancy", `${2 * p} / ${fit.dof}`],
        ["RMSE E", ctx.f(fit.rmseE, 4)],
        ["RMSE N", ctx.f(fit.rmseN, 4)],
        ["RMSE (horizontal)", ctx.f(fit.rmseR, 4)],
        ["σ0 (from redundancy)", fit.sigma0 === undefined ? "not available (no redundancy)" : ctx.f(fit.sigma0, 4)],
        ["Worst point", `${worst.name} (${ctx.f(wr.vR, 4)})`],
      ],
      "Fit summary",
    ),
    kv(
      [
        ["col0 (mean column)", ctx.f(fit.centreCol, 6)],
        ["row0 (mean row)", ctx.f(fit.centreRow, 6)],
        ["Scale s (pixels)", ctx.f(fit.scale, 6)],
      ],
      "Centring used to keep the fit well conditioned (coefficients below are for the ORIGINAL col, row)",
    ),
    {
      kind: "table",
      title: `Coefficients (pixel coordinates ${pixelRef === "centre" ? "0,0 = centre of the upper-left pixel" : "0,0 = outer corner of the image"})`,
      columns: ["Term", "E coefficient", "N coefficient"],
      rows: fit.terms.map(([i, j], k) => [termName(i, j), coef(fit.coefE[k], ctx), coef(fit.coefN[k], ctx)]),
      csvName: "georef_coefficients",
    },
    {
      kind: "table",
      title: "Residuals (computed − given)",
      columns: ["Point", "col", "row", "E given", "N given", "vE", "vN", "Horizontal", "Flag"],
      rows: pts.map((q, k) => [
        q.name,
        ctx.f(q.col, 2),
        ctx.f(q.row, 2),
        ctx.f(q.e),
        ctx.f(q.n),
        fr(fit.residuals[k].vE, ctx, 4),
        fr(fit.residuals[k].vN, ctx, 4),
        fr(fit.residuals[k].vR, ctx, 4),
        k === fit.worst && fit.dof > 0 ? "◄ worst" : "",
      ]),
      csvName: "georef_residuals",
    },
  );

  if (isAffine) {
    const w = affineWorld(fit, pixelRef);
    const d = describeWorld(w);
    const [a0, a1, a2] = fit.coefE;
    const [b0, b1, b2] = fit.coefN;
    const det = a1 * b2 - a2 * b1;
    if (!(Math.abs(det) > 1e-18)) {
      throw new UserError("The fitted transformation has no area scale, so it cannot be inverted. Check that the Easting and Northing values vary over the control points.");
    }
    const inv = {
      c1: b2 / det,
      c2: -a2 / det,
      c0: (-b2 * a0 + a2 * b0) / det,
      r1: -b1 / det,
      r2: a1 / det,
      r0: (b1 * a0 - a1 * b0) / det,
    };
    let invDiff = 0;
    pts.forEach((q, k) => {
      const f = fit.fitted[k];
      invDiff = Math.max(invDiff, Math.abs(inv.c1 * f.e + inv.c2 * f.n + inv.c0 - q.col), Math.abs(inv.r1 * f.e + inv.r2 * f.n + inv.r0 - q.row));
    });
    const wl = worldFileLines(w);
    working.push(
      `Affine: E = a0 + a1·col + a2·row = ${coef(a0, ctx)} + ${coef(a1, ctx)}·col + ${coef(a2, ctx)}·row`,
      `        N = b0 + b1·col + b2·row = ${coef(b0, ctx)} + ${coef(b1, ctx)}·col + ${coef(b2, ctx)}·row`,
      `World file: A = a1, D = b1, B = a2, E = b2; C and F are the map position of the CENTRE of the upper-left pixel${pixelRef === "corner" ? " (your 0,0 is the corner, so C = a0 + 0.5·(a1 + a2), F = b0 + 0.5·(b1 + b2))" : " (your 0,0 is already the pixel centre, so C = a0, F = b0)"}.`,
      `Inverse: det = a1·b2 − a2·b1 = ${coef(det, ctx)}; col = (b2·(E − a0) − a2·(N − b0))/det; row = (−b1·(E − a0) + a1·(N − b0))/det.`,
    );
    blocks.push(
      {
        kind: "table",
        title: "World-file parameters of the fit (.jgw / .tfw / .pgw, six lines)",
        columns: ["Line", "Symbol", "Value"],
        rows: [
          ["1", "A", ctx.f(wl[0], 10)],
          ["2", "D", ctx.f(wl[1], 10)],
          ["3", "B", ctx.f(wl[2], 10)],
          ["4", "E", ctx.f(wl[3], 10)],
          ["5", "C", ctx.f(wl[4], 10)],
          ["6", "F", ctx.f(wl[5], 10)],
        ],
        csvName: "georef_world_file",
      },
      kv(
        [
          ["Pixel width", ctx.f(d.pixelWidth, 6)],
          ["Pixel height", ctx.f(d.pixelHeight, 6)],
          ["Rotation of image x-axis (counter-clockwise from East)", ctx.ang(d.rotationDeg)],
          ["Axes depart from a right angle by", ctx.ang(d.skewDeg)],
        ],
        "Affine geometry",
      ),
      {
        kind: "table",
        title: "Inverse (map → pixel), in your pixel coordinates: col = c1·E + c2·N + c0, row = r1·E + r2·N + r0",
        columns: ["Coefficient", "col", "row"],
        rows: [
          ["E", coef(inv.c1, ctx), coef(inv.r1, ctx)],
          ["N", coef(inv.c2, ctx), coef(inv.r2, ctx)],
          ["constant", coef(inv.c0, ctx), coef(inv.r0, ctx)],
        ],
        csvName: "georef_inverse",
      },
      {
        kind: "checks",
        items: [{ label: "Inverse reproduces every control-point pixel to 1e-6 pixel", pass: invDiff < 1e-6, detail: `${invDiff.toExponential(2)} pixel` }],
      },
    );
    if (d.flipped) blocks.push(note("The fitted transformation is mirrored (the y pixel size is positive). Check that rows are counted downward from the top of the image and that Northing increases upward.", "warn"));
  } else {
    working.push("A world file holds only six affine values, so it is shown for the affine model only.");
  }

  // plot: control points and residual vectors
  const es = pts.map((q) => q.e);
  const ns = pts.map((q) => q.n);
  const extent = Math.max(Math.max(...es) - Math.min(...es), Math.max(...ns) - Math.min(...ns)) || 1;
  const maxR = wr.vR;
  const K = maxR > 0 ? niceScale((0.12 * extent) / maxR) : 1;
  const plot: PlotData = {
    points: pts.map((q) => ({ e: q.e, n: q.n, label: q.name })),
    polys:
      maxR > 0
        ? pts.map((q, k) => ({ pts: [[q.e, q.n], [q.e + K * fit.residuals[k].vE, q.n + K * fit.residuals[k].vN]] as [number, number][] }))
        : [],
  };
  blocks.push({
    kind: "plot",
    title: `Control points with residual vectors ×${ctx.f(K, 0)} (x = Easting, y = Northing)`,
    data: plot,
  });
  return { blocks, working };
}

const georefFit: Calculator = {
  id: "georef-fit",
  group: GROUP,
  title: "Georeferencing from control points",
  hint: "Fit an affine or polynomial transformation from image pixels to map coordinates and see the residual at every control point.",
  keywords: "georeference georeferencing gcp ground control points polynomial affine rectify warp rubber sheet rmse residual world file scanned map",
  fields: [
    {
      key: "pts",
      label: "Control points: name, col, row, E, N (one per line)",
      type: "textarea",
      rows: 9,
      importColumns: ["name", "col", "row", "E", "N"],
    },
    {
      key: "model",
      label: "Model",
      type: "select",
      options: [
        { value: "affine", label: "2D affine (needs 3 points)" },
        { value: "poly1", label: "Polynomial order 1 (needs 3 points)" },
        { value: "poly2", label: "Polynomial order 2 (needs 6 points)" },
        { value: "poly3", label: "Polynomial order 3 (needs 10 points)" },
      ],
    },
    {
      key: "pixref",
      label: "Pixel coordinates 0, 0 are at",
      type: "select",
      options: [
        { value: "centre", label: "the centre of the upper-left pixel (world-file style)" },
        { value: "corner", label: "the outer upper-left corner of the image (half a pixel added)" },
      ],
    },
  ],
  example: {
    pts: [
      "GCP1, 250, 300, 555012.512, 713484.992",
      "GCP2, 5750, 280, 555287.491, 713486.015",
      "GCP3, 5800, 3700, 555290.006, 713314.987",
      "GCP4, 300, 3750, 555014.985, 713312.510",
      "GCP5, 3000, 2000, 555150.014, 713399.994",
      "GCP6, 1500, 1000, 555074.996, 713450.011",
      "GCP7, 4500, 1200, 555225.003, 713439.982",
      "GCP8, 2400, 3300, 555119.990, 713335.006",
    ].join("\n"),
    model: "affine",
    pixref: "centre",
  },
  compute: georefFitCalc,
};

/* ================================================================== lidar-density */

function lidarCalc(v: Values, ctx: Ctx) {
  const height = reqNum(v, "h", "Flying height above ground");
  const fov = parseAng(str(v, "fov"), "Scan field of view");
  const prrK = reqNum(v, "prr", "Pulse repetition rate");
  const speed = reqNum(v, "speed", "Aircraft speed");
  const ov = reqNum(v, "overlap", "Side overlap");
  const div = optNum(v, "div");
  if (str(v, "div") !== "" && div === undefined) throw new UserError(`Beam divergence "${str(v, "div")}" is not a number. Leave it blank if unknown.`);
  const r = lidarPlan({ height, fovDeg: fov, prrHz: prrK * 1000, speed, overlapPct: ov, divergenceMrad: div });

  const working = [
    "Assumptions: single return per pulse, scan pattern uniform across the swath (real scanners put more points at the swath edges), flat terrain, constant speed and height.",
    `Swath = 2·H·tan(FOV/2) = 2·${ctx.f(height)}·tan(${ctx.ang(fov)}/2) = ${ctx.f(r.swath)} m`,
    `Effective swath = swath·(1 − overlap/100) = ${ctx.f(r.swath)}·(1 − ${ctx.f(ov, 1)}/100) = ${ctx.f(r.effectiveSwath)} m  (this is also the flight-line spacing)`,
    `Density, one pass = PRR/(speed·swath) = ${ctx.f(prrK * 1000, 0)}/(${ctx.f(speed)}·${ctx.f(r.swath)}) = ${ctx.f(r.densitySingle)} points/m²`,
    `Density with overlap = PRR/(speed·effective swath) = ${ctx.f(prrK * 1000, 0)}/(${ctx.f(speed)}·${ctx.f(r.effectiveSwath)}) = ${ctx.f(r.densityOverlap)} points/m²`,
    `Average spacing = 1/√density: one pass 1/√${ctx.f(r.densitySingle)} = ${ctx.f(r.spacingSingle)} m;  with overlap 1/√${ctx.f(r.densityOverlap)} = ${ctx.f(r.spacingOverlap)} m`,
    r.footprint === undefined
      ? "Footprint: no beam divergence given, so it is not calculated."
      : `Footprint diameter = H·divergence = ${ctx.f(height)}·${ctx.f(div as number, 3)}/1000 = ${ctx.f(r.footprint, 4)} m  (at nadir, small-angle form)`,
  ];
  const rows: [string, string][] = [
    ["Swath width", ctx.f(r.swath)],
    ["Effective swath (after overlap) = flight-line spacing", ctx.f(r.effectiveSwath)],
    ["Point density, one pass (points/m²)", ctx.f(r.densitySingle)],
    ["Point density with overlap (points/m²)", ctx.f(r.densityOverlap)],
    ["Average point spacing, one pass", ctx.f(r.spacingSingle)],
    ["Average point spacing with overlap", ctx.f(r.spacingOverlap)],
    ["Laser footprint diameter", r.footprint === undefined ? "not calculated (no divergence given)" : ctx.f(r.footprint, 4)],
  ];
  const blocks: Block[] = [
    kv(rows, "LiDAR plan"),
    note("Assumes one return per pulse and a uniform scan pattern. Real densities vary across the swath and with terrain, so treat these as planning figures.", "info"),
  ];
  const half = r.swath / 2;
  blocks.push({
    kind: "plot",
    title: "Swath cross-section (x = distance across track in m, y = height above ground in m)",
    data: {
      polys: [
        { pts: [[-half, 0], [half, 0]] },
        { pts: [[0, height], [-half, 0]], dashed: true },
        { pts: [[0, height], [half, 0]], dashed: true },
      ],
      points: [{ e: 0, n: height, label: "Sensor" }],
    },
  });
  return { blocks, working };
}

const lidarDensity: Calculator = {
  id: "lidar-density",
  group: GROUP,
  title: "LiDAR point density and swath",
  hint: "Plan an airborne LiDAR flight: swath, flight-line spacing, point density, point spacing and laser footprint.",
  keywords: "lidar als airborne laser scanning point density swath footprint spacing pulse repetition rate prr overlap uav drone points per square metre",
  fields: [
    { key: "h", label: "Flying height above ground (m)", type: "text", half: true },
    { key: "fov", label: "Scan field of view, full angle (degrees)", type: "text", half: true },
    { key: "prr", label: "Pulse repetition rate (kHz)", type: "text", half: true },
    { key: "speed", label: "Aircraft speed (m/s)", type: "text", half: true },
    { key: "overlap", label: "Side overlap (%)", type: "text", half: true },
    { key: "div", label: "Beam divergence, full angle (mrad), optional", type: "text", half: true },
  ],
  example: { h: "120", fov: "60", prr: "240", speed: "20", overlap: "30", div: "0.5" },
  compute: lidarCalc,
};

export const PHOTO_B_CALCULATORS: Calculator[] = [worldFile, georefFit, lidarDensity];
