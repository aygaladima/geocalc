import { DEG, UserError, norm360, backBearing } from "./angles";
import type { Pt } from "./cogo";

export interface TraverseLegInput {
  name: string;
  /** Observed angle (angle mode) or whole-circle bearing (bearing mode), in decimal degrees. */
  value: number;
  /** Distance from this station to the next. */
  dist: number;
}

export interface TraverseInput {
  mode: "angles" | "bearings";
  start: Pt;
  /** Known end point for a link traverse. Omit for a closed loop. */
  end?: Pt;
  /** Bearing of the first leg (angle mode). */
  firstBearing?: number;
  /** Angle mode: true when the loop is run clockwise (interior angles on the right). */
  clockwise?: boolean;
  /** Angular tolerance coefficient c in ±c√n, in seconds. */
  c: number;
  legs: TraverseLegInput[];
}

export interface AdjustedSet {
  corrN: number[];
  corrE: number[];
  adjDN: number[];
  adjDE: number[];
  /** Coordinates of the station at the end of each leg (the final one is the closing point). */
  coords: Pt[];
  endMisN: number;
  endMisE: number;
}

export interface TraverseResult {
  mode: TraverseInput["mode"];
  n: number;
  angular?: {
    sumObserved: number;
    sumExpected: number;
    misclosure: number; // degrees (observed − expected)
    tolerance: number; // degrees
    ok: boolean;
    correctionEach: number; // degrees
  };
  legs: {
    from: string;
    to: string;
    observed: number;
    correctedAngle?: number;
    bearing: number;
    dist: number;
    dN: number;
    dE: number;
  }[];
  sumDist: number;
  sumDN: number;
  sumDE: number;
  misN: number; // computed − required
  misE: number;
  closingError: number;
  precision: number; // closing error ratio: perimeter / error (Infinity if exact)
  bowditch: AdjustedSet;
  transit: AdjustedSet;
}

export function computeTraverse(inp: TraverseInput): TraverseResult {
  const n = inp.legs.length;
  if (n < 2) throw new UserError("a traverse needs at least 2 legs");
  const loop = !inp.end;
  const names = inp.legs.map((l) => l.name);
  inp.legs.forEach((l, i) => {
    if (!(l.dist > 0)) throw new UserError(`row ${i + 1} (${l.name}): the distance must be greater than zero`);
  });

  let bearings: number[];
  let angular: TraverseResult["angular"];
  let corrected: number[] | undefined;

  if (inp.mode === "angles") {
    if (!loop) throw new UserError("angle mode needs a closed loop traverse (leave the end coordinates blank); use bearing mode for link traverses");
    if (n < 3) throw new UserError("a closed loop needs at least 3 stations");
    if (inp.firstBearing === undefined) throw new UserError("enter the bearing of the first leg");
    const sumObs = inp.legs.reduce((s, l) => s + l.value, 0);
    const expected = (n - 2) * 180;
    const mis = sumObs - expected;
    const tol = (inp.c * Math.sqrt(n)) / 3600;
    const corr = -mis / n;
    corrected = inp.legs.map((l) => l.value + corr);
    angular = { sumObserved: sumObs, sumExpected: expected, misclosure: mis, tolerance: tol, ok: Math.abs(mis) <= tol, correctionEach: corr };
    bearings = [];
    let b = inp.firstBearing;
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        const ang = corrected[i];
        b = inp.clockwise ? norm360(backBearing(b) - ang) : norm360(backBearing(b) + ang);
      }
      bearings.push(norm360(b));
    }
  } else {
    bearings = inp.legs.map((l) => norm360(l.value));
  }

  const dN = inp.legs.map((l, i) => l.dist * Math.cos(bearings[i] * DEG));
  const dE = inp.legs.map((l, i) => l.dist * Math.sin(bearings[i] * DEG));
  const sumDist = inp.legs.reduce((s, l) => s + l.dist, 0);
  const sumDN = dN.reduce((a, b) => a + b, 0);
  const sumDE = dE.reduce((a, b) => a + b, 0);
  const reqN = inp.end ? inp.end.n - inp.start.n : 0;
  const reqE = inp.end ? inp.end.e - inp.start.e : 0;
  const misN = sumDN - reqN;
  const misE = sumDE - reqE;
  const closingError = Math.hypot(misN, misE);

  const build = (cN: number[], cE: number[]): AdjustedSet => {
    const adjDN = dN.map((v, i) => v + cN[i]);
    const adjDE = dE.map((v, i) => v + cE[i]);
    const coords: Pt[] = [];
    let e = inp.start.e, nn = inp.start.n;
    for (let i = 0; i < n; i++) {
      e += adjDE[i];
      nn += adjDN[i];
      coords.push({ e, n: nn });
    }
    const target = inp.end ?? inp.start;
    return { corrN: cN, corrE: cE, adjDN, adjDE, coords, endMisN: nn - target.n, endMisE: e - target.e };
  };

  const bowN = inp.legs.map((l) => (-misN * l.dist) / sumDist);
  const bowE = inp.legs.map((l) => (-misE * l.dist) / sumDist);
  const sumAbsN = dN.reduce((s, v) => s + Math.abs(v), 0);
  const sumAbsE = dE.reduce((s, v) => s + Math.abs(v), 0);
  const traN = dN.map((v) => (sumAbsN > 0 ? (-misN * Math.abs(v)) / sumAbsN : 0));
  const traE = dE.map((v) => (sumAbsE > 0 ? (-misE * Math.abs(v)) / sumAbsE : 0));

  return {
    mode: inp.mode,
    n,
    angular,
    legs: inp.legs.map((l, i) => ({
      from: names[i],
      to: i + 1 < n ? names[i + 1] : loop ? names[0] : "End",
      observed: l.value,
      correctedAngle: corrected?.[i],
      bearing: bearings[i],
      dist: l.dist,
      dN: dN[i],
      dE: dE[i],
    })),
    sumDist,
    sumDN,
    sumDE,
    misN,
    misE,
    closingError,
    precision: closingError === 0 ? Infinity : sumDist / closingError,
    bowditch: build(bowN, bowE),
    transit: build(traN, traE),
  };
}
