// @vitest-environment jsdom
// The Workflows dialog and the workflow panel. Opened from the top bar, the
// dialog is a read-only index grouped by discipline, each entry linking to its
// discipline page. Opened from a workflow card on that page, it shows the
// existing panel: stages, progress, mark done, resume and the project report.
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import "fake-indexeddb/auto";
import { WorkflowDialog } from "../src/ui/WorkflowDialog";
import { openStorage } from "../src/storage/engine";
import { WORKFLOW_DEFINITIONS, workflowById } from "../src/workflows/definitions";
import { SCHEMA_VERSION, type CalculationRunRecord, type ProjectRecord } from "../src/domain/models";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(ui: React.ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(ui));
  return { host, root };
}

async function click(host: HTMLElement, text: string) {
  const button = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === text);
  expect(button, text).toBeTruthy();
  await act(async () => button!.click());
}

describe("workflow dialog: read-only index by discipline", () => {
  it("groups every workflow by its discipline and links each entry to its discipline page", async () => {
    localStorage.clear();
    const opened: string[] = [];
    const { host } = await render(
      <WorkflowDialog project={null} onClose={() => undefined} onOpenDiscipline={(d) => opened.push(d)} />,
    );
    // Every workflow is listed under its own discipline heading.
    for (const title of ["Traverse: observe", "Levelling: book", "GNSS control", "Total station", "Setting out"]) {
      expect(host.textContent).toContain(title);
    }
    const groups = Array.from(host.querySelectorAll<HTMLElement>(".wf-index-group"));
    const groupOf = (title: string) => groups.find((g) => g.textContent?.includes(title))!;
    expect(groupOf("Traverse: observe").querySelector("h3")?.textContent).toContain("Traverse computation");
    expect(groupOf("Setting out with a level").querySelector("h3")?.textContent).toContain("Setting out");
    // Every entry links to its discipline page.
    const links = Array.from(host.querySelectorAll<HTMLButtonElement>(".wf-index-link"));
    expect(links.length).toBe(WORKFLOW_DEFINITIONS.length);
    const settingOut = links.find((b) => b.textContent?.includes("Setting out with GNSS"))!;
    expect(settingOut.textContent).toContain("Setting out");
    await act(async () => settingOut.click());
    expect(opened).toEqual(["Setting out"]);
    // The index is read-only: no Start, Resume or Mark done button.
    for (const b of Array.from(host.querySelectorAll<HTMLButtonElement>("button"))) {
      expect(["Start", "Resume", "Review", "Mark done"]).not.toContain(b.textContent?.trim());
    }
    // Planned variants are marked in the index too.
    expect(host.textContent).toMatch(/Planned/);
    // Plain wording: workflows are checklists of calculators and do not read instrument files.
    expect(host.textContent).toContain("guided checklist of calculators");
    expect(host.textContent).toContain("do not read instrument files");
  });
});

describe("workflow panel (opened from a discipline page card)", () => {
  it("starts a workflow and shows its stages", async () => {
    localStorage.clear();
    const { host } = await render(
      <WorkflowDialog project={null} onClose={() => undefined} initialWorkflowId="wf-traverse" />,
    );
    expect(host.textContent).toContain("Traverse: observe");
    expect(host.textContent).toContain("0 of 3 stages done");
  });

  it("marks a stage done and resumes from local storage", async () => {
    localStorage.clear();
    const first = await render(
      <WorkflowDialog project={null} onClose={() => undefined} initialWorkflowId="wf-traverse" />,
    );
    await click(first.host, "Mark done");
    expect(first.host.textContent).toContain("1 of 3 stages done");
    await act(async () => first.root.unmount());

    const second = await render(
      <WorkflowDialog project={null} onClose={() => undefined} initialWorkflowId="wf-traverse" />,
    );
    expect(second.host.textContent).toContain("resumed from where you left it");
    expect(second.host.textContent).toContain("1 of 3 stages done");
  });

  it("opens the calculator a stage names", async () => {
    localStorage.clear();
    const opened: string[] = [];
    const { host } = await render(
      <WorkflowDialog
        project={null}
        onClose={() => undefined}
        initialWorkflowId="wf-levelling"
        onOpenCalculator={(id) => opened.push(id)}
      />,
    );
    const open = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim().startsWith("Open "))!;
    expect(open).toBeTruthy();
    await act(async () => open.click());
    expect(opened).toEqual(["level-book"]);
  });

  it("reaches the project report when every stage is done", async () => {
    localStorage.clear();
    const engine = await openStorage();
    const project: ProjectRecord = {
      schemaVersion: SCHEMA_VERSION,
      kind: "project",
      id: "wf-pr1",
      workspaceId: "wf-ws1",
      name: "Workflow test site",
      description: "",
      status: "active",
      settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 },
      createdAt: "2026-12-09T08:00:00.000Z",
      updatedAt: "2026-12-09T08:00:00.000Z",
    };
    const run: CalculationRunRecord = {
      schemaVersion: SCHEMA_VERSION,
      kind: "calculationRun",
      id: "wf-run1",
      projectId: "wf-pr1",
      calculatorId: "level-book",
      calculatorVersion: 1,
      inputs: { rows: "A, 1.0" },
      resultSummary: "Closing error 0.004 m",
      warnings: [],
      method: "rise and fall",
      parameters: {},
      units: { length: "m" },
      crs: "",
      assumptions: [],
      overrides: [],
      sourceDatasetIds: [],
      sourceDatasetHashes: {},
      evidence: "source-identified",
      appVersion: "2.0.0",
      createdAt: "2026-12-09T08:00:00.000Z",
      updatedAt: "2026-12-09T08:00:00.000Z",
    };
    await engine.put("projects", project);
    await engine.put("calculationRuns", run);

    const { host } = await render(
      <WorkflowDialog
        project={{ projectId: "wf-pr1", projectName: "Workflow test site" }}
        onClose={() => undefined}
        initialWorkflowId="wf-levelling"
      />,
    );
    const stages = workflowById("wf-levelling")!.stages.length;
    for (let i = 0; i < stages; i += 1) await click(host, "Mark done");
    expect(host.textContent).toContain(`${stages} of ${stages} stages done`);
    expect(host.textContent).toContain("complete");

    await click(host, "Project report");
    const start = Date.now();
    while (Date.now() - start < 3000 && !document.body.querySelector(".report-root")) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    const report = document.body.querySelector(".report-root");
    expect(report).toBeTruthy();
    expect(report!.textContent).toContain("Workflow test site");
    expect(report!.textContent).toContain("Closing error 0.004 m");
  });

  it("does not open a planned workflow that has no stages", async () => {
    localStorage.clear();
    const planned = WORKFLOW_DEFINITIONS.find((w) => w.implementation === "planned")!;
    const { host } = await render(
      <WorkflowDialog project={null} onClose={() => undefined} initialWorkflowId={planned.id} />,
    );
    // Falls back to the read-only index, with no stages and no Start button.
    expect(host.querySelector(".wf-index")).toBeTruthy();
    expect(Array.from(host.querySelectorAll<HTMLButtonElement>("button")).some((b) => b.textContent?.trim() === "Start")).toBe(false);
  });
});
