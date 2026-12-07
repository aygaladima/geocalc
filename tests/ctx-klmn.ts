// Test helper: builds a Ctx like the app does (used by the GNSS module tests).
import { formatDMS, type AngleFormat } from "../src/lib/angles";
import type { Ctx } from "../src/calculators/types";

export function makeCtx(dec = 3, angle: AngleFormat = "dms"): Ctx {
  const f = (n: number, d?: number): string => {
    if (!Number.isFinite(n)) return "–";
    const dd = d ?? dec;
    let s = n.toFixed(dd);
    if (/^-0(\.0*)?$/.test(s)) s = s.slice(1);
    return s;
  };
  const ang = (deg: number): string => {
    if (!Number.isFinite(deg)) return "–";
    return angle === "dms" ? formatDMS(deg, Math.min(dec, 2)) : `${f(deg, Math.max(dec, 4))}°`;
  };
  return { dec, angle, f, ang };
}
