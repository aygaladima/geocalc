import { parseAngle, UserError } from "../angles";
import type { AngleUnit, LengthUnit } from "./types";

const METRES: Record<LengthUnit, number> = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
  km: 1000,
  ft: 0.3048,
  "us-ft": 1200 / 3937,
};

/** Round to 10 decimal places and drop trailing zeros. */
function round10(value: number): number {
  return Number(value.toFixed(10));
}

/** Convert a dot-decimal number text to metres. Never throws. */
export function lengthToMetresText(numText: string, unit: LengthUnit): { text: string; changed: boolean } {
  if (unit === "m") return { text: String(numText ?? ""), changed: false };
  const raw = String(numText ?? "").trim();
  const value = Number(raw);
  if (raw === "" || !Number.isFinite(value)) return { text: raw, changed: false };
  const text = String(round10(value * METRES[unit]));
  return { text, changed: text !== raw };
}

/** Convert one angle cell to GeoCalc decimal degrees. Never throws. */
export function angleToText(
  cell: string,
  unit: AngleUnit,
): { ok: true; text: string; changed: boolean } | { ok: false; why: string } {
  const raw = String(cell ?? "").trim();
  if (unit === "geocalc") {
    try {
      parseAngle(raw);
      return { ok: true, text: raw, changed: false };
    } catch (error) {
      if (error instanceof UserError) return { ok: false, why: error.message };
      return { ok: false, why: `"${raw}" is not a valid angle` };
    }
  }
  if (unit === "packed-dms") return packedDms(raw);

  const value = Number(raw);
  if (raw === "" || !Number.isFinite(value)) return { ok: false, why: `"${raw}" is not a number` };
  const degrees = unit === "gon" ? value * 0.9 : (value * 180) / Math.PI;
  const text = String(round10(degrees));
  return { ok: true, text, changed: text !== raw };
}

/** DDD.MMSSss, as written by some instruments: 45.3015 means 45°30′15″. */
function packedDms(raw: string): { ok: true; text: string; changed: boolean } | { ok: false; why: string } {
  const match = raw.match(/^([+-]?)(\d+)(?:\.(\d+))?$/);
  if (!match) {
    return {
      ok: false,
      why: `"${raw}" is not in the DDD.MMSSss form (for example 45.3015 for 45°30′15″)`,
    };
  }
  const sign = match[1] === "-" ? -1 : 1;
  const degrees = Number(match[2]);
  const fraction = match[3] ?? "";
  if (fraction === "") {
    const text = String(round10(sign * degrees));
    return { ok: true, text, changed: text !== raw };
  }
  if (fraction.length < 4) {
    return {
      ok: false,
      why: `the part after the point in "${raw}" is too short; write four digits for minutes and seconds, for example 45.3015`,
    };
  }
  const minutes = Number(fraction.slice(0, 2));
  const seconds = Number(fraction.slice(2));
  if (minutes >= 60) return { ok: false, why: `the minutes part ${fraction.slice(0, 2)} is not below 60` };
  if (seconds >= 60) return { ok: false, why: `the seconds part ${fraction.slice(2)} is not below 60` };
  const text = String(round10(sign * (degrees + minutes / 60 + seconds / 3600)));
  return { ok: true, text, changed: text !== raw };
}
