import { DEG, RAD, UserError, norm360, backBearing, toQuadrant } from "./angles";

export interface Pt {
  e: number;
  n: number;
}

/** Whole-circle azimuth (degrees, clockwise from grid north) of the vector (dE, dN). */
export function azimuthOf(dE: number, dN: number): number {
  if (dE === 0 && dN === 0) throw new UserError("the two points are identical, so no bearing exists");
  return norm360(Math.atan2(dE, dN) * RAD);
}

export function quadrantName(dE: number, dN: number): string {
  const ns = dN >= 0 ? "N" : "S";
  const ew = dE >= 0 ? "E" : "W";
  return ns + ew;
}

export function join(a: Pt, b: Pt) {
  const dE = b.e - a.e;
  const dN = b.n - a.n;
  const dist = Math.hypot(dE, dN);
  const az = azimuthOf(dE, dN);
  return { dE, dN, dist, az, back: backBearing(az), quadrant: quadrantName(dE, dN), quadrantBearing: toQuadrant(az, 0) };
}

export function polar(p: Pt, azDeg: number, dist: number): Pt {
  return { e: p.e + dist * Math.sin(azDeg * DEG), n: p.n + dist * Math.cos(azDeg * DEG) };
}

const cross = (a: Pt, b: Pt) => a.e * b.n - a.n * b.e;

/** Intersection of two rays (bearing–bearing). t and u are signed distances along each ray. */
export function intersectBearings(a: Pt, azA: number, b: Pt, azB: number) {
  const d1 = { e: Math.sin(azA * DEG), n: Math.cos(azA * DEG) };
  const d2 = { e: Math.sin(azB * DEG), n: Math.cos(azB * DEG) };
  const den = cross(d1, d2);
  if (Math.abs(den) < 1e-12) throw new UserError("the two lines are parallel (or the same line), so they do not intersect");
  const ba = { e: b.e - a.e, n: b.n - a.n };
  const t = cross(ba, d2) / den;
  const u = cross(ba, d1) / den;
  return { p: { e: a.e + t * d1.e, n: a.n + t * d1.n }, t, u };
}

/** Intersection of two circles (distance–distance). Returns the solution on the right of A→B first. */
export function intersectDistances(a: Pt, ra: number, b: Pt, rb: number): { right: Pt; left: Pt; tangent: boolean } {
  const d = Math.hypot(b.e - a.e, b.n - a.n);
  if (d === 0) throw new UserError("the two centre points are identical");
  if (ra <= 0 || rb <= 0) throw new UserError("distances must be positive");
  if (d > ra + rb + 1e-9) throw new UserError(`the circles do not meet: the points are ${d.toFixed(3)} apart but the distances add to only ${(ra + rb).toFixed(3)}`);
  if (d < Math.abs(ra - rb) - 1e-9) throw new UserError("one circle lies inside the other, so there is no intersection");
  const x = (ra * ra - rb * rb + d * d) / (2 * d);
  const h2 = ra * ra - x * x;
  const h = h2 > 0 ? Math.sqrt(h2) : 0;
  const ue = (b.e - a.e) / d;
  const un = (b.n - a.n) / d;
  const mid = { e: a.e + x * ue, n: a.n + x * un };
  // right-hand normal of direction (ue, un) is (un, -ue)
  return {
    right: { e: mid.e + h * un, n: mid.n - h * ue },
    left: { e: mid.e - h * un, n: mid.n + h * ue },
    tangent: h === 0,
  };
}

/** Ray from a (bearing) against circle centre c radius r. Returns 0, 1 or 2 points ordered by t. */
export function intersectLineCircle(a: Pt, azDeg: number, c: Pt, r: number): { p: Pt; t: number }[] {
  const d = { e: Math.sin(azDeg * DEG), n: Math.cos(azDeg * DEG) };
  const f = { e: a.e - c.e, n: a.n - c.n };
  const b = d.e * f.e + d.n * f.n;
  const cc = f.e * f.e + f.n * f.n - r * r;
  const disc = b * b - cc;
  if (disc < -1e-9) return [];
  const s = Math.sqrt(Math.max(disc, 0));
  const ts = s === 0 ? [-b] : [-b - s, -b + s];
  return ts.map((t) => ({ t, p: { e: a.e + t * d.e, n: a.n + t * d.n } }));
}

/** Chainage and offset (right of A→B positive) of point P relative to line A→B. */
export function chainageOffset(a: Pt, b: Pt, p: Pt) {
  const L = Math.hypot(b.e - a.e, b.n - a.n);
  if (L === 0) throw new UserError("the line start and end points are identical");
  const ue = (b.e - a.e) / L;
  const un = (b.n - a.n) / L;
  const dE = p.e - a.e;
  const dN = p.n - a.n;
  return { chainage: dE * ue + dN * un, offset: dE * un - dN * ue, length: L };
}

/** Point at a chainage along A→B and a perpendicular offset (right positive). */
export function pointAtChainage(a: Pt, b: Pt, chainage: number, offset: number): Pt {
  const L = Math.hypot(b.e - a.e, b.n - a.n);
  if (L === 0) throw new UserError("the line start and end points are identical");
  const ue = (b.e - a.e) / L;
  const un = (b.n - a.n) / L;
  return { e: a.e + chainage * ue + offset * un, n: a.n + chainage * un - offset * ue };
}
