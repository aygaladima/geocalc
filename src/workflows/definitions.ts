// Guided workflows: a recognisable surveying task expressed as a sequence of
// stages, each of which opens calculators that already exist. A workflow adds
// no mathematics of its own; it only says which calculator to use next and
// remembers that the stage was done.
import type { WorkflowDefinition } from "../catalogue";

const base = {
  domain: "D" as const,
  discipline: "Guided workflows",
  implementation: "beta" as const,
  evidence: "source-identified" as const,
  statusBasis: "The stages reuse calculators that are tested on their own; the workflow itself only records progress.",
  version: 1,
};

/** The workflows offered in the Workflows dialog. */
export const WORKFLOW_DEFINITIONS: WorkflowDefinition[] = [
  {
    ...base,
    id: "wf-traverse",
    kind: "workflow",
    title: "Traverse: observe, check and adjust",
    description: "Capture a closed or link traverse, check its angular and linear closure, adjust it and compute the area it encloses.",
    keywords: ["traverse", "bowditch", "closure", "control"],
    stages: [
      { id: "observe", title: "Capture the observations", uses: ["traverse"] },
      { id: "check", title: "Check the closure", uses: ["traverse"] },
      { id: "adjust", title: "Adjust and compute the area", uses: ["traverse", "area-coordinates"] },
    ],
  },
  {
    ...base,
    id: "wf-levelling",
    kind: "workflow",
    title: "Levelling: book, reduce and check",
    description: "Reduce a level book, check the misclosure against the allowable limit, and allow for curvature and refraction on long sights.",
    keywords: ["levelling", "level book", "rise and fall", "collimation"],
    stages: [
      { id: "book", title: "Book the readings", uses: ["level-book"] },
      { id: "reduce", title: "Reduce the book", uses: ["level-book"] },
      { id: "refraction", title: "Check long sights", uses: ["curvature-refraction"] },
    ],
  },
  {
    ...base,
    id: "wf-gnss",
    kind: "workflow",
    title: "GNSS control: baseline, geometry and time",
    description: "Check a baseline, inspect the satellite geometry, and keep GPS time and UTC straight.",
    keywords: ["GNSS", "baseline", "DOP", "GPS time"],
    stages: [
      { id: "baseline", title: "Check the baseline", uses: ["gnss-baseline"] },
      { id: "geometry", title: "Inspect the geometry", uses: ["gnss-dop"] },
      { id: "time", title: "Fix the time", uses: ["gnss-time"] },
    ],
  },
  {
    ...base,
    id: "wf-total-station",
    kind: "workflow",
    title: "Total station: set up, measure and transform",
    description: "Radiate from a station, intersect the points that cannot be occupied, and transform onto the site grid.",
    keywords: ["total station", "radiation", "intersection", "transform"],
    stages: [
      { id: "setup", title: "Set up on station", uses: ["traverse"] },
      { id: "measure", title: "Measure the detail", uses: ["cogo-join-polar", "cogo-intersection"] },
      { id: "transform", title: "Transform to the site grid", uses: ["transform-2d"] },
    ],
  },
  {
    ...base,
    id: "wf-setting-out",
    kind: "workflow",
    title: "Setting out: points, curves and checks",
    description: "Compute the points to set out, lay out a curve, and check them against the design coordinates.",
    keywords: ["setting out", "curve", "polar", "check"],
    stages: [
      { id: "points", title: "Compute the setting-out points", uses: ["cogo-join-polar"] },
      { id: "curve", title: "Lay out the curve", uses: ["curve-simple"] },
      { id: "check", title: "Check against design", uses: ["transform-2d"] },
    ],
  },
];

export function workflowById(id: string): WorkflowDefinition | undefined {
  return WORKFLOW_DEFINITIONS.find((w) => w.id === id);
}
