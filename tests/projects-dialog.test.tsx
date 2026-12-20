// @vitest-environment jsdom
// The simplified Projects screens. Words come from one label map: a Project is
// the big level and a Contract the smaller level. The stored records, the
// package format and old data are unchanged; nothing shown says workspace,
// work package, folder or job.
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactElement } from "react";
import { ProjectsDialog, LAST_EXPORT_KEY } from "../src/ui/ProjectsDialog";
import { GuidedSaveDialog } from "../src/ui/GuidedSave";
import { CalculatorView } from "../src/ui/CalculatorView";
import { LABELS, allLabelText } from "../src/ui/labels";
import { createMemoryEngine } from "../src/storage/engine";
import {
  DEFAULT_WORK_PACKAGE_NOTES,
  deleteContract,
  deleteProject,
  duplicateContract,
  duplicateProject,
  ensureDefaultWorkPackage,
} from "../src/storage/tree";
import { SCHEMA_VERSION, type CalculationRunRecord, type DatasetRecord, type ProjectRecord, type WorkPackageRecord, type WorkspaceRecord } from "../src/domain/models";
import { byId } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  localStorage.clear();
  document.body.innerHTML = "";
});

const t = "2026-12-13T09:00:00.000Z";
const ws = (id: string, name: string, archived = false): WorkspaceRecord => ({
  schemaVersion: SCHEMA_VERSION, kind: "workspace", id, name, archived, createdAt: t, updatedAt: t,
});
const pr = (id: string, workspaceId: string, name: string, status: "active" | "archived" = "active", updatedAt = t): ProjectRecord => ({
  schemaVersion: SCHEMA_VERSION, kind: "project", id, workspaceId, name, description: "", status,
  settings: { lengthUnit: "m", angleFormat: "dms", decimals: 3 }, createdAt: t, updatedAt,
});
const wp = (id: string, projectId: string, name = "Levelling"): WorkPackageRecord => ({
  schemaVersion: SCHEMA_VERSION, kind: "workPackage", id, projectId, name, discipline: "Levelling", notes: "", createdAt: t, updatedAt: t,
});
const run = (id: string, projectId: string, calculatorId: string, method: string, workPackageId?: string): CalculationRunRecord => ({
  schemaVersion: SCHEMA_VERSION, kind: "calculationRun", id, projectId, ...(workPackageId ? { workPackageId } : {}),
  calculatorId, calculatorVersion: 1, inputs: { a: "1" }, resultSummary: `${method} summary`, warnings: [], method,
  evidence: "source-identified", appVersion: "2.0.0-dev", createdAt: t, updatedAt: t,
});
const ds = (id: string, projectId: string): DatasetRecord => ({
  schemaVersion: SCHEMA_VERSION, kind: "dataset", id, projectId, name: "level-book", fileName: "level-book.csv",
  sha256: "a".repeat(64), rows: [["A", "1"]], createdAt: t, updatedAt: t,
});

async function render(ui: ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(ui));
  return { host, root };
}

async function click(host: ParentNode, text: string) {
  // Last match in document order: a nested step panel comes after the dialog body.
  const matches = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).filter((b) => b.textContent?.trim() === text);
  const button = matches[matches.length - 1];
  expect(button, text).toBeTruthy();
  await act(async () => button!.click());
}

async function clickLabel(host: ParentNode, label: string) {
  const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  expect(button, label).toBeTruthy();
  await act(async () => button!.click());
}

