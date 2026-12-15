import { UserError, formatDMS } from "../lib/angles";
import { CRS, DATUMS, TRANSFORMS, conversionInfo, convertPoint, type ShiftMethod } from "../lib/crs";
import { ELLIPSOIDS, derive, meridianArc, radiiOfCurvature, tmForward, tmInverse, utmParams, utmZone, vincentyDirect, vincentyInverse } from "../lib/geodesy";
import { num, splitRows } from "../lib/parse";
import { kv, note, parseAng, reqNum, str } from "./helpers";
import type { Block, Calculator } from "./types";

const crsOptions = Object.values(CRS).map((c) => ({ value: c.id, label: `${c.name} (${c.id})` }));
const ellOptions = Object.values(ELLIPSOIDS).map((e) => ({ value: e.id, label: `${e.name}${e.status === "UNVERIFIED" ? " — UNVERIFIED" : ""}` }));

export const crsConvert: Calculator = {
  id: "crs-convert",
  group: "Geodesy & projections",
  title: "Coordinate conversion & datum transformation",
  hint: "Geographic ↔ UTM / Nigeria belts, Minna ↔ WGS 84. Every parameter is shown before the result.",
  keywords: "transformation datum minna wgs84 utm nigeria belt transverse mercator molodensky helmert three parameter seven parameter epsg convert projection",
  fields: [
    { key: "src", label: "From coordinate system", type: "select", options: crsOptions, half: true },
    { key: "dst", label: "To coordinate system", type: "select", options: crsOptions, half: true },
    { key: "method", label: "Datum shift method (when datums differ)", type: "select", options: [{ value: "geocentric", label: "Geocentric translation / Helmert (3 or 7 parameter)" }, { value: "molodensky", label: "Standard Molodensky (3 parameter)" }], half: true },
    { key: "tf", label: "Minna → WGS 84 transformation", type: "select", options: Object.values(TRANSFORMS).map((t) => ({ value: t.id, label: `${t.epsg}: ${t.name}${t.status === "UNVERIFIED" ? " — UNVERIFIED" : ""}` })), half: true },
    { key: "override", label: "I accept UNVERIFIED parameters and take responsibility for the result", type: "checkbox" },
    { key: "rows", label: "Points: name, Easting, Northing (projected)  or  name, latitude, longitude[, height] (geographic)", type: "textarea", rows: 5, importColumns: ["Name", "X / Easting / Lat", "Y / Northing / Lon", "Height"] },
  ],
  example: { src: "EPSG:26392", dst: "EPSG:32632", method: "geocentric", tf: "minna-wgs84-1168", override: false, rows: "P1, 560000.000, 560000.000\nP2, 700000.000, 400000.000" },
  compute(v, ctx) {
    const f = ctx.f;
    const srcId = str(v, "src"), dstId = str(v, "dst");
    const method = (v.method === "molodensky" ? "molodensky" : "geocentric") as ShiftMethod;
    const tfId = str(v, "tf") || "minna-wgs84-1168";
    const info = conversionInfo(srcId, dstId, method, tfId);
    const params: [string, string][] = [];
    for (const [role, c] of [["Source", info.src], ["Target", info.dst]] as const) {
      const d = DATUMS[c.datumId];
      const el = ELLIPSOIDS[d.ellipsoidId];
      params.push([`${role} system`, `${c.name}${c.epsg ? ` [${c.epsg}]` : ""} — ${c.status}`]);
      params.push([`${role} datum / ellipsoid`, `${d.name} / ${el.name} (a = ${el.a} m, 1/f = ${el.invf}) — ${el.status}`]);
      if (c.projection) {
        const p = c.projection.params;
        params.push([`${role} projection`, `${c.projection.method}: φ₀ = ${p.lat0}°, λ₀ = ${p.lon0}°, k₀ = ${p.k0}, FE = ${p.fe} m, FN = ${p.fn} m`]);
      } else params.push([`${role} projection`, "none (geographic latitude/longitude)"]);
      params.push([`${role} area of use`, c.areaOfUse]);
      params.push([`${role} source`, `${c.source} (retrieved ${c.retrieved})`]);
    }
    if (info.transforms.length === 0) params.push(["Datum transformation", "none (same datum)"]);
    info.transforms.forEach((t) => {
      const p = t.params;
      params.push(["Transformation", `${t.name}${t.epsg ? ` [${t.epsg}]` : ""} — ${t.status}`]);
      params.push(["Method", method === "molodensky" && t.method === "geocentric" ? "Standard Molodensky using the translations below" : t.method === "geocentric" ? "Geocentric translations" : `Helmert 7-parameter (${p.convention})`]);
      params.push(["Parameters", `tx = ${p.tx} m, ty = ${p.ty} m, tz = ${p.tz} m, rx = ${p.rx}″, ry = ${p.ry}″, rz = ${p.rz}″, scale = ${p.ppm} ppm`]);
      params.push(["Direction", "Minna → WGS 84 (reversed automatically for WGS 84 → Minna)"]);
      params.push(["Accuracy / area of use", `${t.accuracyNote}; ${t.areaOfUse}`]);
      params.push(["Source", `${t.source} (retrieved ${t.retrieved})`]);
    });
    const blocks: Block[] = [kv(params, "Definition used (check before trusting the result)")];
    const fatal = info.issues.filter((i) => i.fatal);
    if (fatal.length && !v.override) {
      throw new UserError(`Refused: ${fatal.map((i) => i.text).join("; ")}. Tick the override box to run anyway, or choose verified definitions.`);
    }
    if (fatal.length) blocks.push(note(`Override accepted for: ${fatal.map((i) => i.text).join("; ")}. Treat this result as unverified.`, "warn"));
    info.issues.filter((i) => !i.fatal).forEach((i) => blocks.push(note(i.text, "warn")));
    if (info.transforms.some((t) => t.accuracyM >= 5)) blocks.push(note("Minna ↔ WGS 84 transformations are only accurate to metres. They are not suitable for cadastral or engineering work that needs sub-metre agreement; use locally derived parameters from common points.", "warn"));

    const srcGeo = !info.src.projection;
    const dstGeo = !info.dst.projection;
    const out: string[][] = [];
    const warn: string[] = [];
    splitRows(str(v, "rows")).forEach((r) => {
      const lbl = `Line ${r.line}`;
      if (r.cells.length < 3) throw new UserError(`${lbl}: give name and two coordinates separated by commas`);
      const input = srcGeo
        ? { lat: parseAng(r.cells[1], `${lbl} latitude`), lon: parseAng(r.cells[2], `${lbl} longitude`), h: r.cells[3] ? num(r.cells[3], "height", lbl) : 0 }
        : { e: num(r.cells[1], "Easting", lbl), n: num(r.cells[2], "Northing", lbl) };
      if (typeof input.lat === "number" && Math.abs(input.lat) > 90) throw new UserError(`${lbl}: latitude must be between −90° and 90°`);
      const res = convertPoint(srcId, dstId, method, input, tfId);
      const lonCheck = (c: typeof info.dst, lon: number) => {
        if (c.projection && Math.abs(lon - c.projection.params.lon0) > (c.projection.params.k0 === 0.9996 ? 3.5 : 2.5)) warn.push(`${lbl}: the point is outside the nominal ${c.name} zone (more than ${c.projection.params.k0 === 0.9996 ? 3.5 : 2.5}° from the central meridian)`);
      };
      lonCheck(info.dst, res.geo.lon);
      if (dstGeo) out.push([r.cells[0], f(res.geo.lat, 8), f(res.geo.lon, 8), formatDMS(res.geo.lat, 4), formatDMS(res.geo.lon, 4), f(res.geo.h, 3)]);
      else out.push([r.cells[0], f(res.e!), f(res.n!), formatDMS(res.geo.lat, 4), formatDMS(res.geo.lon, 4), f(res.convergence!, 6) + "°", f(res.scale!, 8)]);
    });
    if (out.length === 0) throw new UserError("enter at least one point");
    [...new Set(warn)].forEach((w) => blocks.push(note(w, "warn")));
    blocks.push(
      dstGeo
        ? { kind: "table", title: `Result in ${info.dst.name}`, columns: ["Point", "Lat (decimal °)", "Lon (decimal °)", "Latitude", "Longitude", "Height"], rows: out, csvName: "converted" }
        : { kind: "table", title: `Result in ${info.dst.name}`, columns: ["Point", "Easting", "Northing", "Latitude (target datum)", "Longitude (target datum)", "Convergence", "Point scale"], rows: out, csvName: "converted" },
    );
    return {
      blocks,
      working: [
        "Pipeline: projected → geographic (inverse Transverse Mercator, Krüger/Karney series) → geocentric XYZ → datum shift → geographic → projected (forward).",
        "Position-vector Helmert: X' = T + (1 + s)·R·X with R = [[1, −rz, ry], [rz, 1, −rx], [−ry, rx, 1]] (rotations in radians).",
        "Coordinate-frame Helmert uses the transpose of R. The convention used is printed with each transformation above.",
      ],
    };
  },
};

