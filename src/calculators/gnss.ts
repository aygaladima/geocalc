// Module K: GNSS & positioning calculators. Plain data objects; all maths is in src/lib/gnss*.ts.
import { UserError } from "../lib/angles";
import { kv, note, optNum, parseAng, reqNum, str } from "./helpers";
import type { Block, Calculator, Ctx, Field, PlotData } from "./types";
import { chiSquareLimits95 } from "../lib/lsq";
import { K95_2D } from "../lib/lsq";
import {
  K95_1D, adjustNetwork, baselineGeometry, baselinePrecision, dop, dopDesignMatrix, enuMatrix, loopClosure, modeAccuracy,
  siteCalibration, ecefDeltaToEnu, type AccuracyMode, type CalPoint, type HeightModel, type LoopRowIn, type NetBaseline, type NetFixed,
} from "../lib/gnss";
import {
  LEAP_SECOND_TABLE, allForms, leapTableToText, parseCalendar, parseLeapTable, taiFromDoy, taiFromGpsCalendar, taiFromGpsWeek,
  taiFromMjd, taiFromTaiCalendar, utcToTai, civilFromDays, type Calendar,
} from "../lib/gnss-time";
import { FIX_QUALITY_STATUS, nmeaCoordToDeg, parseNmeaText } from "../lib/gnss-nmea";
import { makeSentence } from "../lib/gnss-nmea";
import { cellName, cellNum, cellNumOpt, pad2, rowsOf } from "../lib/klmn-util";

const GROUP = "GNSS & positioning";

const mat = (m: number[][], d: number): string[] => m.map((r) => "  [ " + r.map((x) => x.toFixed(d).padStart(d + 5)).join("  ") + " ]");

const area = (label: string, key: string, rows: number, hint?: string): Field => ({ key, label, type: "textarea", rows, hint });

// ------------------------------------------------------------------ gnss-baseline
const baseline: Calculator = {
  id: "gnss-baseline",
  group: GROUP,
  title: "Baseline vectors to local geometry",
  hint: "Turns ECEF baseline components (ΔX, ΔY, ΔZ) into east, north, up, lengths, azimuth and vertical angle at the reference station.",
  keywords: "gnss baseline ecef enu delta x y z azimuth slope ppm precision rtk static vector",
  fields: [
    { key: "lat", label: "Reference station latitude (WGS 84)", type: "text", placeholder: "9.0579 or 9 03 28.4", half: true },
    { key: "lon", label: "Reference station longitude (WGS 84)", type: "text", placeholder: "7.4951", half: true },
    { key: "h", label: "Reference ellipsoidal height (m)", type: "text", half: true },
    { key: "fixed", label: "Fixed part a of the precision (mm), optional", type: "text", half: true, hint: "Used to split σ into a mm + b ppm. Leave empty to show ppm only." },
    { ...area("Baselines: name, ΔX, ΔY, ΔZ [, σ horizontal mm, σ vertical mm] (one per line)", "rows", 6), importColumns: ["name", "dx", "dy", "dz", "sh", "sv"] },
  ],
  example: {
    lat: "9.0579", lon: "7.4951", h: "476.2", fixed: "3",
    rows: "BM-Garki, -280.6214, 1224.2553, 822.2900, 4, 8\nBM-Wuse, 51.6762, -2323.9151, 1523.5452, 4, 8\nBM-Maitama, 15.2032, 4158.0091, -3334.1165, 5, 10",
  },
  compute(v, ctx) {
    const lat = parseAng(str(v, "lat"), "Reference latitude");
    const lon = parseAng(str(v, "lon"), "Reference longitude");
    const h = reqNum(v, "h", "Reference ellipsoidal height");
    const fixed = optNum(v, "fixed") ?? 0;
    const rows = rowsOf(str(v, "rows"), ["name", "ΔX", "ΔY", "ΔZ"], 4, 1, "The baseline list");
    const R = enuMatrix(lat, lon);
    const working: string[] = [
      "Rotation from ECEF to the local east-north-up frame at the reference station (φ = latitude, λ = longitude):",
      "  [ΔE]   [ −sin λ          cos λ          0     ] [ΔX]",
      "  [ΔN] = [ −sin φ cos λ   −sin φ sin λ    cos φ ] [ΔY]",
      "  [ΔU]   [  cos φ cos λ    cos φ sin λ    sin φ ] [ΔZ]",
      `With φ = ${lat} °, λ = ${lon} °, h = ${ctx.f(h)} m the matrix is:`,
      ...mat(R, 8),
      "Slope = √(ΔE² + ΔN² + ΔU²);  horizontal = √(ΔE² + ΔN²);  azimuth = atan2(ΔE, ΔN);  vertical angle = atan2(ΔU, horizontal).",
      "Precision: ppm = σ[mm] / length[km];  with fixed part a: b = √(σ² − a²) / length[km].",
      "",
    ];
    const tab: string[][] = [], prec: string[][] = [];
    const polys: PlotData["polys"] = [], points: NonNullable<PlotData["points"]> = [{ e: 0, n: 0, label: "REF", fixed: true }];
    for (const r of rows) {
      const name = cellName(r.cells, 0, "the name", r.line);
      const dx = cellNum(r.cells, 1, "ΔX", r.line), dy = cellNum(r.cells, 2, "ΔY", r.line), dz = cellNum(r.cells, 3, "ΔZ", r.line);
      const g = baselineGeometry(lat, lon, dx, dy, dz);
      tab.push([name, ctx.f(dx), ctx.f(dy), ctx.f(dz), ctx.f(g.e), ctx.f(g.n), ctx.f(g.u), ctx.f(g.slope), ctx.f(g.horizontal), ctx.ang(g.azimuthDeg), ctx.ang(g.verticalAngleDeg)]);
      polys.push({ pts: [[0, 0], [g.e, g.n]] });
      points.push({ e: g.e, n: g.n, label: name });
      working.push(`${name}: ΔE = ${ctx.f(g.e, 4)}, ΔN = ${ctx.f(g.n, 4)}, ΔU = ${ctx.f(g.u, 4)};  slope = ${ctx.f(g.slope, 4)} m, horizontal = ${ctx.f(g.horizontal, 4)} m, azimuth ${ctx.ang(g.azimuthDeg)}, vertical angle ${ctx.ang(g.verticalAngleDeg)}`);
      const sh = cellNumOpt(r.cells, 4, "σ horizontal", r.line), sv = cellNumOpt(r.cells, 5, "σ vertical", r.line);
      if (sh !== undefined || sv !== undefined) {
        const ph = sh === undefined ? undefined : baselinePrecision(sh, g.slope, fixed);
        const pv = sv === undefined ? undefined : baselinePrecision(sv, g.slope, fixed);
        prec.push([name, sh === undefined ? "–" : ctx.f(sh, 1), ph ? ctx.f(ph.ppm, 2) : "–", ph && fixed > 0 ? `${ctx.f(fixed, 1)} mm + ${ctx.f(ph.b, 2)} ppm` : "–", sv === undefined ? "–" : ctx.f(sv, 1), pv ? ctx.f(pv.ppm, 2) : "–", pv && fixed > 0 ? `${ctx.f(fixed, 1)} mm + ${ctx.f(pv.b, 2)} ppm` : "–"]);
        if (ph) working.push(`  horizontal: ${ctx.f(sh!, 1)} mm / ${ctx.f(g.slope / 1000, 4)} km = ${ctx.f(ph.ppm, 3)} ppm`);
      }
    }
    const blocks: Block[] = [
      { kind: "table", title: "Baselines in the local frame (m)", columns: ["Name", "ΔX", "ΔY", "ΔZ", "ΔE", "ΔN", "ΔU", "Slope", "Horizontal", "Azimuth", "Vertical angle"], rows: tab, csvName: "gnss-baselines-local" },
    ];
    if (prec.length) blocks.push({ kind: "table", title: "Baseline precision", columns: ["Name", "σ horiz (mm)", "ppm horiz", "a + b ppm horiz", "σ vert (mm)", "ppm vert", "a + b ppm vert"], rows: prec, csvName: "gnss-baseline-precision" });
    blocks.push({ kind: "plot", title: "Baselines in plan (east →, north ↑, metres from the reference station)", data: { polys, points } });
    return { blocks, working };
  },
};

