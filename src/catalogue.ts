// The authoritative catalogue of everything GeoCalc offers: calculators, tools,
// workflows and knowledge pages. The UI, search, badges and docs all read from here.
//
// Calculator metadata is keyed by calculator id so the 63 existing definitions in
// src/calculators stay untouched. A test enforces that the catalogue and the
// registry agree exactly (no missing entry, no duplicate, no orphan).
import { CALCULATORS } from "./calculators";
import { WORKFLOW_DEFINITIONS } from "./workflows/definitions";

export type DomainId = "A" | "B" | "C" | "D";
export type ItemKind = "calculator" | "tool" | "workflow" | "knowledge";
export type ImplementationStatus = "planned" | "experimental" | "beta" | "stable";
export type EvidenceStatus = "source-identified" | "source-checked" | "independently-tested" | "expert-reviewed";

export interface Domain {
  id: DomainId;
  name: string;
  description: string;
}

export const DOMAINS: Domain[] = [
  {
    id: "A",
    name: "Core Surveying",
    description: "Fundamentals, coordinate geometry, traverses, levelling, areas and volumes, curves and field methods.",
  },
  {
    id: "B",
    name: "Geodesy, Positioning & Adjustment",
    description: "Reference systems, map projections, GNSS, least-squares adjustment and measurement quality.",
  },
  {
    id: "C",
    name: "Specialist Surveying",
    description: "Photogrammetry and UAV, hydrographic, cadastral, construction, mining and astronomical surveying.",
  },
  {
    id: "D",
    name: "Data Tools & Project Management",
    description: "Import, inspection, validation, decoding, workspaces, projects, reports and package exchange.",
  },
];

export interface CatalogueEntry {
  id: string;
  kind: "calculator";
  domain: DomainId;
  discipline: string;
  /** Full name, used on the page, in the browser tab and in search results. */
  title: string;
  /** Shorter name for the menu only. */
  menuTitle: string;
  description: string;
  keywords: string[];
  implementation: ImplementationStatus;
  evidence: EvidenceStatus;
  /** Why the statuses above were assigned: a source, a test or a pending audit. */
  statusBasis: string;
  /** Bump when saved results depend on changed behaviour. */
  version: number;
}

/** Registry group -> professional domain. No group is renamed or removed. */
const GROUP_DOMAIN: Record<string, DomainId> = {
  "Coordinate geometry": "A",
  Traverse: "A",
  "Levelling & heights": "A",
  "Areas & volumes": "A",
  "Curves & alignment": "A",
  "Triangles & field": "A",
  "Basics & units": "A",
  "Adjustment & transformation": "B",
  "Geodesy & projections": "B",
  "GNSS & positioning": "B",
  "Photogrammetry, UAV & remote sensing": "C",
  "Hydrographic surveying": "C",
  "Cadastral, construction & mining": "C",
  "Astronomy (optional)": "C",
};

/** Registry group -> discipline label shown in navigation. */
const GROUP_DISCIPLINE: Record<string, string> = {
  "Coordinate geometry": "Coordinate geometry (COGO)",
  Traverse: "Traverse computation",
  "Levelling & heights": "Levelling and heights",
  "Areas & volumes": "Areas and volumes",
  "Curves & alignment": "Curves and alignment",
  "Triangles & field": "Triangles and field methods",
  "Basics & units": "Fundamentals, angles and units",
  "Adjustment & transformation": "Least-squares adjustment and transformation",
  "Geodesy & projections": "Geodesy and map projections",
  "GNSS & positioning": "GNSS and positioning",
  "Photogrammetry, UAV & remote sensing": "Photogrammetry, UAV and remote sensing",
  "Hydrographic surveying": "Hydrographic surveying",
  "Cadastral, construction & mining": "Cadastral, construction and mining",
  "Astronomy (optional)": "Astronomical surveying",
};

/**
 * Statuses that differ from the default. Only a named source or a named test may
 * appear here. `expert-reviewed` is never set by software: it requires a named
 * qualified human reviewer, recorded with the status.
 */