export const utmTool: Calculator = {
  id: "utm-wgs84",
  group: "Geodesy & projections",
  title: "UTM zone finder & converter (WGS 84)",
  hint: "Latitude/longitude ↔ UTM for any zone, with grid convergence and point scale factor.",
  keywords: "utm zone grid convergence scale factor transverse mercator wgs84",
  fields: [
    { key: "mode", label: "Direction", type: "select", options: [{ value: "ll", label: "Latitude/longitude → UTM" }, { value: "utm", label: "UTM → latitude/longitude" }], half: true },
    { key: "zone", label: "Zone (blank = automatic from longitude)", type: "text", half: true },
    { key: "hemi", label: "Hemisphere (UTM → lat/lon)", type: "select", options: [{ value: "N", label: "North" }, { value: "S", label: "South" }], half: true, showIf: (v) => v.mode === "utm" },
    { key: "rows", label: "Points: name, latitude, longitude  |  name, Easting, Northing", importColumns: ["Point", "Latitude / Easting", "Longitude / Northing"], type: "textarea", rows: 5 },
  ],
  example: { mode: "ll", zone: "", hemi: "N", rows: "Abuja, 9.0579, 7.4951\nLagos, 6.5244, 3.3792\nKano, 12.0022, 8.5919" },
  compute(v, ctx) {
    const W = ELLIPSOIDS.wgs84;
    const rows = splitRows(str(v, "rows"));
    if (!rows.length) throw new UserError("enter at least one point");
    const zoneIn = str(v, "zone");
    const out = rows.map((r) => {
      const lbl = `Line ${r.line}`;
      if (r.cells.length < 3) throw new UserError(`${lbl}: give name and two coordinates`);
      if (v.mode === "utm") {
        if (!zoneIn) throw new UserError("enter the UTM zone number (1–60)");
        const z = Math.round(num(zoneIn, "zone"));
        if (z < 1 || z > 60) throw new UserError("the UTM zone must be from 1 to 60");
        const tm = utmParams(z, v.hemi === "S");
        const ll = tmInverse(W, tm, num(r.cells[1], "Easting", lbl), num(r.cells[2], "Northing", lbl));
        const k = tmForward(W, tm, ll.lat, ll.lon);
        return [r.cells[0], String(z) + (v.hemi === "S" ? "S" : "N"), ctx.f(ll.lat, 8), ctx.f(ll.lon, 8), formatDMS(ll.lat, 3), formatDMS(ll.lon, 3), ctx.f(k.convergence, 5) + "°", ctx.f(k.scale, 8)];
      }
      const lat = parseAng(r.cells[1], `${lbl} latitude`), lon = parseAng(r.cells[2], `${lbl} longitude`);
      if (Math.abs(lat) > 84 || lat < -80) throw new UserError(`${lbl}: UTM covers latitudes from 80°S to 84°N`);
      const z = zoneIn ? Math.round(num(zoneIn, "zone")) : utmZone(lon);
      if (z < 1 || z > 60) throw new UserError("the UTM zone must be from 1 to 60");
      const k = tmForward(W, utmParams(z, lat < 0), lat, lon);
      return [r.cells[0], String(z) + (lat < 0 ? "S" : "N"), ctx.f(k.e), ctx.f(k.n), ctx.f(k.convergence, 5) + "°", ctx.f(k.scale, 8)];
    });
    const toLL = v.mode === "utm";
    const table: Block = {
      kind: "table",
      columns: toLL ? ["Point", "Zone", "Lat (°)", "Lon (°)", "Latitude", "Longitude", "Convergence", "Scale"] : ["Point", "Zone", "Easting", "Northing", "Convergence", "Scale"],
      rows: out,
      csvName: "utm",
    };
    return {
      blocks: [
        table,
        note("Automatic zones follow the regular 6° grid; the Norway and Svalbard exceptions are not applied. Parameters: k₀ = 0.9996, FE = 500 000 m, FN = 0 (north) or 10 000 000 m (south), WGS 84.", "info"),
      ],
      working: ["Zone = floor((λ + 180°) / 6°) + 1;  central meridian λ₀ = 6·zone − 183°", "Forward and inverse use the Krüger series to order n⁴ (Karney 2011)."],
    };
  },
};

