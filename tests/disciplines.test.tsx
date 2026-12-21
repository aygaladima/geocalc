// @vitest-environment jsdom
// Discipline pages and workflows attached to them: clicking a discipline opens
// its page, the arrow still expands the list, workflow cards start or resume
// the existing panel, planned variants have no Start button, and search finds
// workflows with their discipline shown.
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App";
import { DISCIPLINES, domainGroups, searchItems, validateCatalogue, workflowsInDiscipline } from "../src/catalogue";
import { WORKFLOW_DEFINITIONS } from "../src/workflows/definitions";
import { completeStage, startWorkflow } from "../src/workflows/state";
import { saveWorkflowState, workflowKey } from "../src/workflows/storage";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function open(hash: string) {
  localStorage.clear();
  location.hash = hash;
  window.scrollTo = () => undefined;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(<App />));
  return { host, root };
}

afterEach(() => {
  localStorage.clear();
  location.hash = "";
  document.body.innerHTML = "";
});

describe("discipline registry", () => {
  it("validates the real catalogue with no problems", () => {
    expect(validateCatalogue()).toEqual([]);
  });

  it("keeps every catalogue discipline in the registry and every registered discipline real", () => {
    const registered = new Set(DISCIPLINES.map((d) => d.name));
    for (const entry of domainGroups().flatMap((g) => g.disciplines)) {
      expect(registered.has(entry.discipline), entry.discipline).toBe(true);
    }
    // Each workflow belongs to a discipline that exists, and only real ones.
    const names = new Set(DISCIPLINES.map((d) => d.name));
    for (const w of WORKFLOW_DEFINITIONS) expect(names.has(w.home.discipline), w.id).toBe(true);
    expect(workflowsInDiscipline("Setting out").length).toBeGreaterThan(0);
  });
});

