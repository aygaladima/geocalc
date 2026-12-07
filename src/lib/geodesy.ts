// Geodesy: ellipsoids, geocentric conversion, Transverse Mercator (Karney 2011 / Krüger series),
// datum shifts (geocentric translation, Molodensky, Helmert) and Vincenty geodesics. Pure functions.
import { DEG, RAD, UserError, norm360 } from "./angles";
import { inverse, mulVec, type Matrix } from "./matrix";

export type Status = "VERIFIED" | "UNVERIFIED";

export interface Ellipsoid {
  id: string;
  name: string;
  a: number;
  invf: number;
  epsg?: string;
  status: Status;
  source: string;
}

export const ELLIPSOIDS: Record<string, Ellipsoid> = {
  wgs84: { id: "wgs84", name: "WGS 84", a: 6378137, invf: 298.257223563, epsg: "EPSG:7030", status: "VERIFIED", source: "NGA TR8350.2 / EPSG:7030; PROJ ellps=WGS84" },
  grs80: { id: "grs80", name: "GRS 1980", a: 6378137, invf: 298.257222101, epsg: "EPSG:7019", status: "VERIFIED", source: "Moritz (1980), EPSG:7019; PROJ ellps=GRS80" },
  clarke1880rgs: { id: "clarke1880rgs", name: "Clarke 1880 (RGS)", a: 6378249.145, invf: 293.465, epsg: "EPSG:7012", status: "VERIFIED", source: "EPSG:7012, read from epsg.io definition of EPSG:26392 (a=6378249.145, rf=293.465)" },
  clarke1866: { id: "clarke1866", name: "Clarke 1866", a: 6378206.4, invf: 294.9786982138982, epsg: "EPSG:7008", status: "UNVERIFIED", source: "EPSG:7008 (a=6378206.4, b=6356583.8) — values not re-checked in this build" },
  bessel1841: { id: "bessel1841", name: "Bessel 1841", a: 6377397.155, invf: 299.1528128, epsg: "EPSG:7004", status: "UNVERIFIED", source: "EPSG:7004 — values not re-checked in this build" },
  airy1830: { id: "airy1830", name: "Airy 1830", a: 6377563.396, invf: 299.3249646, epsg: "EPSG:7001", status: "UNVERIFIED", source: "EPSG:7001 — values not re-checked in this build" },
  intl1924: { id: "intl1924", name: "International 1924 (Hayford)", a: 6378388, invf: 297, epsg: "EPSG:7022", status: "UNVERIFIED", source: "EPSG:7022 — values not re-checked in this build" },
};

export interface Derived {
  a: number; f: number; b: number; e2: number; ep2: number; n: number;
}
export function derive(el: { a: number; invf: number }): Derived {
  const f = 1 / el.invf;
  const b = el.a * (1 - f);
  const e2 = f * (2 - f);
  return { a: el.a, f, b, e2, ep2: e2 / (1 - e2), n: f / (2 - f) };
}

export function radiiOfCurvature(el: { a: number; invf: number }, latDeg: number) {
  const d = derive(el);
  const s = Math.sin(latDeg * DEG);
  const w2 = 1 - d.e2 * s * s;
  return { N: d.a / Math.sqrt(w2), M: (d.a * (1 - d.e2)) / Math.pow(w2, 1.5) };
}

/** Meridian arc length from the equator to latitude (series, Helmert/Krüger form). */
export function meridianArc(el: { a: number; invf: number }, latDeg: number): number {
  const d = derive(el);
  const n = d.n;
  const A = (d.a / (1 + n)) * (1 + (n * n) / 4 + Math.pow(n, 4) / 64 + Math.pow(n, 6) / 256);
  const phi = latDeg * DEG;
  // rectifying latitude series coefficients (Krüger), order n^3
  const b2 = -1.5 * n + (9 / 16) * n ** 3;
  const b4 = (15 / 16) * n * n - (15 / 32) * n ** 4;
  const b6 = (-35 / 48) * n ** 3;
  const b8 = (315 / 512) * n ** 4;
  return A * (phi + b2 * Math.sin(2 * phi) + b4 * Math.sin(4 * phi) + b6 * Math.sin(6 * phi) + b8 * Math.sin(8 * phi));
}

