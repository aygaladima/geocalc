// @vitest-environment jsdom
// A printed report of a project's runs: what it must contain, in what order,
// and that printing shows the report and nothing else.
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { ProjectReport, ProjectReportDialog, REPORT_DISCLAIMER, type ProjectReportData } from "../src/ui/ProjectReport";
import { SCHEMA_VERSION, type CalculationRunRecord, type DatasetRecord, type ProjectRecord, type WorkPackageRecord } from "../src/domain/models";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const project: ProjectRecord = {
  schemaVersion: SCHEMA_VERSION,
  kind: "project",
  id: "pr1",
  workspaceId: "ws1",
  name: "Yola Industrial Layout",
  description: "Control for the industrial layout",
  status: "active",
  settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 },
  createdAt: "2026-12-13T08:00:00.000Z",
  updatedAt: "2026-12-13T08:00:00.000Z",
};

const workPackage: WorkPackageRecord = {
  schemaVersion: SCHEMA_VERSION,
  kind: "workPackage",
  id: "wp1",
  projectId: "pr1",
  name: "Levelling",
  discipline: "Levelling",
  notes: "",
  createdAt: "2026-12-13T08:00:00.000Z",
  updatedAt: "2026-12-13T08:00:00.000Z",
};

const dataset: DatasetRecord = {
  schemaVersion: SCHEMA_VERSION,
  kind: "dataset",
  id: "ds1",
  projectId: "pr1",
  workPackageId: "wp1",
  name: "level-book.csv",
  fileName: "level-book.csv",
  sha256: "a".repeat(64),
  header: ["Point", "BS"],
  rows: [["BM1", "1.524"]],
  createdAt: "2026-12-13T08:00:00.000Z",
  updatedAt: "2026-12-13T08:00:00.000Z",
};

function run(over: Partial<CalculationRunRecord>): CalculationRunRecord {
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: "calculationRun",
    id: "run1",
    projectId: "pr1",
    workPackageId: "wp1",
    calculatorId: "traverse",
    calculatorVersion: 1,
    inputs: { rows: "A, 90 00 00, 100" },
    resultSummary: "Linear misclosure 0.012 m",
    warnings: ["The angular misclosure is at the tolerance."],
    method: "Bowditch adjustment",
    parameters: {},
    units: { length: "m", angle: "dms" },
    crs: "EPSG:32632",
    assumptions: [],
    overrides: [],
    sourceDatasetIds: ["ds1"],
    sourceDatasetHashes: { ds1: "a".repeat(64) },
    evidence: "source-identified",
    appVersion: "2.0.0",
    createdAt: "2026-12-13T09:00:00.000Z",
    updatedAt: "2026-12-13T09:00:00.000Z",
    ...over,
  };
}

const data: ProjectReportData = {
  project,
  workspaceName: "Yola Survey Office",
  workPackages: [workPackage],
  datasets: [dataset],
  runs: [run({ id: "run-old", createdAt: "2026-12-13T09:00:00.000Z" }), run({ id: "run-new", createdAt: "2026-12-13T10:00:00.000Z" })],
  generatedAt: "2026-12-13T11:00:00.000Z",
  appVersion: "2.0.0",
};

async function render(ui: React.ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(ui));
  return { host, root };
}

describe("project report", () => {
  it("names the project, contract, version and the runs with their method, result and warnings", async () => {
    const { host } = await render(<ProjectReport data={data} />);
    const text = host.textContent ?? "";
    expect(text).toContain("Yola Industrial Layout");
    expect(text).toContain("Yola Survey Office");
    expect(text).toContain("GeoCalc 2.0.0");
    // The hidden stored level is never shown to the user.
    expect(text).not.toMatch(/work package|workspace/i);
    expect(text).toContain("contract report: Yola Industrial Layout");
    expect(text).toContain("Bowditch adjustment");
    expect(text).toContain("Linear misclosure 0.012 m");
    expect(text).toContain("The angular misclosure is at the tolerance.");
    expect(text).toContain(REPORT_DISCLAIMER);
  });

  it("lists the runs newest first", async () => {
    const { host } = await render(<ProjectReport data={data} />);
    const times = Array.from(host.querySelectorAll("[data-run-at]")).map((el) => el.getAttribute("data-run-at"));
    expect(times).toEqual(["2026-12-13T10:00:00.000Z", "2026-12-13T09:00:00.000Z"]);
  });

  it("shows the source data set with its file name and checksum", async () => {
    const { host } = await render(<ProjectReport data={data} />);
    const text = host.textContent ?? "";
    expect(text).toContain("level-book.csv");
    expect(text).toContain("a".repeat(64));
  });

  it("says plainly when a project has no runs", async () => {
    const { host } = await render(<ProjectReport data={{ ...data, runs: [] }} />);
    expect(host.textContent).toContain("No calculations have been saved for this contract yet.");
  });

  it("shows the inputs of a run that has no imported data set", async () => {
    const { host } = await render(
      <ProjectReport data={{ ...data, runs: [run({ id: "run-typed", inputs: { rows: "A, 90 00 00, 100" }, sourceDatasetIds: [] })] }} />,
    );
    expect(host.textContent).toContain("A, 90 00 00, 100");
  });

  it("opens as the only thing that prints, and closes cleanly", async () => {
    const printed: number[] = [];
    const original = window.print;
    window.print = () => { printed.push(1); };
    try {
      const { root } = await render(<ProjectReportDialog data={data} onClose={() => undefined} />);
      expect(document.body.classList.contains("report-open")).toBe(true);
      const printButton = Array.from(document.body.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Print or save as PDF");
      expect(printButton).toBeTruthy();
      await act(async () => printButton!.click());
      expect(printed).toHaveLength(1);
      await act(async () => root.unmount());
      expect(document.body.classList.contains("report-open")).toBe(false);
    } finally {
      window.print = original;
    }
  });
});
