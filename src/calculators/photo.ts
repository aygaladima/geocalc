// Module L: Photogrammetry, UAV & remote sensing calculators.
// Calculators are plain data objects; the maths lives in src/lib/photo.ts and src/lib/remote.ts.
import { UserError } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import {
  elevationFromParallax,
  flightPlan,
  heightFromDisplacement,
  heightFromParallaxDifference,
  reliefDisplacement,
  scaleDenominator,
} from "../lib/photo";
import {
  EVI_C1,
  EVI_C2,
  EVI_G,
  EVI_L,
  confusionStats,
  dnToRadiance,
  earthSunDistance,
  evi,
  ndvi,
  ndwi,
  savi,
  toaReflectance,
} from "../lib/remote";
import { kv, note, reqNum, str } from "./helpers";
import type { Block, Calculator, Ctx, Values } from "./types";

const GROUP = "Photogrammetry, UAV & remote sensing";

/** Required number, finite. */
function rn(v: Values, k: string, label: string): number {
  const x = reqNum(v, k, label);
  if (!Number.isFinite(x)) throw new UserError(`${label} is too large to use. Enter a normal number.`);
  return x;
}

/** Required number, greater than zero. */
function pos(v: Values, k: string, label: string): number {
  const x = rn(v, k, label);
  if (!(x > 0)) throw new UserError(`${label} must be greater than 0.`);
  return x;
}

/** Optional number: blank gives undefined, anything else must be a number. */
function opt(v: Values, k: string, label: string): number | undefined {
  if (str(v, k) === "") return undefined;
  return rn(v, k, label);
}

const pct = (x: number | null, ctx: Ctx) => (x === null ? "n/a" : ctx.f(x * 100));
const idx = (x: number | null, ctx: Ctx) => (x === null ? "n/a" : ctx.f(x));

// ---------------------------------------------------------------------------
// uav-flight-plan
// ---------------------------------------------------------------------------

