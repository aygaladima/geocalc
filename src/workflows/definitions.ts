// Guided workflows: a recognisable surveying task expressed as a sequence of
// stages, each of which opens calculators that already exist. A workflow adds
// no mathematics of its own; it only says which calculator to use next and
// remembers that the stage was done.
//
// Every workflow lives on a discipline page. A workflow whose method is not
// built yet is still listed, marked "planned" with no stages, so the page says
// honestly what is and is not there. Workflows are checklists of calculators:
// they do not read instrument files or raw formats.
import type { WorkflowDefinition, WorkflowStage } from "../catalogue";

/** Shared stage definitions, so variants reuse the same words and calculator ids. */
export const STAGES = {
  captureObservations: { id: "observe", title: "Capture the observations", uses: ["traverse"] },
  checkClosure: { id: "check", title: "Check the closure", uses: ["traverse"] },
  adjustTraverse: { id: "adjust", title: "Adjust and compute coordinates", uses: ["traverse"] },
  adjustAndArea: { id: "adjust", title: "Adjust and compute the area", uses: ["traverse", "area-coordinates"] },
  bookReadings: { id: "book", title: "Book the readings", uses: ["level-book"] },
  reduceBook: { id: "reduce", title: "Reduce the book", uses: ["level-book"] },
  checkLongSights: { id: "refraction", title: "Check long sights", uses: ["curvature-refraction"] },
  gnssBaseline: { id: "baseline", title: "Check the baseline", uses: ["gnss-baseline"] },
  gnssLoop: { id: "loop", title: "Close the loop", uses: ["gnss-loop-closure"] },
  gnssGeometry: { id: "geometry", title: "Inspect the geometry", uses: ["gnss-dop"] },
  gnssTime: { id: "time", title: "Fix the time", uses: ["gnss-time"] },
  setupOnStation: { id: "setup", title: "Set up on station", uses: ["traverse"] },
  transformToGrid: { id: "transform", title: "Transform to the site grid", uses: ["transform-2d"] },
  computeSettingOutPoints: { id: "points", title: "Compute the setting-out points", uses: ["cogo-join-polar"] },
  checkAgainstDesign: { id: "check-design", title: "Check against the design", uses: ["transform-2d"] },
  levelsAtStations: { id: "levels", title: "Compute the design levels", uses: ["curve-vertical", "level-book"] },
  layOutCurve: { id: "curve", title: "Lay out the curve", uses: ["curve-simple"] },
  stakeByTotalStation: { id: "stake-ts", title: "Stake the points with the total station", uses: ["cogo-join-polar", "cogo-offset"] },
  stakeWithGnss: { id: "stake-gnss", title: "Stake the points with GNSS", uses: ["gnss-calibration", "cogo-intersection"] },
  setOutByLevel: { id: "staff", title: "Transfer the design levels", uses: ["level-book", "curvature-refraction"] },
} satisfies Record<string, WorkflowStage>;

const common = {
  domain: "A" as const,
  evidence: "source-identified" as const,
  statusBasis: "Each stage reuses a calculator that is tested on its own; the workflow itself only records progress.",
  version: 1,
};