// ------------------------------------------------------------------ gnss-loop-closure
const loop: Calculator = {
  id: "gnss-loop-closure",
  group: GROUP,
  title: "Loop and triangle closure",
  hint: "Adds baseline vectors around a closed loop and compares the misclosure with a tolerance in ppm that you type.",
  keywords: "gnss loop closure triangle misclosure ppm baseline check",
  fields: [
    { ...area("Baselines in loop order: from, to, ΔX, ΔY, ΔZ [, R] (one per line)", "rows", 6, "Put R in the last column of a row that is written against the loop direction."), importColumns: ["from", "to", "dx", "dy", "dz"] },
    { key: "rev", label: "Row is reversed: flip the sign of rows that run against the loop (marked R, or detected from the station names)", type: "checkbox" },
    { key: "tol", label: "Tolerance (ppm of loop length)", type: "text", half: true, hint: "EXAMPLE 10 ppm, not an official limit. Enter the limit of your specification." },
    { key: "lat", label: "Approximate latitude (for the plot only, optional)", type: "text", half: true },
    { key: "lon", label: "Approximate longitude (for the plot only, optional)", type: "text", half: true },
  ],
  example: {
    rows: "P1, P2, 332.3035, -3548.1731, 701.2465\nP2, P3, -36.4757, 6481.9272, -4857.6559\nP1, P3, 295.8289, 2933.7579, -4156.4065",
    rev: true, tol: "10", lat: "9.0579", lon: "7.4951",
  },
  compute(v, ctx) {
    const rows = rowsOf(str(v, "rows"), ["from", "to", "ΔX", "ΔY", "ΔZ"], 5, 3, "The loop list");
    const tol = reqNum(v, "tol", "Tolerance");
    if (tol < 0) throw new UserError("The tolerance cannot be negative.");
    const rev = v.rev === true;
    const inRows: LoopRowIn[] = rows.map((r) => ({
      line: r.line, from: cellName(r.cells, 0, "the from-station", r.line), to: cellName(r.cells, 1, "the to-station", r.line),
      dx: cellNum(r.cells, 2, "ΔX", r.line), dy: cellNum(r.cells, 3, "ΔY", r.line), dz: cellNum(r.cells, 4, "ΔZ", r.line),
      flagR: /^r(ev(ersed)?)?$/i.test((r.cells[5] ?? "").trim()),
    }));
    const res = loopClosure(inRows, rev);
    const pass = res.ppm <= tol;
    const blocks: Block[] = [
      kv([
        ["Misclosure in X (m)", ctx.f(res.wx, 4)], ["Misclosure in Y (m)", ctx.f(res.wy, 4)], ["Misclosure in Z (m)", ctx.f(res.wz, 4)],
        ["Linear misclosure (m)", ctx.f(res.linear, 4)], ["Loop length (m)", ctx.f(res.length)], ["Closure (ppm)", ctx.f(res.ppm, 2)],
      ], "Loop closure"),
      { kind: "table", title: "Baselines as used", columns: ["From", "To", "Reversed", "ΔX", "ΔY", "ΔZ", "Length (m)"], rows: res.rows.map((r) => [r.start, r.end, r.reversed ? "yes" : "no", ctx.f(r.sx, 4), ctx.f(r.sy, 4), ctx.f(r.sz, 4), ctx.f(r.length)]), totals: ["Sum", "", "", ctx.f(res.wx, 4), ctx.f(res.wy, 4), ctx.f(res.wz, 4), ctx.f(res.length)], csvName: "gnss-loop" },
      { kind: "checks", items: [{ label: `Closure ${ctx.f(res.ppm, 2)} ppm against tolerance ${ctx.f(tol, 2)} ppm`, pass, detail: pass ? "Passes" : "Fails" }] },
      note("The tolerance is whatever you typed. The example value of 10 ppm is an example, not an official limit.", "info"),
    ];
    const latS = str(v, "lat").trim(), lonS = str(v, "lon").trim();
    if (latS && lonS) {
      const lat = parseAng(latS, "Latitude"), lon = parseAng(lonS, "Longitude");
      let e = 0, n = 0;
      const pts: [number, number][] = [[0, 0]];
      const points: NonNullable<PlotData["points"]> = [{ e: 0, n: 0, label: res.rows[0].start, fixed: true }];
      for (const r of res.rows) {
        const d = ecefDeltaToEnu(lat, lon, [r.sx, r.sy, r.sz]);
        e += d.e; n += d.n;
        pts.push([e, n]);
        points.push({ e, n, label: r.end });
      }
      points.pop();
      blocks.push({ kind: "plot", title: "Loop shape in plan (east →, north ↑, metres)", data: { polys: [{ pts, closed: true }], points } });
    }
    const working = [
      "Misclosure: w = Σ (signed ΔX, ΔY, ΔZ) around the loop.",
      `wX = ${ctx.f(res.wx, 4)}, wY = ${ctx.f(res.wy, 4)}, wZ = ${ctx.f(res.wz, 4)}`,
      `Linear misclosure = √(wX² + wY² + wZ²) = ${ctx.f(res.linear, 4)} m`,
      `Loop length = Σ √(ΔX² + ΔY² + ΔZ²) = ${ctx.f(res.length, 3)} m`,
      `Closure = linear misclosure / loop length × 10⁶ = ${ctx.f(res.linear, 4)} / ${ctx.f(res.length, 3)} × 10⁶ = ${ctx.f(res.ppm, 3)} ppm`,
      `Tolerance ${ctx.f(tol, 2)} ppm: ${pass ? "Passes" : "Fails"}`,
    ];
    return { blocks, working };
  },
};