const uavFlightPlan: Calculator = {
  id: "uav-flight-plan",
  group: GROUP,
  title: "UAV flight plan",
  hint: "Work out GSD, photo spacing, strips, photo count and flight time for a drone mapping block.",
  keywords: "uav drone gsd flight plan overlap strips photos mapping footprint gcp camera",
  fields: [
    { key: "sensor_w", label: "Sensor width, across the flight direction (mm)", type: "text", half: true },
    { key: "sensor_h", label: "Sensor height, along the flight direction (mm)", type: "text", half: true },
    { key: "img_w", label: "Image width (pixels)", type: "text", half: true },
    { key: "img_h", label: "Image height (pixels)", type: "text", half: true },
    { key: "focal", label: "Focal length (mm)", type: "text", half: true },
    {
      key: "mode",
      label: "Plan from",
      type: "select",
      options: [
        { value: "height", label: "Flying height above ground" },
        { value: "gsd", label: "Target GSD" },
      ],
      half: true,
    },
    { key: "height", label: "Flying height above ground (m)", type: "text", showIf: (v) => v.mode !== "gsd" },
    { key: "gsd", label: "Target GSD (cm/pixel)", type: "text", showIf: (v) => v.mode === "gsd" },
    { key: "fwd", label: "Forward overlap (%)", type: "text", half: true },
    { key: "side", label: "Side overlap (%)", type: "text", half: true },
    { key: "length", label: "Area length, the strips run along it (m)", type: "text", half: true },
    { key: "width", label: "Area width (m)", type: "text", half: true },
    { key: "speed", label: "Flight speed (m/s)", type: "text", half: true },
    { key: "turn", label: "Turn time per strip (s)", type: "text", half: true },
    { key: "gcp", label: "GCP spacing (m), 0 or blank for none", type: "text", half: true },
  ],
  example: {
    sensor_w: "13.2",
    sensor_h: "8.8",
    img_w: "5472",
    img_h: "3648",
    focal: "8.8",
    mode: "height",
    height: "100",
    gsd: "2.5",
    fwd: "80",
    side: "70",
    length: "500",
    width: "300",
    speed: "8",
    turn: "15",
    gcp: "100",
  },
  compute(v, ctx) {
    const mode = str(v, "mode") === "gsd" ? "gsd" : "height";
    const inp = {
      sensorWmm: pos(v, "sensor_w", "Sensor width"),
      sensorHmm: pos(v, "sensor_h", "Sensor height"),
      imgW: pos(v, "img_w", "Image width"),
      imgH: pos(v, "img_h", "Image height"),
      focalMm: pos(v, "focal", "Focal length"),
      mode: mode as "height" | "gsd",
      heightM: mode === "height" ? pos(v, "height", "Flying height") : undefined,
      gsdCm: mode === "gsd" ? pos(v, "gsd", "Target GSD") : undefined,
      forwardPct: rn(v, "fwd", "Forward overlap"),
      sidePct: rn(v, "side", "Side overlap"),
      lengthM: pos(v, "length", "Area length"),
      widthM: pos(v, "width", "Area width"),
      speed: pos(v, "speed", "Flight speed"),
      turnS: rn(v, "turn", "Turn time"),
      gcpSpacingM: opt(v, "gcp", "GCP spacing") ?? 0,
    };
    const p = flightPlan(inp);
    const f = ctx.f;
    const t = p.flightTimeS;

    const blocks: Block[] = [
      kv(
        [
          ["Pixel pitch across / along", `${f(p.pixelWum)} / ${f(p.pixelHum)} µm`],
          ["Flying height above ground", `${f(p.heightM)} m` + (mode === "gsd" ? " (from target GSD)" : "")],
          ["GSD across the flight direction", `${f(p.gsdAcrossCm)} cm/pixel`],
          ["GSD along the flight direction", `${f(p.gsdAlongCm)} cm/pixel`],
          ["Worse of the two GSDs", `${f(p.gsdWorstCm)} cm/pixel`],
        ],
        "Image scale"
      ),
      kv(
        [
          ["Ground footprint along the flight direction", `${f(p.footAlong)} m`],
          ["Ground footprint across the flight direction", `${f(p.footAcross)} m`],
          ["Photo base (distance between photos)", `${f(p.base)} m`],
          ["Line spacing (distance between strips)", `${f(p.lineSpacing)} m`],
          ["Photo interval", `${f(p.base)} m = ${f(p.intervalS)} s at ${f(inp.speed)} m/s`],
        ],
        "Footprint and spacing"
      ),
      kv(
        [
          ["Photos per strip", String(p.photosPerStrip)],
          ["Number of strips", String(p.strips)],
          ["Total photos", String(p.totalPhotos)],
          ["Length flown per strip (first to last photo)", `${f(p.stripFlownM)} m`],
          ["Flight time (strips + turns)", `${f(t, 1)} s = ${f(t / 60, 1)} min`],
          [
            "GCPs for a regular grid",
            inp.gcpSpacingM > 0 ? `${p.gcpCols} × ${p.gcpRows} = ${p.gcpTotal} at ${f(inp.gcpSpacingM)} m spacing` : "not requested",
          ],
        ],
        "Mission"
      ),
    ];
    if (p.intervalS < 2) {
      blocks.push(note(`The photo interval is ${f(p.intervalS)} s, which is shorter than 2 s. Check your camera can trigger this fast, or fly slower, or lower the forward overlap.`, "warn"));
    }
    blocks.push({
      kind: "plot",
      title: "Strips and photo centres (east = along the area length, north = across it, metres)",
      data: {
        polys: [
          { pts: [[0, 0], [inp.lengthM, 0], [inp.lengthM, inp.widthM], [0, inp.widthM]], closed: true },
          ...p.stripLines.map((l) => ({ pts: l, dashed: true })),
        ],
        points: p.centres.map(([e, n]) => ({ e, n })),
      },
    });

    const working = [
      "Convention: sensor width and image width lie ACROSS the flight direction; sensor height and image height lie ALONG it. Strips run along the area length.",
      `Pixel pitch across = ${f(inp.sensorWmm)} mm / ${inp.imgW} px = ${f(p.pixelWum)} µm; along = ${f(inp.sensorHmm)} mm / ${inp.imgH} px = ${f(p.pixelHum)} µm`,
      mode === "gsd"
        ? `Flying height H = GSD × f / pixel pitch (larger pitch) = ${f(inp.gsdCm! / 100, 5)} m × ${f(inp.focalMm)} mm / ${f(Math.max(p.pixelWum, p.pixelHum) / 1000, 6)} mm = ${f(p.heightM)} m`
        : `Flying height H = ${f(p.heightM)} m (given)`,
      `GSD across = H × pixel pitch / f = ${f(p.heightM)} × ${f(p.pixelWum / 1000, 6)} / ${f(inp.focalMm)} = ${f(p.gsdAcrossCm / 100, 5)} m = ${f(p.gsdAcrossCm)} cm`,
      `GSD along = ${f(p.heightM)} × ${f(p.pixelHum / 1000, 6)} / ${f(inp.focalMm)} = ${f(p.gsdAlongCm / 100, 5)} m = ${f(p.gsdAlongCm)} cm; worse = ${f(p.gsdWorstCm)} cm/pixel`,
      `Footprint across = H × sensor width / f = ${f(p.heightM)} × ${f(inp.sensorWmm)} / ${f(inp.focalMm)} = ${f(p.footAcross)} m`,
      `Footprint along = H × sensor height / f = ${f(p.heightM)} × ${f(inp.sensorHmm)} / ${f(inp.focalMm)} = ${f(p.footAlong)} m`,
      `Photo base = footprint along × (1 − forward) = ${f(p.footAlong)} × (1 − ${f(inp.forwardPct / 100)}) = ${f(p.base)} m`,
      `Line spacing = footprint across × (1 − side) = ${f(p.footAcross)} × (1 − ${f(inp.sidePct / 100)}) = ${f(p.lineSpacing)} m`,
      `Photo interval = base / speed = ${f(p.base)} / ${f(inp.speed)} = ${f(p.intervalS)} s`,
      `Photos per strip = ceil((length − footprint along) / base) + 1 = ceil((${f(inp.lengthM)} − ${f(p.footAlong)}) / ${f(p.base)}) + 1 = ${p.photosPerStrip} (1 if one footprint already covers the length)`,
      `Strips = ceil((width − footprint across) / line spacing) + 1 = ceil((${f(inp.widthM)} − ${f(p.footAcross)}) / ${f(p.lineSpacing)}) + 1 = ${p.strips}`,
      `Total photos = ${p.photosPerStrip} × ${p.strips} = ${p.totalPhotos}. The first photo centre is half a footprint inside the area edge, so the whole area is covered.`,
      `Flight time = strips × (strip length / speed) + (strips − 1) × turn = ${p.strips} × (${f(p.stripFlownM)} / ${f(inp.speed)}) + ${p.strips - 1} × ${f(inp.turnS)} = ${f(t, 1)} s`,
      inp.gcpSpacingM > 0
        ? `GCP grid = (ceil(length / spacing) + 1) × (ceil(width / spacing) + 1) = ${p.gcpCols} × ${p.gcpRows} = ${p.gcpTotal}`
        : "GCP grid: no spacing given.",
    ];
    return { blocks, working };
  },
};