const STATUS: Record<string, { implementation: ImplementationStatus; evidence: EvidenceStatus; basis: string }> = {
  "geodesic-vincenty": {
    implementation: "stable",
    evidence: "independently-tested",
    basis: "GeographicLib 2.1 direct and inverse reference values for the Flinders Peak–Buninyong line in tests/validation-geodesy.test.ts; no published example is claimed as checked.",
  },
  "utm-wgs84": {
    implementation: "stable",
    evidence: "independently-tested",
    basis: "pyproj 3.7.2 (PROJ 9.5.1) reference values and round trips in tests/validation-geodesy.test.ts and tests/geo.test.ts.",
  },
  "crs-convert": {
    implementation: "stable",
    evidence: "independently-tested",
    basis: "pyproj 3.7.2 (PROJ 9.5.1) reference values for EPSG:1168, EPSG:1754, UTM zones and Minna belts, with round trips and known points, in tests/validation-geodesy.test.ts.",
  },
  "lsq-network2d": {
    implementation: "stable",
    evidence: "independently-tested",
    basis: "Noise-free recovery and residual/covariance behaviour in tests/validation-least-squares.test.ts.",
  },
  "lsq-levelling": {
    implementation: "stable",
    evidence: "independently-tested",
    basis: "Noise-free recovery and chi-square behaviour in tests/validation-least-squares.test.ts.",
  },
};

/**
 * Shorter names for the menu. The full title stays on the page, in the browser
 * tab and in search results; only the menu uses these, so a 272px rail can show
 * a whole name without truncation.
 */
const SHORT_TITLES: Record<string, string> = {
  "cogo-join-polar": "Join and polar",
  "cogo-intersection": "Intersections",
  "cogo-offset": "Offset from a line",
  traverse: "Traverse",
  "level-book": "Level book",
  "curvature-refraction": "Curvature and refraction",
  "area-coordinates": "Area by coordinates",
  "area-offsets": "Area from offsets",
  "volumes-sections": "Volumes from sections",
  "curve-simple": "Circular curve",
  "curve-vertical": "Vertical curve",
  "triangle-solver": "Triangle solver",
  "tape-corrections": "Tape corrections",
  tacheometry: "Stadia tacheometry",
  "lsq-levelling": "Levelling network",
  "lsq-network2d": "2D network",
  "transform-2d": "2D transformation",
  "weighted-mean": "Weighted mean",
  "crs-convert": "Coordinates and datum",
  "utm-wgs84": "UTM converter",
  "geodesic-vincenty": "Vincenty direct and inverse",
  "ellipsoid-params": "Ellipsoid parameters",
  angles: "Angles and bearings",
  units: "Units",
  "map-scale": "Map scale",
  "uav-flight-plan": "UAV flight plan",
  "photo-scale-relief": "Photo scale and relief",
  "band-indices": "Spectral indices",
  "dn-reflectance": "DN to reflectance",
  "class-accuracy": "Classification accuracy",
  "world-file": "World file",
  "georef-fit": "Georeferencing",
  "lidar-density": "LiDAR density",
  "map-accuracy": "Map accuracy",
  collinearity: "Collinearity",
  "sounding-reduction": "Sounding reduction",
  "tide-datum": "Tide and datum",
  "sound-velocity": "Sound velocity",
  "iho-s44": "IHO S-44",
  "cross-line": "Cross-line check",
  "sounding-position": "Transducer position",
  "hydro-planning": "Line planning",
  "dredging-volume": "Dredging volume",
  "hydro-fix": "Position fixing",
  "deed-closure": "Deed closure",
  "beacon-subdivision": "Plot subdivision",
  "tolerance-check": "Tolerance check",
  weisbach: "Weisbach triangle",
  "dip-strike": "Dip and strike",
  "river-discharge": "River discharge",
  "gnss-atmosphere": "Atmospheric delay",
  "astro-azimuth": "Astronomical azimuth",
  deformation: "Deformation monitoring",
  "plumb-check": "Plumb check",
  "astro-latitude": "Astronomical latitude",
  "gnss-baseline": "Baseline vectors",
  "gnss-loop-closure": "Loop closure",
  "gnss-time": "GNSS time",
  "gnss-dop": "DOP and sky plot",
  "nmea-decoder": "NMEA decoder",
  "gnss-accuracy": "Expected accuracy",
  "gnss-calibration": "Site calibration",
  "gnss-network": "GNSS network",
};