export const geodesic: Calculator = {
  id: "geodesic-vincenty",
  group: "Geodesy & projections",
  title: "Geodetic direct & inverse (Vincenty)",
  hint: "Distance and azimuths between two points on the ellipsoid, or a new point from azimuth and distance.",
  keywords: "vincenty geodesic inverse direct problem ellipsoid distance azimuth great circle",
  fields: [
    { key: "ell", label: "Ellipsoid", type: "select", options: ellOptions, half: true },
    { key: "mode", label: "Problem", type: "select", options: [{ value: "inverse", label: "Inverse: two points → distance & azimuths" }, { value: "direct", label: "Direct: point, azimuth, distance → new point" }], half: true },
    { key: "lat1", label: "Latitude of point 1", type: "text", half: true }, { key: "lon1", label: "Longitude of point 1", type: "text", half: true },
    { key: "lat2", label: "Latitude of point 2", type: "text", half: true, showIf: (v) => v.mode === "inverse" }, { key: "lon2", label: "Longitude of point 2", type: "text", half: true, showIf: (v) => v.mode === "inverse" },
    { key: "az", label: "Forward azimuth", type: "text", half: true, showIf: (v) => v.mode === "direct" }, { key: "dist", label: "Distance (m)", type: "text", half: true, showIf: (v) => v.mode === "direct" },
  ],
  example: { ell: "grs80", mode: "inverse", lat1: "-37 57 03.72030", lon1: "144 25 29.52440", lat2: "-37 39 10.15610", lon2: "143 55 35.38390", az: "306 52 05.37", dist: "54972.271" },
  compute(v, ctx) {
    const el = ELLIPSOIDS[str(v, "ell")];
    const blocks: Block[] = [];
    if (el.status === "UNVERIFIED") blocks.push(note(`The ellipsoid constants for ${el.name} are UNVERIFIED in this build. Compare with the EPSG registry before relying on the result.`, "warn"));
    const lat1 = parseAng(str(v, "lat1"), "Latitude 1"), lon1 = parseAng(str(v, "lon1"), "Longitude 1");
    if (Math.abs(lat1) > 90) throw new UserError("latitude must be between −90° and 90°");
    if (v.mode === "direct") {
      const r = vincentyDirect(el, lat1, lon1, parseAng(str(v, "az"), "Azimuth"), reqNum(v, "dist", "Distance"));
      blocks.push(kv([["Latitude 2", `${formatDMS(r.lat, 5)}  (${ctx.f(r.lat, 9)}°)`], ["Longitude 2", `${formatDMS(r.lon, 5)}  (${ctx.f(r.lon, 9)}°)`], ["Reverse azimuth", ctx.ang(r.az2)]]));
    } else {
      const lat2 = parseAng(str(v, "lat2"), "Latitude 2"), lon2 = parseAng(str(v, "lon2"), "Longitude 2");
      if (Math.abs(lat2) > 90) throw new UserError("latitude must be between −90° and 90°");
      const r = vincentyInverse(el, lat1, lon1, lat2, lon2);
      if (r.approx) blocks.push(note("The points are nearly antipodal and Vincenty's iteration does not converge. A spherical great-circle approximation is shown (errors up to about 0.5 %).", "warn"));
      blocks.push(kv([["Geodesic distance (m)", ctx.f(r.dist, 3)], ["Forward azimuth 1 → 2", ctx.ang(r.az1)], ["Reverse azimuth at 2", ctx.ang(r.az2)]]));
    }
    return { blocks, working: [`Ellipsoid ${el.name}: a = ${el.a} m, 1/f = ${el.invf}`, "Vincenty (1975) iterative solution on the auxiliary sphere; accurate to about 0.1 mm for non-antipodal lines."] };
  },
};

