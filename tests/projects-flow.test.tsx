// @vitest-environment jsdom
// The app shell with the simplified vocabulary: the top bar shows the current
// contract with a way to switch, a calculator with no contract is "Not saved to
// a contract" and offers Save, and the first Save opens the guided two-step
// flow, then returns to the calculation and saves it. Old stored records load
// unchanged.
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import "fake-indexeddb/auto";
import App from "../src/App";
import { SCHEMA_VERSION, type CalculationRunRecord, type ProjectRecord, type WorkPackageRecord, type WorkspaceRecord } from "../src/domain/models";
import { openStorage } from "../src/storage/engine";
import { DEFAULT_WORK_PACKAGE_NOTES } from "../src/storage/tree";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DB = "geocalc";

async function freshDb() {
  const engine = await openStorage();
  for (const store of ["workspaces", "projects", "workPackages", "datasets", "calculationRuns", "meta"] as const) {
    await engine.clear(store);
  }
  return engine;
}

async function deleteDb() {
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB);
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

async function render() {
  window.scrollTo = () => undefined;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(<App />));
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

const clickButton = async (rootEl: ParentNode, text: string) => {
  const matches = Array.from(rootEl.querySelectorAll<HTMLButtonElement>("button")).filter((b) => b.textContent?.trim() === text);
  const button = matches[matches.length - 1];
  expect(button, text).toBeTruthy();
  await act(async () => button!.click());
};

