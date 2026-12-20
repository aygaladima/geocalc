// @vitest-environment jsdom
// The Workflows tab on a calculator page: relevance derived from the catalogue
// and the workflow definitions, ordering, the one-line banner above a result,
// stage marking on the shared progress record, tab keyboard use and the badge.
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import App from "../src/App";
import { calculatorWorkflowCount, stagesUsingCalculator, workflowsForCalculator, WORKFLOW_DEFINITIONS } from "../src/workflows/definitions";
import { orderForCalculator } from "../src/ui/CalculatorWorkflows";
import { completeStage, isComplete, progress, startWorkflow, type WorkflowState } from "../src/workflows/state";
import { workflowKey } from "../src/workflows/storage";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function open(hash: string, seed?: () => void) {
  localStorage.clear();
  location.hash = hash;
  window.scrollTo = () => undefined;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  seed?.();
  await act(async () => root.render(<App />));
  return { host, root };
}

afterEach(() => {
  localStorage.clear();
  location.hash = "";
  document.body.innerHTML = "";
});

describe("relevance derived from data", () => {
  it("includes a workflow by its home discipline, even with no stage on this calculator", () => {
    // gnss-time is in GNSS and positioning and is a stage of wf-gnss, but a
    // calculator in the same discipline with no stage is included by discipline.
    const list = workflowsForCalculator("gnss-baseline", "GNSS and positioning");
    expect(list.map((w) => w.id)).toContain("wf-gnss");
    // A calculator with no stage anywhere in the catalogue still gets its discipline's workflows.
    const byDiscipline = workflowsForCalculator("not-a-stage-id", "Traverse computation");
    expect(byDiscipline.map((w) => w.id)).toEqual(["wf-traverse"]);
  });

  it("includes a workflow by any stage that uses the calculator, across disciplines", () => {
    // traverse is in Traverse computation; it is also stage 1 of the total-station
    // and setting-out-total-station workflows.
    const ids = workflowsForCalculator("traverse", "Traverse computation").map((w) => w.id);
    expect(ids).toContain("wf-traverse");
    expect(ids).toContain("wf-total-station");
    expect(ids).toContain("wf-setting-out-total-station");
    // A calculator with no stage and no matching discipline gets nothing.
    expect(workflowsForCalculator("angles", "Fundamentals, angles and units")).toEqual([]);
  });

  it("derives the list with no copied definitions: every hit is either discipline or a stage", () => {
    for (const workflow of WORKFLOW_DEFINITIONS) {
      if (workflow.implementation === "planned") continue;
      for (const stage of workflow.stages) {
        for (const id of stage.uses) {
          const found = workflowsForCalculator(id, "\u0000none");
          expect(found.map((w) => w.id), `${id} in ${workflow.id}`).toContain(workflow.id);
          // The same stage is what stagesUsingCalculator reports with its number.
          const place = stagesUsingCalculator(id).find((s) => s.workflow.id === workflow.id && s.stage.id === stage.id)!;
          expect(place.number).toBe(workflow.stages.indexOf(stage) + 1);
          expect(place.total).toBe(workflow.stages.length);
        }
      }
    }
  });
});

describe("setting out on all three instruments", () => {
  it("shows a setting-out workflow on total station calculators", () => {
    const list = workflowsForCalculator("transform-2d", "Least-squares adjustment and transformation").map((w) => w.id);
    expect(list).toContain("wf-setting-out-total-station");
  });

  it("shows a setting-out workflow on GNSS calculators", () => {
    const list = workflowsForCalculator("gnss-calibration", "GNSS and positioning").map((w) => w.id);
    expect(list).toContain("wf-setting-out-gnss");
  });

  it("shows a setting-out workflow on level calculators", () => {
    const list = workflowsForCalculator("level-book", "Levelling and heights").map((w) => w.id);
    expect(list).toContain("wf-setting-out-level");
  });

  it("shows the planned free-station variant on the total station calculators, greyed and with no Start", async () => {
    expect(workflowsForCalculator("transform-2d", "Least-squares adjustment and transformation").map((w) => w.id)).toContain(
      "wf-setting-out-ts-resection",
    );
    const { host, root } = await open("/transform-2d");
    await act(async () => host.querySelector<HTMLButtonElement>('[data-tab="workflows"]')!.click());
    const card = host.querySelector<HTMLElement>('[data-workflow="wf-setting-out-ts-resection"]')!;
    expect(card.className).toContain("planned");
    expect(card.textContent).toContain("Planned");
    expect(card.querySelectorAll("button").length).toBe(0);
    root.unmount();
  });
});