async function type(host: ParentNode, label: string, value: string) {
  const input = Array.from(host.querySelectorAll<HTMLInputElement>("input")).find((i) => i.getAttribute("aria-label") === label);
  expect(input, label).toBeTruthy();
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function waitFor(check: () => boolean, what: string) {
  const start = Date.now();
  while (Date.now() - start < 3000) {
    if (check()) return;
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const banned = /workspace|work package|workpackage|folder|\bjobs?\b/i;

describe("labels", () => {
  it("defines Project and Contract in one place and never uses retired words", () => {
    expect(LABELS.project.one).toBe("Project");
    expect(LABELS.contract.one).toBe("Contract");
    expect(LABELS.notSaved).toBe("Not saved to a contract");
    for (const text of allLabelText()) expect(text, text).not.toMatch(banned);
    expect(LABELS.levelsHint).toContain("Project is the whole undertaking");
    expect(LABELS.levelsHint).toContain("Contract is a piece of work within it");
  });
});

describe("projects and contracts screens", () => {
  it("lists projects with one New project button; projects and contracts are never on one screen", async () => {
    const engine = createMemoryEngine();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("p1", "w1", "FMC building"));
    const { host } = await render(<ProjectsDialog onClose={() => undefined} engineFactory={async () => engine} />);
    await waitFor(() => Boolean(host.textContent?.includes("Yola Complete")), "projects list");

    expect(host.textContent).not.toMatch(banned);
    expect(host.querySelectorAll("button").length).toBeGreaterThan(0);
    // One New project button, and no New contract button on the Projects screen.
    const newButtons = Array.from(host.querySelectorAll("button")).filter((b) => b.textContent?.trim() === "New project");
    expect(newButtons).toHaveLength(1);
    expect(Array.from(host.querySelectorAll("button")).some((b) => b.textContent?.trim() === "New contract")).toBe(false);
    // The projects screen does not list contracts.
    expect(host.querySelector(".item-list")?.textContent).not.toContain("FMC building");
    expect(host.textContent).toContain(LABELS.levelsHint);

    // Open the Project screen: its contracts as cards, one New contract button.
    await act(async () => host.querySelector<HTMLButtonElement>(".item-main")!.click());
    await waitFor(() => Boolean(host.textContent?.includes("FMC building")), "contracts cards");
    const newContract = Array.from(host.querySelectorAll("button")).filter((b) => b.textContent?.trim() === "New contract");
    expect(newContract).toHaveLength(1);
    expect(Array.from(host.querySelectorAll("button")).some((b) => b.textContent?.trim() === "New project")).toBe(false);
    // A contract card shows name, last activity and number of saved calculations.
    const card = host.querySelector(".contract-card")!.textContent ?? "";
    expect(card).toContain("FMC building");
    expect(card).toContain("Last activity");
    expect(card).toContain("0 saved calculations");
    // Breadcrumbs: Projects / Yola Complete
    expect(host.querySelector(".breadcrumbs")?.textContent).toContain("Projects");
    expect(host.querySelector(".breadcrumbs")?.textContent).toContain("Yola Complete");
    // Quick project switcher is present even with one project.
    expect(host.querySelector("#quick-project-switch")).toBeTruthy();
  });

  it("shows the contract screen: saved calculations with method filter tabs (only present methods), data files and reports", async () => {
    const engine = createMemoryEngine();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("p1", "w1", "FMC building"));
    await engine.put<WorkPackageRecord>("workPackages", wp("wp1", "p1"));
    await engine.put<CalculationRunRecord>("calculationRuns", run("r1", "p1", "traverse", "Bowditch adjustment", "wp1"));
    await engine.put<CalculationRunRecord>("calculationRuns", run("r2", "p1", "level-book", "Rise and fall", "wp1"));
    await engine.put<DatasetRecord>("datasets", ds("d1", "p1"));

    const { host } = await render(<ProjectsDialog onClose={() => undefined} engineFactory={async () => engine} />);
    await waitFor(() => Boolean(host.textContent?.includes("Yola Complete")), "projects");
    await act(async () => host.querySelector<HTMLButtonElement>(".item-main")!.click());
    await waitFor(() => Boolean(host.querySelector(".card-main")), "contract card");
    await act(async () => host.querySelector<HTMLButtonElement>(".card-main")!.click());
    await waitFor(() => Boolean(host.querySelector("#contract-heading")), "contract screen");

    expect(host.textContent).not.toMatch(banned);
    // Breadcrumbs: Projects / Yola Complete / FMC building
    const crumbs = host.querySelector(".breadcrumbs")?.textContent ?? "";
    expect(crumbs).toContain("Projects");
    expect(crumbs).toContain("Yola Complete");
    expect(crumbs).toContain("FMC building");
    expect(crumbs.indexOf("Projects")).toBeLessThan(crumbs.indexOf("Yola Complete"));
    expect(crumbs.indexOf("Yola Complete")).toBeLessThan(crumbs.indexOf("FMC building"));

    // Filter tabs: All plus only the methods present.
    const tabs = Array.from(host.querySelectorAll<HTMLButtonElement>(".filter-tabs button"));
    expect(tabs.map((b) => b.textContent)).toEqual([
      "All (2)",
      "Bowditch adjustment (1)",
      "Rise and fall (1)",
    ]);
    await act(async () => tabs[1].click());
    expect(host.querySelector(".runs-list")?.textContent).toContain("Bowditch adjustment");
    expect(host.querySelector(".runs-list")?.textContent).not.toContain("Rise and fall");
    // Data files and reports.
    expect(host.textContent).toContain("Data files (1)");
    expect(host.textContent).toContain("level-book.csv");
    expect(host.textContent).toContain("Reports");
    expect(Array.from(host.querySelectorAll("button")).some((b) => b.textContent?.trim() === "Open report")).toBe(true);
  });

  it("has one ⋯ menu per project and per contract with Rename, Duplicate, Archive, Export, Delete", async () => {
    const engine = createMemoryEngine();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("p1", "w1", "FMC building"));
    const { host } = await render(<ProjectsDialog onClose={() => undefined} engineFactory={async () => engine} />);
    await waitFor(() => Boolean(host.textContent?.includes("Yola Complete")), "projects");

    await clickLabel(host, "More actions for Yola Complete");
    const items = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).map((b) => b.textContent);
    expect(items).toEqual(["Rename", "Duplicate", "Archive", "Export", "Delete"]);
    // No repeated Archive/Export/Delete buttons in the row itself: one item
    // button and one ⋯ menu button, the menu items being inside role=menu.
    const row = host.querySelector(".item-row")!;
    expect(row.querySelectorAll('button:not([role="menuitem"])').length).toBe(2);

    // Delete asks for confirmation first.
    await click(host, "Delete");
    expect(host.querySelector('[role="alertdialog"]')?.textContent).toContain("cannot be undone");
    await click(host, "Cancel");
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
    expect(await engine.getAll("workspaces")).toHaveLength(1);

    // Rename through the menu renames in place, keeping the id.
    await clickLabel(host, "More actions for Yola Complete");
    await click(host, "Rename");
    await type(host, "Project name", "Yola Office");
    await click(host, "Save");
    await waitFor(() => Boolean(host.textContent?.includes("Yola Office")), "renamed project");
    const [renamed] = await engine.getAll<WorkspaceRecord>("workspaces");
    expect(renamed.id).toBe("w1");
    expect(renamed.name).toBe("Yola Office");
  });

  it("puts Backup and Import on a separate tab with the last export date", async () => {
    const engine = createMemoryEngine();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    const { host } = await render(<ProjectsDialog onClose={() => undefined} engineFactory={async () => engine} />);
    await waitFor(() => Boolean(host.textContent?.includes("Yola Complete")), "projects");
    // The backup controls are not on the Projects tab.
    expect(host.textContent).not.toContain("Export backup file");

    const backupTab = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((b) => b.textContent?.trim() === "Backup and import")!;
    await act(async () => backupTab.click());
    expect(host.textContent).toContain("Export backup file");
    expect(host.textContent).toContain("Import backup file…");
    expect(host.querySelector('[data-testid="last-export"]')?.textContent).toContain("Never exported");

    // Export writes the backup and records the last export date.
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    let downloaded = "";
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = () => "blob:geocalc-test";
    (URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { downloaded = this.download; };
    try {
      await click(host, "Export backup file");
      await waitFor(() => Boolean(host.textContent?.includes("Exported 1 records")), "export message");
      expect(downloaded).toMatch(/^geocalc-backup-\d{4}-\d{2}-\d{2}\.json$/);
      expect(localStorage.getItem(LAST_EXPORT_KEY)).toBeTruthy();
      expect(host.querySelector('[data-testid="last-export"]')?.textContent).not.toContain("Never exported");
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      HTMLAnchorElement.prototype.click = origClick;
    }
  });

  it("imports an old backup file unchanged and shows its records", async () => {
    const engine = createMemoryEngine();
    const { host } = await render(<ProjectsDialog onClose={() => undefined} engineFactory={async () => engine} />);
    await waitFor(() => Boolean(host.querySelector('[role="tablist"]')), "dialog");
    const backupTab = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((b) => b.textContent?.trim() === "Backup and import")!;
    await act(async () => backupTab.click());

    const pkg = {
      format: "geocalc-package", version: 1, exportedAt: t, appVersion: "2.0.0",
      workspaces: [ws("ws-old", "Old office")],
      projects: [pr("pr-old", "ws-old", "Old contract")],
      workPackages: [wp("wp-old", "pr-old")],
      datasets: [],
      calculationRuns: [run("run-old", "pr-old", "traverse", "Bowditch adjustment", "wp-old")],
    };
    await act(async () => {
      const input = host.querySelector<HTMLInputElement>('input[aria-label="Backup file to import"]')!;
      const file = new File([JSON.stringify(pkg)], "backup.json", { type: "application/json" });
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitFor(() => Boolean(host.textContent?.includes("Imported 4 records")), "import message");
    // Unchanged records stay exactly as stored, including the hidden stored level.
    expect(await engine.get("workspaces", "ws-old")).toEqual(ws("ws-old", "Old office"));
    expect(await engine.get("projects", "pr-old")).toEqual(pr("pr-old", "ws-old", "Old contract"));
    expect(await engine.get("workPackages", "wp-old")).toEqual(wp("wp-old", "pr-old"));
    expect(await engine.get("calculationRuns", "run-old")).toEqual(run("run-old", "pr-old", "traverse", "Bowditch adjustment", "wp-old"));

    // The imported records appear in the new screens without any retired words.
    const projectsTab = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((b) => b.textContent?.trim() === "Projects")!;
    await act(async () => projectsTab.click());
    await waitFor(() => Boolean(host.textContent?.includes("Old office")), "imported project");
    expect(host.textContent).not.toMatch(banned);
  });

  it("warns plainly when storage is not persistent", async () => {
    const { host } = await render(<ProjectsDialog onClose={() => undefined} engineFactory={async () => createMemoryEngine()} />);
    await waitFor(() => Boolean(host.textContent?.includes("held in memory for this session only")), "memory warning");
    expect(host.textContent).not.toMatch(banned);
  });

  it("opens a contract and sets it as the current one", async () => {
    const engine = createMemoryEngine();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("p1", "w1", "FMC building"));
    const opened: [string, string][] = [];
    const { host } = await render(
      <ProjectsDialog onClose={() => undefined} engineFactory={async () => engine} onOpenContract={(p, c) => opened.push([p.name, c.name])} />,
    );
    await waitFor(() => Boolean(host.textContent?.includes("Yola Complete")), "projects");
    await act(async () => host.querySelector<HTMLButtonElement>(".item-main")!.click());
    await waitFor(() => Boolean(host.querySelector(".card-main")), "contract card");
    await act(async () => host.querySelector<HTMLButtonElement>(".card-main")!.click());
    expect(opened).toEqual([["Yola Complete", "FMC building"]]);
  });
});

describe("delete confirmation shows what will go and offers a backup first", () => {
  it("counts the contracts, saved calculations and data files of a project and a contract", async () => {
    const engine = createMemoryEngine();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("p1", "w1", "FMC building"));
    await engine.put<ProjectRecord>("projects", pr("p2", "w1", "Garki road"));
    await engine.put<WorkPackageRecord>("workPackages", wp("wp1", "p1"));
    await engine.put<WorkPackageRecord>("workPackages", wp("wp2", "p2"));
    await engine.put<CalculationRunRecord>("calculationRuns", run("r1", "p1", "traverse", "Bowditch adjustment", "wp1"));
    await engine.put<CalculationRunRecord>("calculationRuns", run("r2", "p1", "traverse", "Bowditch adjustment", "wp1"));
    await engine.put<CalculationRunRecord>("calculationRuns", run("r3", "p2", "level", "Rise and fall", "wp2"));
    await engine.put<DatasetRecord>("datasets", ds("d1", "p1"));
    await engine.put<DatasetRecord>("datasets", ds("d2", "p2"));

    const { host } = await render(<ProjectsDialog onClose={() => undefined} engineFactory={async () => engine} />);
    await waitFor(() => Boolean(host.textContent?.includes("Yola Complete")), "projects");

    // Project menu: two contracts, three saved calculations, two data files.
    await clickLabel(host, "More actions for Yola Complete");
    await click(host, "Delete");
    const counts = host.querySelector('[data-testid="delete-counts"]')!;
    expect(counts.textContent).toContain("2 contracts");
    expect(counts.textContent).toContain("3 saved calculations");
    expect(counts.textContent).toContain("2 data files");
    expect(host.querySelector('[role="alertdialog"]')?.textContent).not.toMatch(banned);
    await click(host, "Cancel");

    // Contract screen menu: its saved calculations and data files, no contract count.
    await act(async () => host.querySelector<HTMLButtonElement>(".item-main")!.click());
    await waitFor(() => Boolean(host.querySelector(".card-main")), "contract card");
    await act(async () => host.querySelector<HTMLButtonElement>(".card-main")!.click());
    await waitFor(() => Boolean(host.querySelector("#contract-heading")), "contract screen");
    await clickLabel(host, "More actions for FMC building");
    await click(host, "Delete");
    const contractCounts = host.querySelector('[data-testid="delete-counts"]')!;
    expect(contractCounts.textContent).toContain("2 saved calculations");
    expect(contractCounts.textContent).not.toContain("contract");
    expect(contractCounts.textContent).toContain("1 data file");
    expect(contractCounts.textContent).not.toContain("data files");
  });

  it("exports a backup first without deleting anything, then deletes on confirmation", async () => {
    const engine = createMemoryEngine();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("p1", "w1", "FMC building"));
    await engine.put<WorkPackageRecord>("workPackages", wp("wp1", "p1"));
    await engine.put<CalculationRunRecord>("calculationRuns", run("r1", "p1", "traverse", "Bowditch adjustment", "wp1"));
    await engine.put<DatasetRecord>("datasets", ds("d1", "p1"));
    const { host } = await render(<ProjectsDialog onClose={() => undefined} engineFactory={async () => engine} />);
    await waitFor(() => Boolean(host.textContent?.includes("Yola Complete")), "projects");

    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    let downloaded = "";
    let body = "";
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) => {
      void b.text().then((t) => { body = t; });
      return "blob:geocalc-test";
    };
    (URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { downloaded = this.download; };
    try {
      await clickLabel(host, "More actions for Yola Complete");
      await click(host, "Delete");
      expect(host.querySelector('[role="alertdialog"]')?.textContent).toContain("Export a backup first");

      await click(host, "Export a backup first");
      await waitFor(() => Boolean(host.querySelector('[data-testid="delete-export-note"]')), "export note");
      expect(downloaded).toMatch(/\.json$/);
      expect(host.querySelector('[data-testid="delete-export-note"]')?.textContent).toContain(downloaded);
      // Nothing has been deleted yet.
      expect(await engine.getAll("workspaces")).toHaveLength(1);
      expect(await engine.getAll("projects")).toHaveLength(1);
      expect(await engine.getAll("calculationRuns")).toHaveLength(1);
      expect(await engine.getAll("datasets")).toHaveLength(1);

      // The exported file is a package that can be imported again unchanged.
      await waitFor(() => body.length > 0, "file body");
      const parsed = JSON.parse(body);
      expect(parsed.format).toBe("geocalc-package");
      expect(parsed.workspaces).toHaveLength(1);
      expect(parsed.projects).toHaveLength(1);
      expect(parsed.calculationRuns).toHaveLength(1);
      expect(parsed.datasets).toHaveLength(1);

      // Delete only happens when the user confirms it.
      await click(host, "Delete project");
      await waitFor(async () => (await engine.getAll("workspaces")).length === 0, "deleted");
      expect(await engine.getAll("projects")).toHaveLength(0);
      expect(await engine.getAll("calculationRuns")).toHaveLength(0);
      expect(await engine.getAll("datasets")).toHaveLength(0);
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      HTMLAnchorElement.prototype.click = origClick;
    }
  });
});

