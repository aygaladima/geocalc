import { UserError } from "../lib/angles";
import { num, splitRows } from "../lib/parse";
import {
  C_LIGHT, F_L1_MHZ, F_L2_MHZ, KLOB,
  klobuchar, klobucharDay, parseGpsTime, secondsToHms, troposphereDelay,
} from "../lib/gnss-atmosphere";
import { kv, note, parseAng, reqNum, str } from "./helpers";
import type { Block, Calculator, Ctx, Values } from "./types";

const isTrop = (v: Values) => str(v, "mode") !== "iono";
const isIono = (v: Values) => str(v, "mode") === "iono";

/** Coefficients are tiny (1e-8) so ctx.f would show 0.000; use scientific notation for them. */
const sci = (n: number) => (Number.isFinite(n) ? n.toExponential(4) : "–");

/** Four numbers separated by commas, semicolons, tabs or spaces; Fortran "D" exponents are accepted. */
function parseCoefs(text: string, name: string, greek: string): number[] {
  const cells = splitRows(text).flatMap((r) => r.cells).filter((c) => c !== "");
  if (cells.length !== 4) {
    throw new UserError(`Enter exactly four ${name} coefficients (${greek}0 to ${greek}3) separated by commas. You gave ${cells.length}.`);
  }
  return cells.map((c, k) => {
    const t = /^[-+]?(\d+\.?\d*|\.\d+)[dD][-+]?\d+$/.test(c) ? c.replace(/[dD]/, "E") : c;
    return num(t, `${greek}${k}`, `Klobuchar ${name} coefficients`);
  });
}

