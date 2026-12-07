// Stage L-b maths: airborne LiDAR planning (Stage L-b1).
// Map-accuracy statistics and collinearity are added in Stage L-b2.
// Pure functions, no DOM, no React. Angles in degrees at the edge, radians inside.

import { DEG, UserError } from "./angles";

export interface LidarInput {
  /** flying height above ground, metres */
  height: number;
  /** full scan field of view, degrees */
  fovDeg: number;
  /** pulse repetition rate, hertz */
  prrHz: number;
  /** ground speed, metres per second */
  speed: number;
  /** side overlap between neighbouring strips, percent of the swath */
  overlapPct: number;
  /** full beam divergence, milliradians (optional) */
  divergenceMrad?: number;
}

export interface LidarResult {
  swath: number;
  effectiveSwath: number;
  /** points per m² for a single pass */
  densitySingle: number;
  /** points per m² where two strips overlap by the stated percentage */
  densityOverlap: number;
  spacingSingle: number;
  spacingOverlap: number;
  /** laser footprint diameter on the ground, metres (undefined when no divergence was given) */
  footprint: number | undefined;
  pointsPerSecond: number;
  /** distance between flight lines = effective swath */
  lineSpacing: number;
}

export function lidarPlan(i: LidarInput): LidarResult {
  const bad = (x: number) => !Number.isFinite(x);
  if (bad(i.height) || i.height <= 0) throw new UserError("Flying height above ground must be a number greater than zero.");
  if (bad(i.fovDeg) || i.fovDeg <= 0 || i.fovDeg >= 180) throw new UserError("Scan field of view must be greater than 0° and less than 180° (it is the full angle, edge to edge).");
  if (bad(i.prrHz) || i.prrHz <= 0) throw new UserError("Pulse repetition rate must be a number greater than zero.");
  if (bad(i.speed) || i.speed <= 0) throw new UserError("Aircraft speed must be a number greater than zero.");
  if (bad(i.overlapPct) || i.overlapPct < 0 || i.overlapPct >= 100) throw new UserError("Side overlap must be at least 0 % and less than 100 %.");
  if (i.divergenceMrad !== undefined && (bad(i.divergenceMrad) || i.divergenceMrad < 0)) {
    throw new UserError("Beam divergence must be zero or more milliradians (leave it blank if unknown).");
  }

  const swath = 2 * i.height * Math.tan((i.fovDeg * DEG) / 2);
  const effectiveSwath = swath * (1 - i.overlapPct / 100);
  const densitySingle = i.prrHz / (i.speed * swath);
  const densityOverlap = i.prrHz / (i.speed * effectiveSwath);
  return {
    swath,
    effectiveSwath,
    densitySingle,
    densityOverlap,
    spacingSingle: 1 / Math.sqrt(densitySingle),
    spacingOverlap: 1 / Math.sqrt(densityOverlap),
    footprint: i.divergenceMrad === undefined ? undefined : i.height * (i.divergenceMrad / 1000),
    pointsPerSecond: i.prrHz,
    lineSpacing: effectiveSwath,
  };
}