describe("guided two-step flow", () => {
  it("creates a Project, then the first Contract inside it, then hands back to save", async () => {
    const engine = createMemoryEngine();
    const created: [string, string, string][] = [];
    const { host } = await render(
      <GuidedSaveDialog onClose={() => undefined} engineFactory={async () => engine} onCreated={(p, c) => { created.push([p.id, p.name, c.name]); }} />,
    );
    expect(host.textContent).toContain("Step 1 of 2");
    expect(host.textContent).toContain("Step 2 of 2");
    // Step 1 needs a name.
    await click(host, "Create project");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Enter a Project name");
    expect(await engine.getAll("workspaces")).toHaveLength(0);

    await type(host, "Project name", "Yola Complete");
    await click(host, "Create project");
    expect(host.textContent).toContain("Step 2 of 2: create the first Contract inside it");
    expect(host.textContent).toContain("Yola Complete");

    await type(host, "Contract name", "FMC building");
    await click(host, "Create contract and save");
    await waitFor(() => created.length === 1, "created callback");
    const workspaces = await engine.getAll<WorkspaceRecord>("workspaces");
    const contracts = await engine.getAll<ProjectRecord>("projects");
    expect(workspaces).toHaveLength(1);
    expect(workspaces[0].name).toBe("Yola Complete");
    expect(contracts).toHaveLength(1);
    expect(contracts[0].workspaceId).toBe(workspaces[0].id);
    expect(contracts[0].name).toBe("FMC building");
    expect(created[0]).toEqual([workspaces[0].id, "Yola Complete", "FMC building"]);
  });
});