function tropo(v: Values, ctx: Ctx): { blocks: Block[]; working: string[] } {
  const P = reqNum(v, "pressure", "Pressure (hPa)");
  const t = reqNum(v, "temp", "Temperature (°C)");
  const rh = reqNum(v, "rh", "Relative humidity (%)");
  const lat = parseAng(str(v, "lat"), "Station latitude");
  const H = reqNum(v, "height", "Station height (m)");
  const el = parseAng(str(v, "elev"), "Satellite elevation");
  const r = troposphereDelay({ pressureHPa: P, tempC: t, rhPercent: rh, latDeg: lat, heightM: H, elevDeg: el });

  const blocks: Block[] = [];
  blocks.push(
    kv([
      ["Zenith hydrostatic delay ZHD (m)", ctx.f(r.zhd, 4)],
      ["Zenith wet delay ZWD (m)", ctx.f(r.zwd, 4)],
      ["Zenith total delay ZTD (m)", ctx.f(r.ztd, 4)],
    ], "Zenith delays (Saastamoinen)"),
    kv([
      ["Satellite elevation", ctx.ang(el)],
      ["Mapping factor 1 / sin(elevation)", ctx.f(r.mapping, 4)],
      ["Slant hydrostatic delay (m)", ctx.f(r.slantHydro, 4)],
      ["Slant wet delay (m)", ctx.f(r.slantWet, 4)],
      ["Slant total delay (m)", ctx.f(r.slantTotal, 4)],
    ], "Slant delay at your elevation"),
    kv([
      ["Temperature T (K)", ctx.f(r.tempK, 2)],
      ["Saturation vapour pressure e_s (hPa)", ctx.f(r.esHPa, 3)],
      ["Water-vapour pressure e (hPa)", ctx.f(r.eHPa, 3)],
    ], "Water vapour (Magnus form)"),
    {
      kind: "checks",
      items: [
        { label: "Elevation is 15° or more (1/sin mapping is acceptable)", pass: el >= 15, detail: `elevation ${ctx.ang(el)}` },
        { label: "Temperature inside the Magnus range of -45 to 60 °C", pass: t >= -45 && t <= 60, detail: `${ctx.f(t, 1)} °C` },
        { label: "Station height 10 km or less", pass: H <= 10000, detail: `${ctx.f(H, 1)} m` },
      ],
    },
  );
  if (el < 15) {
    blocks.push(note(`Elevation is below 15°: the simple 1 / sin(elevation) mapping is crude here and can be wrong by decimetres to metres. Use a proper mapping function (for example Niell or VMF) for precise work, or raise the elevation mask.`, "warn"));
  }
  if (t < -45 || t > 60) {
    blocks.push(note("Temperature is outside the range where the Magnus water-vapour formula is stated to be valid (-45 to 60 °C). The wet delay is approximate.", "warn"));
  }

  const elevs = [90, 75, 60, 45, 30, 20, 15, 10, 5];
  const rows = elevs.map((e) => {
    const m = 1 / Math.sin((e * Math.PI) / 180);
    return [`${e}°`, ctx.f(m, 3), ctx.f(r.zhd * m, 3), ctx.f(r.zwd * m, 3), ctx.f(r.ztd * m, 3)];
  });
  blocks.push({
    kind: "table",
    title: "Delay versus elevation (same weather, same station)",
    columns: ["Elevation", "Mapping 1/sin(el)", "Hydrostatic (m)", "Wet (m)", "Total (m)"],
    rows,
    csvName: "troposphere-delay-vs-elevation",
  });

  // Plot: east axis = elevation, north axis = slant delay scaled to 0..45
  const maxD = r.ztd / Math.sin((5 * Math.PI) / 180);
  const k = 45 / maxD;
  const pts: [number, number][] = [];
  for (let e = 5; e <= 90; e += 1) pts.push([e, (r.ztd / Math.sin((e * Math.PI) / 180)) * k]);
  blocks.push({
    kind: "plot",
    title: `East axis = elevation angle (degrees, 5 to 90); North axis = slant total delay, 1 unit = ${ctx.f(maxD / 45, 3)} m`,
    data: {
      polys: [{ pts }],
      points: [{ e: el, n: r.slantTotal * k, label: `${ctx.f(r.slantTotal, 2)} m` }],
    },
  });
  blocks.push(note("Coefficients 0.0022768, 0.002277, 1255, 0.05, 0.00266, 0.00028 follow Saastamoinen (1972) in the form given by Davis et al. (1985) and reproduced in RTKLIB; they were checked against these published copies. The 1972 paper itself was not opened. Magnus constants 6.112, 17.62, 243.12 are from the WMO guide (Sonntag 1990). See docs/sources_ATMO.md.", "info"));

  const rad = (n: number) => ctx.f((n * Math.PI) / 180, 6);
  const working = [
    "Conventions: heights positive up, distances in metres, pressure in hPa, angles in degrees (radians inside the maths).",
    `Inputs: P = ${ctx.f(P, 2)} hPa, t = ${ctx.f(t, 2)} °C, RH = ${ctx.f(rh, 1)} %, latitude φ = ${ctx.ang(lat)} (${rad(lat)} rad), H = ${ctx.f(H, 2)} m = ${ctx.f(H / 1000, 4)} km, elevation = ${ctx.ang(el)}.`,
    `T_K = t + 273.15 = ${ctx.f(t, 2)} + 273.15 = ${ctx.f(r.tempK, 2)} K`,
    `Magnus (WMO): e_s = 6.112 · exp(17.62 · t / (243.12 + t)) = 6.112 · exp(${ctx.f(17.62 * t, 4)} / ${ctx.f(243.12 + t, 4)}) = ${ctx.f(r.esHPa, 4)} hPa`,
    `e = RH / 100 · e_s = ${ctx.f(rh / 100, 4)} · ${ctx.f(r.esHPa, 4)} = ${ctx.f(r.eHPa, 4)} hPa`,
    `cos 2φ = cos(2 · ${rad(lat)}) = ${ctx.f(Math.cos((2 * lat * Math.PI) / 180), 6)}`,
    `Denominator = 1 − 0.00266 · cos 2φ − 0.00028 · H_km = 1 − 0.00266 · ${ctx.f(Math.cos((2 * lat * Math.PI) / 180), 6)} − 0.00028 · ${ctx.f(H / 1000, 4)} = ${ctx.f(r.denominator, 6)}`,
    `ZHD = 0.0022768 · P / denominator = 0.0022768 · ${ctx.f(P, 2)} / ${ctx.f(r.denominator, 6)} = ${ctx.f(r.zhd, 5)} m`,
    `ZWD = 0.002277 · (1255 / T_K + 0.05) · e = 0.002277 · (1255 / ${ctx.f(r.tempK, 2)} + 0.05) · ${ctx.f(r.eHPa, 4)} = ${ctx.f(r.zwd, 5)} m`,
    `ZTD = ZHD + ZWD = ${ctx.f(r.zhd, 5)} + ${ctx.f(r.zwd, 5)} = ${ctx.f(r.ztd, 5)} m`,
    `Mapping m = 1 / sin(elevation) = 1 / sin(${ctx.ang(el)}) = ${ctx.f(r.mapping, 5)}`,
    `Slant delay = ZTD · m = ${ctx.f(r.ztd, 5)} · ${ctx.f(r.mapping, 5)} = ${ctx.f(r.slantTotal, 4)} m (hydrostatic ${ctx.f(r.slantHydro, 4)} m + wet ${ctx.f(r.slantWet, 4)} m)`,
    "Sources: Saastamoinen 1972; Davis et al. 1985; WMO-No. 8 Annex 4.B (Magnus form). The 1/sin mapping is a flat-earth simplification, crude below 15° elevation.",
  ];
  return { blocks, working };
}