describe("discipline page", () => {
  it("opens from a discipline in the left menu with title, description, workflows, calculators and a breadcrumb", async () => {
    const { host, root } = await open("/");
    // The arrow is the <summary>; the name is a link to the page.
    const link = Array.from(host.querySelectorAll<HTMLButtonElement>(".disc-link")).find((b) => b.textContent === "Levelling and heights")!;
    expect(link).toBeTruthy();
    await act(async () => link.click());
    expect(host.querySelector("h1.page")?.textContent).toBe("Levelling and heights");
    expect(host.querySelector(".crumb")?.textContent).toBe("Core Surveying / Levelling and heights");
    const text = host.querySelector("main")!.textContent ?? "";
    expect(text).toContain("Workflows");
    expect(text).toContain("Calculators");
    expect(text).toContain("Reduced levels");
    expect(text).toContain("Guided checklists of calculators");
    expect(text).not.toContain("instrument files or raw formats read");
    // Its own workflow and its calculators are listed.
    expect(host.querySelector('[data-workflow="wf-levelling"]')).toBeTruthy();
    expect(host.querySelectorAll("#discipline-calculators-heading ~ .item-list li").length).toBe(2);
    root.unmount();
  });

  it("keeps the arrow working for expand and collapse while the name opens the page", async () => {
    const { host, root } = await open("/");
    const details = Array.from(host.querySelectorAll<HTMLDetailsElement>("details.discipline")).find((d) => d.textContent?.includes("Traverse computation"))!;
    expect(details.open).toBe(false);
    // The arrow is the <summary> itself, which toggles the list when clicked.
    const summary = details.querySelector("summary")!;
    await act(async () => summary.click());
    expect(details.open).toBe(true);
    await act(async () => summary.click());
    expect(details.open).toBe(false);
    // The name is a link inside the summary: opening the page replaces the menu page,
    // and clicking the name never collapses the list (the handler stops the summary toggle).
    const link = details.querySelector<HTMLButtonElement>(".disc-link")!;
    await act(async () => link.click());
    expect(host.querySelector("h1.page")?.textContent).toBe("Traverse computation");
    root.unmount();
  });

  it("shows setting out by method, with planned variants greyed and no Start button", async () => {
    const { host, root } = await open("/Setting%20out");
    const cards = Array.from(host.querySelectorAll<HTMLElement>(".wf-card"));
    expect(cards.length).toBeGreaterThanOrEqual(4);
    for (const instrument of ["total station", "GNSS", "level"]) {
      const title = (c: HTMLElement) => c.querySelector("h3")?.textContent?.toLowerCase() ?? "";
      const card = cards.find((c) =>
        instrument === "GNSS" ? title(c).includes("with gnss") : title(c).includes(`with a ${instrument}`),
      );
      expect(card, instrument).toBeTruthy();
      expect(card!.className).not.toContain("planned");
      expect(Array.from(card!.querySelectorAll<HTMLButtonElement>("button")).some((b) => ["Start", "Resume", "Review"].includes(b.textContent?.trim() ?? ""))).toBe(true);
    }
    for (const card of cards.filter((c) => c.className.includes("planned"))) {
      expect(card.textContent).toContain("Planned");
      // No Start button and no stage count for a planned variant.
      expect(card.querySelectorAll("button").length).toBe(0);
      expect(card.textContent).toContain("no stages yet");
    }
    root.unmount();
  });

  it("starts a workflow from its card and resumes after a reload", async () => {
    // An older saved progress record, exactly as an earlier version wrote it.
    const old = completeStage(startWorkflow("wf-traverse", "standalone")!, "observe");
    const stored = workflowKey("", "wf-traverse");
    // Reset the app to the page, then put the older record in before the view reads it.
    location.hash = "/Traverse%20computation";
    localStorage.clear();
    window.scrollTo = () => undefined;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    localStorage.setItem(stored, JSON.stringify(old));
    await act(async () => root.render(<App />));
    const card = host.querySelector<HTMLElement>('[data-workflow="wf-traverse"]')!;
    expect(card.textContent).toContain("3 stages");
    expect(card.textContent).toContain("33 % done");
    expect(card.querySelector(".wf-progress")).toBeTruthy();
    const resume = Array.from(card.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Resume")!;
    await act(async () => resume.click());
    expect(host.textContent).toContain("1 of 3 stages done");
    expect(host.textContent).toContain("resumed from where you left it");
    // The old state is still the same key and format.
    expect(JSON.parse(localStorage.getItem(stored)!).completed).toEqual(["observe"]);
    root.unmount();
  });

  it("opens a calculator from a workflow stage and from the discipline calculator list", async () => {
    const { host, root } = await open("/Levelling%20and%20heights");
    const card = host.querySelector<HTMLElement>('[data-workflow="wf-levelling"]')!;
    const start = Array.from(card.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Start")!;
    await act(async () => start.click());
    const openLevel = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim().startsWith("Open "))!;
    await act(async () => openLevel.click());
    expect(host.querySelector("h1.page")?.textContent).toContain("Levelling");
    root.unmount();

    const second = await open("/Levelling%20and%20heights");
    const first = second.host.querySelector<HTMLButtonElement>("#discipline-calculators-heading ~ .item-list .item-main")!;
    await act(async () => first.click());
    expect(second.host.querySelector("form.card")).toBeTruthy();
    second.root.unmount();
  });
});

describe("search", () => {
  it("finds workflows in search with their discipline shown", async () => {
    const hits = searchItems("setting out");
    expect(hits.some((r) => r.kind === "workflow")).toBe(true);
    const { host, root } = await open("/");
    const input = host.querySelector<HTMLInputElement>(".home-search input")!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input, "setting out");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const results = Array.from(host.querySelectorAll<HTMLButtonElement>(".home-results .home-item"));
    expect(results.some((b) => b.textContent?.includes("Setting out with GNSS") && b.textContent?.includes("Setting out"))).toBe(true);
    await act(async () => results.find((b) => b.textContent?.includes("Setting out with GNSS"))!.click());
    expect(host.querySelector("h1.page")?.textContent).toBe("Setting out");
    root.unmount();
  });

  it("keeps no Workflows button in the top bar: workflows are found in search and on their discipline page", async () => {
    const { host, root } = await open("/angles");
    const topbar = host.querySelector(".topbar")!;
    expect(topbar.textContent).not.toContain("Workflows");
    // The bar still holds the search box, the Project · Contract control and Settings.
    expect(topbar.querySelector(".search input")).toBeTruthy();
    expect(topbar.querySelector("[aria-label='Project and contract']")).toBeTruthy();
    expect(Array.from(topbar.querySelectorAll(".tb-actions button")).map((b) => b.textContent)).toEqual(["Settings"]);
    root.unmount();
  });
});