const setInput = async (el: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const banned = /workspace|work package|workpackage|folder|\bjobs?\b/i;

const t = "2026-12-13T09:00:00.000Z";

describe("app with the simplified vocabulary", () => {
  it("shows a calculator with no contract as Not saved to a contract, and the top bar shows no contract open", async () => {
    await freshDb();
    location.hash = "/angles";
    const { host, root } = await render();
    expect(host.textContent).toContain("Not saved to a contract");
    // One top-bar control: it reads "Projects" when nothing is open.
    const control = host.querySelector("[aria-label='Project and contract']");
    expect(control).toBeTruthy();
    expect(control?.textContent).toContain("Projects");
    expect(host.querySelector(".tb-control-label")?.textContent).toBe("Projects");
    // No retired word anywhere in the chrome.
    expect(host.querySelector(".topbar")?.textContent).not.toMatch(banned);
    expect(host.querySelector(".save-bar")?.textContent).not.toMatch(banned);
    // The top bar has no separate Projects button and no Saved inputs button.
    const navSheet = Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-actions button")).map((b) => b.textContent);
    expect(navSheet).toEqual(["Workflows", "Settings"]);
    expect(navSheet.join(" ")).not.toMatch(banned);
    root.unmount();
  });

  it("first Save with no contract opens the two-step flow, creates Project then Contract, returns and saves", async () => {
    const engine = await freshDb();
    location.hash = "/angles";
    const { host, root } = await render();

    await clickButton(host.querySelector(".save-bar")!, "Save");
    await waitFor(() => Boolean(host.querySelector("#gs-project")), "guided step 1");
    expect(document.body.textContent).toContain("Step 1 of 2: create a Project");
    await setInput(host.querySelector<HTMLInputElement>("#gs-project")!, "Yola Complete");
    await clickButton(host, "Create project");
    await waitFor(() => Boolean(host.querySelector("#gs-contract")), "guided step 2");
    expect(document.body.textContent).toContain("Step 2 of 2: create the first Contract inside it");
    await setInput(host.querySelector<HTMLInputElement>("#gs-contract")!, "FMC building");
    await clickButton(host, "Create contract and save");

    // Back on the calculation, now saved into the new contract.
    await waitFor(() => Boolean(host.querySelector(".tb-control-label")?.textContent?.includes("FMC building")), "top bar contract");
    expect(host.textContent).toContain("Saved to contract");
    expect(host.querySelector(".save-bar")?.textContent).toContain("FMC building");

    const workspaces = await engine.getAll<WorkspaceRecord>("workspaces");
    const contracts = await engine.getAll<ProjectRecord>("projects");
    const packages = await engine.getAll<WorkPackageRecord>("workPackages");
    const runs = await engine.getAll<CalculationRunRecord>("calculationRuns");
    expect(workspaces.map((w) => w.name)).toEqual(["Yola Complete"]);
    expect(contracts.map((c) => c.name)).toEqual(["FMC building"]);
    expect(contracts[0].workspaceId).toBe(workspaces[0].id);
    // The run went into a default hidden work package automatically.
    expect(runs).toHaveLength(1);
    expect((runs[0] as { workPackageId?: string }).workPackageId).toBe(packages[0].id);
    expect(packages[0].notes).toBe(DEFAULT_WORK_PACKAGE_NOTES);
    expect(runs[0].calculatorId).toBe("angles");
    root.unmount();
  });

  it("shows Project · Contract in the one top-bar control and switches to another contract from it", async () => {
    const engine = await freshDb();
    await engine.put<WorkspaceRecord>("workspaces", {
      schemaVersion: SCHEMA_VERSION, kind: "workspace", id: "w1", name: "Yola Complete", archived: false, createdAt: t, updatedAt: t,
    });
    await engine.put<ProjectRecord>("projects", {
      schemaVersion: SCHEMA_VERSION, kind: "project", id: "c1", workspaceId: "w1", name: "FMC building", description: "",
      status: "active", settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 }, createdAt: t, updatedAt: t,
    });
    await engine.put<ProjectRecord>("projects", {
      schemaVersion: SCHEMA_VERSION, kind: "project", id: "c2", workspaceId: "w1", name: "Second site", description: "",
      status: "active", settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 }, createdAt: t, updatedAt: t,
    });
    location.hash = "/angles";
    const { host, root } = await render();

    // The dropdown lists recent projects; clicking a project opens its contract list.
    await act(async () => host.querySelector<HTMLButtonElement>(".tb-contract-btn")!.click());
    await waitFor(() => Boolean(host.querySelector(".tb-switcher")), "switcher");
    const menu = host.querySelector(".tb-switcher")!;
    expect(menu.textContent).toContain("Recent projects");
    expect(menu.textContent).toContain("Yola Complete");
    expect(menu.textContent).toContain("Browse projects…");
    expect(menu.textContent).not.toMatch(banned);
    const projectItem = Array.from(menu.querySelectorAll<HTMLButtonElement>("[role='menuitem']")).find((b) => b.textContent?.includes("Yola Complete"))!;
    await act(async () => projectItem.click());
    await waitFor(() => Boolean(Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']")).find((b) => b.textContent?.includes("FMC building"))), "contract list");
    const item = Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']")).find((b) => b.textContent?.includes("FMC building"))!;
    await act(async () => item.click());
    // Choosing a contract makes it current and closes the menu.
    expect(host.querySelector(".tb-switcher")).toBeNull();
    expect(host.querySelector(".tb-control-label")?.textContent).toBe("Yola Complete · FMC building");
    expect(host.querySelector(".save-bar")?.textContent).toContain("FMC building");
    // Switching to another contract from the same menu: the current project opens expanded.
    await act(async () => host.querySelector<HTMLButtonElement>(".tb-contract-btn")!.click());
    await waitFor(() => Boolean(Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']")).find((b) => b.textContent?.includes("Second site"))), "second contract");
    const other = Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']")).find((b) => b.textContent?.includes("Second site"))!;
    await act(async () => other.click());
    expect(host.querySelector(".tb-control-label")?.textContent).toBe("Yola Complete · Second site");
    root.unmount();
  });

  it("loads old stored records unchanged: a legacy workspace, project, work package and run still appear and work", async () => {
    const engine = await freshDb();
    // Old records exactly as an earlier version wrote them.
    const oldWs: WorkspaceRecord = {
      schemaVersion: SCHEMA_VERSION, kind: "workspace", id: "old-ws", name: "Yola Survey Office", archived: false, createdAt: t, updatedAt: t,
    };
    const oldProject: ProjectRecord = {
      schemaVersion: SCHEMA_VERSION, kind: "project", id: "old-pr", workspaceId: "old-ws", name: "FMC building",
      description: "Legacy description", status: "active", settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 }, createdAt: t, updatedAt: t,
    };
    const oldWp: WorkPackageRecord = {
      schemaVersion: SCHEMA_VERSION, kind: "workPackage", id: "old-wp", projectId: "old-pr", name: "Levelling",
      discipline: "Levelling", notes: "", createdAt: t, updatedAt: t,
    };
    const oldRun: CalculationRunRecord = {
      schemaVersion: SCHEMA_VERSION, kind: "calculationRun", id: "old-run", projectId: "old-pr", workPackageId: "old-wp",
      calculatorId: "traverse", calculatorVersion: 1, inputs: { rows: "A" }, resultSummary: "Old result", warnings: [],
      method: "Bowditch adjustment", appVersion: "1.9.0", createdAt: t, updatedAt: t,
    };
    await engine.put("workspaces", oldWs);
    await engine.put("projects", oldProject);
    await engine.put("workPackages", oldWp);
    await engine.put("calculationRuns", oldRun);
    localStorage.setItem("sc.currentProject", JSON.stringify({ projectId: "old-pr", projectName: "FMC building", workPackageId: "old-wp", workPackageName: "Levelling" }));

    location.hash = "/angles";
    const { host, root } = await render();
    // The old current contract loads as the current contract, and its hidden
    // stored level is never shown.
    await waitFor(() => Boolean(host.querySelector(".tb-control-label")?.textContent?.includes("FMC building")), "old contract in top bar");
    expect(host.querySelector(".topbar")?.textContent).not.toMatch(banned);
    expect(host.querySelector(".save-bar")?.textContent).toContain("FMC building");
    expect(host.querySelector(".save-bar")?.textContent).not.toMatch(banned);

    // Open the Projects screen from the menu: old project and its contract are found.
    await act(async () => host.querySelector<HTMLButtonElement>(".tb-contract-btn")!.click());
    const browse = Array.from(host.querySelectorAll<HTMLButtonElement>(".tb-switcher [role='menuitem']")).find((b) => b.textContent?.trim() === "Browse projects…")!;
    await act(async () => browse.click());
    await waitFor(() => Boolean(host.querySelector(".item-main")), "old project listed");
    expect(host.querySelector(".item-main")?.textContent).toContain("Yola Survey Office");
    expect(host.textContent).not.toMatch(banned);
    await act(async () => host.querySelector<HTMLButtonElement>(".item-main")!.click());
    await waitFor(() => Boolean(host.querySelector(".contract-card")), "old contract card");
    expect(host.querySelector(".contract-card")?.textContent).toContain("FMC building");
    expect(host.querySelector(".contract-card")?.textContent).toContain("1 saved calculations");
    await act(async () => host.querySelector<HTMLButtonElement>(".card-main")!.click());
    await waitFor(() => Boolean(host.querySelector("#contract-heading")), "old contract screen");
    expect(host.textContent).toContain("Old result");
    expect(host.textContent).toContain("Bowditch adjustment");

    // Nothing stored was changed by simply opening the screens.
    expect(await engine.get("workspaces", "old-ws")).toEqual(oldWs);
    expect(await engine.get("projects", "old-pr")).toEqual(oldProject);
    expect(await engine.get("workPackages", "old-wp")).toEqual(oldWp);
    expect(await engine.get("calculationRuns", "old-run")).toEqual(oldRun);
    root.unmount();
  });
});
