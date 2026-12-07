// Module K maths: NMEA 0183 sentence decoding. Pure functions, no DOM.
// Source for sentence layouts: NMEA 0183 (the standard itself is paid; field layouts follow the publicly documented
// GGA, RMC, GSA, GSV, VTG and GLL formats in receiver manuals and gpsd's NMEA reference). Fix-quality text: see FIX_QUALITY.
import { UserError } from "./angles";

/** GGA field 6. Values 0..8 as commonly published for NMEA 0183 v2.3/v4.x. UNVERIFIED against the paid standard text. */
export const FIX_QUALITY: Record<number, string> = {
  0: "invalid (no fix)",
  1: "GPS fix (SPS)",
  2: "differential GPS fix (DGPS)",
  3: "PPS fix",
  4: "RTK fixed",
  5: "RTK float",
  6: "estimated (dead reckoning)",
  7: "manual input mode",
  8: "simulation mode",
};
export const FIX_QUALITY_STATUS = "UNVERIFIED";

export function nmeaChecksum(body: string): string {
  let x = 0;
  for (let i = 0; i < body.length; i++) x ^= body.charCodeAt(i);
  return x.toString(16).toUpperCase().padStart(2, "0");
}

/** Build a complete sentence with a correct checksum from "GPGGA,..." (without $ and *). */
export function makeSentence(body: string): string {
  return `$${body}*${nmeaChecksum(body)}`;
}

/** ddmm.mmmm / dddmm.mmmm plus hemisphere letter to signed decimal degrees */
export function nmeaCoordToDeg(value: string, hemi: string, isLat: boolean): number | undefined {
  const v = value.trim();
  if (v === "") return undefined;
  const digitsDeg = isLat ? 2 : 3;
  if (!/^\d+(\.\d*)?$/.test(v) || v.split(".")[0].length !== digitsDeg + 2) {
    throw new UserError(`The coordinate "${v}" must look like ${isLat ? "ddmm.mmmm" : "dddmm.mmmm"}.`);
  }
  const deg = Number(v.slice(0, digitsDeg));
  const min = Number(v.slice(digitsDeg));
  if (min >= 60) throw new UserError(`The coordinate "${v}" has minutes of 60 or more.`);
  const h = hemi.trim().toUpperCase();
  const okH = isLat ? ["N", "S"] : ["E", "W"];
  if (!okH.includes(h)) throw new UserError(`The hemisphere "${hemi}" for "${v}" must be ${okH.join(" or ")}.`);
  const d = deg + min / 60;
  if (isLat ? d > 90 : d > 180) throw new UserError(`The coordinate "${v}" is outside the valid range.`);
  return h === "S" || h === "W" ? -d : d;
}

export interface NmeaSentence {
  line: number;
  raw: string;
  /** false if the line is not a $...-style sentence */
  isSentence: boolean;
  talker: string;
  type: string;
  /** undefined when the sentence carries no *hh checksum */
  checksumOk?: boolean;
  checksumGiven?: string;
  checksumComputed?: string;
  fields: string[];
  known: boolean;
  /** decoded name/value pairs */
  decoded: [string, string][];
  position?: { source: string; time: string; lat?: number; lon?: number; alt?: number; quality: string };
}

const KNOWN = ["GGA", "RMC", "GSA", "GSV", "VTG", "GLL"];

function fmtTime(t: string): string {
  const m = /^(\d{2})(\d{2})(\d{2}(?:\.\d*)?)$/.exec(t.trim());
  return m ? `${m[1]}:${m[2]}:${m[3]} UTC` : t.trim();
}

