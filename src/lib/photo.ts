// Photogrammetry maths (Module L). Pure functions, no DOM, no React.
// Units: lengths in metres unless a name ends in Mm; angles in radians inside the maths.
import { UserError } from "./angles";

const need = (cond: boolean, msg: string): void => {
  if (!cond) throw new UserError(msg);
};

/** Tolerance so that an exact division such as 400/20 is not rounded up to 21 by floating-point noise. */
const EPS = 1e-9;

// ---------------------------------------------------------------------------
// UAV flight planning
// Convention: sensor width and image width lie ACROSS the flight direction,
// sensor height and image height lie ALONG it. Strips run along the area length.
// ---------------------------------------------------------------------------

export interface FlightPlanInput {
  sensorWmm: number;
  sensorHmm: number;
  imgW: number;
  imgH: number;
  focalMm: number;
  mode: "height" | "gsd";
  heightM?: number; // used when mode = "height"
  gsdCm?: number; // used when mode = "gsd"
  forwardPct: number;
  sidePct: number;
  lengthM: number;
  widthM: number;
  speed: number;
  turnS: number;
  gcpSpacingM: number; // 0 = no GCP grid wanted
}

export interface FlightPlan {
  heightM: number;
  pixelWum: number; // pixel pitch across track, micrometres
  pixelHum: number; // pixel pitch along track, micrometres
  gsdAcrossCm: number;
  gsdAlongCm: number;
  gsdWorstCm: number;
  footAcross: number;
  footAlong: number;
  base: number; // photo base (distance between exposures along the strip)
  lineSpacing: number;
  intervalS: number;
  photosPerStrip: number;
  strips: number;
  totalPhotos: number;
  stripFlownM: number; // first to last exposure along one strip
  flightTimeS: number;
  gcpCols: number;
  gcpRows: number;
  gcpTotal: number;
  /** Photo centres in the plot plane: x along the area length, y across it, both from the area corner. */
  centres: [number, number][];
  stripLines: [number, number][][];
}

/** Photos (or strips) needed so footprints cover `extent`: ceil((extent - footprint)/step) + 1, or 1 if one footprint is enough. */
export function coverCount(extent: number, footprint: number, step: number): number {
  if (extent <= footprint) return 1;
  return Math.ceil((extent - footprint) / step - EPS) + 1;
}

export function flightPlan(i: FlightPlanInput): FlightPlan {
  need(i.sensorWmm > 0, "Sensor width must be greater than 0 mm.");
  need(i.sensorHmm > 0, "Sensor height must be greater than 0 mm.");
  need(i.imgW > 0 && Number.isInteger(i.imgW), "Image width must be a whole number of pixels greater than 0.");
  need(i.imgH > 0 && Number.isInteger(i.imgH), "Image height must be a whole number of pixels greater than 0.");
  need(i.focalMm > 0, "Focal length must be greater than 0 mm.");
  need(i.forwardPct >= 0 && i.forwardPct < 100, "Forward overlap must be at least 0 % and less than 100 %.");
  need(i.sidePct >= 0 && i.sidePct < 100, "Side overlap must be at least 0 % and less than 100 %.");
  need(i.lengthM > 0, "Area length must be greater than 0 m.");
  need(i.widthM > 0, "Area width must be greater than 0 m.");
  need(i.speed > 0, "Flight speed must be greater than 0 m/s.");
  need(i.turnS >= 0, "Turn time per strip cannot be negative.");
  need(i.gcpSpacingM >= 0, "GCP spacing cannot be negative (use 0 for no GCP grid).");

  const pw = i.sensorWmm / i.imgW; // mm per pixel
  const ph = i.sensorHmm / i.imgH;
  let H: number;
  if (i.mode === "height") {
    const h = i.heightM ?? 0;
    need(h > 0, "Flying height above ground must be greater than 0 m.");
    H = h;
  } else {
    const g = i.gsdCm ?? 0;
    need(g > 0, "Target GSD must be greater than 0 cm/pixel.");
    // Use the larger pixel pitch so that the worse of the two GSDs meets the target.
    H = ((g / 100) * i.focalMm) / Math.max(pw, ph);
  }
  const gsdAcross = (H * pw) / i.focalMm; // metres
  const gsdAlong = (H * ph) / i.focalMm;
  const footAcross = (H * i.sensorWmm) / i.focalMm;
  const footAlong = (H * i.sensorHmm) / i.focalMm;
  const base = footAlong * (1 - i.forwardPct / 100);
  const lineSpacing = footAcross * (1 - i.sidePct / 100);
  const photosPerStrip = coverCount(i.lengthM, footAlong, base);
  const strips = coverCount(i.widthM, footAcross, lineSpacing);
  const stripFlownM = (photosPerStrip - 1) * base;
  const flightTimeS = (strips * stripFlownM) / i.speed + (strips - 1) * i.turnS;

  let gcpCols = 0,
    gcpRows = 0;
  if (i.gcpSpacingM > 0) {
    gcpCols = Math.ceil(i.lengthM / i.gcpSpacingM - EPS) + 1;
    gcpRows = Math.ceil(i.widthM / i.gcpSpacingM - EPS) + 1;
  }

  const centres: [number, number][] = [];
  const stripLines: [number, number][][] = [];
  for (let s = 0; s < strips; s++) {
    const y = footAcross / 2 + s * lineSpacing;
    const line: [number, number][] = [];
    for (let k = 0; k < photosPerStrip; k++) {
      const x = footAlong / 2 + k * base;
      centres.push([x, y]);
      line.push([x, y]);
    }
    stripLines.push(line);
  }

  return {
    heightM: H,
    pixelWum: pw * 1000,
    pixelHum: ph * 1000,
    gsdAcrossCm: gsdAcross * 100,
    gsdAlongCm: gsdAlong * 100,
    gsdWorstCm: Math.max(gsdAcross, gsdAlong) * 100,
    footAcross,
    footAlong,
    base,
    lineSpacing,
    intervalS: base / i.speed,
    photosPerStrip,
    strips,
    totalPhotos: photosPerStrip * strips,
    stripFlownM,
    flightTimeS,
    gcpCols,
    gcpRows,
    gcpTotal: gcpCols * gcpRows,
    centres,
    stripLines,
  };
}

