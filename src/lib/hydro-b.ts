// Module M, Stage M-b: pure hydrographic maths (no DOM, no React).
// Angles are RADIANS inside this file. Distances are metres.
// Conventions (whole module): depths positive down, heights/tides positive up.
//
// Checkpoint M-b1: sounding position (lever arm + attitude) and survey line planning.

import { UserError } from "./angles";

export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3];

const fin = (x: number) => Number.isFinite(x);

// ---------------------------------------------------------------------------
// 1. Sounding position from a GNSS antenna with lever arms
// ---------------------------------------------------------------------------
//
// The vessel frame asked for by the project is x starboard, y forward, z down.
// That triple is LEFT-handed (looking from above: x to the right, y up the page,
// z pointing into the page). Rotation matrices only make sense in a right-handed
// frame, so internally the lever arm is re-labelled into the standard aerospace
// body frame  (forward, starboard, down)  which is right-handed:
//     body = [ y_forward, x_starboard, z_down ]
// The navigation frame is north-east-down (NED). With the standard aerospace
// angles (Titterton & Weston, Strapdown Inertial Navigation Technology, 2nd ed.,
// 2004: yaw about the down axis, then pitch about the new starboard axis, then
// roll about the new forward axis) the body-to-NED matrix is
//     C = Rz(heading) · Ry(pitch) · Rx(roll)
// Signs (all right-hand rotations in the forward-starboard-down frame):
//   heading: clockwise from north (rotation about down);
//   roll:    positive starboard down (rotation about forward);
//   pitch:   positive bow up (rotation about starboard; the bow moves up).
// These signs are checked by tests (tests/klmn-hydro-b.test.ts).

/** Right-handed rotation about the forward axis (roll, positive = starboard down). */
export function rotX(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [
    [1, 0, 0],
    [0, c, -s],
    [0, s, c],
  ];
}

/** Right-handed rotation about the starboard axis (pitch, positive = bow up). */
export function rotY(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [
    [c, 0, s],
    [0, 1, 0],
    [-s, 0, c],
  ];
}

/** Right-handed rotation about the down axis (heading, clockwise seen from above). */
export function rotZ(a: number): Mat3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [
    [c, -s, 0],
    [s, c, 0],
    [0, 0, 1],
  ];
}

export function mat3Mul(a: Mat3, b: Mat3): Mat3 {
  const out: number[][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) out[i][j] += a[i][k] * b[k][j];
  return out as Mat3;
}

export function mat3Vec(a: Mat3, v: Vec3): Vec3 {
  return [
    a[0][0] * v[0] + a[0][1] * v[1] + a[0][2] * v[2],
    a[1][0] * v[0] + a[1][1] * v[1] + a[1][2] * v[2],
    a[2][0] * v[0] + a[2][1] * v[1] + a[2][2] * v[2],
  ];
}

export function mat3T(a: Mat3): Mat3 {
  return [
    [a[0][0], a[1][0], a[2][0]],
    [a[0][1], a[1][1], a[2][1]],
    [a[0][2], a[1][2], a[2][2]],
  ];
}

/** Body (forward, starboard, down) to NED matrix, C = Rz(heading)·Ry(pitch)·Rx(roll). Radians. */
export function bodyToNed(heading: number, roll: number, pitch: number): Mat3 {
  return mat3Mul(mat3Mul(rotZ(heading), rotY(pitch)), rotX(roll));
}

export interface LeverArm {
  /** Starboard (+) / port (−), metres. */
  x: number;
  /** Forward (+) / aft (−), metres. */
  y: number;
  /** Down (+) / up (−), metres. */
  z: number;
}

export interface Attitude {
  /** Heading from north, clockwise, radians. */
  heading: number;
  /** Roll, positive starboard down, radians. */
  roll: number;
  /** Pitch, positive bow up, radians. */
  pitch: number;
  /** Heave, positive up, metres. */
  heave: number;
}

export interface Offset {
  north: number;
  east: number;
  /** Positive down. */
  down: number;
}

/** Lever arm (vessel frame x stbd, y fwd, z down) rotated into north/east/down offsets. */
export function leverNed(att: Pick<Attitude, "heading" | "roll" | "pitch">, lever: LeverArm): Offset {
  const body: Vec3 = [lever.y, lever.x, lever.z];
  const [north, east, down] = mat3Vec(bodyToNed(att.heading, att.roll, att.pitch), body);
  return { north, east, down };
}