// ------------------------------------------------------------------ gnss-time
const TIME_MODES = [
  { value: "utc", label: "UTC calendar (YYYY-MM-DD HH:MM:SS)" },
  { value: "gps", label: "GPS time calendar (YYYY-MM-DD HH:MM:SS)" },
  { value: "tai", label: "TAI calendar (YYYY-MM-DD HH:MM:SS)" },
  { value: "jd", label: "Julian Date (UTC)" },
  { value: "mjd", label: "Modified Julian Date (UTC)" },
  { value: "doy", label: "Year, day of year, time (UTC): 2026 339 14:30:15" },
  { value: "week", label: "GPS week, time of week: 2400, 345600.5" },
];

const calText = (c: Calendar, dec = 3) => `${c.y}-${pad2(c.mo)}-${pad2(c.d)} ${pad2(c.h)}:${pad2(c.mi)}:${(c.s < 10 ? "0" : "") + c.s.toFixed(dec)}`;

const time: Calculator = {
  id: "gnss-time",
  group: GROUP,
  title: "GNSS time conversions",
  hint: "Converts between UTC, GPS time, TAI, Julian Date, MJD, day of year and GPS week with a leap-second table you can extend.",
  keywords: "gps time utc tai julian date mjd week tow leap second rollover day of year",
  fields: [
    { key: "mode", label: "The time you are entering is", type: "select", options: TIME_MODES, half: true },
    { key: "value", label: "Time value", type: "text", half: true, placeholder: "2026-12-05 14:30:15.000" },
    { key: "roll", label: "Week rollovers to add (×1024 weeks), only for the GPS week form", type: "text", half: true, showIf: (x) => x.mode === "week" },
    { key: "leap", label: "Leap-second table: date, TAI − UTC seconds (one per line; add new steps at the end)", importColumns: ["Date", "TAI − UTC (s)"], type: "textarea", rows: 8 },
  ],
  example: { mode: "utc", value: "2026-12-05 14:30:15.000", roll: "0", leap: leapTableToText(LEAP_SECOND_TABLE) },
  compute(v, ctx) {
    const table = parseLeapTable(str(v, "leap"));
    const mode = str(v, "mode") || "utc";
    const text = str(v, "value").trim();
    if (text === "") throw new UserError("Time value is empty. Type the time you want to convert.");
    let tai: number;
    const number = (what: string) => {
      const n = Number(text);
      if (!Number.isFinite(n)) throw new UserError(`${what} "${text}" is not a number.`);
      return n;
    };
    if (mode === "utc") tai = utcToTai(parseCalendar(text, "UTC time"), table);
    else if (mode === "gps") tai = taiFromGpsCalendar(parseCalendar(text, "GPS time"));
    else if (mode === "tai") tai = taiFromTaiCalendar(parseCalendar(text, "TAI time"));
    else if (mode === "jd") tai = taiFromMjd(number("Julian Date") - 2400000.5, table);
    else if (mode === "mjd") tai = taiFromMjd(number("Modified Julian Date"), table);
    else if (mode === "doy") {
      const m = /^(\d{4})[ ,]+(\d{1,3})(?:[ ,]+(\d{1,2}):(\d{1,2}):(\d{1,2}(?:\.\d*)?))?$/.exec(text);
      if (!m) throw new UserError(`"${text}" must look like 2026 339 14:30:15 (year, day of year, time).`);
      tai = taiFromDoy(+m[1], +m[2], m[3] ? +m[3] * 3600 + +m[4] * 60 + +m[5] : 0, table);
    } else {
      const parts = text.split(/[ ,]+/).filter(Boolean);
      if (parts.length !== 2 || parts.some((p) => !Number.isFinite(Number(p)))) throw new UserError(`"${text}" must look like 2400, 345600.5 (GPS week, then seconds of week).`);
      const roll = optNum(v, "roll") ?? 0;
      tai = taiFromGpsWeek(Number(parts[0]) + 1024 * roll, Number(parts[1]));
    }
    const f = allForms(tai, table);
    const last = table[table.length - 1];
    const lc = civilFromDays(last.days);
    const blocks: Block[] = [
      kv([
        ["UTC", calText(f.utc)], ["GPS time", calText(f.gps)], ["TAI", calText(f.tai)],
        ["TAI − UTC (s)", ctx.f(f.taiMinusUtc, 0)], ["GPS − UTC (s)", ctx.f(f.gpsMinusUtc, 0)], ["TAI − GPS (s, exact)", "19"],
      ], "Calendar forms"),
      kv([
        ["Julian Date (UTC)", ctx.f(f.jd, 6)], ["Modified Julian Date (UTC)", ctx.f(f.mjd, 6)], ["Year and day of year (UTC)", `${f.utc.y}, day ${f.doy}`],
        ["Seconds since GPS epoch", ctx.f(f.gpsSeconds, 3)], ["GPS week (full)", ctx.f(f.gpsWeek, 0)], ["GPS week modulo 1024", ctx.f(f.gpsWeekMod1024, 0)],
        ["Week rollovers completed", ctx.f(f.gpsRollovers, 0)], ["Time of week (s)", ctx.f(f.tow, 3)], ["Day of GPS week (0 = Sunday)", ctx.f(f.dayOfWeek, 0)],
      ], "Numeric forms"),
      note(`No leap second after the last table entry (${lc.y}-${pad2(lc.mo)}-${pad2(lc.d)}, TAI − UTC = ${last.taiMinusUtc} s) is assumed; verify at iers.org (IERS Bulletin C). Add new steps in the table box.`, "warn"),
    ];
    if (f.utc.s >= 60) blocks.push(note("This instant is a leap second (23:59:60 UTC).", "info"));
    if (mode === "jd" || mode === "mjd") blocks.push(note("JD and MJD of UTC are counted as 86400 s per day, so a leap second has no unique value of its own.", "info"));
    const working = [
      "Fixed facts: GPS epoch = 1980-01-06 00:00:00 UTC; TAI − GPS = 19 s exactly (IS-GPS-200; BIPM).",
      `TAI − UTC from the table for this date = ${f.taiMinusUtc} s (table source: IERS Bulletin C / Leap_Second.dat).`,
      `GPS time = TAI − 19 s = UTC + (${f.taiMinusUtc} − 19) = UTC + ${f.gpsMinusUtc} s`,
      `Seconds since GPS epoch = ${ctx.f(f.gpsSeconds, 3)}`,
      `GPS week = floor(${ctx.f(f.gpsSeconds, 3)} / 604800) = ${f.gpsWeek};  time of week = ${ctx.f(f.tow, 3)} s`,
      `Rollovers = floor(${f.gpsWeek} / 1024) = ${f.gpsRollovers};  week mod 1024 = ${f.gpsWeekMod1024}`,
      "MJD = (days since 1970-01-01) + 40587 + (seconds of day / 86400);  JD = MJD + 2400000.5",
      `MJD = ${ctx.f(f.mjd, 6)};  JD = ${ctx.f(f.jd, 6)}`,
    ];
    return { blocks, working };
  },
};