/** Extra search terms that are not in the calculator title or hint. */
const SYNONYMS: Record<string, string[]> = {
  "level-book": ["RL", "reduced level", "rise and fall", "height of collimation", "booking", "level sheet"],
  "curvature-refraction": ["RL", "reduced level", "curvature", "refraction", "horizon"],
  "crs-convert": ["UTM", "Minna", "datum", "WGS84", "projection", "belt", "EPSG"],
  "utm-wgs84": ["UTM", "zone", "projection", "WGS84"],
  traverse: ["bowditch", "transit", "closed loop", "link traverse", "misclosure", "angular closure"],
  "deed-closure": ["bowditch", "deed", "beacon", "cadastral"],
  "area-coordinates": ["shoelace", "polygon area", "hectare", "acres"],
  "triangle-solver": ["SSS", "SAS", "ASA", "AAS", "SSA", "ambiguous case"],
  "gnss-baseline": ["baseline", "delta", "ppm", "loop closure"],
  "nmea-decoder": ["NMEA", "0183", "GGA", "RMC", "checksum", "sentence"],
  "gnss-dop": ["DOP", "GDOP", "PDOP", "HDOP", "VDOP", "satellites", "sky plot"],
  "gnss-time": ["UTC", "GPS time", "TAI", "Julian date", "GPS week", "leap second"],
  "gnss-calibration": ["site calibration", "localisation", "localization", "calibration"],
  "sounding-reduction": ["sounding", "chart datum", "tide", "reduction", "draught", "squat"],
  "iho-s44": ["IHO", "S-44", "order", "special order", "coverage"],
  "weisbach": ["Weisbach", "shaft", "azimuth transfer", "mining"],
  "dip-strike": ["dip", "strike", "geology", "mining"],
};

function splitKeywords(text: string | undefined): string[] {
  return (text ?? "").split(/[,;]/).map((s) => s.trim()).filter(Boolean);
}

function entryFor(calc: (typeof CALCULATORS)[number]): CatalogueEntry {
  const status = STATUS[calc.id];
  const group = calc.group;
  return {
    id: calc.id,
    kind: "calculator",
    domain: GROUP_DOMAIN[group] ?? "A",
    discipline: GROUP_DISCIPLINE[group] ?? group,
    title: calc.title,
    menuTitle: SHORT_TITLES[calc.id] ?? calc.title,
    description: calc.hint,
    keywords: Array.from(new Set([calc.title, group, ...splitKeywords(calc.keywords), ...(SYNONYMS[calc.id] ?? [])])),
    implementation: status?.implementation ?? "beta",
    evidence: status?.evidence ?? "source-identified",
    statusBasis: status?.basis ?? "Implemented and covered by the registry example and empty-input tests; the formula source has not been audited line by line.",
    version: 1,
  };
}

/** Every registered calculator, in registry order. */
export const CATALOGUE: CatalogueEntry[] = CALCULATORS.map(entryFor);

export interface DisciplineGroup {
  discipline: string;
  items: CatalogueEntry[];
}

export interface DomainGroup {
  domain: Domain;
  disciplines: DisciplineGroup[];
}

/** Catalogue grouped by domain then discipline, in display order. */
export function domainGroups(): DomainGroup[] {
  return DOMAINS.map((domain) => ({
    domain,
    disciplines: Array.from(new Set(CATALOGUE.filter((e) => e.domain === domain.id).map((e) => e.discipline))).map(
      (discipline) => ({ discipline, items: CATALOGUE.filter((e) => e.domain === domain.id && e.discipline === discipline) }),
    ),
  })).filter((g) => g.disciplines.length > 0);
}

const MATCHERS: Record<string, RegExp> = {
  rl: /\brl\b|reduced level/i,
  utm: /\butm\b/i,
};