describe("default hidden work package on save", () => {
  it("creates one hidden default work package per contract and reuses it", async () => {
    const engine = createMemoryEngine();
    const first = await ensureDefaultWorkPackage(engine, "c1");
    const second = await ensureDefaultWorkPackage(engine, "c1");
    expect(second.id).toBe(first.id);
    expect(first.notes).toBe(DEFAULT_WORK_PACKAGE_NOTES);
    expect(first.name).toBe("Default");
    const other = await ensureDefaultWorkPackage(engine, "c2");
    expect(other.id).not.toBe(first.id);
    // Existing work packages of the contract are left untouched.
    expect((await engine.getAll<WorkPackageRecord>("workPackages")).filter((w) => w.projectId === "c1")).toHaveLength(1);
  });

  it("saves a calculation into the default hidden work package automatically", async () => {
    const engine = createMemoryEngine();
    const calc = byId("angles")!;
    const ctx = { dec: 3, angle: "dms" as const, f: (n: number) => n.toFixed(3), ang: (d: number) => formatAngle(d, "dms", 3) };
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <CalculatorView
          calc={calc}
          values={{ ...calc.example }}
          setValues={() => undefined}
          ctx={ctx}
          fav={false}
          toggleFav={() => undefined}
          contract={{ projectId: "c1", projectName: "FMC building" }}
          onRunSaved={async (record) => {
            const hidden = await ensureDefaultWorkPackage(engine, record.projectId);
            await engine.put("calculationRuns", { ...record, workPackageId: hidden.id });
          }}
        />,
      ),
    );
    expect(host.textContent).toContain("Saved to contract");
    expect(host.textContent).toContain("FMC building");
    const save = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Save");
    expect(save).toBeTruthy();
    await act(async () => save!.click());
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const packages = await engine.getAll<WorkPackageRecord>("workPackages");
    expect(packages).toHaveLength(1);
    expect(packages[0].notes).toBe(DEFAULT_WORK_PACKAGE_NOTES);
    const runs = await engine.getAll<CalculationRunRecord>("calculationRuns");
    expect(runs).toHaveLength(1);
    expect(runs[0].workPackageId).toBe(packages[0].id);
    root.unmount();
  });
});