// ------------------------------------------------------------------ gnss-dop
const dopCalc: Calculator = {
  id: "gnss-dop",
  group: GROUP,
  title: "Dilution of precision (DOP)",
  hint: "Computes GDOP, PDOP, HDOP, VDOP and TDOP from satellite azimuth and elevation, with an optional elevation mask.",
  keywords: "dop gdop pdop hdop vdop tdop satellites sky plot geometry mask",
  fields: [
    { ...area("Satellites: name, azimuth°, elevation° (one per line)", "rows", 9), importColumns: ["name", "az", "el"] },
    { key: "mask", label: "Elevation mask (°), optional", type: "text", half: true, hint: "Satellites below this elevation are left out." },
  ],
  example: { rows: "G05, 35, 62\nG12, 118, 41\nG19, 204, 27\nG25, 281, 55\nG30, 330, 18\nE04, 160, 72\nE11, 75, 33\nR07, 250, 8", mask: "10" },
  compute(v, ctx) {
    const rows = rowsOf(str(v, "rows"), ["name", "azimuth°", "elevation°"], 3, 4, "The satellite list");
    const mask = optNum(v, "mask") ?? 0;
    const used: { name: string; azDeg: number; elDeg: number }[] = [], dropped: string[] = [];
    for (const r of rows) {
      const name = cellName(r.cells, 0, "the satellite name", r.line);
      const az = parseAng(r.cells[1], `Line ${r.line}: Azimuth`);
      const el = parseAng(r.cells[2], `Line ${r.line}: Elevation`);
      if (el < -90 || el > 90) throw new UserError(`Line ${r.line}: Elevation ${el}° must be between -90° and 90°.`);
      if (el < 0) throw new UserError(`Line ${r.line}: Elevation ${el}° is below the horizon, so the satellite cannot be tracked.`);
      if (el < mask) dropped.push(`${name} (${ctx.f(el, 1)}°)`);
      else used.push({ name, azDeg: ((az % 360) + 360) % 360, elDeg: el });
    }
    if (used.length < 4) throw new UserError(`Only ${used.length} satellite${used.length === 1 ? "" : "s"} above the ${ctx.f(mask, 1)}° mask: at least 4 are needed.`);
    const d = dop(used);
    const A = dopDesignMatrix(used);
    const blocks: Block[] = [
      kv([["GDOP", ctx.f(d.gdop, 2)], ["PDOP", ctx.f(d.pdop, 2)], ["HDOP", ctx.f(d.hdop, 2)], ["VDOP", ctx.f(d.vdop, 2)], ["TDOP", ctx.f(d.tdop, 2)], ["Satellites used", String(used.length)], ["Below the mask", dropped.length ? dropped.join(", ") : "none"]], "Dilution of precision"),
    ];
    const pts = used.map((s) => ({ e: (90 - s.elDeg) * Math.sin((s.azDeg * Math.PI) / 180), n: (90 - s.elDeg) * Math.cos((s.azDeg * Math.PI) / 180), label: s.name }));
    blocks.push({ kind: "plot", title: "Sky plot (azimuth around from north at top, elevation outward: centre = 90°, rings at 60°, 30°, 0°)", data: { points: pts, circles: [30, 60, 90].map((r) => ({ e: 0, n: 0, r })) } });
    const working = [
      "Local east-north-up design matrix, one row per satellite: [ −cos(el) sin(az), −cos(el) cos(az), −sin(el), 1 ]",
      ...used.map((s, i) => `${s.name} (az ${ctx.f(s.azDeg, 1)}°, el ${ctx.f(s.elDeg, 1)}°): [ ${A[i].map((x) => x.toFixed(5)).join(", ")} ]`),
      "Cofactor matrix Q = (AᵀA)⁻¹ (order: E, N, U, clock):",
      ...mat(d.Q, 5),
      "HDOP = √(qEE + qNN);  VDOP = √qUU;  PDOP = √(qEE + qNN + qUU);  TDOP = √qtt;  GDOP = √trace(Q)",
      `HDOP = ${ctx.f(d.hdop, 4)}, VDOP = ${ctx.f(d.vdop, 4)}, PDOP = ${ctx.f(d.pdop, 4)}, TDOP = ${ctx.f(d.tdop, 4)}, GDOP = ${ctx.f(d.gdop, 4)}`,
    ];
    return { blocks, working };
  },
};

