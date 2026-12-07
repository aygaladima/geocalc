import { anglesTool, mapScale, unitsTool } from "./basics";
import { areaCoords, areaOffsets, intersections, joinPolar, offsets } from "./cogo";
import { circularCurve, vertCurve } from "./curves";
import { crsConvert, ellipsoidTool, geodesic, utmTool } from "./geodesy";
import { curvRef, levelBook } from "./levelling";
import { tacheometry, tape, triangle, volumes, wmean } from "./field";
import { levelNetwork, network2D, transform2D } from "./adjustment";
import { traverse } from "./traverse";
import { PHOTO_CALCULATORS } from "./photo";
import { PHOTO_B_CALCULATORS } from "./photo-b";
import { PHOTO_B2_CALCULATORS } from "./photo-b2";
import { HYDRO_A_CALCULATORS } from "./hydro-a";
import { HYDRO_B_CALCULATORS } from "./hydro-b";
import { HYDRO_C_CALCULATORS } from "./hydro-c";
import { FINISH_CALCULATORS } from "./finish";
import { CADASTRAL_A_CALCULATORS } from "./cadastral-a";
import { MINING_ASTRO_CALCULATORS } from "./mining-astro";
import { ASTRO_LATITUDE_CALCULATORS } from "./astro-latitude";
import { PLUMB_CHECK_CALCULATORS } from "./plumb-check";
import { DEFORMATION_CALCULATORS } from "./deformation";
import { ASTRO_AZIMUTH_CALCULATORS } from "./astro-azimuth";
import { GNSS_ATMOSPHERE_CALCULATORS } from "./gnss-atmosphere";
import { GNSS_CALCULATORS } from "./gnss";
import { RIVER_DISCHARGE_CALCULATORS } from "./river-discharge";
import { GROUPS, type Calculator } from "./types";

export const CALCULATORS: Calculator[] = [
  joinPolar, intersections, offsets,
  traverse,
  levelBook, curvRef,
  areaCoords, areaOffsets, volumes,
  circularCurve, vertCurve,
  triangle, tape, tacheometry,
  levelNetwork, network2D, transform2D, wmean,
  crsConvert, utmTool, geodesic, ellipsoidTool,
  anglesTool, unitsTool, mapScale,
  ...PHOTO_CALCULATORS,
  ...PHOTO_B_CALCULATORS,
  ...PHOTO_B2_CALCULATORS,
  ...HYDRO_A_CALCULATORS,
  ...HYDRO_B_CALCULATORS,
  ...HYDRO_C_CALCULATORS,
  ...FINISH_CALCULATORS,
  ...CADASTRAL_A_CALCULATORS,
  ...MINING_ASTRO_CALCULATORS,
  ...RIVER_DISCHARGE_CALCULATORS,
  ...GNSS_ATMOSPHERE_CALCULATORS,
  ...ASTRO_AZIMUTH_CALCULATORS,
  ...DEFORMATION_CALCULATORS,
  ...PLUMB_CHECK_CALCULATORS,
  ...ASTRO_LATITUDE_CALCULATORS,
  ...GNSS_CALCULATORS,
];

export const byId = (id: string) => CALCULATORS.find((c) => c.id === id);

export function grouped() {
  return GROUPS.map((g) => ({ group: g, items: CALCULATORS.filter((c) => c.group === g) })).filter((g) => g.items.length);
}

export function search(q: string): Calculator[] {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return CALCULATORS;
  return CALCULATORS.filter((c) => {
    const hay = `${c.title} ${c.hint} ${c.group} ${c.keywords ?? ""}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}