describe("duplicate and delete keep the stored shape", () => {
  it("duplicates a contract with its work packages, data files and runs under new ids", async () => {
    const engine = createMemoryEngine();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("p1", "w1", "FMC building"));
    await engine.put<WorkPackageRecord>("workPackages", wp("wp1", "p1"));
    await engine.put<DatasetRecord>("datasets", { ...ds("d1", "p1"), workPackageId: "wp1" });
    await engine.put<CalculationRunRecord>("calculationRuns", { ...run("r1", "p1", "traverse", "Bowditch adjustment", "wp1"), sourceDatasetIds: ["d1"], sourceDatasetHashes: { d1: "a".repeat(64) } });

    const copy = await duplicateContract(engine, "p1");
    expect(copy?.name).toBe("FMC building (copy)");
    expect(copy?.workspaceId).toBe("w1");
    expect(copy?.id).not.toBe("p1");
    const packages = await engine.getAll<WorkPackageRecord>("workPackages");
    expect(packages.filter((w) => w.projectId === copy!.id)).toHaveLength(1);
    const runs = await engine.getAll<CalculationRunRecord>("calculationRuns");
    const copiedRun = runs.find((r) => r.projectId === copy!.id)!;
    expect(copiedRun.sourceDatasetIds?.[0]).not.toBe("d1");
    const datasets = await engine.getAll<DatasetRecord>("datasets");
    const copiedDataset = datasets.find((d) => d.projectId === copy!.id)!;
    expect(copiedDataset).toBeTruthy();
    expect(copiedRun.sourceDatasetIds).toEqual([copiedDataset.id]);
    expect(copiedRun.sourceDatasetHashes).toEqual({ [copiedDataset.id]: "a".repeat(64) });
    // The original is untouched.
    expect(await engine.get("calculationRuns", "r1")).toBeTruthy();
  });

  it("duplicates a project with everything inside it", async () => {
    const engine = createMemoryEngine();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("p1", "w1", "FMC building"));
    await engine.put<WorkPackageRecord>("workPackages", wp("wp1", "p1"));
    await engine.put<CalculationRunRecord>("calculationRuns", run("r1", "p1", "traverse", "Bowditch adjustment", "wp1"));
    const copy = await duplicateProject(engine, "w1");
    expect(copy?.name).toBe("Yola Complete (copy)");
    const contracts = await engine.getAll<ProjectRecord>("projects");
    expect(contracts.filter((c) => c.workspaceId === copy!.id)).toHaveLength(1);
    const packages = await engine.getAll<WorkPackageRecord>("workPackages");
    expect(packages).toHaveLength(2);
    expect((await engine.getAll<CalculationRunRecord>("calculationRuns"))).toHaveLength(2);
  });

  it("deletes a contract or a project with all its records", async () => {
    const engine = createMemoryEngine();
    await engine.put<WorkspaceRecord>("workspaces", ws("w1", "Yola Complete"));
    await engine.put<ProjectRecord>("projects", pr("p1", "w1", "FMC building"));
    await engine.put<WorkPackageRecord>("workPackages", wp("wp1", "p1"));
    await engine.put<DatasetRecord>("datasets", { ...ds("d1", "p1"), workPackageId: "wp1" });
    await engine.put<CalculationRunRecord>("calculationRuns", run("r1", "p1", "traverse", "Bowditch adjustment", "wp1"));
    await deleteContract(engine, "p1");
    expect(await engine.getAll("projects")).toHaveLength(0);
    expect(await engine.getAll("workPackages")).toHaveLength(0);
    expect(await engine.getAll("datasets")).toHaveLength(0);
    expect(await engine.getAll("calculationRuns")).toHaveLength(0);
    // The project that held it is still there.
    expect(await engine.getAll("workspaces")).toHaveLength(1);

    await engine.put<ProjectRecord>("projects", pr("p2", "w1", "Second contract"));
    await deleteProject(engine, "w1");
    expect(await engine.getAll("workspaces")).toHaveLength(0);
    expect(await engine.getAll("projects")).toHaveLength(0);
  });
});