// ------------------------------------------------------------------ nmea-decoder
const nmeaExample = [
  makeSentence("GNGGA,092750.00,0631.46400,N,00322.75200,E,4,12,0.8,38.4,M,-27.6,M,1.0,0000"),
  makeSentence("GNRMC,092750.00,A,0631.46400,N,00322.75200,E,0.12,254.30,051226,,,R"),
  makeSentence("GNGLL,0631.46400,N,00322.75200,E,092750.00,A,R"),
  makeSentence("GNVTG,254.30,T,,M,0.12,N,0.22,K,R"),
  makeSentence("GNGSA,A,3,05,12,19,25,30,,,,,,,,1.3,0.8,1.0"),
  makeSentence("GPGSV,2,1,08,05,62,035,45,12,41,118,42,19,27,204,40,25,55,281,44"),
  makeSentence("GPGSV,2,2,08,30,18,330,36,02,10,010,31,06,09,150,29,24,07,260,28"),
  "$GPGGA,092751.00,0631.46410,N,00322.75210,E,1,10,0.9,38.5,M,-27.6,M,,*00",
  makeSentence("PGRMM,WGS 84"),
].join("\n");

const nmea: Calculator = {
  id: "nmea-decoder",
  group: GROUP,
  title: "NMEA 0183 decoder",
  hint: "Paste NMEA sentences to check checksums and read positions, fix quality, DOP and satellites.",
  keywords: "nmea gga rmc gsa gsv vtg gll checksum gps receiver log decode",
  // Each line is one sentence: the commas inside it are data, not separators.
  fields: [{ ...area("NMEA sentences (one per line, starting with $)", "text", 10), columns: [{ name: "NMEA sentence" }], rawLines: true }],
  example: { text: nmeaExample },
  compute(v, ctx) {
    const text = str(v, "text");
    if (text.trim() === "") throw new UserError("The NMEA box is empty. Paste sentences such as $GPGGA,... one per line.");
    const list = parseNmeaText(text);
    const sentences = list.filter((s) => s.isSentence);
    if (sentences.length === 0) throw new UserError("None of the lines is an NMEA sentence. Each line must start with $ (for example $GPGGA,...).");
    const blocks: Block[] = [];
    blocks.push({
      kind: "table", title: "Sentences", columns: ["Line", "Sentence", "Checksum", "In sentence", "Computed", "Decoded"],
      rows: list.map((s) => [String(s.line), s.isSentence ? `${s.talker}${s.type}`.trim() || s.type : "(not a sentence)", !s.isSentence ? "–" : s.checksumOk === undefined ? "none given" : s.checksumOk ? "Passes" : "Fails", s.checksumGiven ?? "–", s.checksumComputed ?? "–", s.known ? "yes" : "listed only"]),
      csvName: "nmea-sentences",
    });
    const withSum = sentences.filter((s) => s.checksumOk !== undefined);
    if (withSum.length) blocks.push({ kind: "checks", items: withSum.map((s) => ({ label: `Line ${s.line}: ${s.talker}${s.type}`, pass: s.checksumOk === true, detail: s.checksumOk ? "Passes" : `Fails (given ${s.checksumGiven}, computed ${s.checksumComputed})` })) });
    const fieldRows: string[][] = [];
    for (const s of sentences) for (const [k, val] of s.decoded) fieldRows.push([String(s.line), `${s.talker}${s.type}`, k, val]);
    if (fieldRows.length) blocks.push({ kind: "table", title: "Decoded fields", columns: ["Line", "Sentence", "Field", "Value"], rows: fieldRows, csvName: "nmea-fields" });
    const pos = sentences.filter((s) => s.position && s.position.lat !== undefined && s.position.lon !== undefined);
    if (pos.length) blocks.push({ kind: "table", title: "Positions", columns: ["Line", "Source", "Time", "Latitude (°)", "Longitude (°)", "Altitude (m)", "Quality"], rows: pos.map((s) => [String(s.line), s.position!.source, s.position!.time, s.position!.lat!.toFixed(8), s.position!.lon!.toFixed(8), s.position!.alt === undefined ? "–" : ctx.f(s.position!.alt), s.position!.quality]), csvName: "nmea-positions" });
    const unknown = list.filter((s) => !s.known);
    if (unknown.length) blocks.push({ kind: "table", title: "Lines not decoded (listed, not an error)", columns: ["Line", "Text"], rows: unknown.map((s) => [String(s.line), s.raw.length > 90 ? s.raw.slice(0, 90) + "…" : s.raw]) });
    blocks.push(note(`Fix-quality names (0 invalid, 1 GPS, 2 DGPS, 4 RTK fixed, 5 RTK float …) are as commonly published for NMEA 0183; the standard itself is paid, so they are ${FIX_QUALITY_STATUS}.`, "warn"));
    const first = list.find((s) => s.isSentence);
    const working = [
      "Checksum = XOR of every character between $ and * (as an 8-bit value), written as two hexadecimal digits.",
      ...(first ? [`Line ${first.line}: ${first.checksumComputed ? `computed ${first.checksumComputed}, given ${first.checksumGiven ?? "none"}` : "no checksum in the sentence"}`] : []),
      "Coordinates: ddmm.mmmm → degrees = dd + mm.mmmm / 60;  dddmm.mmmm → ddd + mm.mmmm / 60;  S and W are negative.",
      ...(pos[0] ? [`Line ${pos[0].line}: ${pos[0].position!.lat!.toFixed(8)}° (latitude), ${pos[0].position!.lon!.toFixed(8)}° (longitude)`] : []),
      `Example: ${nmeaCoordToDeg("0631.4640", "N", true)!.toFixed(8)}° = 06 + 31.4640 / 60`,
    ];
    return { blocks, working };
  },
};