// ---------------------------------------------------------------------------
// photo-scale-relief
// ---------------------------------------------------------------------------

const TASK_SCALE = "scale";
const TASK_RELIEF_D = "relief_d";
const TASK_RELIEF_H = "relief_h";
const TASK_PAR_OBJ = "parallax_obj";
const TASK_PAR_PTS = "parallax_pts";

const photoScaleRelief: Calculator = {
  id: "photo-scale-relief",
  group: GROUP,
  title: "Photo scale, relief displacement & parallax",
  hint: "Scale of a vertical aerial photo, relief displacement, and heights from displacement or parallax.",
  keywords: "photo scale relief displacement parallax object height vertical aerial photograph flying height focal length stereo",
  fields: [
    {
      key: "task",
      label: "Task",
      type: "select",
      options: [
        { value: TASK_SCALE, label: "1. Photo scale (flat ground and at terrain height)" },
        { value: TASK_RELIEF_D, label: "2a. Relief displacement from object height" },
        { value: TASK_RELIEF_H, label: "2b. Object height from relief displacement" },
        { value: TASK_PAR_OBJ, label: "3a. Object height from parallax difference" },
        { value: TASK_PAR_PTS, label: "3b. Elevations and height difference from parallax" },
      ],
    },
    { key: "f_mm", label: "Focal length (mm)", type: "text", showIf: (v) => v.task === TASK_SCALE || v.task === TASK_PAR_PTS, half: true },
    { key: "H_m", label: "Flying height above datum (m)", type: "text", showIf: (v) => v.task === TASK_SCALE, half: true },
    { key: "h_m", label: "Terrain elevation above datum (m)", type: "text", showIf: (v) => v.task === TASK_SCALE, half: true },
    { key: "meas_mm", label: "Distance measured on the photo (mm), optional", type: "text", showIf: (v) => v.task === TASK_SCALE, half: true },
    { key: "relH_m", label: "Flying height above the base of the object (m)", type: "text", showIf: (v) => v.task === TASK_RELIEF_D || v.task === TASK_RELIEF_H, half: true },
    { key: "r_mm", label: "Radial distance r from the nadir to the top of the object (mm)", type: "text", showIf: (v) => v.task === TASK_RELIEF_D || v.task === TASK_RELIEF_H, half: true },
    { key: "hobj_m", label: "Object height h (m)", type: "text", showIf: (v) => v.task === TASK_RELIEF_D, half: true },
    { key: "d_mm", label: "Measured relief displacement d (mm)", type: "text", showIf: (v) => v.task === TASK_RELIEF_H, half: true },
    { key: "pH_m", label: "Flying height above the base of the object (m)", type: "text", showIf: (v) => v.task === TASK_PAR_OBJ, half: true },
    { key: "pbase_mm", label: "Parallax at the base of the object (mm)", type: "text", showIf: (v) => v.task === TASK_PAR_OBJ, half: true },
    { key: "dp_mm", label: "Parallax difference, top minus base (mm)", type: "text", showIf: (v) => v.task === TASK_PAR_OBJ, half: true },
    { key: "ptH_m", label: "Flying height above datum (m)", type: "text", showIf: (v) => v.task === TASK_PAR_PTS, half: true },
    { key: "B_m", label: "Air base B between the two exposures (m)", type: "text", showIf: (v) => v.task === TASK_PAR_PTS, half: true },
    { key: "pa_mm", label: "Parallax of point A (mm)", type: "text", showIf: (v) => v.task === TASK_PAR_PTS, half: true },
    { key: "pb_mm", label: "Parallax of point B (mm)", type: "text", showIf: (v) => v.task === TASK_PAR_PTS, half: true },
  ],
  example: {
    task: TASK_SCALE,
    f_mm: "152",
    H_m: "1500",
    h_m: "300",
    meas_mm: "84.5",
    relH_m: "1200",
    r_mm: "95",
    hobj_m: "45",
    d_mm: "3.5625",
    pH_m: "1500",
    pbase_mm: "88",
    dp_mm: "1.7",
    ptH_m: "1800",
    B_m: "800",
    pa_mm: "90",
    pb_mm: "91.5",
  },
  compute(v, ctx) {
    const f = ctx.f;
    const task = str(v, "task");
    const blocks: Block[] = [];
    let working: string[] = [];

    if (task === TASK_SCALE) {
      const fm = pos(v, "f_mm", "Focal length");
      const H = pos(v, "H_m", "Flying height above datum");
      const h = rn(v, "h_m", "Terrain elevation");
      const meas = opt(v, "meas_mm", "Measured photo distance");
      if (!(H > h)) throw new UserError(`The flying height (${f(H)} m) must be larger than the terrain elevation (${f(h)} m). The camera cannot be below the ground.`);
      const nFlat = scaleDenominator(fm, H);
      const nTer = scaleDenominator(fm, H - h);
      const rows: [string, string][] = [
        ["Scale if the ground were flat at datum, f / H", `1 : ${f(nFlat, 1)}  (S = ${(fm / (H * 1000)).toPrecision(6)})`],
        ["Scale at terrain height h, f / (H − h)", `1 : ${f(nTer, 1)}  (S = ${(fm / ((H - h) * 1000)).toPrecision(6)})`],
        ["Flying height above the terrain point, H − h", `${f(H - h)} m`],
      ];
      if (meas !== undefined) {
        if (meas < 0) throw new UserError("The distance measured on the photo cannot be negative.");
        rows.push(["Ground distance at terrain height", `${f((meas / 1000) * nTer)} m`]);
        rows.push(["Ground distance at datum scale", `${f((meas / 1000) * nFlat)} m`]);
      }
      blocks.push(kv(rows, "Photo scale"));
      if (h === 0) blocks.push(note("Terrain elevation is 0, so both scales are the same.", "info"));
      working = [
        "Scale of a vertical photo: S = f / H, where H is the flying height above the ground being imaged (Wolf, Dewitt & Wilkinson, Elements of Photogrammetry, 4th ed., sections 6-3 and 6-4).",
        `Flat ground at datum: S = ${f(fm)} mm / (${f(H)} m × 1000) = 1 : ${f(nFlat, 1)}`,
        `At terrain height: S = f / (H − h) = ${f(fm)} mm / ((${f(H)} − ${f(h)}) m × 1000) = 1 : ${f(nTer, 1)}`,
        meas !== undefined ? `Ground distance = photo distance × scale denominator = ${f(meas)} mm × ${f(nTer, 1)} = ${f((meas / 1000) * nTer)} m` : "No photo distance given, so no ground distance is computed.",
      ];
    } else if (task === TASK_RELIEF_D || task === TASK_RELIEF_H) {
      const H = pos(v, "relH_m", "Flying height above the base of the object");
      const r = pos(v, "r_mm", "Radial distance r");
      if (task === TASK_RELIEF_D) {
        const h = rn(v, "hobj_m", "Object height");
        const d = reliefDisplacement(r, h, H);
        blocks.push(
          kv(
            [
              ["Relief displacement d = r h / H", `${f(d)} mm`],
              ["Direction", h >= 0 ? "radially outward from the nadir (object above the datum)" : "radially inward toward the nadir (object below the datum)"],
            ],
            "Relief displacement"
          )
        );
        working = [
          "Relief displacement on a vertical photo: d = r h / H (Wolf, Dewitt & Wilkinson, Elements of Photogrammetry, 4th ed., section 6-8). H is the flying height above the BASE of the object.",
          `d = ${f(r)} mm × ${f(h)} m / ${f(H)} m = ${f(d)} mm`,
        ];
      } else {
        const d = rn(v, "d_mm", "Relief displacement d");
        const h = heightFromDisplacement(d, H, r);
        blocks.push(kv([["Object height h = d H / r", `${f(h)} m`]], "Object height"));
        working = [
          "Inverse of the relief displacement formula: h = d H / r (Wolf, Dewitt & Wilkinson, Elements of Photogrammetry, 4th ed., section 6-8).",
          `h = ${f(d)} mm × ${f(H)} m / ${f(r)} mm = ${f(h)} m`,
        ];
      }
    } else if (task === TASK_PAR_OBJ) {
      const H = pos(v, "pH_m", "Flying height above the base of the object");
      const pb = pos(v, "pbase_mm", "Parallax at the base");
      const dp = rn(v, "dp_mm", "Parallax difference");
      const h = heightFromParallaxDifference(H, pb, dp);
      blocks.push(
        kv(
          [
            ["Parallax at the top, p_base + dp", `${f(pb + dp)} mm`],
            ["Object height h = H dp / (p_base + dp)", `${f(h)} m`],
          ],
          "Height from parallax difference"
        )
      );
      working = [
        "Object height from parallax difference: h = H dp / (p_base + dp), where H is the flying height above the base of the object, p_base the parallax at the base and dp the parallax difference between top and base (Wolf, Dewitt & Wilkinson, Elements of Photogrammetry, 4th ed., section 8-8). It follows from p = B f / (H − h).",
        `h = ${f(H)} m × ${f(dp)} mm / (${f(pb)} mm + ${f(dp)} mm) = ${f(h)} m`,
      ];
    } else if (task === TASK_PAR_PTS) {
      const fm = pos(v, "f_mm", "Focal length");
      const H = pos(v, "ptH_m", "Flying height above datum");
      const B = pos(v, "B_m", "Air base B");
      const pa = pos(v, "pa_mm", "Parallax of point A");
      const pb = pos(v, "pb_mm", "Parallax of point B");
      const hA = elevationFromParallax(H, B, fm, pa);
      const hB = elevationFromParallax(H, B, fm, pb);
      blocks.push(
        kv(
          [
            ["Elevation of A, H − B f / p_a", `${f(hA)} m`],
            ["Elevation of B, H − B f / p_b", `${f(hB)} m`],
            ["Height difference B − A", `${f(hB - hA)} m`],
          ],
          "Elevations from parallax"
        )
      );
      if (hA < 0 || hB < 0) blocks.push(note("One of the elevations is below datum. Check the air base, focal length and parallaxes.", "warn"));
      working = [
        "Elevation from absolute stereoscopic parallax: h = H − B f / p (Wolf, Dewitt & Wilkinson, Elements of Photogrammetry, 4th ed., sections 8-6 and 8-7). H is the flying height above datum, B the air base, f the focal length, p the parallax.",
        `h_A = ${f(H)} − ${f(B)} × ${f(fm)} / ${f(pa)} = ${f(hA)} m`,
        `h_B = ${f(H)} − ${f(B)} × ${f(fm)} / ${f(pb)} = ${f(hB)} m`,
        `Height difference = h_B − h_A = ${f(hB - hA)} m`,
      ];
    } else {
      throw new UserError("Choose one of the tasks in the list.");
    }
    return { blocks, working };
  },
};

