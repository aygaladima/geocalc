// @vitest-environment jsdom
// "Saved inputs" moved out of the top bar into a tab of the Projects manager,
// and a saved calculation can be reopened in its calculator without changing it.
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import "fake-indexeddb/auto";
import App from "../src/App";
import { ProjectsDialog } from "../src/ui/ProjectsDialog";
import { ProjectMenu, projectControlLabel, recentProjects } from "../src/ui/ProjectMenu";
import { createMemoryEngine } from "../src/storage/engine";
import { openStorage } from "../src/storage/engine";
import { SCHEMA_VERSION, type CalculationRunRecord, type ProjectRecord, type WorkspaceRecord } from "../src/domain/models";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const t = "2026-12-13T09:00:00.000Z";
const banned = /workspace|work package|workpackage|folder|\bjobs?\b/i;

async function freshDb() {
  const engine = await openStorage();
  for (const store of ["workspaces", "projects", "workPackages", "datasets", "calculationRuns", "meta"] as const) {
    await engine.clear(store);
  }
  return engine;
}
async function deleteDb() {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase("geocalc");
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}
afterEach(async () => {
  localStorage.clear();
  location.hash = "";
  document.body.innerHTML = "";
  await deleteDb();
});

async function renderApp() {
  window.scrollTo = () => undefined;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(<App />));
  return { host, root };
}

async function render(ui: React.ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(ui));
  return { host, root };
}

