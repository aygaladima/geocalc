import { DEG, RAD, UserError } from "./angles";

export interface SimpleCurve {
  R: number; delta: number; T: number; L: number; LC: number; E: number; M: number; pc: number; pt: number; pi: number;
  degreeOfCurve: number; // arc definition, per 30 m of arc (degrees)
}

export function simpleCurve(R: number, deltaDeg: number, piChainage: number): SimpleCurve {
  if (!(R > 0)) throw new UserError("the radius must be greater than zero");
  if (!(deltaDeg > 0 && deltaDeg < 180)) throw new UserError("the deflection angle must be between 0° and 180°");
  const d = deltaDeg * DEG;
  const T = R * Math.tan(d / 2);
  const L = R * d;
  return {
    R, delta: deltaDeg, T, L,
    LC: 2 * R * Math.sin(d / 2),
    E: R * (1 / Math.cos(d / 2) - 1),
    M: R * (1 - Math.cos(d / 2)),
    pc: piChainage - T, pt: piChainage - T + L, pi: piChainage,
    degreeOfCurve: (30 / R) * RAD,
  };
}

export interface SettingOutRow {
  chainage: number; arc: number; deflection: number; chordFromPC: number; subChord: number;
}

/** Deflection-angle setting out from the PC at a peg interval. */
export function deflectionTable(c: SimpleCurve, interval: number): SettingOutRow[] {
  if (!(interval > 0)) throw new UserError("the peg interval must be greater than zero");
  const rows: SettingOutRow[] = [];
  const chains: number[] = [c.pc];
  let first = Math.ceil(c.pc / interval) * interval;
  if (first - c.pc < 1e-9) first += interval;
  for (let ch = first; ch < c.pt - 1e-9; ch += interval) chains.push(ch);
  chains.push(c.pt);
  let prevArc = 0;
  chains.forEach((ch, i) => {
    const arc = ch - c.pc;
    const defl = (arc / (2 * c.R)) * RAD;
    rows.push({
      chainage: ch, arc, deflection: defl,
      chordFromPC: 2 * c.R * Math.sin(arc / (2 * c.R)),
      subChord: i === 0 ? 0 : 2 * c.R * Math.sin((arc - prevArc) / (2 * c.R)),
    });
    prevArc = arc;
  });
  return rows;
}

export interface VerticalCurve {
  pvc: number; pvt: number; pvcRL: number; pvtRL: number; A: number; K: number; e: number;
  turning?: { chainage: number; rl: number };
  levelAt: (chainage: number) => number;
}

/** Symmetrical parabolic vertical curve. Grades in percent, L in metres. */
export function verticalCurve(piChainage: number, piRL: number, g1: number, g2: number, L: number): VerticalCurve {
  if (!(L > 0)) throw new UserError("the curve length must be greater than zero");
  if (g1 === g2) throw new UserError("the two grades are equal, so there is no curve");
  const pvc = piChainage - L / 2;
  const pvcRL = piRL - (g1 / 100) * (L / 2);
  const pvtRL = piRL + (g2 / 100) * (L / 2);
  const levelAt = (ch: number) => {
    const x = ch - pvc;
    return pvcRL + (g1 / 100) * x + ((g2 - g1) / (200 * L)) * x * x;
  };
  const A = g2 - g1;
  let turning: VerticalCurve["turning"];
  if (g1 * g2 < 0) {
    const x = (-g1 * L) / (g2 - g1);
    turning = { chainage: pvc + x, rl: levelAt(pvc + x) };
  }
  return { pvc, pvt: piChainage + L / 2, pvcRL, pvtRL, A, K: L / Math.abs(A), e: (Math.abs(A) / 100) * (L / 8), turning, levelAt };
}
