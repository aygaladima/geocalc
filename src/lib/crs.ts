// Documented coordinate reference system and datum-transformation definitions, plus the pipeline that
// converts between them. Every definition carries its source and a VERIFIED / UNVERIFIED status.
import { UserError } from "./angles";
import {
  ELLIPSOIDS, ecefToGeodetic, geodeticToEcef, helmert, helmertInverse, molodensky, tmForward, tmInverse,
  type HelmertParams, type Status, type TMParams,
} from "./geodesy";

export const RETRIEVED = "2026 (build session)";

export interface TransformDef {
  id: string;
  name: string;
  epsg?: string;
  method: "geocentric" | "helmert";
  params: HelmertParams;
  accuracyM: number;
  accuracyNote: string;
  areaOfUse: string;
  /** EPSG area of use as (west, south, east, north) in degrees, when the registry gives one. */
  bbox?: [number, number, number, number];
  source: string;
  retrieved: string;
  status: Status;
}

export const TRANSFORMS: Record<string, TransformDef> = {
  "minna-wgs84-1168": {
    id: "minna-wgs84-1168",
    name: "Minna to WGS 84 (2): geocentric translations, Nigeria",
    epsg: "EPSG:1168",
    method: "geocentric",
    params: { tx: -92, ty: -93, tz: 122, rx: 0, ry: 0, rz: 0, ppm: 0, convention: "position-vector" },
    accuracyM: 15,
    accuracyNote: "15 m (accuracy of the operation in the EPSG registry)",
    areaOfUse: "Nigeria - onshore and offshore (2.66°E to 14.65°E, 1.92°N to 13.90°N)",
    bbox: [2.66, 1.92, 14.65, 13.9],
    source: "EPSG registry: EPSG:1168, method 9603 Geocentric translations, operation version DMA-Nga (EPSG dataset v11.022, PROJ 9.5.1)",
    retrieved: RETRIEVED,
    status: "VERIFIED",
  },
  "minna-wgs84-1754": {
    id: "minna-wgs84-1754",
    name: "Minna to WGS 84 (3): 7-parameter, Nigeria onshore south",
    epsg: "EPSG:1754",
    method: "helmert",
    params: { tx: -111.92, ty: -87.85, tz: 114.5, rx: 1.875, ry: 0.202, rz: 0.219, ppm: 0.032, convention: "position-vector" },
    accuracyM: 5,
    accuracyNote: "5 m (accuracy of the operation in the EPSG registry)",
    areaOfUse: "Nigeria - onshore south (4.35°E to 9.45°E, 4.22°N to 6.95°N)",
    bbox: [4.35, 4.22, 9.45, 6.95],
    source: "EPSG registry: EPSG:1754, method 9606 Position Vector transformation, operation version SHL-Nga S (EPSG dataset v11.022, PROJ 9.5.1)",
    retrieved: RETRIEVED,
    status: "VERIFIED",
  },
};

export interface DatumDef {
  id: string;
  name: string;
  epsg?: string;
  ellipsoidId: string;
  /** Transformation used to reach WGS 84 (undefined for WGS 84 itself). */
  toWgs84?: string;
}

export const DATUMS: Record<string, DatumDef> = {
  wgs84: { id: "wgs84", name: "WGS 84", epsg: "EPSG:6326", ellipsoidId: "wgs84" },
  minna: { id: "minna", name: "Minna", epsg: "EPSG:6263", ellipsoidId: "clarke1880rgs", toWgs84: "minna-wgs84-1168" },
};

export interface CrsDef {
  id: string;
  name: string;
  epsg?: string;
  datumId: string;
  projection?: { method: "Transverse Mercator"; params: TMParams };
  areaOfUse: string;
  source: string;
  retrieved: string;
  status: Status;
}

const utm = (zone: number): TMParams => ({ lat0: 0, lon0: zone * 6 - 183, k0: 0.9996, fe: 500000, fn: 0 });
const belt = (lon0: number, fe: number): TMParams => ({ lat0: 4, lon0, k0: 0.99975, fe, fn: 0 });
const tm = (params: TMParams) => ({ method: "Transverse Mercator" as const, params });