// ---------- geocentric ----------
export interface XYZ { x: number; y: number; z: number }

export function geodeticToEcef(el: { a: number; invf: number }, latDeg: number, lonDeg: number, h: number): XYZ {
  const d = derive(el);
  const p = latDeg * DEG, l = lonDeg * DEG;
  const N = d.a / Math.sqrt(1 - d.e2 * Math.sin(p) ** 2);
  return {
    x: (N + h) * Math.cos(p) * Math.cos(l),
    y: (N + h) * Math.cos(p) * Math.sin(l),
    z: (N * (1 - d.e2) + h) * Math.sin(p),
  };
}

export function ecefToGeodetic(el: { a: number; invf: number }, c: XYZ) {
  const d = derive(el);
  const p = Math.hypot(c.x, c.y);
  let phi = Math.atan2(c.z, p * (1 - d.e2));
  let h = 0;
  for (let i = 0; i < 12; i++) {
    const N = d.a / Math.sqrt(1 - d.e2 * Math.sin(phi) ** 2);
    h = Math.abs(phi) < 1.2 ? p / Math.cos(phi) - N : c.z / Math.sin(phi) - N * (1 - d.e2);
    phi = Math.atan2(c.z, p * (1 - (d.e2 * N) / (N + h)));
  }
  return { lat: phi * RAD, lon: Math.atan2(c.y, c.x) * RAD, h };
}

export function ecefToEnu(ref: { lat: number; lon: number }, origin: XYZ, p: XYZ) {
  const la = ref.lat * DEG, lo = ref.lon * DEG;
  const dx = p.x - origin.x, dy = p.y - origin.y, dz = p.z - origin.z;
  return {
    e: -Math.sin(lo) * dx + Math.cos(lo) * dy,
    n: -Math.sin(la) * Math.cos(lo) * dx - Math.sin(la) * Math.sin(lo) * dy + Math.cos(la) * dz,
    u: Math.cos(la) * Math.cos(lo) * dx + Math.cos(la) * Math.sin(lo) * dy + Math.sin(la) * dz,
  };
}

// ---------- Transverse Mercator ----------
export interface TMParams {
  lat0: number; lon0: number; k0: number; fe: number; fn: number;
}

function tmCoeffs(n: number) {
  const n2 = n * n, n3 = n2 * n, n4 = n2 * n2;
  return {
    A: (1 + n2 / 4 + n4 / 64) / (1 + n),
    alpha: [
      n / 2 - (2 * n2) / 3 + (5 * n3) / 16 + (41 * n4) / 180,
      (13 * n2) / 48 - (3 * n3) / 5 + (557 * n4) / 1440,
      (61 * n3) / 240 - (103 * n4) / 140,
      (49561 * n4) / 161280,
    ],
    beta: [
      n / 2 - (2 * n2) / 3 + (37 * n3) / 96 - n4 / 360,
      n2 / 48 + n3 / 15 - (437 * n4) / 1440,
      (17 * n3) / 480 - (37 * n4) / 840,
      (4397 * n4) / 161280,
    ],
  };
}

function conformal(e: number, tau: number) {
  const sigma = Math.sinh(e * Math.atanh((e * tau) / Math.sqrt(1 + tau * tau)));
  return tau * Math.sqrt(1 + sigma * sigma) - sigma * Math.sqrt(1 + tau * tau);
}

function wrapLon(d: number): number {
  let x = d % 360;
  if (x > 180) x -= 360;
  if (x < -180) x += 360;
  return x;
}

