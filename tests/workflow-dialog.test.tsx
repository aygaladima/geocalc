// @vitest-environment jsdom
// The Workflows dialog: start, resume, mark stages done, open a calculator and
// reach the project report at the end.
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import "fake-indexeddb/auto";
import { WorkflowDialog } from "../src/ui/WorkflowDialog";
import { openStorage } from "../src/storage/engine";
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

async function clickStart(host: HTMLElement, workflowTitle: string) {
  const item = Array.from(host.querySelectorAll<HTMLLIElement>(".ws-item")).find((li) => li.textContent?.includes(workflowTitle))!;
  expect(item, workflowTitle).toBeTruthy();
  const button = Array.from(item.querySelectorAll<HTMLButtonElement>("button")).find((b) => /^(Start|Resume|Review)$/.test(b.textContent?.trim() ?? ""))!;
  await act(async () => button.click());
}

describe("workflow dialog", () => {
  it("lists the five workflows and starts one", async () => {
    localStorage.clear();
    const { host } = await render(<WorkflowDialog project={null} onClose={() => undefined} onOpenCalculator={() => undefined} />);
    for (const title of ["Traverse: observe", "Levelling: book", "GNSS control", "Total station", "Setting out"]) {
      expect(host.textContent).toContain(title);
    }
    await clickStart(host, "Traverse: observe");
    expect(host.textContent).toContain("0 of 3 stages done");
  });

  it("marks a stage done and resumes from local storage", async () => {
    localStorage.clear();
    const first = await render(<WorkflowDialog project={null} onClose={() => undefined} onOpenCalculator={() => undefined} />);
    await clickStart(first.host, "Traverse: observe");
    await click(first.host, "Mark done");
    expect(first.host.textContent).toContain("1 of 3 stages done");
    await act(async () => first.root.unmount());

    const second = await render(<WorkflowDialog project={null} onClose={() => undefined} onOpenCalculator={() => undefined} />);
    const item = Array.from(second.host.querySelectorAll<HTMLLIElement>(".ws-item")).find((li) => li.textContent?.includes("Traverse: observe"))!;
    expect(item.textContent).toContain("33 % done");
    await clickStart(second.host, "Traverse: observe");
    expect(second.host.textContent).toContain("resumed from where you left it");
    expect(second.host.textContent).toContain("1 of 3 stages done");
  });

  it("opens the calculator a stage names", async () => {
    localStorage.clear();
    const opened: string[] = [];
    const { host } = await render(
      <WorkflowDialog project={null} onClose={() => undefined} onOpenCalculator={(id) => opened.push(id)} />,
    );
    await clickStart(host, "Levelling: book");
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
      <WorkflowDialog project={{ projectId: "wf-pr1", projectName: "Workflow test site" }} onClose={() => undefined} onOpenCalculator={() => undefined} />,
    );
    await clickStart(host, "Levelling: book");
    for (let i = 0; i < 3; i += 1) await click(host, "Mark done");
    expect(host.textContent).toContain("3 of 3 stages done");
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
});