function iono(v: Values, ctx: Ctx): { blocks: Block[]; working: string[] } {
  const alpha = parseCoefs(str(v, "alpha"), "alpha", "α");
  const beta = parseCoefs(str(v, "beta"), "beta", "β");
  const lat = parseAng(str(v, "ilat"), "Station latitude");
  const lon = parseAng(str(v, "ilon"), "Station longitude");
  const az = parseAng(str(v, "iaz"), "Satellite azimuth");
  const el = parseAng(str(v, "iel"), "Satellite elevation");
  const tg = parseGpsTime(str(v, "gpst"));
  const inp = { alpha, beta, latDeg: lat, lonDeg: lon, azDeg: az, elDeg: el, gpsTimeS: tg };
  const r = klobuchar(inp);

  const ipLonDeg = r.lambdaI * 180;
  const ratioL2 = (F_L1_MHZ / F_L2_MHZ) ** 2;
  const blocks: Block[] = [];
  blocks.push(
    kv([
      ["Slant delay on L1 (seconds)", ctx.f(r.delayS, 12)],
      ["Slant delay on L1 (nanoseconds)", ctx.f(r.delayS * 1e9, 4)],
      ["Slant delay on L1 (metres)", ctx.f(r.delayM, 4)],
      ["Same model scaled to L2 (metres)", ctx.f(r.delayL2M, 4)],
      ["Model branch", r.night ? "Night-time constant (|x| ≥ 1.57)" : "Daytime half-cosine (|x| < 1.57)"],
    ], "Klobuchar ionospheric delay"),
    kv([
      ["Earth-centred angle ψ", ctx.ang(r.psi * 180)],
      ["Pierce-point latitude φ_I", ctx.ang(r.phiI * 180)],
      ["Pierce-point longitude λ_I", ctx.ang(ipLonDeg)],
      ["Geomagnetic latitude φ_m", ctx.ang(r.phiM * 180)],
      ["Local time at pierce point", secondsToHms(r.localTimeS)],
      ["Amplitude AMP (s)", sci(r.amp)],
      ["Period PER (s)", ctx.f(r.per, 1)],
      ["Phase x (rad)", ctx.f(r.x, 4)],
      ["Obliquity factor F", ctx.f(r.slantF, 5)],
    ], "Intermediate values"),
  );
  if (r.latClamped) blocks.push(note("The pierce-point latitude was limited to ±0.416 semicircles (±74.88°), as the specification requires.", "warn"));
  if (r.ampClamped) blocks.push(note("The amplitude polynomial was negative, so AMP was set to 0 as the specification requires.", "warn"));
  if (r.perClamped) blocks.push(note("The period polynomial was below 72 000 s, so PER was set to 72 000 s as the specification requires.", "warn"));
  if (el < 5) blocks.push(note("Satellite elevation is below 5°. The model still returns a value, but real delays at such low elevations are very uncertain.", "warn"));

  // One value per hour for the table (same geometry, other times of day).
  const rows: string[][] = [];
  const base = Math.floor(tg / 86400) * 86400;
  for (let h = 0; h < 24; h += 1) {
    const k = klobuchar({ ...inp, gpsTimeS: base + h * 3600 });
    rows.push([secondsToHms(h * 3600), secondsToHms(k.localTimeS), ctx.f(k.delayS * 1e9, 3), ctx.f(k.delayM, 3)]);
  }
  blocks.push({
    kind: "table",
    title: "Delay through the day (same satellite direction)",
    columns: ["GPS time", "Local time at pierce point", "Delay L1 (ns)", "Delay L1 (m)"],
    rows,
    csvName: "klobuchar-delay-through-day",
  });
  const day = klobucharDay(inp, 900);
  const maxD = Math.max(...day.map((d) => d.delayM), r.delayM);
  const k = 10 / maxD;
  blocks.push({
    kind: "plot",
    title: `East axis = GPS time of day (hours, 0 to 24); North axis = L1 slant delay, 1 unit = ${ctx.f(maxD / 10, 3)} m`,
    data: {
      polys: [{ pts: day.map((d) => [d.timeS / 3600, d.delayM * k] as [number, number]) }],
      points: [{ e: (tg % 86400) / 3600, n: r.delayM * k, label: `${ctx.f(r.delayM, 2)} m` }],
    },
  });
  blocks.push(note("The algorithm follows IS-GPS-200 section 20.3.3.5.2.5 (Klobuchar 1987), checked step by step against the copy in Navipedia; the IS-GPS-200 document itself was not opened for this build. The model removes only about half of the ionospheric error (RMS), so treat the result as a rough correction for single-frequency use.", "info"));

  const sc = (n: number) => ctx.f(n, 6);
  const polyTxt = (c: number[]) => `${sci(c[0])} + ${sci(c[1])}·φ_m + ${sci(c[2])}·φ_m² + ${sci(c[3])}·φ_m³`;
  const E = el / 180;
  const working = [
    "Conventions: angles are converted to semicircles (degrees / 180) for the model; sin and cos use semicircles × π.",
    `Inputs: α = [${alpha.map(sci).join(", ")}], β = [${beta.map(sci).join(", ")}]`,
    `Station φ_u = ${ctx.ang(lat)} = ${sc(lat / 180)} sc, λ_u = ${ctx.ang(lon)} = ${sc(lon / 180)} sc; satellite A = ${ctx.ang(az)}, E = ${ctx.ang(el)} = ${sc(E)} sc; GPS time = ${ctx.f(tg, 1)} s (${secondsToHms(tg)}).`,
    `1. ψ = 0.0137 / (E + 0.11) − 0.022 = 0.0137 / (${sc(E)} + 0.11) − 0.022 = ${sc(r.psi)} sc`,
    `2. φ_I = φ_u + ψ · cos A = ${sc(lat / 180)} + ${sc(r.psi)} · ${sc(Math.cos((az * Math.PI) / 180))} = ${sc(r.phiI)} sc${r.latClamped ? " (limited to ±0.416)" : ""}`,
    `3. λ_I = λ_u + ψ · sin A / cos(φ_I·π) = ${sc(lon / 180)} + ${sc(r.psi)} · ${sc(Math.sin((az * Math.PI) / 180))} / ${sc(Math.cos(r.phiI * Math.PI))} = ${sc(r.lambdaI)} sc`,
    `4. φ_m = φ_I + 0.064 · cos((λ_I − 1.617)·π) = ${sc(r.phiI)} + 0.064 · ${sc(Math.cos((r.lambdaI - 1.617) * Math.PI))} = ${sc(r.phiM)} sc`,
    `5. t = (43200 · λ_I + t_GPS) mod 86400 = (43200 · ${sc(r.lambdaI)} + ${ctx.f(tg, 1)}) mod 86400 = ${ctx.f(r.localTimeS, 2)} s (${secondsToHms(r.localTimeS)})`,
    `6. AMP = Σ α_n φ_m^n = ${polyTxt(alpha)} = ${sci(r.amp)} s${r.ampClamped ? " (negative, set to 0)" : ""}`,
    `7. PER = Σ β_n φ_m^n = ${ctx.f(r.per, 2)} s${r.perClamped ? " (below 72000, set to 72000)" : ""}`,
    `8. x = 2π (t − ${KLOB.peakLocalTimeS}) / PER = 2π (${ctx.f(r.localTimeS, 2)} − ${KLOB.peakLocalTimeS}) / ${ctx.f(r.per, 2)} = ${sc(r.x)} rad`,
    `9. F = 1 + 16 (0.53 − E)³ = 1 + 16 (0.53 − ${sc(E)})³ = ${sc(r.slantF)}`,
    r.night
      ? `10. |x| = ${sc(Math.abs(r.x))} ≥ 1.57, so T = F · 5·10⁻⁹ = ${sc(r.slantF)} · 5·10⁻⁹ = ${sci(r.delayS)} s`
      : `10. |x| = ${sc(Math.abs(r.x))} < 1.57, so T = F · [5·10⁻⁹ + AMP · (1 − x²/2 + x⁴/24)] = ${sci(r.delayS)} s`,
    `Range on L1: c · T = ${C_LIGHT} · ${sci(r.delayS)} = ${ctx.f(r.delayM, 4)} m`,
    `L2: delay × (f_L1 / f_L2)² = ${ctx.f(r.delayM, 4)} · (${F_L1_MHZ} / ${F_L2_MHZ})² = ${ctx.f(r.delayM, 4)} · ${ctx.f(ratioL2, 5)} = ${ctx.f(r.delayL2M, 4)} m`,
    "Sources: IS-GPS-200 section 20.3.3.5.2.5; Klobuchar 1987, IEEE Trans. AES-23(3), 325-331.",
  ];
  return { blocks, working };
}