// ---------------------------------------------------------------------------
// Vertical photograph geometry
// ---------------------------------------------------------------------------

/** Scale denominator N (scale 1:N) for focal length f (mm) and flying height above the ground in question (m). */
export function scaleDenominator(focalMm: number, heightAboveGroundM: number): number {
  need(focalMm > 0, "Focal length must be greater than 0 mm.");
  need(heightAboveGroundM > 0, "The flying height above the ground must be greater than 0 m.");
  return (heightAboveGroundM * 1000) / focalMm;
}

/** Relief displacement d = r h / H (same units as r). H is the flying height above the BASE of the object. */
export function reliefDisplacement(rMm: number, hM: number, HM: number): number {
  need(HM > 0, "Flying height above the base of the object must be greater than 0 m.");
  need(hM < HM, "The object height must be smaller than the flying height, otherwise the object would be above the camera.");
  need(rMm >= 0, "The radial distance r cannot be negative.");
  return (rMm * hM) / HM;
}

/** Object height h = d H / r from its measured relief displacement. */
export function heightFromDisplacement(dMm: number, HM: number, rMm: number): number {
  need(HM > 0, "Flying height above the base of the object must be greater than 0 m.");
  need(rMm > 0, "The radial distance r of the top of the object must be greater than 0 mm (an object at the nadir shows no displacement).");
  need(Math.abs(dMm) <= rMm, "The relief displacement d cannot be larger than the radial distance r of the top of the object. Check the two measurements.");
  return (dMm * HM) / rMm;
}

/** Object height from parallax difference: h = H dp / (p_base + dp)  (H above the base of the object). */
export function heightFromParallaxDifference(HM: number, pBaseMm: number, dpMm: number): number {
  need(HM > 0, "Flying height above the base of the object must be greater than 0 m.");
  need(pBaseMm > 0, "The parallax at the base of the object must be greater than 0 mm.");
  need(pBaseMm + dpMm > 0, "The parallax at the top of the object (base parallax + difference) must be greater than 0 mm.");
  return (HM * dpMm) / (pBaseMm + dpMm);
}

/** Elevation of a point from its absolute stereoscopic parallax: h = H - B f / p  (H above datum, B air base m, f and p in mm). */
export function elevationFromParallax(HM: number, BM: number, fMm: number, pMm: number): number {
  need(HM > 0, "Flying height above datum must be greater than 0 m.");
  need(BM > 0, "The air base B must be greater than 0 m.");
  need(fMm > 0, "Focal length must be greater than 0 mm.");
  need(pMm > 0, "A parallax must be greater than 0 mm.");
  return HM - (BM * fMm) / pMm;
}