/** Search the whole catalogue. Synonyms and common abbreviations are expanded. */
export function searchCatalogue(query: string): CatalogueEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/).filter(Boolean);
  return CATALOGUE.filter((entry) => {
    const hay = `${entry.title} ${entry.description} ${entry.discipline} ${entry.keywords.join(" ")}`.toLowerCase();
    return terms.every((term) => {
      if (hay.includes(term)) return true;
      const extra = MATCHERS[term];
      return extra ? extra.test(hay) : false;
    });
  });
}

/**
 * The name shown in the menu: without a bracketed suffix such as "(COGO)".
 * The full name stays on the page and in search, so "COGO" still finds the
 * coordinate geometry tools.
 */
export function menuLabel(name: string): string {
  return name.replace(/\s*\([^()]*\)\s*$/, "").trim();
}

export function catalogueById(id: string): CatalogueEntry | undefined {
  return CATALOGUE.find((e) => e.id === id);
}

export const IMPLEMENTATION_STATUSES: ImplementationStatus[] = ["planned", "experimental", "beta", "stable"];
export const EVIDENCE_STATUSES: EvidenceStatus[] = ["source-identified", "source-checked", "independently-tested", "expert-reviewed"];

/** A supporting tool: data inspection, decoding, conversion or validation. */
export interface ToolDefinition {
  id: string;
  kind: "tool";
  domain: DomainId;
  discipline: string;
  title: string;
  description: string;
  keywords: string[];
  implementation: ImplementationStatus;
  evidence: EvidenceStatus;
  statusBasis: string;
  version: number;
}

/** One stage of a guided workflow. `uses` names calculators or tools by id. */
export interface WorkflowStage {
  id: string;
  title: string;
  uses: string[];
}

/** A guided sequence of calculators and tools for a recognisable surveying task. */
export interface WorkflowDefinition extends Omit<ToolDefinition, "kind"> {
  kind: "workflow";
  stages: WorkflowStage[];
}

/** Tools are added in later phases; the type and validation exist now. */
export const TOOLS: ToolDefinition[] = [];

/** The guided workflows, defined in src/workflows/definitions.ts and shown in the Workflows dialog. */
export const WORKFLOWS: WorkflowDefinition[] = WORKFLOW_DEFINITIONS;

export type CatalogueItem = CatalogueEntry | ToolDefinition | WorkflowDefinition;

/** Everything the navigation and search can show. */
export function allItems(): CatalogueItem[] {
  return [...CATALOGUE, ...TOOLS, ...WORKFLOWS];
}

/**
 * Structural checks over a set of catalogue items. Pure, so it can be tested
 * with deliberately broken fixtures.
 */
export function validateItems(items: CatalogueItem[], knownCalculatorIds: Set<string>): string[] {
  const problems: string[] = [];
  const seen = new Map<string, ItemKind>();
  for (const item of items) {
    const previous = seen.get(item.id);
    if (previous) problems.push(`duplicate id: ${item.id} (${previous} and ${item.kind})`);
    else seen.set(item.id, item.kind);
    if (!IMPLEMENTATION_STATUSES.includes(item.implementation)) problems.push(`unknown implementation status: ${item.id}`);
    if (!EVIDENCE_STATUSES.includes(item.evidence)) problems.push(`unknown evidence status: ${item.id}`);
    if (item.evidence === "expert-reviewed") problems.push(`expert-reviewed may only be assigned by a named human: ${item.id}`);
    if (!item.title.trim()) problems.push(`empty title: ${item.id}`);
  }
  for (const item of items) {
    if (item.kind !== "workflow") continue;
    for (const stage of item.stages) {
      for (const id of stage.uses) {
        if (!knownCalculatorIds.has(id)) problems.push(`workflow ${item.id} stage ${stage.id} uses unknown calculator: ${id}`);
      }
    }
  }
  return problems;
}

/** Validate the real catalogue. Used by tests; returns an empty list when sound. */
export function validateCatalogue(): string[] {
  return validateItems(allItems(), new Set(CALCULATORS.map((c) => c.id)));
}