// ---------------------------------------------------------------------------
// band-indices
// ---------------------------------------------------------------------------

const bandIndices: Calculator = {
  id: "band-indices",
  group: GROUP,
  title: "Spectral indices (NDVI, NDWI, EVI, SAVI)",
  hint: "Compute NDVI, NDWI, EVI and SAVI for rows of blue, green, red and near-infrared values.",
  keywords: "ndvi ndwi evi savi vegetation index water index spectral bands nir red green blue remote sensing sentinel landsat",
  fields: [
    {
      key: "units",
      label: "Values are",
      type: "select",
      options: [
        { value: "refl", label: "Reflectance (0 to 1)" },
        { value: "dn", label: "Digital numbers (DN)" },
      ],
      half: true,
    },
    { key: "dn_scale", label: "DN that equals reflectance 1.0 (needed for EVI and SAVI)", type: "text", showIf: (v) => v.units === "dn", half: true },
    { key: "savi_l", label: "SAVI soil factor L (0 to 1, default 0.5)", type: "text", half: true },
    {
      key: "rows",
      label: "Pixels or samples: name, blue, green, red, nir (one per line)",
      type: "textarea",
      rows: 7,
      importColumns: ["name", "blue", "green", "red", "nir"],
    },
  ],
  example: {
    units: "refl",
    dn_scale: "10000",
    savi_l: "0.5",
    rows: [
      "Lekki mangrove, 0.028, 0.052, 0.031, 0.298",
      "Oyo savanna, 0.035, 0.068, 0.059, 0.243",
      "Jebba lake, 0.042, 0.060, 0.035, 0.021",
      "Kano bare soil, 0.095, 0.140, 0.190, 0.260",
      "Lagos built-up, 0.090, 0.110, 0.125, 0.150",
    ].join("\n"),
  },
  compute(v, ctx) {
    const f = ctx.f;
    const isDn = str(v, "units") === "dn";
    const scale = isDn ? pos(v, "dn_scale", "The DN that equals reflectance 1.0") : 1;
    const L = str(v, "savi_l") === "" ? 0.5 : rn(v, "savi_l", "SAVI soil factor L");
    if (L < 0 || L > 1) throw new UserError("The SAVI soil factor L must be between 0 and 1 (Huete 1988: 0 for dense cover, 1 for very sparse cover, 0.5 is the usual default).");
    const rows = splitRows(str(v, "rows"));
    if (rows.length === 0) throw new UserError("Enter at least one row: name, blue, green, red, nir (for example: Lekki, 0.03, 0.06, 0.04, 0.30).");

    const names = ["Blue", "Green", "Red", "NIR"];
    const out: string[][] = [];
    const problems: string[] = [];
    const big: string[] = [];
    const working: string[] = [
      "NDVI = (NIR − Red) / (NIR + Red). Rouse, Haas, Schell & Deering (1974), NASA SP-351; normalised form Tucker (1979), Remote Sensing of Environment 8, 127-150.",
      "NDWI = (Green − NIR) / (Green + NIR). McFeeters (1996), International Journal of Remote Sensing 17(7), 1425-1432.",
      `EVI = G (NIR − Red) / (NIR + C1 Red − C2 Blue + L) with G = ${EVI_G}, C1 = ${EVI_C1}, C2 = ${EVI_C2}, L = ${EVI_L}. Huete, Didan, Miura, Rodriguez, Gao & Ferreira (2002), Remote Sensing of Environment 83, 195-213.`,
      `SAVI = (1 + L)(NIR − Red) / (NIR + Red + L) with L = ${f(L)}. Huete (1988), Remote Sensing of Environment 25, 295-309.`,
      isDn
        ? `Values are DN. They are treated as linearly scaled reflectance: reflectance = DN / ${f(scale)}. NDVI and NDWI do not change with this scaling; EVI and SAVI do, because they contain additive constants.`
        : "Values are reflectance (0 to 1).",
    ];
    for (const r of rows) {
      const lbl = `Line ${r.line}`;
      if (r.cells.length < 5) throw new UserError(`${lbl}: each row needs a name, blue, green, red and nir separated by commas (for example: Lekki, 0.03, 0.06, 0.04, 0.30).`);
      const name = r.cells[0] || `Line ${r.line}`;
      const vals = names.map((nm, i) => {
        const x = num(r.cells[i + 1], `${nm} value`, lbl);
        if (!Number.isFinite(x)) throw new UserError(`${lbl}: ${nm} value is too large to use.`);
        if (x < 0) throw new UserError(`${lbl}: ${nm} value ${x} is negative. Reflectance and DN cannot be negative.`);
        return x / scale;
      });
      const [b, g, rd, ni] = vals;
      if (!isDn && Math.max(...vals) > 1) big.push(name);
      const vNdvi = ndvi(ni, rd);
      const vNdwi = ndwi(g, ni);
      const vEvi = evi(ni, rd, b);
      const vSavi = savi(ni, rd, L);
      if (vNdvi === null) problems.push(`${name}: NDVI not calculated because NIR + Red is zero.`);
      if (vNdwi === null) problems.push(`${name}: NDWI not calculated because Green + NIR is zero.`);
      if (vEvi === null) problems.push(`${name}: EVI not calculated because its denominator (NIR + 6 Red − 7.5 Blue + 1) is zero.`);
      if (vSavi === null) problems.push(`${name}: SAVI not calculated because NIR + Red + L is zero.`);
      out.push([name, idx(vNdvi, ctx), idx(vNdwi, ctx), idx(vEvi, ctx), idx(vSavi, ctx)]);
      working.push(
        `${name}: B=${f(b, 4)} G=${f(g, 4)} R=${f(rd, 4)} NIR=${f(ni, 4)}`,
        `   NDVI = (${f(ni, 4)} − ${f(rd, 4)}) / (${f(ni, 4)} + ${f(rd, 4)}) = ${idx(vNdvi, ctx)}`,
        `   NDWI = (${f(g, 4)} − ${f(ni, 4)}) / (${f(g, 4)} + ${f(ni, 4)}) = ${idx(vNdwi, ctx)}`,
        `   EVI = ${EVI_G} × (${f(ni, 4)} − ${f(rd, 4)}) / (${f(ni, 4)} + ${EVI_C1} × ${f(rd, 4)} − ${EVI_C2} × ${f(b, 4)} + ${EVI_L}) = ${idx(vEvi, ctx)}`,
        `   SAVI = (1 + ${f(L)}) × (${f(ni, 4)} − ${f(rd, 4)}) / (${f(ni, 4)} + ${f(rd, 4)} + ${f(L)}) = ${idx(vSavi, ctx)}`
      );
    }
    const blocks: Block[] = [
      { kind: "table", title: "Spectral indices", columns: ["Name", "NDVI", "NDWI", "EVI", "SAVI"], rows: out, csvName: "band-indices" },
      kv(
        [
          ["EVI coefficients", `G = ${EVI_G}, C1 = ${EVI_C1}, C2 = ${EVI_C2}, L = ${EVI_L}`],
          ["SAVI soil factor L", f(L)],
        ],
        "Constants used"
      ),
    ];
    if (problems.length) blocks.push(note(problems.join(" "), "warn"));
    if (big.length) blocks.push(note(`${big.join(", ")}: a value is above 1, which is unusual for reflectance. If your values are digital numbers, choose "Digital numbers (DN)" above.`, "warn"));
    blocks.push(note("These are index values only. Deciding what they mean on the ground (vegetation, water, soil) needs local calibration and is not done here.", "info"));
    return { blocks, working };
  },
};