describe("retired words in the interface and docs", () => {
  it("never uses workspace, work package, folder or job in user-facing source strings or docs", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const banned = /workspace|work package|workpackage|folder|\bjobs?\b/i;
    // Words that are stored record identifiers, store names, props or file
    // names, never shown to a user.
    const identifiers = /^(workspaces|workspace|workPackage|workPackages|workPackageId|workspaceId|workPackageName|geocalc-workspace-|workspace-storage|\/workspaces)/;
    // Every string literal in the UI components that could reach the screen.
    const uiFiles = readdirSync("src/ui").filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"));
    for (const file of uiFiles) {
      const text = readFileSync(join("src/ui", file), "utf8");
      for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) continue;
        const strings = [...line.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`|>([^<>{}]+)</g)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4] ?? "");
        for (const str of strings) {
          if (identifiers.test(str.trim())) continue;
          // A template literal may embed a stored key in a data call.
          if (/^(workspaces|projects|workPackages|datasets|calculationRuns|meta)$/.test(str.trim())) continue;
          expect(str, `${file}: ${line.trim()}`).not.toMatch(banned);
        }
      }
    }
    // Docs and README use only Project and Contract.
    const docs = ["README.md", ...readdirSync("docs").filter((f) => f.endsWith(".md")).map((f) => join("docs", f))];
    for (const file of docs) {
      const text = readFileSync(file, "utf8");
      // Stored keys may not be written out; only the interface words are used.
      expect(text, file).not.toMatch(banned);
    }
    for (const f of readdirSync("docs/modules").filter((f) => f.endsWith(".md"))) {
      expect(readFileSync(join("docs/modules", f), "utf8"), f).not.toMatch(banned);
    }
  });
});