/** Check that attitude angles are physically sensible; throws a plain-sentence UserError. */
export function checkAttitude(att: Attitude, label = "The attitude"): void {
  if (![att.heading, att.roll, att.pitch, att.heave].every(fin)) throw new UserError(`${label}: heading, roll, pitch and heave must all be numbers.`);
  const lim = Math.PI / 2;
  if (Math.abs(att.roll) > lim + 1e-12) throw new UserError(`${label}: roll must be between -90° and +90° (a vessel past 90° is capsized).`);
  if (Math.abs(att.pitch) > lim + 1e-12) throw new UserError(`${label}: pitch must be between -90° and +90°.`);
}

export interface TransducerInput {
  e: number;
  n: number;
  /** Antenna height above chart datum, metres, positive up. */
  h: number;
  att: Attitude;
  lever: LeverArm;
  /** True when the antenna height already contains the vessel heave (e.g. RTK heights). */
  heaveInHeight: boolean;
}

export interface TransducerFix {
  e: number;
  n: number;
  /** Transducer height above chart datum (positive up; a negative number means below CD). */
  h: number;
  offset: Offset;
  /** Vertical offset of the transducer below the antenna (positive down), from lever arm and attitude only. */
  dropBelowAntenna: number;
  /** Heave actually added to the height (0 when heaveInHeight). */
  heaveAdded: number;
  /** Horizontal distance antenna to transducer. */
  horizontalOffset: number;
}

/** Position and height of the transducer from the antenna position, attitude and lever arm. */
export function transducerFix(inp: TransducerInput): TransducerFix {
  checkAttitude(inp.att);
  if (![inp.e, inp.n, inp.h].every(fin)) throw new UserError("The antenna Easting, Northing and height must all be numbers.");
  if (![inp.lever.x, inp.lever.y, inp.lever.z].every(fin)) throw new UserError("The lever arm values must all be numbers.");
  const offset = leverNed(inp.att, inp.lever);
  const heaveAdded = inp.heaveInHeight ? 0 : inp.att.heave;
  return {
    e: inp.e + offset.east,
    n: inp.n + offset.north,
    h: inp.h + heaveAdded - offset.down,
    offset,
    dropBelowAntenna: offset.down,
    heaveAdded,
    horizontalOffset: Math.hypot(offset.north, offset.east),
  };
}

/**
 * Depth below chart datum (positive down) from the transducer height above chart datum
 * (positive up) and the measured depth below the transducer (positive down).
 * Sea-bed height above CD = transducerHeight − measuredDepth, so depth = measuredDepth − transducerHeight.
 */
export function reducedDepth(transducerHeightCd: number, measuredDepth: number): number {
  return measuredDepth - transducerHeightCd;
}

// ---------------------------------------------------------------------------
// 2. Survey line planning
// ---------------------------------------------------------------------------

/** Swath width on the seabed for a flat bottom: 2·d·tan(θ/2), θ = full opening angle (radians). */
export function swathWidth(depth: number, openingAngle: number): number {
  return 2 * depth * Math.tan(openingAngle / 2);
}

/**
 * Number of parallel lines needed to cover `width`:
 *   1 if one swath covers the width, else ceil((width − swath) / spacing) + 1.
 * A tiny tolerance (1e-9) stops an exact fit being rounded up by floating-point noise.
 */
export function lineCount(width: number, swath: number, spacing: number): number {
  if (width <= swath) return 1;
  return Math.ceil((width - swath) / spacing - 1e-9) + 1;
}

export interface LinesetPlan {
  spacing: number;
  count: number;
  lineLength: number;
  totalLength: number;
  timeOnLine: number;
  turns: number;
  turnTime: number;
  totalTime: number;
  /** Offsets (m) of the line centres across the covered width, evenly spaced, for the plot. */
  positions: number[];
  /** Spacing that would be used if the lines were spread evenly to just cover the width. */
  evenSpacing: number;
}

function lineset(across: number, along: number, swath: number, spacing: number, speed: number, turnTime: number): LinesetPlan {
  const count = lineCount(across, swath, spacing);
  const turns = count - 1;
  const totalLength = count * along;
  const timeOnLine = totalLength / speed;
  const turnTotal = turns * turnTime;
  let evenSpacing = 0;
  const positions: number[] = [];
  if (count === 1) {
    positions.push(across / 2);
  } else {
    evenSpacing = (across - swath) / (count - 1);
    for (let i = 0; i < count; i++) positions.push(swath / 2 + i * evenSpacing);
  }
  return {
    spacing,
    count,
    lineLength: along,
    totalLength,
    timeOnLine,
    turns,
    turnTime: turnTotal,
    totalTime: timeOnLine + turnTotal,
    positions,
    evenSpacing,
  };
}