// ------------------------------------------------------------------ gnss-accuracy
const accuracy: Calculator = {
  id: "gnss-accuracy",
  group: GROUP,
  title: "Expected GNSS accuracy by baseline length",
  hint: "Applies the receiver's published a mm + b ppm to a baseline length for each survey mode, with 95 % values.",
  keywords: "gnss accuracy static rapid rtk ppk ppp ppm specification baseline length session planning",
  fields: [
    { key: "len", label: "Baseline length (km)", type: "text", half: true },
    { key: "session", label: "Planned session length (min), optional", type: "text", half: true },
    { ...area("Modes: name, horizontal a mm, horizontal b ppm, vertical a mm, vertical b ppm, minimum time t0 min, extra min per km (one per line)", "rows", 6, "Enter YOUR receiver's published values. The example rows are EXAMPLE numbers only."), importColumns: ["name", "ah", "bh", "av", "bv", "t0", "k"] },
  ],
  example: {
    len: "12", session: "45",
    rows: "Static (EXAMPLE), 3, 0.5, 5, 0.5, 20, 2\nRapid static (EXAMPLE), 5, 0.5, 10, 0.5, 8, 1\nRTK (EXAMPLE), 8, 1, 15, 1, 1, 0\nPPK (EXAMPLE), 8, 1, 15, 1, 3, 0\nPPP (EXAMPLE), 10, 0, 20, 0, 30, 0",
  },
  compute(v, ctx) {
    const L = reqNum(v, "len", "Baseline length");
    if (L < 0) throw new UserError("Baseline length cannot be negative.");
    const session = optNum(v, "session");
    const rows = rowsOf(str(v, "rows"), ["name", "a_h", "b_h", "a_v", "b_v", "t0", "k"], 5, 1, "The mode list");
    const modes: AccuracyMode[] = rows.map((r) => {
      const nums = [1, 2, 3, 4].map((i) => cellNum(r.cells, i, ["horizontal a", "horizontal b", "vertical a", "vertical b"][i - 1], r.line));
      if (nums.some((x) => x < 0)) throw new UserError(`Line ${r.line}: a and b cannot be negative.`);
      return { name: cellName(r.cells, 0, "the mode name", r.line), ah: nums[0], bh: nums[1], av: nums[2], bv: nums[3], t0: cellNumOpt(r.cells, 5, "t0", r.line) ?? 0, k: cellNumOpt(r.cells, 6, "minutes per km", r.line) ?? 0 };
    });
    const out = modes.map((m) => ({ m, o: modeAccuracy(m, L) }));
    const blocks: Block[] = [
      { kind: "table", title: `Expected accuracy at ${ctx.f(L, 2)} km`, columns: ["Mode", "σ horizontal (mm)", "95 % horizontal (mm)", "σ vertical (mm)", "95 % vertical (mm)", "Min. time (min), UNVERIFIED"], rows: out.map(({ m, o }) => [m.name, ctx.f(o.sh, 1), ctx.f(o.h95, 1), ctx.f(o.sv, 1), ctx.f(o.v95, 1), ctx.f(o.minTime, 0)]), csvName: "gnss-accuracy" },
    ];
    if (session !== undefined) blocks.push({ kind: "checks", items: out.map(({ m, o }) => ({ label: `${m.name}: planned ${ctx.f(session, 0)} min against minimum ${ctx.f(o.minTime, 0)} min (UNVERIFIED planning aid)`, pass: session >= o.minTime, detail: session >= o.minTime ? "Passes" : "Fails" })) });
    blocks.push(note("The minimum observation time is an UNVERIFIED planning aid: t0 + k × length, with values you type. It is not an official figure. Check your receiver manual and your survey specification.", "warn"));
    blocks.push(note(`95 % values: horizontal = ${K95_2D.toFixed(4)} × σ (the σ is per axis, 2D 95 % circle); vertical = ${K95_1D.toFixed(2)} × σ.`, "info"));
    const working = [
      "σ = √(a² + (b · L)²), with a in mm, b in ppm and L in km (so b · L is in mm).",
      ...out.map(({ m, o }) => `${m.name}: σh = √(${ctx.f(m.ah, 2)}² + (${ctx.f(m.bh, 2)} × ${ctx.f(L, 3)})²) = ${ctx.f(o.sh, 2)} mm;  σv = √(${ctx.f(m.av, 2)}² + (${ctx.f(m.bv, 2)} × ${ctx.f(L, 3)})²) = ${ctx.f(o.sv, 2)} mm`),
      `95 % horizontal = ${K95_2D.toFixed(6)} × σh (K95_2D);  95 % vertical = ${K95_1D} × σv.`,
      "Minimum time (UNVERIFIED) = t0 + k × L.",
    ];
    return { blocks, working };
  },
};