/** The workflows offered on their discipline pages and in the Workflows index. */
export const WORKFLOW_DEFINITIONS: WorkflowDefinition[] = [
  {
    ...common,
    id: "wf-traverse",
    kind: "workflow",
    implementation: "beta",
    discipline: "Traverse computation",
    home: { domain: "A", discipline: "Traverse computation" },
    title: "Traverse: observe, check and adjust",
    description: "Capture a closed or link traverse, check its angular and linear closure, adjust it and compute the area it encloses.",
    keywords: ["traverse", "bowditch", "closure", "control"],
    stages: [STAGES.captureObservations, STAGES.checkClosure, STAGES.adjustAndArea],
  },
  {
    ...common,
    id: "wf-levelling",
    kind: "workflow",
    implementation: "beta",
    discipline: "Levelling and heights",
    home: { domain: "A", discipline: "Levelling and heights" },
    title: "Levelling: book, reduce and check",
    description: "Reduce a level book, check the misclosure against the allowable limit, and allow for curvature and refraction on long sights.",
    keywords: ["levelling", "level book", "rise and fall", "collimation"],
    stages: [STAGES.bookReadings, STAGES.reduceBook, STAGES.checkLongSights],
  },
  {
    ...common,
    id: "wf-gnss",
    kind: "workflow",
    implementation: "beta",
    discipline: "GNSS and positioning",
    home: { domain: "B", discipline: "GNSS and positioning" },
    title: "GNSS control: baseline, geometry and time",
    description: "Check a baseline, inspect the satellite geometry, and keep GPS time and UTC straight.",
    keywords: ["GNSS", "baseline", "DOP", "GPS time"],
    stages: [STAGES.gnssBaseline, STAGES.gnssLoop, STAGES.gnssGeometry, STAGES.gnssTime],
  },
  {
    ...common,
    id: "wf-total-station",
    kind: "workflow",
    implementation: "beta",
    discipline: "Total station",
    home: { domain: "A", discipline: "Total station", instrument: "total station" },
    title: "Total station: set up, measure and transform",
    description: "Radiate from a station, intersect the points that cannot be occupied, and transform onto the site grid.",
    keywords: ["total station", "radiation", "intersection", "transform"],
    stages: [
      STAGES.setupOnStation,
      { id: "measure", title: "Measure the detail", uses: ["cogo-join-polar", "cogo-intersection"] },
      STAGES.transformToGrid,
    ],
  },
  {
    ...common,
    id: "wf-setting-out",
    kind: "workflow",
    implementation: "beta",
    discipline: "Setting out",
    home: { domain: "A", discipline: "Setting out" },
    title: "Setting out: points, curves and checks",
    description: "Compute the points to set out, lay out a curve, and check them against the design coordinates.",
    keywords: ["setting out", "curve", "polar", "check"],
    stages: [STAGES.computeSettingOutPoints, STAGES.layOutCurve, STAGES.checkAgainstDesign],
  },
  // Setting out by method: each variant is its own workflow on the same page.
  {
    ...common,
    id: "wf-setting-out-total-station",
    kind: "workflow",
    implementation: "beta",
    discipline: "Setting out",
    home: { domain: "A", discipline: "Setting out", instrument: "total station" },
    title: "Setting out with a total station",
    description: "Compute the setting-out points, stake them by polar ray and offset from the station, and check them against the design.",
    keywords: ["setting out", "total station", "stake", "polar", "offset"],
    stages: [STAGES.setupOnStation, STAGES.computeSettingOutPoints, STAGES.stakeByTotalStation, STAGES.checkAgainstDesign],
  },
  {
    ...common,
    id: "wf-setting-out-gnss",
    kind: "workflow",
    implementation: "beta",
    discipline: "Setting out",
    home: { domain: "A", discipline: "Setting out", instrument: "GNSS" },
    title: "Setting out with GNSS",
    description: "Calibrate the site to the control, compute the points from the design coordinates, stake them and check them.",
    keywords: ["setting out", "GNSS", "site calibration", "stake"],
    stages: [
      { id: "calibration", title: "Calibrate the site to the control", uses: ["gnss-calibration"] },
      STAGES.computeSettingOutPoints,
      STAGES.stakeWithGnss,
      STAGES.checkAgainstDesign,
    ],
  },
  {
    ...common,
    id: "wf-setting-out-level",
    kind: "workflow",
    implementation: "beta",
    discipline: "Setting out",
    home: { domain: "A", discipline: "Setting out", instrument: "level" },
    title: "Setting out with a level (heights)",
    description: "Compute the design levels at the stations and transfer them with the level, allowing for curvature and refraction on long sights.",
    keywords: ["setting out", "level", "heights", "RL", "staff"],
    stages: [STAGES.levelsAtStations, STAGES.setOutByLevel],
  },
  {
    ...common,
    id: "wf-setting-out-ts-resection",
    kind: "workflow",
    implementation: "planned",
    discipline: "Setting out",
    home: { domain: "A", discipline: "Setting out", instrument: "total station, free station (resection)" },
    title: "Setting out from a free station",
    description: "Resect the instrument from two or more known points, then stake from it. No resection calculator exists yet.",
    keywords: ["setting out", "resection", "free station", "total station"],
    stages: [],
  },
];

export function workflowById(id: string): WorkflowDefinition | undefined {
  return WORKFLOW_DEFINITIONS.find((w) => w.id === id);
}

/** True when the workflow is a planned variant: listed, but with no Start button. */
export function isPlannedWorkflow(workflow: { implementation: string }): boolean {
  return workflow.implementation === "planned";
}