export const CRS: Record<string, CrsDef> = {
  "EPSG:4326": { id: "EPSG:4326", name: "WGS 84 (geographic, lat/lon)", epsg: "EPSG:4326", datumId: "wgs84", areaOfUse: "World", source: "EPSG:4326", retrieved: RETRIEVED, status: "VERIFIED" },
  "EPSG:32631": { id: "EPSG:32631", name: "WGS 84 / UTM zone 31N", epsg: "EPSG:32631", datumId: "wgs84", projection: tm(utm(31)), areaOfUse: "0°E to 6°E, northern hemisphere", source: "epsg.io: +proj=utm +zone=31 +datum=WGS84", retrieved: RETRIEVED, status: "VERIFIED" },
  "EPSG:32632": { id: "EPSG:32632", name: "WGS 84 / UTM zone 32N", epsg: "EPSG:32632", datumId: "wgs84", projection: tm(utm(32)), areaOfUse: "6°E to 12°E, northern hemisphere", source: "UTM definition (zone 32 central meridian 9°E, k0 0.9996, FE 500000)", retrieved: RETRIEVED, status: "VERIFIED" },
  "EPSG:32633": { id: "EPSG:32633", name: "WGS 84 / UTM zone 33N", epsg: "EPSG:32633", datumId: "wgs84", projection: tm(utm(33)), areaOfUse: "12°E to 18°E, northern hemisphere", source: "UTM definition (zone 33 central meridian 15°E, k0 0.9996, FE 500000)", retrieved: RETRIEVED, status: "VERIFIED" },
  "EPSG:4263": { id: "EPSG:4263", name: "Minna (geographic, lat/lon)", epsg: "EPSG:4263", datumId: "minna", areaOfUse: "Nigeria", source: "EPSG:4263 (Clarke 1880 RGS)", retrieved: RETRIEVED, status: "VERIFIED" },
  "EPSG:26331": { id: "EPSG:26331", name: "Minna / UTM zone 31N", epsg: "EPSG:26331", datumId: "minna", projection: tm(utm(31)), areaOfUse: "Nigeria west of 6°E", source: "epsg.io/26331.proj4: +proj=utm +zone=31 +a=6378249.145 +rf=293.465", retrieved: RETRIEVED, status: "VERIFIED" },
  "EPSG:26332": { id: "EPSG:26332", name: "Minna / UTM zone 32N", epsg: "EPSG:26332", datumId: "minna", projection: tm(utm(32)), areaOfUse: "Nigeria 6°E to 12°E", source: "epsg.io/26332.proj4: +proj=utm +zone=32 +a=6378249.145 +rf=293.465", retrieved: RETRIEVED, status: "VERIFIED" },
  "EPSG:26391": { id: "EPSG:26391", name: "Minna / Nigeria West Belt", epsg: "EPSG:26391", datumId: "minna", projection: tm(belt(4.5, 230738.26)), areaOfUse: "Nigeria west of 6°30′E", source: "epsg.io/26391.proj4: lat_0=4 lon_0=4.5 k=0.99975 x_0=230738.26", retrieved: RETRIEVED, status: "VERIFIED" },
  "EPSG:26392": { id: "EPSG:26392", name: "Minna / Nigeria Mid Belt", epsg: "EPSG:26392", datumId: "minna", projection: tm(belt(8.5, 670553.98)), areaOfUse: "Nigeria 6°30′E to 10°30′E", source: "epsg.io/26392: lat_0=4 lon_0=8.5 k=0.99975 x_0=670553.98", retrieved: RETRIEVED, status: "VERIFIED" },
  "EPSG:26393": { id: "EPSG:26393", name: "Minna / Nigeria East Belt", epsg: "EPSG:26393", datumId: "minna", projection: tm(belt(12.5, 1110369.7)), areaOfUse: "Nigeria east of 10°30′E", source: "epsg.io/26393: lat_0=4 lon_0=12.5 k=0.99975 x_0=1110369.7", retrieved: RETRIEVED, status: "VERIFIED" },
};

export interface GeoPoint { lat: number; lon: number; h: number }

export type ShiftMethod = "geocentric" | "molodensky" | "helmert";

/** Refuse a transformation outside the area the EPSG registry defines it for. */
function checkAreaOfUse(t: TransformDef, p: GeoPoint): void {
  if (!t.bbox) return;
  const [west, south, east, north] = t.bbox;
  if (p.lon < west || p.lon > east || p.lat < south || p.lat > north) {
    throw new UserError(
      `${t.name} [${t.epsg}] is defined only for ${t.areaOfUse}. ` +
        `The point ${p.lat.toFixed(6)}° N, ${p.lon.toFixed(6)}° E is outside that area, ` +
        `so the transformation was not applied. Use a transformation that covers the point ` +
        `(EPSG:1168 covers all of Nigeria).`
    );
  }
}