export function tmForward(el: { a: number; invf: number }, tm: TMParams, latDeg: number, lonDeg: number) {
  if (Math.abs(latDeg) > 90) throw new UserError("latitude must be between -90 and 90");
  const d = derive(el);
  const e = Math.sqrt(d.e2);
  const c = tmCoeffs(d.n);
  const Ar = d.a * c.A;
  const lam = wrapLon(lonDeg - tm.lon0) * DEG;
  if (Math.abs(lam) > 70 * DEG) throw new UserError("the point is too far from the central meridian for Transverse Mercator (over 70°)");
  const phi = latDeg * DEG;
  const tau = Math.tan(phi);
  const taup = conformal(e, tau);
  const xip = Math.atan2(taup, Math.cos(lam));
  const etap = Math.asinh(Math.sin(lam) / Math.hypot(taup, Math.cos(lam)));
  let xi = xip, eta = etap, p = 1, q = 0;
  c.alpha.forEach((al, i) => {
    const j = 2 * (i + 1);
    xi += al * Math.sin(j * xip) * Math.cosh(j * etap);
    eta += al * Math.cos(j * xip) * Math.sinh(j * etap);
    p += j * al * Math.cos(j * xip) * Math.cosh(j * etap);
    q += j * al * Math.sin(j * xip) * Math.sinh(j * etap);
  });
  // northing of the latitude of origin
  const tau0 = conformal(e, Math.tan(tm.lat0 * DEG));
  const xi0p = Math.atan2(tau0, 1);
  let xi0 = xi0p;
  c.alpha.forEach((al, i) => (xi0 += al * Math.sin(2 * (i + 1) * xi0p)));
  const E = tm.fe + tm.k0 * Ar * eta;
  const N = tm.fn + tm.k0 * Ar * (xi - xi0);
  const gamma = Math.atan(Math.tan(xip) * Math.tanh(etap)) + Math.atan2(q, p);
  const kp = (Math.sqrt(1 - d.e2 * Math.sin(phi) ** 2) * Math.sqrt(1 + tau * tau)) / Math.hypot(taup, Math.cos(lam));
  const kpp = (Ar / d.a) * Math.hypot(p, q);
  return { e: E, n: N, convergence: gamma * RAD, scale: tm.k0 * kp * kpp };
}

export function tmInverse(el: { a: number; invf: number }, tm: TMParams, E: number, N: number) {
  const d = derive(el);
  const e = Math.sqrt(d.e2);
  const c = tmCoeffs(d.n);
  const Ar = d.a * c.A;
  const tau0 = conformal(e, Math.tan(tm.lat0 * DEG));
  const xi0p = Math.atan2(tau0, 1);
  let xi0 = xi0p;
  c.alpha.forEach((al, i) => (xi0 += al * Math.sin(2 * (i + 1) * xi0p)));
  const xi = (N - tm.fn) / (tm.k0 * Ar) + xi0;
  const eta = (E - tm.fe) / (tm.k0 * Ar);
  let xip = xi, etap = eta;
  c.beta.forEach((b, i) => {
    const j = 2 * (i + 1);
    xip -= b * Math.sin(j * xi) * Math.cosh(j * eta);
    etap -= b * Math.cos(j * xi) * Math.sinh(j * eta);
  });
  const taup = Math.sin(xip) / Math.hypot(Math.sinh(etap), Math.cos(xip));
  const lam = Math.atan2(Math.sinh(etap), Math.cos(xip));
  let tau = taup;
  for (let i = 0; i < 8; i++) {
    const tp = conformal(e, tau);
    const dtau = ((taup - tp) / Math.hypot(1, tp)) * ((1 + (1 - d.e2) * tau * tau) / ((1 - d.e2) * Math.hypot(1, tau)));
    tau += dtau;
    if (Math.abs(dtau) < 1e-14 * Math.max(1, Math.abs(tau))) break;
  }
  const lat = Math.atan(tau) * RAD;
  const lon = wrapLon(lam * RAD + tm.lon0);
  return { lat, lon };
}

export function utmZone(lonDeg: number): number {
  const z = Math.floor((wrapLon(lonDeg) + 180) / 6) + 1;
  return Math.min(Math.max(z, 1), 60);
}

export function utmParams(zone: number, south: boolean): TMParams {
  return { lat0: 0, lon0: zone * 6 - 183, k0: 0.9996, fe: 500000, fn: south ? 10000000 : 0 };
}

// ---------- datum shifts ----------
export interface HelmertParams {
  tx: number; ty: number; tz: number; // metres
  rx: number; ry: number; rz: number; // arc-seconds
  ppm: number;
  convention: "position-vector" | "coordinate-frame";
}