function fmtDate(t: string): string {
  const m = /^(\d{2})(\d{2})(\d{2})$/.exec(t.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]} (DD-MM-YY)` : t.trim();
}

function pair(label: string, val: string, unit = ""): [string, string] {
  return [label, val.trim() === "" ? "(empty)" : val.trim() + unit];
}

function numOrEmpty(s: string, label: string, line: number): number | undefined {
  if (s.trim() === "") return undefined;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new UserError(`Line ${line}: ${label} "${s}" is not a number.`);
  return n;
}

export function parseNmeaLine(raw: string, line: number): NmeaSentence {
  const text = raw.trim();
  const base: NmeaSentence = { line, raw: text, isSentence: false, talker: "", type: "", fields: [], known: false, decoded: [] };
  const m = /^\$([^*]*)(?:\*([0-9A-Fa-f]{2}))?$/.exec(text);
  if (!m) return base;
  const body = m[1];
  const fields = body.split(",");
  const id = fields[0];
  base.isSentence = true;
  base.fields = fields.slice(1);
  if (id.length === 5 && /^[A-Z]{2}[A-Z0-9]{3}$/.test(id)) {
    base.talker = id.slice(0, 2);
    base.type = id.slice(2);
  } else {
    base.talker = "";
    base.type = id;
  }
  if (m[2] !== undefined) {
    base.checksumGiven = m[2].toUpperCase();
    base.checksumComputed = nmeaChecksum(body);
    base.checksumOk = base.checksumGiven === base.checksumComputed;
  }
  base.known = KNOWN.includes(base.type);
  if (!base.known) return base;
  const f = base.fields;
  const g = (i: number) => f[i] ?? "";
  switch (base.type) {
    case "GGA": {
      const lat = nmeaCoordToDeg(g(1), g(2), true);
      const lon = nmeaCoordToDeg(g(3), g(4), false);
      const q = g(5).trim() === "" ? undefined : Number(g(5));
      const qText = q === undefined || !Number.isInteger(q) ? "(empty)" : `${q} = ${FIX_QUALITY[q] ?? "reserved or unknown code"}`;
      const alt = numOrEmpty(g(8), "altitude", line);
      base.decoded = [
        pair("UTC time", fmtTime(g(0))),
        pair("Latitude (deg)", lat === undefined ? "" : lat.toFixed(8)),
        pair("Longitude (deg)", lon === undefined ? "" : lon.toFixed(8)),
        ["Fix quality", `${qText} [${FIX_QUALITY_STATUS}]`],
        pair("Satellites used", g(6)),
        pair("HDOP", g(7)),
        pair("Antenna altitude above mean sea level", g(8), " m"),
        pair("Geoid separation", g(10), " m"),
        pair("Age of differential data", g(12), " s"),
        pair("Differential station ID", g(13)),
      ];
      base.position = { source: "GGA", time: fmtTime(g(0)), lat, lon, alt, quality: qText };
      break;
    }
    case "RMC": {
      const lat = nmeaCoordToDeg(g(2), g(3), true);
      const lon = nmeaCoordToDeg(g(4), g(5), false);
      const status = g(1).trim().toUpperCase();
      base.decoded = [
        pair("UTC time", fmtTime(g(0))),
        ["Status", status === "A" ? "A = valid" : status === "V" ? "V = warning (navigation receiver warning)" : g(1) || "(empty)"],
        pair("Latitude (deg)", lat === undefined ? "" : lat.toFixed(8)),
        pair("Longitude (deg)", lon === undefined ? "" : lon.toFixed(8)),
        pair("Speed over ground", g(6), " knots"),
        pair("Course over ground (true)", g(7), "°"),
        pair("Date", fmtDate(g(8))),
        pair("Magnetic variation", g(9) === "" ? "" : `${g(9)}° ${g(10)}`),
        pair("Mode indicator", g(11)),
      ];
      base.position = { source: "RMC", time: fmtTime(g(0)), lat, lon, quality: status === "A" ? "valid" : "warning" };
      break;
    }
    case "GLL": {
      const lat = nmeaCoordToDeg(g(0), g(1), true);
      const lon = nmeaCoordToDeg(g(2), g(3), false);
      const status = g(5).trim().toUpperCase();
      base.decoded = [
        pair("Latitude (deg)", lat === undefined ? "" : lat.toFixed(8)),
        pair("Longitude (deg)", lon === undefined ? "" : lon.toFixed(8)),
        pair("UTC time", fmtTime(g(4))),
        ["Status", status === "A" ? "A = valid" : status === "V" ? "V = invalid" : g(5) || "(empty)"],
        pair("Mode indicator", g(6)),
      ];
      base.position = { source: "GLL", time: fmtTime(g(4)), lat, lon, quality: status === "A" ? "valid" : "invalid" };
      break;
    }
    case "GSA": {
      const fixType = g(1);
      const prns = f.slice(2, 14).filter((x) => x.trim() !== "");
      base.decoded = [
        ["Selection mode", g(0) === "A" ? "A = automatic 2D/3D" : g(0) === "M" ? "M = manual" : g(0) || "(empty)"],
        ["Fix type", fixType === "1" ? "1 = no fix" : fixType === "2" ? "2 = 2D" : fixType === "3" ? "3 = 3D" : fixType || "(empty)"],
        ["Satellites used (PRN)", prns.length ? prns.join(" ") : "(none)"],
        pair("PDOP", g(14)),
        pair("HDOP", g(15)),
        pair("VDOP", g(16)),
      ];
      break;
    }
    case "GSV": {
      base.decoded = [pair("Messages in this group", g(0)), pair("This message number", g(1)), pair("Satellites in view", g(2))];
      for (let k = 3; k + 3 < f.length + 3 && k < f.length; k += 4) {
        if (f.slice(k, k + 4).every((x) => x.trim() === "")) continue;
        base.decoded.push([`Satellite PRN ${g(k) || "?"}`, `elevation ${g(k + 1) || "?"}°, azimuth ${g(k + 2) || "?"}°, SNR ${g(k + 3).trim() === "" ? "none" : g(k + 3) + " dB-Hz"}`]);
      }
      break;
    }
    case "VTG": {
      base.decoded = [
        pair("Course over ground (true)", g(0), "°"),
        pair("Course over ground (magnetic)", g(2), "°"),
        pair("Speed", g(4), " knots"),
        pair("Speed", g(6), " km/h"),
        pair("Mode indicator", g(8)),
      ];
      break;
    }
  }
  return base;
}

export function parseNmeaText(text: string): NmeaSentence[] {
  const out: NmeaSentence[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    if (raw.trim() === "") return;
    try {
      out.push(parseNmeaLine(raw, i + 1));
    } catch (e) {
      if (e instanceof UserError && !e.message.startsWith("Line ")) throw new UserError(`Line ${i + 1}: ${e.message}`);
      throw e;
    }
  });
  return out;
}
