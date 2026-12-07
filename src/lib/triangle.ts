import { DEG, RAD, UserError } from "./angles";

export interface Tri { a: number; b: number; c: number; A: number; B: number; C: number }
export interface TriKnown { a?: number; b?: number; c?: number; A?: number; B?: number; C?: number }

export interface TriSolution { tri: Tri; method: string; area: number }

const clampAcos = (x: number) => Math.acos(Math.max(-1, Math.min(1, x)));

function finish(t: Tri): Tri {
  return t;
}

/** Solve a triangle from three known elements (sides a,b,c opposite angles A,B,C; angles in degrees).
 *  Returns one solution, or two for the ambiguous SSA case. */
export function solveTriangle(k: TriKnown): { solutions: TriSolution[]; ambiguous: boolean; case: string } {
  const sides = (["a", "b", "c"] as const).filter((s) => k[s] !== undefined);
  const angs = (["A", "B", "C"] as const).filter((s) => k[s] !== undefined);
  if (sides.length + angs.length !== 3) throw new UserError("enter exactly three of the six elements (sides a, b, c and angles A, B, C)");
  if (sides.length === 0) throw new UserError("at least one side is needed: three angles give only the shape");
  for (const s of sides) if (!(k[s]! > 0)) throw new UserError(`side ${s} must be greater than zero`);
  for (const s of angs) if (!(k[s]! > 0 && k[s]! < 180)) throw new UserError(`angle ${s} must be between 0° and 180°`);
  const area = (t: Tri) => 0.5 * t.a * t.b * Math.sin(t.C * DEG);
  const wrap = (t: Tri, method: string): TriSolution => ({ tri: finish(t), method, area: area(t) });

  if (sides.length === 3) {
    const { a, b, c } = k as Required<Pick<TriKnown, "a" | "b" | "c">>;
    if (a + b <= c || a + c <= b || b + c <= a) throw new UserError("these three sides cannot form a triangle (the longest must be shorter than the other two added)");
    const A = clampAcos((b * b + c * c - a * a) / (2 * b * c)) * RAD;
    const B = clampAcos((a * a + c * c - b * b) / (2 * a * c)) * RAD;
    return { solutions: [wrap({ a, b, c, A, B, C: 180 - A - B }, "SSS (cosine rule)")], ambiguous: false, case: "SSS" };
  }

  if (angs.length === 3) throw new UserError("three angles and no side");

  if (angs.length === 2) {
    const t: Partial<Tri> = { ...k };
    const sum = angs.reduce((s, x) => s + k[x]!, 0);
    if (sum >= 180) throw new UserError("the two angles add to 180° or more, so no triangle exists");
    const missing = (["A", "B", "C"] as const).find((x) => k[x] === undefined)!;
    t[missing] = 180 - sum;
    const side = sides[0];
    const opp = side.toUpperCase() as "A" | "B" | "C";
    const ratio = k[side]! / Math.sin(t[opp]! * DEG);
    (["a", "b", "c"] as const).forEach((s) => (t[s] = ratio * Math.sin(t[s.toUpperCase() as "A" | "B" | "C"]! * DEG)));
    const included = (() => {
      const o = opp;
      return angs.includes(o) ? "AAS (sine rule)" : "ASA (sine rule)";
    })();
    return { solutions: [wrap(t as Tri, included)], ambiguous: false, case: included.slice(0, 3) };
  }

  // two sides and one angle
  const ang = angs[0];
  const [s1, s2] = sides;
  const angOpp = ang.toLowerCase() as "a" | "b" | "c";
  if (sides.includes(angOpp)) {
    // SSA: the known angle is opposite one of the known sides
    const other = sides.find((s) => s !== angOpp)!;
    const aOpp = k[angOpp]!, bOth = k[other]!;
    const sinOther = (bOth * Math.sin(k[ang]! * DEG)) / aOpp;
    if (sinOther > 1 + 1e-12) throw new UserError("no triangle exists: the side opposite the known angle is too short to reach");
    const o1 = Math.asin(Math.min(1, sinOther)) * RAD;
    const cands = [o1];
    if (Math.abs(o1 - 90) > 1e-9 && bOth > aOpp && o1 !== 180 - o1) cands.push(180 - o1);
    const sols: TriSolution[] = [];
    for (const oAng of cands) {
      const third = 180 - k[ang]! - oAng;
      if (third <= 1e-9) continue;
      const t: Partial<Tri> = { ...k };
      t[other.toUpperCase() as "A" | "B" | "C"] = oAng;
      const thirdName = (["A", "B", "C"] as const).find((x) => t[x] === undefined)!;
      t[thirdName] = third;
      const ratio = aOpp / Math.sin(k[ang]! * DEG);
      (["a", "b", "c"] as const).forEach((s) => (t[s] = ratio * Math.sin(t[s.toUpperCase() as "A" | "B" | "C"]! * DEG)));
      sols.push(wrap(t as Tri, "SSA (sine rule)"));
    }
    if (sols.length === 0) throw new UserError("no triangle exists for these values");
    return { solutions: sols, ambiguous: sols.length === 2, case: "SSA" };
  }
  // SAS: angle included between the two known sides
  const t: Partial<Tri> = { ...k };
  const [x, y] = [k[s1]!, k[s2]!];
  const third = angOpp;
  const thirdLen = Math.sqrt(x * x + y * y - 2 * x * y * Math.cos(k[ang]! * DEG));
  t[third] = thirdLen;
  const angleOf = (s: "a" | "b" | "c") => {
    const others = (["a", "b", "c"] as const).filter((z) => z !== s);
    const num = t[others[0]]! ** 2 + t[others[1]]! ** 2 - t[s]! ** 2;
    return clampAcos(num / (2 * t[others[0]]! * t[others[1]]!)) * RAD;
  };
  // use sine rule for the smaller angle to avoid precision loss, cosine rule for all is fine in doubles
  (["a", "b", "c"] as const).forEach((s) => {
    const A = s.toUpperCase() as "A" | "B" | "C";
    if (t[A] === undefined) t[A] = angleOf(s);
  });
  return { solutions: [wrap(t as Tri, "SAS (cosine rule)")], ambiguous: false, case: "SAS" };
}

/** Spherical excess (arc-seconds) of a small triangle on a sphere of radius R: ε = area / R². */
export function sphericalExcess(areaM2: number, R = 6371000): number {
  return (areaM2 / (R * R)) * RAD * 3600;
}

/** Legendre: spherical triangle sides → plane triangle with each angle reduced by ε/3. Returns plane angles (deg). */
export function legendreReduce(a: number, b: number, c: number, R = 6371000) {
  const sa = a / R, sb = b / R, sc = c / R;
  // spherical angles by the spherical cosine rule
  const ang = (x: number, y: number, z: number) => Math.acos((Math.cos(x) - Math.cos(y) * Math.cos(z)) / (Math.sin(y) * Math.sin(z))) * RAD;
  const A = ang(sa, sb, sc), B = ang(sb, sa, sc), C = ang(sc, sa, sb);
  const eps = A + B + C - 180;
  return { sphericalAngles: [A, B, C], excessSec: eps * 3600, planeAngles: [A - eps / 3, B - eps / 3, C - eps / 3] };
}