/** Datum shift between two datums through WGS 84, using the chosen transformation definitions. */
export function shiftDatum(
  from: DatumDef, to: DatumDef, p: GeoPoint, method: ShiftMethod,
  overrides: Record<string, TransformDef> = TRANSFORMS
): GeoPoint {
  if (from.id === to.id) return p;
  const fromEll = ELLIPSOIDS[from.ellipsoidId];
  const toEll = ELLIPSOIDS[to.ellipsoidId];
  const pick = (d: DatumDef) => (d.toWgs84 ? overrides[d.toWgs84] : undefined);
  let cur = p;
  let curEll = fromEll;
  // source -> WGS84
  if (from.toWgs84) {
    const t = pick(from)!;
    checkAreaOfUse(t, cur);
    if (method === "molodensky" && t.method === "geocentric") {
      const r = molodensky(curEll, ELLIPSOIDS.wgs84, t.params.tx, t.params.ty, t.params.tz, cur.lat, cur.lon, cur.h);
      cur = r;
    } else {
      const xyz = helmert(t.params, geodeticToEcef(curEll, cur.lat, cur.lon, cur.h));
      cur = ecefToGeodetic(ELLIPSOIDS.wgs84, xyz);
    }
    curEll = ELLIPSOIDS.wgs84;
  }
  // WGS84 -> target
  if (to.toWgs84) {
    const t = pick(to)!;
    if (method === "molodensky" && t.method === "geocentric") {
      const r = molodensky(curEll, toEll, -t.params.tx, -t.params.ty, -t.params.tz, cur.lat, cur.lon, cur.h);
      cur = r;
    } else {
      const xyz = helmertInverse(t.params, geodeticToEcef(curEll, cur.lat, cur.lon, cur.h));
      cur = ecefToGeodetic(toEll, xyz);
    }
    checkAreaOfUse(t, cur);
  }
  return cur;
}

/** Everything that governs a conversion, for display before it runs. */
export function conversionInfo(srcId: string, dstId: string, method: ShiftMethod, tfOverride?: string) {
  const src = CRS[srcId], dst = CRS[dstId];
  if (!src || !dst) throw new UserError("unknown coordinate system selected");
  const sd = DATUMS[src.datumId], dd = DATUMS[dst.datumId];
  const tfIds: string[] = [];
  if (sd.id !== dd.id) {
    if (sd.toWgs84) tfIds.push(tfOverride && sd.id === "minna" ? tfOverride : sd.toWgs84);
    if (dd.toWgs84) tfIds.push(tfOverride && dd.id === "minna" ? tfOverride : dd.toWgs84);
  }
  const transforms = [...new Set(tfIds)].map((id) => TRANSFORMS[id]);
  const issues: { text: string; fatal: boolean }[] = [];
  for (const c of [src, dst]) if (c.status === "UNVERIFIED") issues.push({ text: `${c.name} is UNVERIFIED`, fatal: true });
  for (const d of [sd, dd]) {
    const el = ELLIPSOIDS[d.ellipsoidId];
    if (el.status === "UNVERIFIED") issues.push({ text: `ellipsoid ${el.name} is UNVERIFIED`, fatal: true });
  }
  for (const t of transforms) if (t.status === "UNVERIFIED") issues.push({ text: `transformation ${t.name} is UNVERIFIED`, fatal: true });
  if (method === "molodensky" && transforms.some((t) => t.method !== "geocentric"))
    issues.push({ text: "Molodensky only applies to 3-parameter shifts; 7-parameter transformations use the Helmert formula instead", fatal: false });
  return { src, dst, srcDatum: sd, dstDatum: dd, transforms, issues, method };
}

export function convertPoint(
  srcId: string, dstId: string, method: ShiftMethod, input: { e: number; n: number } | { lat: number; lon: number; h?: number },
  tfOverride?: string
) {
  const src = CRS[srcId], dst = CRS[dstId];
  const sd = DATUMS[src.datumId], dd = DATUMS[dst.datumId];
  let g: GeoPoint, convSrc: { convergence: number; scale: number } | undefined;
  if (src.projection) {
    if (!("e" in input)) throw new UserError("this source system needs Easting and Northing");
    g = { ...tmInverse(ELLIPSOIDS[sd.ellipsoidId], src.projection.params, input.e, input.n), h: 0 };
    convSrc = tmForward(ELLIPSOIDS[sd.ellipsoidId], src.projection.params, g.lat, g.lon);
  } else {
    if (!("lat" in input)) throw new UserError("this source system needs latitude and longitude");
    g = { lat: input.lat, lon: input.lon, h: input.h ?? 0 };
  }
  const overrides = { ...TRANSFORMS };
  if (tfOverride) {
    for (const d of [sd, dd]) if (d.id === "minna") overrides["minna-wgs84-1168"] = TRANSFORMS[tfOverride];
  }
  const g2 = shiftDatum(sd, dd, g, method, overrides);
  if (dst.projection) {
    const r = tmForward(ELLIPSOIDS[dd.ellipsoidId], dst.projection.params, g2.lat, g2.lon);
    return { geo: g2, e: r.e, n: r.n, convergence: r.convergence, scale: r.scale, srcGeo: g, convSrc };
  }
  return { geo: g2, srcGeo: g, convSrc };
}