// ---------------------------------------------------------------------------
// dn-reflectance
// ---------------------------------------------------------------------------

const dnReflectance: Calculator = {
  id: "dn-reflectance",
  group: GROUP,
  title: "DN to radiance and TOA reflectance",
  hint: "Convert digital numbers to at-sensor radiance and top-of-atmosphere reflectance.",
  keywords: "dn radiance reflectance toa top of atmosphere esun sun elevation earth sun distance landsat gain offset radiometric calibration",
  fields: [
    { key: "dn", label: "DN values (one per line)", type: "textarea", rows: 6, importColumns: ["dn"] },
    { key: "gain", label: "Gain (radiance = gain × DN + offset)", type: "text", half: true },
    { key: "offset", label: "Offset", type: "text", half: true },
    { key: "esun", label: "ESUN, mean solar exoatmospheric irradiance of the band (W/m²/µm)", type: "text", half: true },
    { key: "sun_elev", label: "Sun elevation (degrees)", type: "text", half: true },
    {
      key: "date_mode",
      label: "Earth-Sun distance from",
      type: "select",
      options: [
        { value: "doy", label: "Day of year" },
        { value: "dist", label: "Distance typed in (astronomical units)" },
      ],
      half: true,
    },
    { key: "doy", label: "Day of year (1 to 366)", type: "text", showIf: (v) => v.date_mode !== "dist", half: true },
    { key: "dist_au", label: "Earth-Sun distance d (AU)", type: "text", showIf: (v) => v.date_mode === "dist", half: true },
  ],
  example: {
    dn: "38\n52\n67\n81\n95\n120",
    gain: "1.0591",
    offset: "-6.0591",
    esun: "1533",
    sun_elev: "62.4",
    date_mode: "doy",
    doy: "35",
    dist_au: "1.0",
  },
  compute(v, ctx) {
    const f = ctx.f;
    const gain = pos(v, "gain", "Gain");
    const offset = rn(v, "offset", "Offset");
    const esun = pos(v, "esun", "ESUN");
    const elev = rn(v, "sun_elev", "Sun elevation");
    if (!(elev > 0 && elev <= 90)) throw new UserError(`Sun elevation ${f(elev)}° is not valid. It must be above 0° and not more than 90°.`);
    const byDoy = str(v, "date_mode") !== "dist";
    let d: number;
    let doy = 0;
    if (byDoy) {
      doy = rn(v, "doy", "Day of year");
      d = earthSunDistance(doy);
    } else {
      d = pos(v, "dist_au", "Earth-Sun distance");
    }
    const rows = splitRows(str(v, "dn"));
    if (rows.length === 0) throw new UserError("Enter at least one DN value, one per line.");
    const dns = rows.map((r) => {
      const lbl = `Line ${r.line}`;
      if (r.cells.length > 1) throw new UserError(`${lbl}: enter one DN value per line (this line has ${r.cells.length} values).`);
      const x = num(r.cells[0], "DN", lbl);
      if (!Number.isFinite(x)) throw new UserError(`${lbl}: DN is too large to use.`);
      if (x < 0) throw new UserError(`${lbl}: DN ${x} is negative. A digital number cannot be negative.`);
      return x;
    });

    const zen = 90 - elev;
    const cosZ = Math.cos((zen * Math.PI) / 180);
    const tbl: string[][] = [];
    const negs: string[] = [];
    const highs: string[] = [];
    dns.forEach((dn, i) => {
      const rad = dnToRadiance(dn, gain, offset);
      const rho = toaReflectance(rad, d, esun, elev);
      if (rad < 0 || rho < 0) negs.push(`line ${rows[i].line}`);
      else if (rho > 1) highs.push(`line ${rows[i].line}`);
      tbl.push([String(rows[i].line), f(dn), f(rad), f(rho, 4)]);
    });

    const blocks: Block[] = [
      kv(
        [
          ["Earth-Sun distance d", `${f(d, 5)} AU` + (byDoy ? ` (day ${doy})` : " (typed in)")],
          ["d²", f(d * d, 5)],
          ["Solar zenith angle (90° − elevation)", ctx.ang(zen)],
          ["cos(zenith)", f(cosZ, 5)],
        ],
        "Sun and Earth geometry"
      ),
      { kind: "table", title: "Results", columns: ["Line", "DN", "Radiance (W/m²/sr/µm)", "TOA reflectance"], rows: tbl, csvName: "dn-reflectance" },
    ];
    if (negs.length) blocks.push(note(`Negative radiance or reflectance at ${negs.join(", ")}. The values are shown unchanged, not set to zero. Check the gain, offset and DN.`, "warn"));
    if (highs.length) blocks.push(note(`TOA reflectance above 1 at ${highs.join(", ")}. This is unusual. Check ESUN, sun elevation and the gain and offset.`, "warn"));
    if (d < 0.98 || d > 1.02) blocks.push(note(`The Earth-Sun distance is normally between about 0.983 and 1.017 AU. ${f(d, 5)} AU looks wrong.`, "warn"));
    blocks.push(
      note("This is top-of-atmosphere (TOA) reflectance, not surface reflectance. It still includes the effect of the atmosphere (haze, scattering, absorption). Use an atmospheric correction to get surface reflectance.", "info")
    );
    if (byDoy) blocks.push(note("The day-of-year formula for the Earth-Sun distance is an approximation (about ±0.0001 AU). Its primary source was not retrieved; it was confirmed only in secondary sources. For exact work type in d from your scene metadata.", "info"));

    const working = [
      "Step 1, radiance: L = gain × DN + offset",
      "Step 2, Earth-Sun distance: " + (byDoy ? `d = 1 − 0.01672 cos(0.9856 (D − 4)) = 1 − 0.01672 × cos(0.9856 × (${doy} − 4)°) = ${f(d, 5)} AU (Achard & D'Souza 1994; Eva & Lambin 1998)` : `d = ${f(d, 5)} AU (typed in)`),
      `Step 3, zenith = 90° − sun elevation = 90° − ${f(elev)}° = ${f(zen)}°; cos(zenith) = ${f(cosZ, 5)}`,
      "Step 4, TOA reflectance: ρ = π × L × d² / (ESUN × cos(zenith)) (Landsat 7 Science Data Users Handbook)",
      ...dns.map((dn, i) => {
        const rad = dnToRadiance(dn, gain, offset);
        return `Line ${rows[i].line}: L = ${f(gain, 4)} × ${f(dn)} + (${f(offset, 4)}) = ${f(rad)}; ρ = π × ${f(rad)} × ${f(d * d, 5)} / (${f(esun)} × ${f(cosZ, 5)}) = ${f(toaReflectance(rad, d, esun, elev), 5)}`;
      }),
    ];
    return { blocks, working };
  },
};

