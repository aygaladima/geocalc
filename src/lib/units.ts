// Unit factors to SI. Sources: international foot = 0.3048 m exactly (1959 agreement);
// US survey foot = 1200/3937 m (exact definition); Gunter's chain = 66 ft (international) here;
// link = chain/100; yard = 0.9144 m; acre (international) = 4046.8564224 m².
export const LENGTH_UNITS: Record<string, { label: string; m: number }> = {
  m: { label: "metre", m: 1 },
  ft: { label: "foot (international)", m: 0.3048 },
  usft: { label: "US survey foot", m: 1200 / 3937 },
  chain: { label: "chain (66 ft)", m: 66 * 0.3048 },
  link: { label: "link (0.66 ft)", m: 0.66 * 0.3048 },
  yd: { label: "yard", m: 0.9144 },
  km: { label: "kilometre", m: 1000 },
  mi: { label: "mile (international)", m: 1609.344 },
};

export const AREA_UNITS: Record<string, { label: string; m2: number }> = {
  m2: { label: "square metre", m2: 1 },
  ha: { label: "hectare", m2: 10000 },
  km2: { label: "square kilometre", m2: 1e6 },
  acre: { label: "acre (international)", m2: 4046.8564224 },
  ft2: { label: "square foot", m2: 0.3048 * 0.3048 },
  yd2: { label: "square yard", m2: 0.9144 * 0.9144 },
  chain2: { label: "square chain", m2: Math.pow(66 * 0.3048, 2) },
};

export function convertLength(v: number, from: string, to: string): number {
  return (v * LENGTH_UNITS[from].m) / LENGTH_UNITS[to].m;
}
export function convertArea(v: number, from: string, to: string): number {
  return (v * AREA_UNITS[from].m2) / AREA_UNITS[to].m2;
}

/** Slope conversions. Input angle in degrees. */
export function slopeFromAngle(deg: number) {
  const t = Math.tan((deg * Math.PI) / 180);
  return { percent: t * 100, ratio: t === 0 ? Infinity : 1 / t };
}