function rotationMatrix(p: HelmertParams): Matrix {
  const as = DEG / 3600;
  const rx = p.rx * as, ry = p.ry * as, rz = p.rz * as;
  const pv: Matrix = [[1, -rz, ry], [rz, 1, -rx], [-ry, rx, 1]];
  return p.convention === "position-vector" ? pv : pv[0].map((_, j) => pv.map((r) => r[j]));
}

export function helmert(p: HelmertParams, c: XYZ): XYZ {
  const R = rotationMatrix(p);
  const s = 1 + p.ppm * 1e-6;
  const r = mulVec(R, [c.x, c.y, c.z]);
  return { x: p.tx + s * r[0], y: p.ty + s * r[1], z: p.tz + s * r[2] };
}

export function helmertInverse(p: HelmertParams, c: XYZ): XYZ {
  const R = inverse(rotationMatrix(p));
  const s = 1 + p.ppm * 1e-6;
  const r = mulVec(R, [(c.x - p.tx) / s, (c.y - p.ty) / s, (c.z - p.tz) / s]);
  return { x: r[0], y: r[1], z: r[2] };
}

/** Standard Molodensky (NIMA TR8350.2). Shifts are from the source datum to the target datum. */
export function molodensky(
  src: { a: number; invf: number },
  dst: { a: number; invf: number },
  dx: number, dy: number, dz: number,
  latDeg: number, lonDeg: number, h: number
) {
  const s = derive(src);
  const t = derive(dst);
  const da = t.a - s.a;
  const df = t.f - s.f;
  const phi = latDeg * DEG, lam = lonDeg * DEG;
  const sp = Math.sin(phi), cp = Math.cos(phi), sl = Math.sin(lam), cl = Math.cos(lam);
  const w2 = 1 - s.e2 * sp * sp;
  const N = s.a / Math.sqrt(w2);
  const M = (s.a * (1 - s.e2)) / Math.pow(w2, 1.5);
  const dphi =
    (-dx * sp * cl - dy * sp * sl + dz * cp + ((da * (N * s.e2 * sp * cp)) / s.a) + df * (M * (s.a / s.b) + N * (s.b / s.a)) * sp * cp) / (M + h);
  const dlam = (-dx * sl + dy * cl) / ((N + h) * cp);
  const dh = dx * cp * cl + dy * cp * sl + dz * sp - da * (s.a / N) + df * (s.b / s.a) * N * sp * sp;
  return { lat: latDeg + dphi * RAD, lon: lonDeg + dlam * RAD, h: h + dh };
}

// ---------- Vincenty ----------
export function vincentyInverse(el: { a: number; invf: number }, lat1: number, lon1: number, lat2: number, lon2: number) {
  const d = derive(el);
  const { a, b, f } = d;
  const L = (lon2 - lon1) * DEG;
  const U1 = Math.atan((1 - f) * Math.tan(lat1 * DEG));
  const U2 = Math.atan((1 - f) * Math.tan(lat2 * DEG));
  const sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2);
  let lam = L, lamPrev: number;
  let sinSig = 0, cosSig = 0, sig = 0, cos2a = 0, cos2sm = 0, sinLam = 0, cosLam = 0;
  let iter = 0, converged = false;
  do {
    sinLam = Math.sin(lam);
    cosLam = Math.cos(lam);
    sinSig = Math.hypot(cU2 * sinLam, cU1 * sU2 - sU1 * cU2 * cosLam);
    if (sinSig === 0) return { dist: 0, az1: 0, az2: 0, approx: false };
    cosSig = sU1 * sU2 + cU1 * cU2 * cosLam;
    sig = Math.atan2(sinSig, cosSig);
    const sinAlpha = (cU1 * cU2 * sinLam) / sinSig;
    cos2a = 1 - sinAlpha * sinAlpha;
    cos2sm = cos2a !== 0 ? cosSig - (2 * sU1 * sU2) / cos2a : 0;
    const C = (f / 16) * cos2a * (4 + f * (4 - 3 * cos2a));
    lamPrev = lam;
    lam = L + (1 - C) * f * sinAlpha * (sig + C * sinSig * (cos2sm + C * cosSig * (-1 + 2 * cos2sm * cos2sm)));
    converged = Math.abs(lam - lamPrev) < 1e-12;
  } while (!converged && ++iter < 200);
  if (!converged || !Number.isFinite(lam)) {
    // near-antipodal: fall back to spherical great circle on the mean radius
    const R = (2 * a + b) / 3;
    const gc = greatCircle(R, lat1, lon1, lat2, lon2);
    return { dist: gc.dist, az1: gc.az1, az2: gc.az2, approx: true };
  }
  const u2 = (cos2a * (a * a - b * b)) / (b * b);
  const A = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const B = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dsig =
    B * sinSig * (cos2sm + (B / 4) * (cosSig * (-1 + 2 * cos2sm * cos2sm) - (B / 6) * cos2sm * (-3 + 4 * sinSig * sinSig) * (-3 + 4 * cos2sm * cos2sm)));
  const dist = b * A * (sig - dsig);
  const az1 = Math.atan2(cU2 * Math.sin(lam), cU1 * sU2 - sU1 * cU2 * Math.cos(lam)) * RAD;
  const az2 = Math.atan2(cU1 * Math.sin(lam), -sU1 * cU2 + cU1 * sU2 * Math.cos(lam)) * RAD;
  return { dist, az1: norm360(az1), az2: norm360(az2), approx: false };
}