function needPos(x: number, msg: string) {
  if (!fin(x) || x <= 0) throw new UserError(msg);
}

export interface MultibeamInput {
  depth: number;
  /** Full opening angle, radians. */
  openingAngle: number;
  /** Overlap between adjacent swaths, percent of the effective swath, 0 up to (not including) 100. */
  overlapPct: number;
  /** Usable part of the full swath, percent (0 < p ≤ 100). */
  usablePct: number;
  length: number;
  width: number;
  speed: number;
  turnTime: number;
}

export interface MultibeamPlan extends LinesetPlan {
  swath: number;
  effectiveSwath: number;
  /** Width actually covered when the first swath edge is on the area edge: (count−1)·spacing + effective swath. */
  coveredWidth: number;
}

export function planMultibeam(p: MultibeamInput): MultibeamPlan {
  needPos(p.depth, "The depth must be a number greater than zero.");
  if (!fin(p.openingAngle) || p.openingAngle <= 0 || p.openingAngle >= Math.PI)
    throw new UserError("The swath opening angle must be greater than 0° and less than 180°.");
  if (!fin(p.overlapPct) || p.overlapPct < 0 || p.overlapPct >= 100) throw new UserError("The overlap must be from 0 % up to (but not including) 100 %.");
  if (!fin(p.usablePct) || p.usablePct <= 0 || p.usablePct > 100) throw new UserError("The usable part of the swath must be greater than 0 % and not more than 100 %.");
  needPos(p.length, "The area length must be a number greater than zero.");
  needPos(p.width, "The area width must be a number greater than zero.");
  needPos(p.speed, "The vessel speed must be a number greater than zero.");
  if (!fin(p.turnTime) || p.turnTime < 0) throw new UserError("The turn time must be zero or more seconds.");
  const swath = swathWidth(p.depth, p.openingAngle);
  const effectiveSwath = swath * (p.usablePct / 100);
  const spacing = effectiveSwath * (1 - p.overlapPct / 100);
  const set = lineset(p.width, p.length, effectiveSwath, spacing, p.speed, p.turnTime);
  return { ...set, swath, effectiveSwath, coveredWidth: (set.count - 1) * spacing + effectiveSwath };
}

export interface SingleBeamInput {
  /** Main-line spacing on the map, mm. */
  mapSpacingMm: number;
  /** Scale denominator (1 : N). */
  scale: number;
  /** Cross-line spacing ÷ main-line spacing. */
  crossRatio: number;
  length: number;
  width: number;
  speed: number;
  turnTime: number;
}

export interface SingleBeamPlan {
  main: LinesetPlan;
  cross: LinesetPlan;
  totalLength: number;
  totalTime: number;
  /** Time counted for the change from main to cross lines (one turn). */
  changeoverTime: number;
}

/** Single beam: main lines run along the area length (spaced across the width), cross lines along the width. */
export function planSingleBeam(p: SingleBeamInput): SingleBeamPlan {
  needPos(p.mapSpacingMm, "The main-line spacing on the map must be a number of millimetres greater than zero.");
  needPos(p.scale, "The scale denominator must be a number greater than zero (for example 5000 for 1:5000).");
  needPos(p.crossRatio, "The cross-line spacing ratio must be a number greater than zero.");
  needPos(p.length, "The area length must be a number greater than zero.");
  needPos(p.width, "The area width must be a number greater than zero.");
  needPos(p.speed, "The vessel speed must be a number greater than zero.");
  if (!fin(p.turnTime) || p.turnTime < 0) throw new UserError("The turn time must be zero or more seconds.");
  const mainSpacing = (p.mapSpacingMm * p.scale) / 1000;
  const crossSpacing = p.crossRatio * mainSpacing;
  const main = lineset(p.width, p.length, 0, mainSpacing, p.speed, p.turnTime);
  const cross = lineset(p.length, p.width, 0, crossSpacing, p.speed, p.turnTime);
  const changeoverTime = p.turnTime;
  return {
    main,
    cross,
    totalLength: main.totalLength + cross.totalLength,
    totalTime: main.totalTime + cross.totalTime + changeoverTime,
    changeoverTime,
  };
}

/** Seconds as h:mm:ss text (never NaN). */
export function hms(seconds: number): string {
  if (!fin(seconds)) return "–";
  const t = Math.round(seconds);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
