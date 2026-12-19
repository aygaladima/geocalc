import type { ColumnAssignment, RoleInfo, RoleKind } from "./types";

/** Every role name used in an `importColumns` array in `src/calculators`. */
export const ROLE_KINDS: Record<string, RoleKind> = {
  // Names and identifiers.
  From: "id",
  To: "id",
  Name: "id",
  Point: "id",
  Station: "id",
  id: "id",
  name: "id",
  from: "id",
  to: "id",
  main: "id",
  cross: "id",
  Class: "id",
  "Id (optional)": "id",

  // Free text and time.
  Type: "text",
  Date: "text",
  time: "time",
  Time: "time",

  // Grid and projected coordinates.
  "E from": "easting",
  "E to": "easting",
  Easting: "easting",
  E: "easting",
  X: "easting",
  "X / Easting / Lat": "easting",
  X_meas: "easting",
  X_ref: "easting",
  eg: "easting",
  "N from": "northing",
  "N to": "northing",
  Northing: "northing",
  N: "northing",
  Y: "northing",
  "Y / Northing / Lon": "northing",
  Y_meas: "northing",
  Y_ref: "northing",
  ng: "northing",
  nl: "northing",
  "Easting / chainage": "length",
  "Northing / offset": "length",

  // Geographic coordinates.
  lat: "latitude",
  lon: "longitude",
  "Latitude / Easting": "number",
  "Longitude / Northing": "number",

  // Heights.
  Height: "elevation",
  H: "elevation",
  Z: "elevation",
  Z_meas: "elevation",
  Z_ref: "elevation",
  h: "elevation",
  hg: "elevation",
  hl: "elevation",
  Elevation: "elevation",
  height: "elevation",
  heightA: "elevation",
  heightB: "elevation",

  // Lengths in metres.
  "\u0394h": "length",
  Distance: "length",
  distance: "length",
  Chainage: "length",
  chainage: "length",
  offset: "length",
  range: "length",
  depth: "length",
  tide: "length",
  heave: "length",
  dx: "length",
  dy: "length",
  dz: "length",
  BS: "length",
  IS: "length",
  FS: "length",
  "Top hair": "length",
  "Middle hair": "length",
  "Bottom hair": "length",

  // Angles.
  GHA: "angle",
  declination: "angle",
  "horizontal angle": "angle",
  bearing: "angle",
  Bearing: "angle",
  az: "angle",
  el: "angle",
  angle: "angle",
  heading: "angle",
  roll: "angle",
  pitch: "angle",
  "Angle / bearing": "angle",
  Angle: "angle",
  Azimuth: "angle",
  "Apparent dip": "angle",
  "Vertical angle": "angle",

  // Unit-free numbers.
  Value: "number",
  "Standard deviation": "number",
  "Horizontal RMSEr limit": "number",
  "Vertical RMSEz limit": "number",
  "TAI − UTC (s)": "number",
  Sigma: "number",
  sigma: "number",
  sigmaE: "number",
  sigmaN: "number",
  sigmaH: "number",
  sh: "number",
  sv: "number",
  ah: "number",
  bh: "number",
  av: "number",
  bv: "number",
  t0: "number",
  k: "number",
  Area: "number",
  T: "number",
  S: "number",
  speed: "number",
  velocity: "number",
  col: "number",
  row: "number",
  blue: "number",
  green: "number",
  red: "number",
  nir: "number",
  dn: "number",
  x: "number",
  y: "number",
};

const SYNONYMS: Record<RoleKind, string[]> = {
  id: ["name", "id", "point", "pt", "pointid", "pointname", "station", "stn", "label"],
  text: [],
  time: ["time", "timestamp"],
  easting: ["easting", "east", "e", "x"],
  northing: ["northing", "north", "n", "y"],
  latitude: ["latitude", "lat", "phi"],
  longitude: ["longitude", "lon", "long", "lng", "lambda"],
  elevation: ["elevation", "height", "rl", "z", "h", "altitude"],
  length: ["distance", "dist", "d", "length", "chainage", "offset", "depth", "range", "heave", "tide", "dx", "dy", "dz"],
  angle: ["bearing", "azimuth", "az", "brg", "angle", "gha", "declination", "horizontalangle", "el"],
  number: [],
};

/** What a role means. A role that is not in the table is a plain number. */
export function roleInfo(role: string): RoleInfo {
  const kind = ROLE_KINDS[role] ?? ROLE_KINDS[String(role ?? "").toLowerCase()] ?? "number";
  return { role, kind, numeric: kind !== "id" && kind !== "text" && kind !== "time" };
}

/** Lower-case, drop spaces, underscores, dots, hyphens and unit symbols. */
export function normaliseRole(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[°\u2032\u2033\u2081\u2082]/g, "")
    .replace(/[\s_.\-]/g, "");
}

/**
 * Match calculator roles to file columns: exact heading first, then a synonym,
 * then the first free position. One column serves at most one role.
 */
export function suggestAssignments(
  roles: string[],
  header: string[] | undefined,
  columnCount: number,
): ColumnAssignment[] {
  const used = new Set<number>();
  const headings = header?.map(normaliseRole);
  const result: ColumnAssignment[] = roles.map((role) => ({ role, column: -1 }));

  const take = (index: number, roleIndex: number, confidence: "high" | "medium" | "low", reason: string) => {
    used.add(index);
    result[roleIndex].column = index;
    result[roleIndex].confidence = confidence;
    result[roleIndex].reason = reason;
  };

  if (headings) {
    roles.forEach((role, i) => {
      const wanted = normaliseRole(role);
      const index = headings.findIndex((heading, j) => heading === wanted && !used.has(j));
      if (index >= 0) take(index, i, "high", `matches the heading "${header?.[index] ?? ""}"`);
    });

    roles.forEach((role, i) => {
      if (result[i].column >= 0) return;
      const synonyms = SYNONYMS[roleInfo(role).kind];
      const index = headings.findIndex((heading, j) => synonyms.includes(heading) && !used.has(j));
      if (index >= 0) {
        take(index, i, "medium", `the heading "${header?.[index] ?? ""}" is a synonym for the role "${role}"`);
      }
    });
  }

  roles.forEach((_, i) => {
    if (result[i].column >= 0) return;
    for (let j = 0; j < columnCount; j++) {
      if (used.has(j)) continue;
      take(j, i, "low", "no matching heading; taken by position");
      break;
    }
  });

  for (const assignment of result) {
    const kind = roleInfo(assignment.role).kind;
    if (kind === "easting" || kind === "northing" || kind === "elevation" || kind === "length") {
      assignment.length = "m";
    }
    if (kind === "angle" || kind === "latitude" || kind === "longitude") {
      assignment.angle = "geocalc";
    }
  }

  return result;
}