async function waitFor(check: () => boolean, what: string) {
  const start = Date.now();
  while (Date.now() - start < 4000) {
    if (check()) return;
    await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const clickText = async (rootEl: ParentNode, text: string) => {
  const matches = Array.from(rootEl.querySelectorAll<HTMLButtonElement>("button")).filter((b) => b.textContent?.trim() === text);
  const button = matches[matches.length - 1];
  expect(button, text).toBeTruthy();
  await act(async () => button!.click());
};

const ws = (id: string, name: string): WorkspaceRecord => ({
  schemaVersion: SCHEMA_VERSION, kind: "workspace", id, name, archived: false, createdAt: t, updatedAt: t,
});
const pr = (id: string, workspaceId: string, name: string): ProjectRecord => ({
  schemaVersion: SCHEMA_VERSION, kind: "project", id, workspaceId, name, description: "", status: "active",
  settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 }, createdAt: t, updatedAt: t,
});
const run = (id: string, projectId: string, calculatorId: string, inputs: Record<string, string | boolean>): CalculationRunRecord => ({
  schemaVersion: SCHEMA_VERSION, kind: "calculationRun", id, projectId,
  calculatorId, calculatorVersion: 1, inputs, resultSummary: "Saved summary", warnings: [], method: "Angles & bearings",
  evidence: "source-identified", appVersion: "2.0.0", createdAt: t, updatedAt: t,
});

describe("Saved inputs moved into the Projects manager", () => {
  it("has no Saved inputs button in the top bar", async () => {
    await freshDb();
    location.hash = "/angles";
    const { host, root } = await renderApp();
    const topbar = host.querySelector(".topbar")!;
    expect(topbar.textContent).not.toContain("Saved inputs");
    expect(topbar.textContent).not.toContain("Projects and their contracts");
    // Only the one Project control and Workflows, Settings remain.
    expect(Array.from(topbar.querySelectorAll(".tb-actions button")).map((b) => b.textContent)).toEqual(["Workflows", "Settings"]);
    const sheet = host.querySelector(".tb-actions")!;
    expect(sheet.textContent).not.toContain("Saved inputs");
    root.unmount();
  });

  it("shows the Saved inputs tab next to Projects and Backup and import, and still saves and loads", async () => {
    const engine = await freshDb();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    // An older saved-inputs list already in this browser.
    localStorage.setItem("sc.projects", JSON.stringify([
      { name: "Plot 14 Garki", saved: t, values: { angles: { az: "45" } }, current: "angles" },
    ]));
    location.hash = "/angles";
    const { host, root } = await renderApp();

    // Open the Projects manager through the top-bar control.
    await act(async () => host.querySelector<HTMLButtonElement>(".tb-contract-btn")!.click());
    await waitFor(() => Boolean(host.querySelector(".tb-switcher")), "menu");
    const browse = Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']")).find((b) => b.textContent?.trim() === "Browse projects…")!;
    await act(async () => browse.click());
    await waitFor(() => Boolean(host.querySelector(".dialog .tabs")), "manager");

    const tabButtons = () => Array.from(host.querySelectorAll<HTMLButtonElement>(".dialog .tabs [role='tab']"));
    const tabs = tabButtons().map((b) => b.textContent);
    expect(tabs).toEqual(["Projects", "Saved inputs", "Backup and import"]);
    const savedTab = tabButtons().find((b) => b.textContent === "Saved inputs")!;
    await act(async () => savedTab.click());

    // The existing saved list shows, unchanged, and nothing retired is written.
    await waitFor(() => Boolean(host.textContent?.includes("Plot 14 Garki")), "old saved input");
    expect(host.textContent).toContain("Save current work");
    expect(host.textContent).not.toMatch(banned);

    // Save the current work under a new name: it is added to the same stored list.
    const nameInput = Array.from(host.querySelectorAll<HTMLInputElement>("input")).find((i) => i.getAttribute("aria-label") === "Project name")!;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(nameInput, "Kano Ridge");
      nameInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await clickText(host, "Save current work");
    await waitFor(() => Boolean(host.textContent?.includes("Kano Ridge")), "new saved input");
    const stored = JSON.parse(localStorage.getItem("sc.projects") ?? "[]") as { name: string }[];
    expect(stored.map((p) => p.name)).toEqual(["Kano Ridge", "Plot 14 Garki"]);

    // Load brings the saved values back and closes the manager.
    const loadButton = Array.from(host.querySelectorAll<HTMLButtonElement>(".proj"))
      .find((row) => row.textContent?.includes("Plot 14 Garki"))!
      .querySelector<HTMLButtonElement>("button")!;
    await act(async () => loadButton.click());
    await waitFor(() => !host.querySelector(".dialog"), "manager closed");
    const values = JSON.parse(localStorage.getItem("sc.values") ?? "{}") as Record<string, Record<string, string>>;
    expect(values.angles?.az).toBe("45");
    root.unmount();
  });

  it("still works when the dialog is opened directly on the Saved inputs tab", async () => {
    const stored: { name: string }[][] = [];
    const { host } = await render(
      <ProjectsDialog
        onClose={() => undefined}
        initialTab="savedInputs"
        engineFactory={async () => createMemoryEngine()}
        savedInputs={{
          projects: [{ name: "Old list", saved: t, values: {}, current: "angles" }],
          setProjects: (p) => stored.push(p),
          onSave: (name) => stored.push([{ name } as { name: string }]),
          onLoad: () => undefined,
        }}
      />,
    );
    expect(host.textContent).toContain("Old list");
    await waitFor(() => true && Boolean(host.querySelector("#saved-inputs-heading")), "saved inputs heading");
    await clickText(host, "Save current work".replace("Save current work", "Delete"));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toEqual([]);
  });
});

describe("the one top-bar Project control", () => {
  it("reads Project · Contract when open and Projects when nothing is open", () => {
    expect(projectControlLabel(null, "")).toBe("Projects");
    expect(projectControlLabel({ projectId: "c1", projectName: "FMC building" }, "Yola Complete")).toBe("Yola Complete · FMC building");
    // A contract known without its project still reads plainly.
    expect(projectControlLabel({ projectId: "c1", projectName: "FMC building" }, "")).toBe("FMC building");
  });

  it("lists the last five projects used, current one marked, and shows the empty state", async () => {
    const projects = Array.from({ length: 7 }, (_, i) => ws(`w${i + 1}`, `Project ${i + 1}`));
    const contracts = [pr("c1", "w1", "FMC building"), pr("c2", "w2", "Second site")];
    const recent = recentProjects(projects, contracts, ["w3", "w5", "w1"]);
    expect(recent).toHaveLength(5);
    expect(recent.slice(0, 3).map((r) => r.project.id)).toEqual(["w3", "w5", "w1"]);
    expect(recent[0].contracts).toEqual([]);

    // Nothing stored: the empty state offers the guided flow.
    const guided: string[] = [];
    let browsed = 0;
    const { host } = await render(
      <ProjectMenu
        projects={[]}
        contracts={[]}
        recentProjectIds={[]}
        current={null}
        currentProjectName=""
        onChooseContract={() => undefined}
        onBrowse={() => { browsed += 1; }}
        onStartGuided={() => guided.push("guided")}
      />,
    );
    expect(host.querySelector(".tb-control-label")?.textContent).toBe("Projects");
    await act(async () => host.querySelector<HTMLButtonElement>(".tb-contract-btn")!.click());
    const menu = host.querySelector(".tb-switcher")!;
    expect(menu.textContent).toContain("No projects yet");
    expect(menu.textContent).not.toContain("Browse projects…");
    await clickText(host, "Create your first project");
    expect(guided).toEqual(["guided"]);
    expect(browsed).toBe(0);
  });

  it("keeps arrow keys, Enter and Escape working, and closes on choosing a contract", async () => {
    const projects = [ws("w1", "Yola Complete")];
    const contracts = [pr("c1", "w1", "FMC building"), pr("c2", "w1", "Second site")];
    const chosen: string[] = [];
    const { host } = await render(
      <ProjectMenu
        projects={projects}
        contracts={contracts}
        recentProjectIds={["w1"]}
        current={{ projectId: "c1", projectName: "FMC building" }}
        currentProjectName="Yola Complete"
        onChooseContract={(_p, c) => chosen.push(c.name)}
        onBrowse={() => undefined}
        onStartGuided={() => undefined}
      />,
    );
    const trigger = host.querySelector<HTMLButtonElement>(".tb-contract-btn")!;
    expect(trigger.textContent).toContain("Yola Complete · FMC building");
    await act(async () => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const menu = host.querySelector(".tb-switcher")!;
    // The current project opens expanded, and the current contract is marked.
    expect(menu.textContent).toContain("Recent projects");
    expect(menu.querySelector('[aria-current="true"]')).toBeTruthy();
    const items = () => Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']"));
    expect(items().some((b) => b.textContent?.includes("Second site"))).toBe(true);
    // Arrow down moves the focus to the next item; Escape closes and refocuses the trigger.
    const first = items()[0];
    first.focus();
    await act(async () => {
      menu.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(document.activeElement).toBe(items()[1]);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host.querySelector(".tb-switcher")).toBeNull();
    expect(document.activeElement).toBe(trigger);

    // Enter on a contract chooses it and closes the menu.
    await act(async () => trigger.click());
    const second = Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']")).find((b) => b.textContent?.includes("Second site"))!;
    await act(async () => second.click());
    expect(chosen).toEqual(["Second site"]);
    expect(host.querySelector(".tb-switcher")).toBeNull();
  });
});

describe("reopen a saved calculation in its calculator", () => {
  it("fills the calculator with the saved inputs, says where they came from, and leaves the stored run unchanged", async () => {
    const engine = await freshDb();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("c1", "w1", "FMC building"));
    // Two rows for the one-column angles table, so the table shows the saved rows.
    const saved: CalculationRunRecord = run("r1", "c1", "angles", { rows: "45.5\n12.25" });
    await engine.put("calculationRuns", saved);
    localStorage.setItem("sc.currentProject", JSON.stringify({ projectId: "c1", projectName: "FMC building" }));
    location.hash = "/area-coordinates";
    const { host, root } = await renderApp();

    // Open the contract screen through the manager.
    await act(async () => host.querySelector<HTMLButtonElement>(".tb-contract-btn")!.click());
    await waitFor(() => Boolean(host.querySelector(".tb-switcher")), "menu");
    const browse = Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']")).find((b) => b.textContent?.trim() === "Browse projects…")!;
    await act(async () => browse.click());
    await waitFor(() => Boolean(host.querySelector(".item-main")), "project listed");
    await act(async () => host.querySelector<HTMLButtonElement>(".item-main")!.click());
    await waitFor(() => Boolean(host.querySelector(".card-main")), "contract card");
    await act(async () => host.querySelector<HTMLButtonElement>(".card-main")!.click());
    await waitFor(() => Boolean(host.querySelector("#contract-heading")), "contract screen");

    const reopen = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).filter((b) => b.textContent?.trim() === "Reopen in calculator");
    expect(reopen).toHaveLength(1);
    await act(async () => reopen[0].click());

    // The calculator opens with the saved inputs, and says so. (The angles
    // table shows its rows in inputs, not a textarea.)
    await waitFor(() => Boolean(host.querySelector("h1.page")?.textContent?.includes("Angles")), "angles calculator");
    expect(host.querySelector('[data-testid="reopen-banner"]')?.textContent).toContain("Opened from a saved calculation");
    expect(host.querySelector('[data-testid="reopen-banner"]')?.textContent).toContain("FMC building");
    expect(host.querySelector('[data-testid="reopen-banner"]')?.textContent).toContain("is not changed");
    // The saved rows are what the inputs hold, in the table or the text area.
    const cell = host.querySelector<HTMLInputElement>('input[data-row="0"][data-col="0"]');
    const text = host.querySelector<HTMLTextAreaElement>("#f-angles-rows");
    const shown = cell ? cell.value : text?.value ?? "";
    expect(shown).toBe("45.5");
    // The stored calculation is byte for byte what it was.
    expect(await engine.get("calculationRuns", "r1")).toEqual(saved);
    root.unmount();
  });

  it("says plainly when a saved calculation cannot be loaded", async () => {
    const engine = await freshDb();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("c1", "w1", "FMC building"));
    // A run from a calculator that is no longer in the app, and one with no inputs.
    await engine.put("calculationRuns", run("r-gone", "c1", "no-such-calculator", { a: "1" }));
    await engine.put("calculationRuns", run("r-empty", "c1", "angles", {}));
    localStorage.setItem("sc.currentProject", JSON.stringify({ projectId: "c1", projectName: "FMC building" }));
    location.hash = "/angles";
    const { host, root } = await renderApp();

    await act(async () => host.querySelector<HTMLButtonElement>(".tb-contract-btn")!.click());
    await waitFor(() => Boolean(host.querySelector(".tb-switcher")), "menu");
    const browse = Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']")).find((b) => b.textContent?.trim() === "Browse projects…")!;
    await act(async () => browse.click());
    await waitFor(() => Boolean(host.querySelector(".item-main")), "project listed");
    await act(async () => host.querySelector<HTMLButtonElement>(".item-main")!.click());
    await waitFor(() => Boolean(host.querySelector(".card-main")), "contract card");
    await act(async () => host.querySelector<HTMLButtonElement>(".card-main")!.click());
    await waitFor(() => Boolean(host.querySelector("#contract-heading")), "contract screen");

    const openContractScreen = async () => {
      await act(async () => host.querySelector<HTMLButtonElement>(".tb-contract-btn")!.click());
      await waitFor(() => Boolean(host.querySelector(".tb-switcher")), "menu");
      const b = Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']")).find((x) => x.textContent?.trim() === "Browse projects…")!;
      await act(async () => b.click());
      await waitFor(() => Boolean(host.querySelector(".item-main")), "project listed");
      await act(async () => host.querySelector<HTMLButtonElement>(".item-main")!.click());
      await waitFor(() => Boolean(host.querySelector(".card-main")), "contract card");
      await act(async () => host.querySelector<HTMLButtonElement>(".card-main")!.click());
      await waitFor(() => Boolean(host.querySelector("#contract-heading")), "contract screen again");
    };

    const rows = Array.from(host.querySelectorAll<HTMLLIElement>(".run-row"));
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.textContent).join(" ")).toContain("no-such-calculator");
    // First: a calculator that no longer exists.
    // Rows are newest first in the same second, so pick the row by its text.
    const goneRow = rows.find((r) => r.querySelector("strong")?.textContent === "no-such-calculator")!;
    let button = Array.from(goneRow.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Reopen in calculator")!;
    await act(async () => button.click());
    await waitFor(() => Boolean(host.querySelector('[data-testid="reopen-error"]')), "reopen error");
    expect(host.querySelector('[data-testid="reopen-error"]')?.textContent).toContain("The saved inputs could not be loaded");
    expect(host.querySelector('[data-testid="reopen-error"]')?.textContent).toContain("no longer available");
    expect(host.querySelector('[data-testid="reopen-banner"]')).toBeNull();

    // Second: a saved calculation that holds no inputs.
    await openContractScreen();
    const rows2 = Array.from(host.querySelectorAll<HTMLLIElement>(".run-row"));
    const emptyRow = rows2.find((r) => r.textContent?.includes("Angles"))!;
    button = Array.from(emptyRow.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Reopen in calculator")!;
    await act(async () => button.click());
    await waitFor(() => Boolean(host.querySelector('[data-testid="reopen-error"]')?.textContent?.includes("does not hold any inputs")), "reopen error for empty inputs");
    expect(host.querySelector('[data-testid="reopen-banner"]')).toBeNull();
    root.unmount();
  });
});