export const ellipsoidTool: Calculator = {
  id: "ellipsoid-params",
  group: "Geodesy & projections",
  title: "Ellipsoid parameters & radii of curvature",
  hint: "Derived constants, radii of curvature and meridian arc length at a latitude.",
  keywords: "ellipsoid wgs84 grs80 clarke 1880 radius curvature meridian arc eccentricity flattening",
  fields: [
    { key: "ell", label: "Ellipsoid", type: "select", options: ellOptions, half: true },
    { key: "lat", label: "Latitude", type: "text", half: true },
  ],
  example: { ell: "clarke1880rgs", lat: "9 04 00" },
  compute(v, ctx) {
    const el = ELLIPSOIDS[str(v, "ell")];
    const lat = parseAng(str(v, "lat"), "Latitude");
    if (Math.abs(lat) > 90) throw new UserError("latitude must be between −90° and 90°");
    const d = derive(el), r = radiiOfCurvature(el, lat);
    return {
      blocks: [
        kv([["Name", el.name], ["Source / status", `${el.source} — ${el.status}`], ["Semi-major axis a (m)", String(el.a)], ["Inverse flattening 1/f", String(el.invf)], ["Semi-minor axis b (m)", d.b.toFixed(4)], ["First eccentricity squared e²", d.e2.toExponential(10)], ["Second eccentricity squared e′²", d.ep2.toExponential(10)]], "Ellipsoid"),
        kv([["Radius in the meridian M (m)", ctx.f(r.M, 3)], ["Radius in the prime vertical N (m)", ctx.f(r.N, 3)], ["Mean radius √(MN) (m)", ctx.f(Math.sqrt(r.M * r.N), 3)], ["Meridian arc from equator (m)", ctx.f(meridianArc(el, lat), 3)]], `At latitude ${ctx.ang(lat)}`),
      ],
      working: ["N = a / √(1 − e² sin²φ);  M = a(1 − e²) / (1 − e² sin²φ)^{3/2}", "Meridian arc: rectifying-latitude series in n = f / (2 − f)."],
    };
  },
};