// ------------------------------------------------------------------ gnss-calibration
const calibration: Calculator = {
  id: "gnss-calibration",
  group: GROUP,
  title: "Site calibration (localisation)",
  hint: "Fits a 4-parameter 2D similarity and a height model from GNSS grid coordinates to local coordinates.",
  keywords: "site calibration localisation localization helmert similarity transformation gnss grid local height plane geoid",
  fields: [
    { ...area("Points: name, E_gnss, N_gnss, H_gnss, E_local, N_local, H_local (one per line)", "rows", 8), importColumns: ["name", "eg", "ng", "hg", "el", "nl", "hl"] },
    { key: "model", label: "Height model", type: "select", options: [{ value: "constant", label: "Constant shift" }, { value: "plane", label: "Tilted plane (a + bE + cN), at least 3 points" }, { value: "quadratic", label: "Quadratic surface, at least 6 points" }] },
  ],
  example: {
    rows: "CP1, 420153.274, 1002455.118, 468.912, 107846.755, 119335.321, 440.536\nCP2, 421870.553, 1003012.640, 471.350, 109563.076, 119896.530, 443.004\nCP3, 422310.901, 1001180.372, 466.778, 110007.310, 118064.960, 438.464\nCP4, 420788.116, 1000540.905, 473.204, 108485.704, 117422.226, 444.856\nCP5, 421512.440, 1001840.230, 469.605, 109207.370, 118723.224, 441.273",
    model: "plane",
  },
  compute(v, ctx) {
    const rows = rowsOf(str(v, "rows"), ["name", "E_gnss", "N_gnss", "H_gnss", "E_local", "N_local", "H_local"], 7, 2, "The point list");
    const pts: CalPoint[] = rows.map((r) => ({
      line: r.line, name: cellName(r.cells, 0, "the point name", r.line),
      eg: cellNum(r.cells, 1, "E_gnss", r.line), ng: cellNum(r.cells, 2, "N_gnss", r.line), hg: cellNum(r.cells, 3, "H_gnss", r.line),
      el: cellNum(r.cells, 4, "E_local", r.line), nl: cellNum(r.cells, 5, "N_local", r.line), hl: cellNum(r.cells, 6, "H_local", r.line),
    }));
    const model = (str(v, "model") || "constant") as HeightModel;
    const c = siteCalibration(pts, model);
    const worstH = c.residuals[c.worstHoriz], worstV = c.residuals[c.worstH];
    const blocks: Block[] = [];
    for (const w of c.warnings) blocks.push(note(w, "warn"));
    blocks.push(
      kv([
        ["Scale", c.scale.toFixed(8)], ["Scale − 1 (ppm)", ctx.f((c.scale - 1) * 1e6, 1)],
        ["Rotation (counter-clockwise, GNSS grid onto local grid)", ctx.ang(c.rotationDeg)],
        ["Translation E (m)", ctx.f(c.tE, 3)], ["Translation N (m)", ctx.f(c.tN, 3)],
        ["a = scale × cos(rotation)", c.a.toFixed(10)], ["b = scale × sin(rotation)", c.b.toFixed(10)],
      ], "2D similarity (GNSS grid → local)"),
      kv(c.heightParams.map((p) => [p.name, p.value.toFixed(6)] as [string, string]), `Height model: ${model}${model !== "constant" ? ` (centre E ${ctx.f(c.heightCentre.e)}, N ${ctx.f(c.heightCentre.n)}; E and N scaled by ${ctx.f(c.heightScale)} m)` : ""}`),
      { kind: "table", title: "Residuals (local − fitted), metres", columns: ["Point", "vE", "vN", "vH", "Horizontal"], rows: c.residuals.map((r, i) => [r.name + (i === c.worstHoriz ? " ◄ worst horizontal" : "") + (i === c.worstH && i !== c.worstHoriz ? " ◄ worst height" : ""), ctx.f(r.vE, 4), ctx.f(r.vN, 4), ctx.f(r.vH, 4), ctx.f(r.vHoriz, 4)]), csvName: "gnss-calibration-residuals" },
      kv([["RMS E (m)", ctx.f(c.rmsE, 4)], ["RMS N (m)", ctx.f(c.rmsN, 4)], ["RMS horizontal (m)", ctx.f(c.rmsHoriz, 4)], ["RMS H (m)", ctx.f(c.rmsH, 4)], ["Worst horizontal", `${worstH.name}, ${ctx.f(worstH.vHoriz, 4)} m`], ["Worst height", `${worstV.name}, ${ctx.f(worstV.vH, 4)} m`]], "Fit quality"),
    );
    if (pts.length === 2) blocks.push(note("With 2 points the 2D fit has no redundancy, so the residuals are zero and say nothing about quality.", "warn"));
    const working = [
      "Four-parameter similarity: E_l = a·E_g − b·N_g + tE;  N_l = b·E_g + a·N_g + tN;  scale = √(a² + b²);  rotation = atan2(b, a).",
      "Coordinates are reduced to their centroids first (this removes the translation from the least-squares problem and keeps the numbers small).",
      `GNSS centroid: E ${ctx.f(c.centreG.e, 3)}, N ${ctx.f(c.centreG.n, 3)};  local centroid: E ${ctx.f(c.centreL.e, 3)}, N ${ctx.f(c.centreL.n, 3)}`,
      `Least squares (QR): a = ${c.a.toFixed(10)}, b = ${c.b.toFixed(10)}  →  scale = ${c.scale.toFixed(8)}, rotation = ${ctx.ang(c.rotationDeg)}`,
      `tE = E_l,c − a·E_g,c + b·N_g,c = ${ctx.f(c.tE, 3)};  tN = N_l,c − b·E_g,c − a·N_g,c = ${ctx.f(c.tN, 3)}`,
      model === "constant" ? "Height: ΔH = H_local − H_gnss; the shift is the mean of ΔH." : model === "plane" ? "Height: ΔH = a + b·x + c·y with x, y = scaled E, N from the centroid." : "Height: ΔH = a + b·x + c·y + d·x² + e·y² + f·x·y with x, y = scaled E, N from the centroid.",
      `RMS horizontal = √(Σ(vE² + vN²) / n) = ${ctx.f(c.rmsHoriz, 4)} m;  RMS H = ${ctx.f(c.rmsH, 4)} m`,
    ];
    return { blocks, working };
  },
};