export const gnssAtmosphere: Calculator = {
  id: "gnss-atmosphere",
  group: "GNSS & positioning",
  title: "GNSS atmosphere: troposphere and ionosphere delay",
  hint: "Estimate the signal delay caused by the troposphere (Saastamoinen) or the ionosphere (Klobuchar).",
  keywords: "troposphere ionosphere klobuchar saastamoinen atmosphere delay zenith wet hydrostatic zhd zwd slant gps tec single frequency",
  fields: [
    {
      key: "mode",
      label: "What do you want to calculate?",
      type: "select",
      options: [
        { value: "trop", label: "Troposphere: Saastamoinen zenith and slant delay" },
        { value: "iono", label: "Ionosphere: Klobuchar L1 delay" },
      ],
    },
    { key: "pressure", label: "Total air pressure (hPa)", type: "text", half: true, showIf: isTrop, placeholder: "957" },
    { key: "temp", label: "Air temperature (°C)", type: "text", half: true, showIf: isTrop, placeholder: "27" },
    { key: "rh", label: "Relative humidity (%)", type: "text", half: true, showIf: isTrop, placeholder: "65" },
    { key: "lat", label: "Station latitude (degrees, for example 9 04 30)", type: "text", half: true, showIf: isTrop },
    { key: "height", label: "Station height (m, positive up)", type: "text", half: true, showIf: isTrop },
    { key: "elev", label: "Satellite elevation angle (degrees)", type: "text", half: true, showIf: isTrop },
    {
      key: "alpha", label: "Klobuchar α0, α1, α2, α3 (four values, comma-separated; s, s/sc, s/sc², s/sc³)",
      type: "text", showIf: isIono, hint: "From the GPS navigation message (RINEX header ION ALPHA). Fortran D exponents such as 0.1118D-07 are accepted.",
    },
    {
      key: "beta", label: "Klobuchar β0, β1, β2, β3 (four values, comma-separated; s, s/sc, s/sc², s/sc³)",
      type: "text", showIf: isIono, hint: "From the navigation message (RINEX header ION BETA).",
    },
    { key: "ilat", label: "Station latitude (degrees)", type: "text", half: true, showIf: isIono },
    { key: "ilon", label: "Station longitude (degrees, east positive)", type: "text", half: true, showIf: isIono },
    { key: "iaz", label: "Satellite azimuth (degrees clockwise from north)", type: "text", half: true, showIf: isIono },
    { key: "iel", label: "Satellite elevation (degrees)", type: "text", half: true, showIf: isIono },
    { key: "gpst", label: "GPS time (seconds, or hh:mm:ss)", type: "text", half: true, showIf: isIono, hint: "Time of day in GPS time (not local time). Seconds of week are also accepted." },
  ],
  example: {
    mode: "trop",
    // Abuja, about 476 m above sea level, afternoon in the wet season
    pressure: "957",
    temp: "27",
    rh: "65",
    lat: "9 04 30",
    height: "476",
    elev: "35",
    // Lagos, mid-day; coefficients are the RTKLIB default set (illustrative, not a specific day)
    alpha: "0.1118E-07, -0.7451E-08, -0.5961E-07, 0.1192E-06",
    beta: "0.1167E+06, -0.2294E+06, -0.1311E+06, 0.1049E+07",
    ilat: "6 27 00",
    ilon: "3 24 00",
    iaz: "60",
    iel: "35",
    gpst: "13:00:00",
  },
  compute(v, ctx) {
    return isIono(v) ? iono(v, ctx) : tropo(v, ctx);
  },
};

export const GNSS_ATMOSPHERE_CALCULATORS: Calculator[] = [gnssAtmosphere];