describe("ordering", () => {
  it("puts in-progress workflows first, then the rest", () => {
    const list = workflowsForCalculator("traverse", "Traverse computation");
    // Order from the definitions: wf-traverse, wf-total-station, wf-setting-out, ...
    const states = new Map<string, WorkflowState>();
    const started = completeStage(startWorkflow("wf-total-station", "p1")!, "setup");
    states.set("wf-total-station", started);
    const ordered = orderForCalculator(list, states).map((w) => w.id);
    expect(ordered[0]).toBe("wf-total-station");
    expect(ordered.slice(1)).toEqual(list.map((w) => w.id).filter((id) => id !== "wf-total-station"));
    // A finished workflow is not "in progress", and neither is an unstarted one.
    const finished = { ...started, completed: [...list.find((w) => w.id === "wf-total-station")!.stages.map((s) => s.id)] };
    expect(isComplete(finished)).toBe(true);
    const after = orderForCalculator(list, new Map([["wf-total-station", finished]])).map((w) => w.id);
    expect(after).toEqual(list.map((w) => w.id));
  });
});

describe("Workflows tab: tabs, badge, cards and stage marking", () => {
  it("has three tabs with tab semantics, aria-selected, roving tabindex and a count badge", async () => {
    const { host, root } = await open("/traverse");
    const tablist = host.querySelector<HTMLElement>('[role="tablist"]')!;
    const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tabs.length).toBe(3);
    expect(tabs[0].textContent?.trim()).toBe("Calculator");
    expect(tabs[1].textContent?.trim()).toBe("Show working");
    const count = calculatorWorkflowCount("traverse", "Traverse computation");
    expect(count).toBe(workflowsForCalculator("traverse", "Traverse computation").length);
    expect(tabs[2].textContent?.replace(/\s+/g, " ").trim()).toBe(`Workflows ${count}`);
    expect(tabs[2].querySelector(".tab-count")?.textContent?.trim()).toBe(String(count));
    // Exactly one tab is selected and in the tab order.
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    // Each tab controls a panel that exists.
    for (const t of tabs) {
      const panel = host.querySelector(`#${t.getAttribute("aria-controls")}`)!;
      expect(panel, t.textContent ?? "").toBeTruthy();
      expect(panel.getAttribute("aria-labelledby")).toBe(t.id);
      expect(panel.getAttribute("role")).toBe("tabpanel");
    }
    root.unmount();
  });

  it("moves the selection with the arrow keys, Home and End and focuses the new tab", async () => {
    const { host, root } = await open("/traverse");
    const tablist = host.querySelector<HTMLElement>('[role="tablist"]')!;
    const tabs = () => Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const press = async (key: string) => {
      await act(async () => {
        tabs().find((t) => t.getAttribute("aria-selected") === "true")!.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        );
      });
    };
    await press("ArrowRight");
    expect(tabs().map((t) => t.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    expect(document.activeElement).toBe(tabs()[1]);
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
    await press("ArrowRight");
    expect(tabs()[2].getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector("#panel-workflows")!.hidden).toBe(false);
    expect(host.querySelector("#panel-calc")!.hidden).toBe(true);
    await press("ArrowRight");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    await press("ArrowLeft");
    expect(tabs()[2].getAttribute("aria-selected")).toBe("true");
    await press("Home");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    await press("End");
    expect(tabs()[2].getAttribute("aria-selected")).toBe("true");
    root.unmount();
  });

  it("shows this calculator as a stage with its number and marks the stage done in the same record", async () => {
    const key = workflowKey("p1", "wf-traverse");
    // Start wf-traverse in project p1 and finish stage 1, so stage 2 is current on traverse.
    const started = startWorkflow("wf-traverse", "p1")!;
    const afterOne = completeStage(started, "observe");
    localStorage.clear();
    localStorage.setItem("sc.currentProject", JSON.stringify({ projectId: "p1", projectName: "Site A" }));
    localStorage.setItem("sc.currentProjectName", "Site A");
    location.hash = "/traverse";
    window.scrollTo = () => undefined;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    localStorage.setItem(key, JSON.stringify(afterOne));
    await act(async () => root.render(<App />));
    await act(async () => host.querySelector<HTMLButtonElement>('[data-tab="workflows"]')!.click());
    const card = host.querySelector<HTMLElement>('[data-workflow="wf-traverse"]')!;
    // traverse is used by stage 2 ("Check the closure") of wf-traverse; stage 1
    // is the observation capture.
    expect(card.textContent).toContain("Stage 2 of 3: Check the closure");
    expect(card.textContent).toContain("33 % done");
    const mark = Array.from(card.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Mark stage done")!;
    expect(mark).toBeTruthy();
    await act(async () => mark.click());
    // The same key and shape now hold two stages.
    const stored = JSON.parse(localStorage.getItem(key)!) as WorkflowState;
    expect(stored.workflowId).toBe("wf-traverse");
    expect(stored.projectId).toBe("p1");
    expect(stored.completed).toEqual(["observe", "check"]);
    expect(Math.round(progress(stored) * 100)).toBe(67);
    root.unmount();
  });

  it("offers Start and opens the existing workflow panel, which saves to the same record", async () => {
    const { host, root } = await open("/level-book");
    await act(async () => host.querySelector<HTMLButtonElement>('[data-tab="workflows"]')!.click());
    const card = host.querySelector<HTMLElement>('[data-workflow="wf-levelling"]')!;
    expect(card.textContent).toContain("3 stages");
    // level-book is used by stages 1 and 2 of wf-levelling; the first is reported.
    expect(card.textContent).toContain("Stage 1 of 3: Book the readings");
    const actions = Array.from(card.querySelectorAll<HTMLButtonElement>("button")).map((b) => b.textContent?.trim());
    expect(actions).toEqual(["Start"]);
    // Pressing Start writes the progress record and opens the existing panel on it.
    const startButton = card.querySelector<HTMLButtonElement>("button")!;
    await act(async () => startButton.click());
    expect(host.querySelector(".dialog")?.textContent).toContain("Levelling: book, reduce and check");
    expect(JSON.parse(localStorage.getItem(workflowKey("", "wf-levelling"))!).completed).toEqual([]);
    const markDone = Array.from(host.querySelectorAll<HTMLButtonElement>(".dialog button")).find((b) => b.textContent?.trim() === "Mark done")!;
    await act(async () => markDone.click());
    const stored = JSON.parse(localStorage.getItem(workflowKey("", "wf-levelling"))!) as WorkflowState;
    expect(stored.completed).toEqual(["book"]);
    root.unmount();
  });
});

describe("banner above the result", () => {
  async function compute(host: HTMLElement) {
    const form = host.querySelector<HTMLFormElement>("form.card")!;
    await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  }

  it("shows the one-line banner only when a workflow is in progress and this calculator is its current stage", async () => {
    // Nothing started: no banner even after computing.
    const a = await open("/traverse");
    await compute(a.host);
    expect(a.host.querySelector(".calc-results")?.textContent).toContain("Bowditch");
    expect(a.host.querySelector('[data-testid="wf-banner"]')).toBeNull();
    a.root.unmount();

    // wf-total-station started with stage 1 (setup: traverse) done -> its current
    // stage is "measure" (cogo-join-polar, cogo-intersection), not traverse.
    // wf-setting-out-total-station has stage 1 (setup: traverse) current, so traverse
    // is the current stage of that in-progress workflow.
    localStorage.clear();
    location.hash = "/traverse";
    window.scrollTo = () => undefined;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    localStorage.setItem(workflowKey("", "wf-total-station"), JSON.stringify(completeStage(startWorkflow("wf-total-station", "")!, "setup")));
    localStorage.setItem(workflowKey("", "wf-setting-out-total-station"), JSON.stringify(startWorkflow("wf-setting-out-total-station", "")!));
    await act(async () => root.render(<App />));
    await compute(host);

    const banner = host.querySelector<HTMLElement>('[data-testid="wf-banner"]')!;
    expect(banner).toBeTruthy();
    // One line: the workflow name, the stage, and a Mark stage done button.
    expect(banner.textContent).toContain("Setting out with a total station");
    expect(banner.textContent).toContain("Stage 1 of 4: Set up on station");
    expect(banner.querySelectorAll("button").length).toBe(1);
    expect(banner.querySelector("button")!.textContent).toBe("Mark stage done");
    // The finished stage of wf-total-station is not reported: it is not the current stage.
    expect(banner.textContent).not.toContain("Total station: set up");
    // Nothing is marked automatically: compute again and the record is unchanged.
    expect(JSON.parse(localStorage.getItem(workflowKey("", "wf-setting-out-total-station"))!).completed).toEqual([]);
    await compute(host);
    expect(JSON.parse(localStorage.getItem(workflowKey("", "wf-setting-out-total-station"))!).completed).toEqual([]);

    // Pressing Mark stage done updates the in-progress record, after which this
    // calculator is no longer the current stage and the banner goes.
    await act(async () => banner.querySelector<HTMLButtonElement>("button")!.click());
    const stored = JSON.parse(localStorage.getItem(workflowKey("", "wf-setting-out-total-station"))!) as WorkflowState;
    expect(stored.completed).toEqual(["setup"]);
    expect(host.querySelector('[data-testid="wf-banner"]')).toBeNull();
    root.unmount();
  });

  it("shows no banner for a workflow that has not started, even on its first stage's calculator", async () => {
    const { host, root } = await open("/level-book");
    await compute(host);
    expect(host.querySelector('[data-testid="wf-banner"]')).toBeNull();
    root.unmount();
  });
});

describe("360px and focus styles for the tabs", () => {
  it("lets the tabs scroll rather than wrap at 360px and gives them a visible focus outline", () => {
    const css = readFileSync("src/index.css", "utf8");
    expect(css).toMatch(/\.tabs \{[^}]*overflow-x: auto/);
    expect(css).toMatch(/\.tabs \{[^}]*flex-wrap: nowrap/);
    expect(css).toMatch(/\.tabs button \{[^}]*white-space: nowrap/);
    expect(css).toMatch(/\.tabs button:focus-visible \{[^}]*outline: 3px solid var\(--accent\)/);
    // Colours come from theme tokens, so light and dark both work.
    expect(css).toMatch(/\.tab-count \{[^}]*var\(--muted\)/);
  });
});