// ------------------------------------------------------------------ gnss-network
const network: Calculator = {
  id: "gnss-network",
  group: GROUP,
  title: "GNSS network adjustment",
  hint: "Least-squares adjustment of baseline vectors with fixed stations, residuals, chi-square test and 95 % error ellipses.",
  keywords: "gnss network adjustment least squares baselines fixed constrained minimal error ellipse chi-square variance factor",
  fields: [
    { key: "mode", label: "Mode", type: "select", options: [{ value: "min", label: "Minimally constrained (first fixed station only)" }, { value: "con", label: "Constrained (all fixed stations held)" }] },
    { ...area("Fixed stations: name, latitude, longitude, ellipsoidal height (WGS 84), one per line", "fixed", 3), importColumns: ["name", "lat", "lon", "h"] },
    { ...area("Baselines: from, to, ΔX, ΔY, ΔZ, σ mm (σ is the same for ΔX, ΔY and ΔZ; one per line)", "rows", 8), importColumns: ["from", "to", "dx", "dy", "dz", "sigma"] },
    { key: "scale", label: "Scale the covariance by the a-posteriori variance factor", type: "checkbox" },
  ],
  example: {
    mode: "con", scale: false,
    fixed: "CORS1, 9.0579, 7.4951, 476.2\nCORS2, 9.10308719, 7.60425486, 519.459",
    rows: "CORS1, P1, -280.6214, 1224.2553, 822.2900, 5\nCORS1, P2, 51.6762, -2323.9151, 1523.5452, 5\nP1, P2, 332.3088, -3548.1680, 701.2465, 5\nP2, P3, -36.4807, 6481.9219, -4857.6565, 5\nCORS2, P3, 2331.5682, -7640.6472, -8276.4904, 5\nCORS2, P1, 2035.7320, -10574.4054, -4120.0769, 5\nP1, P3, 295.8321, 2933.7566, -4156.4111, 5",
  },
  compute(v, ctx) {
    const fr = rowsOf(str(v, "fixed"), ["name", "latitude", "longitude", "height"], 4, 1, "The fixed-station list");
    const fixed: NetFixed[] = fr.map((r) => ({ line: r.line, name: cellName(r.cells, 0, "the station name", r.line), latDeg: parseAng(r.cells[1], `Line ${r.line}: Latitude`), lonDeg: parseAng(r.cells[2], `Line ${r.line}: Longitude`), h: cellNum(r.cells, 3, "Height", r.line) }));
    const br = rowsOf(str(v, "rows"), ["from", "to", "ΔX", "ΔY", "ΔZ", "σ mm"], 6, 1, "The baseline list");
    const bls: NetBaseline[] = br.map((r) => ({ line: r.line, from: cellName(r.cells, 0, "the from-station", r.line), to: cellName(r.cells, 1, "the to-station", r.line), dx: cellNum(r.cells, 2, "ΔX", r.line), dy: cellNum(r.cells, 3, "ΔY", r.line), dz: cellNum(r.cells, 4, "ΔZ", r.line), sigmaMm: cellNum(r.cells, 5, "σ", r.line) }));
    const constrained = str(v, "mode") === "con";
    const scaled = v.scale === true;
    const r = adjustNetwork(fixed, bls, constrained, scaled);
    const t = r.test;
    const blocks: Block[] = [];
    blocks.push(kv([
      ["Observations", String(r.nObs)], ["Unknowns", String(r.nUnknown)], ["Degrees of freedom", String(r.dof)],
      ["A-posteriori variance factor s₀²", ctx.f(r.s02, 3)], ["s₀", ctx.f(Math.sqrt(r.s02), 3)], ["Mode", constrained ? "constrained" : "minimally constrained"],
    ], "Adjustment summary"));
    blocks.push({ kind: "checks", items: [{ label: `Global test: v'Pv = ${ctx.f(t.chi2, 2)} between ${ctx.f(t.lo, 2)} and ${ctx.f(t.hi, 2)} (95 %, ${t.dof} degrees of freedom)`, pass: t.pass, detail: t.pass ? "Passes" : "Fails: the stated σ values or the data may be wrong (or the fixed stations disagree)" }] });
    blocks.push({ kind: "table", title: "Adjusted coordinates", columns: ["Station", "Fixed", "X (m)", "Y (m)", "Z (m)", "Latitude", "Longitude", "h (m)"], rows: r.stations.map((s) => [s.name, s.fixed ? "yes" : "no", ctx.f(s.x, 4), ctx.f(s.y, 4), ctx.f(s.z, 4), ctx.ang(s.latDeg), ctx.ang(s.lonDeg), ctx.f(s.h, 4)]), csvName: "gnss-network-coordinates" });
    blocks.push({ kind: "table", title: `Precision in the local east-north-up frame (${scaled ? "scaled by s₀²" : "from the stated σ"}), mm`, columns: ["Station", "σE", "σN", "σU", "Ellipse a 95 %", "Ellipse b 95 %", "Azimuth of a", "Vertical 95 %"], rows: r.stations.map((s) => [s.name, s.fixed ? "fixed" : ctx.f(s.sE * 1000, 1), s.fixed ? "fixed" : ctx.f(s.sN * 1000, 1), s.fixed ? "fixed" : ctx.f(s.sU * 1000, 1), s.fixed ? "–" : ctx.f(s.ellipse.a * 1000, 1), s.fixed ? "–" : ctx.f(s.ellipse.b * 1000, 1), s.fixed ? "–" : ctx.ang(s.ellipse.az), s.fixed ? "–" : ctx.f(s.vert95 * 1000, 1)]), csvName: "gnss-network-precision" });
    blocks.push({ kind: "table", title: "Residuals (mm) and normalised residuals v/σ", columns: ["Baseline", "vX", "vY", "vZ", "vX/σ", "vY/σ", "vZ/σ"], rows: r.residuals.map((q) => [q.baseline, ctx.f(q.vx * 1000, 2), ctx.f(q.vy * 1000, 2), ctx.f(q.vz * 1000, 2), ctx.f(q.nx, 2), ctx.f(q.ny, 2), ctx.f(q.nz, 2)]), csvName: "gnss-network-residuals" });
    const cmp = r.stations.filter((s) => s.diffFromGiven);
    if (cmp.length) blocks.push({ kind: "table", title: "Adjusted minus given coordinates of the other control stations (minimally constrained), mm", columns: ["Station", "ΔE", "ΔN", "ΔU"], rows: cmp.map((s) => [s.name, ctx.f(s.diffFromGiven!.e * 1000, 1), ctx.f(s.diffFromGiven!.n * 1000, 1), ctx.f(s.diffFromGiven!.u * 1000, 1)]) });
    const big = Math.max(...r.stations.filter((s) => !s.fixed).map((s) => s.ellipse.a), 1e-6);
    const span = Math.max(...r.stations.map((s) => Math.hypot(s.localE, s.localN)), 1);
    const mag = Math.max(1, Math.round((0.06 * span) / big));
    const plot: PlotData = {
      points: r.stations.map((s) => ({ e: s.localE, n: s.localN, label: s.name, fixed: s.fixed })),
      polys: bls.map((b) => {
        const a = r.stations.find((s) => s.name === b.from)!, c = r.stations.find((s) => s.name === b.to)!;
        return { pts: [[a.localE, a.localN], [c.localE, c.localN]] as [number, number][] };
      }),
      ellipses: r.stations.filter((s) => !s.fixed).map((s) => ({ e: s.localE, n: s.localN, a: s.ellipse.a * mag, b: s.ellipse.b * mag, az: s.ellipse.az })),
    };
    blocks.push({ kind: "plot", title: `Network in plan (east →, north ↑, metres from ${fixed[0].name}); 95 % ellipses enlarged ×${mag}`, data: plot });
    const lim = chiSquareLimits95(Math.max(r.dof, 1));
    const working = [
      "Observation equations (linear in ECEF coordinates): X_to − X_from = ΔX_obs + v, one equation per component per baseline.",
      "Weights p = 1/σ² (σ in metres, same for ΔX, ΔY, ΔZ). Unknowns are the ECEF X, Y, Z of every free station; fixed stations move to the right-hand side.",
      `Observations n = 3 × ${bls.length} = ${r.nObs};  unknowns u = 3 × ${r.nUnknown / 3} = ${r.nUnknown};  degrees of freedom = ${r.nObs} − ${r.nUnknown} = ${r.dof}`,
      "Normal equations (AᵀPA) x = AᵀP l;  cofactor Qxx = (AᵀPA)⁻¹;  residuals v = A x − l;  s₀² = vᵀPv / dof",
      `vᵀPv = ${ctx.f(t.chi2, 4)}; s₀² = ${ctx.f(r.s02, 4)}`,
      `Global test (a-priori σ₀ = 1): χ² = vᵀPv must lie between χ²(2.5 %) = ${ctx.f(lim.lo, 3)} and χ²(97.5 %) = ${ctx.f(lim.hi, 3)} for ${r.dof} degrees of freedom.`,
      "Local frame: C_enu = R · C_xyz · Rᵀ, with R the ECEF → ENU rotation at each station.",
      `95 % ellipse semi-axes = ${K95_2D.toFixed(4)} × √eigenvalues of the 2×2 (E, N) covariance; vertical 95 % = ${K95_1D} × σU.`,
    ];
    return { blocks, working };
  },
};

export const GNSS_CALCULATORS: Calculator[] = [baseline, loop, time, dopCalc, nmea, accuracy, calibration, network];

export type { Ctx };