// ---------------------------------------------------------------------------
// class-accuracy
// ---------------------------------------------------------------------------

const classAccuracy: Calculator = {
  id: "class-accuracy",
  group: GROUP,
  title: "Classification accuracy (confusion matrix)",
  hint: "Overall accuracy, kappa, producer's and user's accuracy from a confusion matrix.",
  keywords: "confusion matrix error matrix classification accuracy kappa overall producer user omission commission land cover",
  fields: [
    {
      key: "orient",
      label: "Orientation of the matrix",
      type: "select",
      options: [
        { value: "rows_map", label: "Rows = map (classified) classes, columns = reference data" },
        { value: "rows_ref", label: "Rows = reference data, columns = map (classified) classes" },
      ],
    },
    { key: "names", label: "Class names, comma-separated, in matrix order (optional)", type: "text" },
    {
      key: "matrix",
      label: "Confusion matrix: one row per line, counts separated by commas (square)",
      type: "textarea",
      rows: 6,
      // A confusion matrix is square but its size is the user's choice.
      dynamicColumns: (width) => Array.from({ length: width }, (_, i) => ({ name: `Class ${i + 1}`, kind: "number" })),
    },
  ],
  example: {
    orient: "rows_map",
    names: "Forest, Cropland, Built-up, Water",
    matrix: ["65, 4, 22, 24", "6, 81, 5, 8", "0, 11, 85, 19", "4, 7, 3, 90"].join("\n"),
  },
  compute(v, ctx) {
    const f = ctx.f;
    const rowsMap = str(v, "orient") !== "rows_ref";
    const rows = splitRows(str(v, "matrix"));
    if (rows.length === 0) throw new UserError("Enter the confusion matrix: one row per line, counts separated by commas.");
    const matrix = rows.map((r) =>
      r.cells.map((c) => {
        const x = num(c, "Count", `Line ${r.line}`);
        if (!Number.isInteger(x) || x < 0) throw new UserError(`Line ${r.line}: count "${c}" must be a whole number that is not negative.`);
        return x;
      })
    );
    const k = matrix.length;
    matrix.forEach((r, i) => {
      if (r.length !== k) throw new UserError(`Line ${rows[i].line}: this row has ${r.length} counts but the matrix has ${k} rows. A confusion matrix must be square.`);
    });
    const nameText = str(v, "names");
    const names = nameText === "" ? matrix.map((_, i) => `Class ${i + 1}`) : nameText.split(/[,;\t]/).map((s) => s.trim());
    if (names.length !== k || names.some((s) => s === "")) throw new UserError(`Give exactly ${k} class names separated by commas (you gave ${names.length}), or leave the names blank.`);

    const s = confusionStats(matrix, rowsMap ? "map" : "reference");
    const orientTxt = rowsMap ? "rows = map classes, columns = reference data" : "rows = reference data, columns = map classes (the matrix was transposed so that rows = map)";

    const blocks: Block[] = [
      kv(
        [
          ["Samples n", String(s.n)],
          ["Correctly classified", String(s.correct.reduce((a, b) => a + b, 0))],
          ["Overall accuracy", `${f(s.overall * 100)} %`],
          ["Kappa", s.kappa === null ? "n/a (all samples fall in one class)" : f(s.kappa, 4)],
          ["Approximate variance of kappa", s.kappaVar === null ? "n/a" : f(s.kappaVar, 6)],
          ["Standard error of kappa", s.kappaVar === null || s.kappaVar < 0 ? "n/a" : f(Math.sqrt(s.kappaVar), 4)],
        ],
        "Summary"
      ),
      {
        kind: "table",
        title: "Per-class accuracy",
        columns: ["Class", "Map total (row)", "Reference total (column)", "Correct", "Producer's %", "User's %", "Omission error %", "Commission error %"],
        rows: names.map((nm, i) => [
          nm,
          String(s.mapTotals[i]),
          String(s.refTotals[i]),
          String(s.correct[i]),
          pct(s.producers[i], ctx),
          pct(s.users[i], ctx),
          s.producers[i] === null ? "n/a" : f((1 - (s.producers[i] as number)) * 100),
          s.users[i] === null ? "n/a" : f((1 - (s.users[i] as number)) * 100),
        ]),
        csvName: "class-accuracy",
      },
      {
        kind: "table",
        title: "Confusion matrix (rows = map, columns = reference)",
        columns: ["Map \\ Reference", ...names, "Row total"],
        rows: s.m.map((r, i) => [names[i], ...r.map(String), String(s.mapTotals[i])]),
        totals: ["Column total", ...s.refTotals.map(String), String(s.n)],
        csvName: "confusion-matrix",
      },
    ];
    if (s.kappa === null) blocks.push(note("Kappa cannot be calculated because chance agreement is 100 % (every sample is in a single class).", "warn"));
    if (s.mapTotals.some((x) => x === 0) || s.refTotals.some((x) => x === 0)) blocks.push(note("At least one class has no samples in the map or reference data, so its producer's or user's accuracy is shown as n/a.", "warn"));

    const t1 = s.overall;
    const working = [
      `Orientation: ${orientTxt}.`,
      "Producer's accuracy = n_ii / reference (column) total. User's accuracy = n_ii / map (row) total. Omission error = 1 − producer's. Commission error = 1 − user's.",
      `Overall accuracy = sum of diagonal / n = ${s.correct.reduce((a, b) => a + b, 0)} / ${s.n} = ${f(t1, 5)}`,
      "Kappa = (θ1 − θ2) / (1 − θ2), θ1 = overall accuracy, θ2 = Σ (row total × column total) / n² (chance agreement). Congalton & Green (2009), Assessing the Accuracy of Remotely Sensed Data, 2nd ed.",
      "Variance (large-sample approximation): Var = (1/n) [ θ1(1−θ1)/(1−θ2)² + 2(1−θ1)(2θ1θ2−θ3)/(1−θ2)³ + (1−θ1)²(θ4−4θ2²)/(1−θ2)⁴ ]",
      "   θ3 = Σ n_ii (n_i+ + n_+i) / n²;  θ4 = Σ_ij n_ij (n_j+ + n_+i)² / n³, where n_i+ is a row total and n_+i a column total (Bishop, Fienberg & Holland 1975; Hudson & Ramm 1987).",
      s.kappa === null ? "Kappa is not defined here." : `Kappa = ${f(s.kappa, 5)}; variance = ${s.kappaVar === null ? "n/a" : f(s.kappaVar, 8)}`,
    ];
    return { blocks, working };
  },
};

/** Calculators of Module L that are finished and tested. */
export const PHOTO_CALCULATORS: Calculator[] = [uavFlightPlan, photoScaleRelief, bandIndices, dnReflectance, classAccuracy];