export function vincentyDirect(el: { a: number; invf: number }, lat1: number, lon1: number, az1Deg: number, s: number) {
  const { a, b, f } = derive(el);
  const al1 = az1Deg * DEG;
  const sinAl1 = Math.sin(al1), cosAl1 = Math.cos(al1);
  const tanU1 = (1 - f) * Math.tan(lat1 * DEG);
  const cU1 = 1 / Math.sqrt(1 + tanU1 * tanU1), sU1 = tanU1 * cU1;
  const sig1 = Math.atan2(tanU1, cosAl1);
  const sinAlpha = cU1 * sinAl1;
  const cos2a = 1 - sinAlpha * sinAlpha;
  const u2 = (cos2a * (a * a - b * b)) / (b * b);
  const A = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const B = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  let sig = s / (b * A), sigPrev: number, cos2sm = 0, sinSig = 0, cosSig = 0;
  let it = 0;
  do {
    cos2sm = Math.cos(2 * sig1 + sig);
    sinSig = Math.sin(sig);
    cosSig = Math.cos(sig);
    const dsig =
      B * sinSig * (cos2sm + (B / 4) * (cosSig * (-1 + 2 * cos2sm * cos2sm) - (B / 6) * cos2sm * (-3 + 4 * sinSig * sinSig) * (-3 + 4 * cos2sm * cos2sm)));
    sigPrev = sig;
    sig = s / (b * A) + dsig;
  } while (Math.abs(sig - sigPrev) > 1e-12 && ++it < 200);
  const tmp = sU1 * sinSig - cU1 * cosSig * cosAl1;
  const lat2 = Math.atan2(sU1 * cosSig + cU1 * sinSig * cosAl1, (1 - f) * Math.sqrt(sinAlpha * sinAlpha + tmp * tmp));
  const lam = Math.atan2(sinSig * sinAl1, cU1 * cosSig - sU1 * sinSig * cosAl1);
  const C = (f / 16) * cos2a * (4 + f * (4 - 3 * cos2a));
  const L = lam - (1 - C) * f * sinAlpha * (sig + C * sinSig * (cos2sm + C * cosSig * (-1 + 2 * cos2sm * cos2sm)));
  const az2 = Math.atan2(sinAlpha, -tmp);
  return { lat: lat2 * RAD, lon: wrapLon(lon1 + L * RAD), az2: norm360(az2 * RAD) };
}

export function greatCircle(R: number, lat1: number, lon1: number, lat2: number, lon2: number) {
  const p1 = lat1 * DEG, p2 = lat2 * DEG, dl = (lon2 - lon1) * DEG;
  const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const dist = 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  const az1 = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) * RAD;
  const az2 = Math.atan2(-Math.sin(dl) * Math.cos(p1), Math.cos(p2) * Math.sin(p1) - Math.sin(p2) * Math.cos(p1) * Math.cos(dl)) * RAD;
  return { dist, az1: norm360(az1), az2: norm360(az2 + 180) };
}
