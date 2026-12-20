// The simplified Projects screen.
//
// Interface words come from the central label map (./labels): a "Project" is
// stored in the existing big-level record and a "Contract" in the existing
// smaller-level record. Nothing in storage, the package format or the
// calculations is renamed, and old records load unchanged.
//
// Projects and Contracts are never on the same screen:
//   Projects screen  -> list of projects, one "New project" button
//   Project screen   -> its contracts as cards, one "New contract" button
//   Contract screen  -> saved calculations (filter tabs by method), data files, reports
// Backup and import live on their own tab, with the last export date, and the
// older "Saved inputs" feature (numbers typed into calculators) lives on a
// third tab, unchanged.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "./Modal";
import { LABELS } from "./labels";
import type {
  CalculationRunRecord,
  DatasetRecord,
  ProjectRecord,
  WorkPackageRecord,
  WorkspaceRecord,
} from "../domain/models";
import {
  CalculationRunRepository,
  DatasetRepository,
  ProjectRepository,
  WorkPackageRepository,
  WorkspaceRepository,
  type SaveState,
} from "../storage/repositories";
import { createMemoryEngine, openStorage, type StorageEngine } from "../storage/engine";
import { requestPersistence, estimateUsage } from "../storage/persistence";
import {
  buildPackage,
  buildProjectPackage,
  buildWorkspacePackage,
  importPackage,
  parsePackageText,
  serialisePackage,
} from "../storage/package";
import {
  deleteContract,
  deleteProject,
  duplicateContract,
  duplicateProject,
} from "../storage/tree";
import { download, type Project as SavedInput } from "./storage";
import { SavedInputsPanel } from "./Dialogs";
import { APP_VERSION } from "../appVersion";
import { ProjectReportDialog, type ProjectReportData } from "./ProjectReport";
import { catalogueById } from "../catalogue";

export const LAST_EXPORT_KEY = "sc.lastBackupExport";

interface Props {
  onClose: () => void;
  /** Opens a contract (stored project) as the current contract. */
  onOpenContract?: (project: WorkspaceRecord, contract: ProjectRecord) => void;
  /** Test seam: the real app opens IndexedDB. */
  engineFactory?: () => Promise<StorageEngine>;
  /** The contract currently open, so the dialog can mark it. */
  currentContractId?: string | null;
  /** The tab to open on. */
  initialTab?: "projects" | "savedInputs" | "backup";
  /** The existing saved-inputs feature, shown on its own tab unchanged. */
  savedInputs?: {
    projects: SavedInput[];
    setProjects: (p: SavedInput[]) => void;
    onSave: (name: string) => void;
    onLoad: (p: SavedInput) => void;
  };
  /**
   * Reopens a saved calculation in its calculator with the saved inputs
   * filled in. The stored calculation is not changed.
   */
  onReopenRun?: (run: CalculationRunRecord, contractName: string) => void;
}

const IDLE: SaveState = { status: "idle", message: "" };

const safeName = (name: string) =>
  name
    .replace(/[^\w-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "export";

const methodOf = (run: CalculationRunRecord) =>
  run.method || catalogueById(run.calculatorId)?.title || run.calculatorId;

const lastActivity = (contract: ProjectRecord, runs: CalculationRunRecord[], datasets: DatasetRecord[]) => {
  let latest = Date.parse(contract.updatedAt) || 0;
  for (const r of runs) latest = Math.max(latest, Date.parse(r.updatedAt) || 0, Date.parse(r.createdAt) || 0);
  for (const d of datasets) latest = Math.max(latest, Date.parse(d.updatedAt) || 0, Date.parse(d.createdAt) || 0);
  return new Date(latest).toLocaleString();
};

const readLastExport = (): string | null => {
  try {
    return localStorage.getItem(LAST_EXPORT_KEY);
  } catch {
    return null;
  }
};

const writeLastExport = (iso: string) => {
  try {
    localStorage.setItem(LAST_EXPORT_KEY, iso);
  } catch {
    /* storage blocked: the date is only a convenience */
  }
};

interface MenuProps {
  name: string;
  archived?: boolean;
  onRename: () => void;
  onDuplicate: () => void;
  onArchive: () => void;
  onRestore?: () => void;
  onExport: () => void;
  onDelete: () => void;
}

/** The single "⋯" menu per project and per contract. */
function RowMenu({ name, archived, onRename, onDuplicate, onArchive, onRestore, onExport, onDelete }: MenuProps) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  const first = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const items = Array.from(wrap.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        if (items.length && i >= 0) {
          e.preventDefault();
          items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
        }
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div className="menu-wrap" ref={wrap}>
      <button
        type="button"
        className="btn ghost small menu-btn-dots"
        aria-label={LABELS.menu.moreFor(name)}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        ⋯
      </button>
      {open && (
        <div className="menu" role="menu" aria-label={LABELS.menu.moreFor(name)}>
          <button ref={first} type="button" role="menuitem" onClick={pick(onRename)}>{LABELS.menu.rename}</button>
          <button type="button" role="menuitem" onClick={pick(onDuplicate)}>{LABELS.menu.duplicate}</button>
          {archived ? (
            <button type="button" role="menuitem" onClick={pick(onRestore ?? onArchive)}>{LABELS.menu.restore}</button>
          ) : (
            <button type="button" role="menuitem" onClick={pick(onArchive)}>{LABELS.menu.archive}</button>
          )}
          <button type="button" role="menuitem" onClick={pick(onExport)}>{LABELS.menu.export}</button>
          <button type="button" role="menuitem" className="danger" onClick={pick(onDelete)}>{LABELS.menu.delete}</button>
        </div>
      )}
    </div>
  );
}

interface Data {
  projects: WorkspaceRecord[];
  contracts: ProjectRecord[];
  packages: WorkPackageRecord[];
  datasets: DatasetRecord[];
  runs: CalculationRunRecord[];
}

const EMPTY: Data = { projects: [], contracts: [], packages: [], datasets: [], runs: [] };

export function ProjectsDialog({
  onClose,
  onOpenContract,
  engineFactory = openStorage,
  currentContractId = null,
  initialTab = "projects",
  savedInputs,
  onReopenRun,
}: Props) {
  const [engine, setEngine] = useState<StorageEngine | null>(null);
  const [tab, setTab] = useState<"projects" | "savedInputs" | "backup">(initialTab);
  const [data, setData] = useState<Data>(EMPTY);
  /** Which screen is open: the list, a project, or one of its contracts. */
  const [projectId, setProjectId] = useState<string>("");
  const [contractId, setContractId] = useState<string>("");
  const [save, setSave] = useState<SaveState>(IDLE);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const [methodFilter, setMethodFilter] = useState<string>("*");
  const [report, setReport] = useState<ProjectReportData | null>(null);
  const [renaming, setRenaming] = useState<{ kind: "project" | "contract"; id: string; name: string } | null>(null);
  const [renameText, setRenameText] = useState("");
  const [deleting, setDeleting] = useState<{ kind: "project" | "contract"; id: string; name: string } | null>(null);
  const [deleteExportNote, setDeleteExportNote] = useState("");
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newContractOpen, setNewContractOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [lastExport, setLastExport] = useState<string | null>(() => readLastExport());
  const fileInput = useRef<HTMLInputElement | null>(null);
  const newInput = useRef<HTMLInputElement | null>(null);
  const renameInput = useRef<HTMLInputElement | null>(null);

  const reload = useCallback(async (eng: StorageEngine) => {
    const [projects, contracts, packages, datasets, runs] = await Promise.all([
      eng.getAll<WorkspaceRecord>("workspaces"),
      eng.getAll<ProjectRecord>("projects"),
      eng.getAll<WorkPackageRecord>("workPackages"),
      eng.getAll<DatasetRecord>("datasets"),
      eng.getAll<CalculationRunRecord>("calculationRuns"),
    ]);
    const byNewest = <T extends { updatedAt: string }>(rows: T[]) =>
      [...rows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    setData({
      projects: byNewest(projects),
      contracts: byNewest(contracts),
      packages,
      datasets,
      runs,
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const eng = await engineFactory();
        if (cancelled) return;
        setEngine(eng);
        await reload(eng);
        setPersistent(await requestPersistence());
        setUsage(await estimateUsage());
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [engineFactory, reload]);

  useEffect(() => {
    if (newProjectOpen || newContractOpen) newInput.current?.focus();
  }, [newProjectOpen, newContractOpen]);

  useEffect(() => {
    if (renaming) {
      setRenameText(renaming.name);
      setTimeout(() => renameInput.current?.focus(), 0);
    }
  }, [renaming]);

  const guard = async (label: string, work: (eng: StorageEngine) => Promise<void>) => {
    if (!engine) return;
    setError("");
    setMessage("");
    setSave({ status: "saving", message: LABELS.storage.statusSaving(label) });
    try {
      await work(engine);
      setSave({ status: "saved", message: LABELS.storage.saved, savedAt: new Date().toISOString() });
      setUsage(await estimateUsage());
    } catch (e) {
      setSave({ status: "failed", message: LABELS.storage.failed });
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const project = data.projects.find((p) => p.id === projectId);
  const contractsOf = (id: string) => data.contracts.filter((c) => c.workspaceId === id);
  const contract = data.contracts.find((c) => c.id === contractId);
  const runsOf = (id: string) => data.runs.filter((r) => r.projectId === id);
  const datasetsOf = (id: string) => data.datasets.filter((d) => d.projectId === id);

  const contractRuns = contract ? runsOf(contract.id) : [];
  const contractDatasets = contract ? datasetsOf(contract.id) : [];

  /** What a delete will remove, shown before the user confirms it. */
  const deleteCounts = (kind: "project" | "contract", id: string) => {
    if (kind === "contract") {
      return { contracts: 0, runs: runsOf(id).length, datasets: datasetsOf(id).length };
    }
    const contracts = contractsOf(id);
    return {
      contracts: contracts.length,
      runs: contracts.reduce((n, c) => n + runsOf(c.id).length, 0),
      datasets: contracts.reduce((n, c) => n + datasetsOf(c.id).length, 0),
    };
  };

  const startDelete = (kind: "project" | "contract", id: string, name: string) => {
    setDeleteExportNote("");
    setDeleting({ kind, id, name });
  };

  const methods = useMemo(() => {
    const seen: string[] = [];
    for (const r of contractRuns) {
      const m = methodOf(r);
      if (!seen.includes(m)) seen.push(m);
    }
    return seen.sort((a, b) => a.localeCompare(b));
  }, [contractRuns]);

  const shownRuns = methodFilter === "*" ? contractRuns : contractRuns.filter((r) => methodOf(r) === methodFilter);

  // ----- creating -----
  const createProject = () =>
    guard(LABELS.project.one.toLowerCase(), async (eng) => {
      const name = newName.trim();
      if (!name) return;
      const created = await new WorkspaceRepository(eng).create(name);
      setNewName("");
      setNewProjectOpen(false);
      await reload(eng);
      setProjectId(created.id);
      setContractId("");
    });

  const createContract = () =>
    guard(LABELS.contract.one.toLowerCase(), async (eng) => {
      const name = newName.trim();
      if (!name || !projectId) return;
      const created = await new ProjectRepository(eng).create(projectId, name);
      setNewName("");
      setNewContractOpen(false);
      await reload(eng);
      setContractId(created.id);
      onOpenContract?.(project!, created);
    });

  // ----- the ⋯ menu actions -----
  const rename = () =>
    guard(renaming?.kind ?? "item", async (eng) => {
      if (!renaming || !renameText.trim()) return;
      if (renaming.kind === "project") await new WorkspaceRepository(eng).rename(renaming.id, renameText);
      else await new ProjectRepository(eng).rename(renaming.id, renameText);
      setRenaming(null);
      await reload(eng);
    });

  const duplicate = (kind: "project" | "contract", id: string) =>
    guard(kind, async (eng) => {
      if (kind === "project") await duplicateProject(eng, id);
      else await duplicateContract(eng, id);
      await reload(eng);
    });

  const archive = (kind: "project" | "contract", id: string, archived: boolean) =>
    guard(kind, async (eng) => {
      if (kind === "project") await new WorkspaceRepository(eng).archive(id, archived);
      else await new ProjectRepository(eng).archive(id, archived);
      await reload(eng);
    });

  const exportProject = (id: string, name: string) =>
    guard(LABELS.project.one.toLowerCase(), async (eng) => {
      const pkg = await buildWorkspacePackage(eng, id, APP_VERSION);
      if (!pkg) {
        setMessage("That project is no longer in this browser, so there is nothing to export.");
        return;
      }
      const file = `geocalc-workspace-${safeName(name)}.json`;
      download(file, serialisePackage(pkg), "application/json");
      const total =
        pkg.workspaces.length + pkg.projects.length + pkg.workPackages.length + pkg.datasets.length + pkg.calculationRuns.length;
      setMessage(`Exported ${total} records of this project to ${file}.`);
    });

  const exportContract = (id: string, name: string) =>
    guard(LABELS.contract.one.toLowerCase(), async (eng) => {
      const pkg = await buildProjectPackage(eng, id, APP_VERSION);
      if (!pkg) {
        setMessage("That contract is no longer in this browser, so there is nothing to export.");
        return;
      }
      const file = `geocalc-project-${safeName(name)}.json`;
      download(file, serialisePackage(pkg), "application/json");
      const total =
        pkg.projects.length + pkg.workPackages.length + pkg.datasets.length + pkg.calculationRuns.length;
      setMessage(`Exported ${total} records of this contract to ${file}.`);
    });

  const confirmDelete = () =>
    guard(deleting?.kind ?? "item", async (eng) => {
      if (!deleting) return;
      if (deleting.kind === "project") {
        await deleteProject(eng, deleting.id);
        if (projectId === deleting.id) {
          setProjectId("");
          setContractId("");
        }
      } else {
        await deleteContract(eng, deleting.id);
        if (contractId === deleting.id) setContractId("");
      }
      setDeleting(null);
      await reload(eng);
    });

  /** Export just the item being deleted, so it can be imported again. */
  const exportBeforeDelete = () =>
    guard(deleting?.kind ?? "item", async (eng) => {
      if (!deleting) return;
      const pkg = deleting.kind === "project"
        ? await buildWorkspacePackage(eng, deleting.id, APP_VERSION)
        : await buildProjectPackage(eng, deleting.id, APP_VERSION);
      if (!pkg) {
        setDeleteExportNote("That item is no longer in this browser, so there is nothing to export.");
        return;
      }
      const file =
        deleting.kind === "project"
          ? `geocalc-workspace-${safeName(deleting.name)}.json`
          : `geocalc-project-${safeName(deleting.name)}.json`;
      download(file, serialisePackage(pkg), "application/json");
      const total =
        pkg.workspaces.length + pkg.projects.length + pkg.workPackages.length + pkg.datasets.length + pkg.calculationRuns.length;
      const note = `${LABELS.deleteConfirm.exportedFirst(file)} (${total} records)`;
      setDeleteExportNote(note);
      setMessage(note);
    });

  // ----- backup tab -----
  const exportBackup = () =>
    guard("backup", async (eng) => {
      const pkg = await buildPackage(eng, APP_VERSION);
      const name = `geocalc-backup-${new Date().toISOString().slice(0, 10)}.json`;
      download(name, serialisePackage(pkg), "application/json");
      const total =
        pkg.workspaces.length + pkg.projects.length + pkg.workPackages.length + pkg.datasets.length + pkg.calculationRuns.length;
      const at = new Date().toISOString();
      writeLastExport(at);
      setLastExport(at);
      setMessage(LABELS.backup.exported(total, name));
    });

  const importBackup = async (file: File | undefined) => {
    if (!file || !engine) return;
    setError("");
    setMessage("");
    try {
      const text = await file.text();
      const parsed = parsePackageText(text);
      if (!parsed.ok) {
        setMessage(`Not imported: ${parsed.error}`);
        return;
      }
      const result = await importPackage(engine, parsed.pkg);
      if (!result.ok) {
        setMessage(`Not imported: ${result.error ?? "the package could not be written"}`);
        return;
      }
      const n = Object.values(result.imported).reduce((a, b) => a + b, 0);
      if (n === 0) {
        setMessage("Nothing to import: these records are already here.");
      } else {
        setMessage(
          `Imported ${n} records` +
            (result.remapped
              ? `; ${result.remapped} were given a new id because that id was already in use here, so nothing was overwritten`
              : "") +
            (result.recognised ? `; ${result.recognised} were already here as an unchanged copy from an earlier import` : "") +
            (result.skippedIdentical ? `; ${result.skippedIdentical} were already here and were left alone` : "") +
            ".",
        );
      }
      await reload(engine);
      setUsage(await estimateUsage());
    } catch (e) {
      setMessage(`Not imported: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const showReport = async (pr: ProjectRecord) => {
    if (!engine) return;
    try {
      const [runs, datasets, workPackages, ws] = await Promise.all([
        new CalculationRunRepository(engine).list(pr.id),
        new DatasetRepository(engine).list(pr.id),
        new WorkPackageRepository(engine).list(pr.id),
        engine.get<WorkspaceRecord>("workspaces", pr.workspaceId),
      ]);
      setReport({
        project: pr,
        workspaceName: ws?.name ?? "",
        workPackages,
        datasets,
        runs,
        generatedAt: new Date().toISOString(),
        appVersion: APP_VERSION,
      });
    } catch {
      setMessage("The report could not be read from this browser, so nothing was shown.");
    }
  };

  const openContractScreen = (proj: WorkspaceRecord, ct: ProjectRecord) => {
    setProjectId(proj.id);
    setContractId(ct.id);
    setMethodFilter("*");
    onOpenContract?.(proj, ct);
  };

  const switchProject = (id: string) => {
    setProjectId(id);
    setContractId("");
    setMethodFilter("*");
  };

  const crumbProject = (name: string) => (
    <button type="button" className="crumb-link" onClick={() => { setContractId(""); setMethodFilter("*"); }}>
      {name}
    </button>
  );

  return (
    <Modal title={LABELS.topbar.projectsButton} onClose={onClose}>
      <div className="tabs" role="tablist" aria-label={LABELS.topbar.projectsButton}>
        <button
          role="tab"
          aria-selected={tab === "projects"}
          onClick={() => setTab("projects")}
        >
          {LABELS.tabs.projects}
        </button>
        {savedInputs && (
          <button
            role="tab"
            aria-selected={tab === "savedInputs"}
            onClick={() => setTab("savedInputs")}
          >
            {LABELS.tabs.savedInputs}
          </button>
        )}
        <button
          role="tab"
          aria-selected={tab === "backup"}
          onClick={() => setTab("backup")}
        >
          {LABELS.tabs.backup}
        </button>
      </div>

      {engine && engine.kind === "memory" && (
        <p className="error" role="alert">{LABELS.storage.memoryWarning}</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {!engine && <p className="hint">{LABELS.storage.loading}</p>}
      {message && <p className="hint" role="status" aria-live="polite">{message}</p>}

      {tab === "savedInputs" && savedInputs && (
        <section aria-labelledby="saved-inputs-heading">
          <h2 id="saved-inputs-heading">{LABELS.savedInputs.heading}</h2>
          <SavedInputsPanel
            projects={savedInputs.projects}
            setProjects={savedInputs.setProjects}
            onSave={savedInputs.onSave}
            onLoad={(p) => {
              savedInputs.onLoad(p);
              onClose();
            }}
          />
        </section>
      )}

      {engine && tab === "backup" && (
        <section aria-labelledby="backup-heading">
          <h2 id="backup-heading">{LABELS.backup.heading}</h2>
          <p className="hint">{LABELS.backup.intro}</p>
          <p className="hint" data-testid="last-export">
            {LABELS.backup.lastExport}:{" "}
            {lastExport ? new Date(lastExport).toLocaleString() : LABELS.backup.neverExported}
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={exportBackup}>{LABELS.backup.exportButton}</button>
            <button type="button" className="btn ghost" onClick={() => fileInput.current?.click()}>{LABELS.backup.importButton}</button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              aria-label={LABELS.backup.importInput}
              style={{ display: "none" }}
              onChange={(e) => { void importBackup(e.target.files?.[0]); e.target.value = ""; }}
            />
          </div>
        </section>
      )}

      {engine && tab === "projects" && !project && (
        <section aria-labelledby="projects-heading">
          <div className="screen-head">
            <h2 id="projects-heading">{LABELS.project.many}</h2>
            <button type="button" className="btn small" onClick={() => { setNewName(""); setNewProjectOpen(true); }}>
              {LABELS.project.newButton}
            </button>
          </div>
          <p className="hint">{LABELS.levelsHint}</p>

          {newProjectOpen && (
            <form
              className="new-row"
              onSubmit={(e) => { e.preventDefault(); void createProject(); }}
            >
              <label className="sr-only" htmlFor="new-project-name">{LABELS.project.nameLabel}</label>
              <input
                id="new-project-name"
                ref={newInput}
                type="text"
                aria-label={LABELS.project.nameLabel}
                placeholder={LABELS.project.namePlaceholder}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button type="submit" className="btn small" disabled={!newName.trim()}>{LABELS.menu.save}</button>
              <button type="button" className="btn ghost small" onClick={() => { setNewProjectOpen(false); setNewName(""); }}>
                {LABELS.menu.cancel}
              </button>
            </form>
          )}

          {data.projects.length === 0 && <p className="hint">{LABELS.project.empty}</p>}
          <ul className="item-list">
            {data.projects.map((p) => {
              const count = data.contracts.filter((c) => c.workspaceId === p.id).length;
              return (
                <li key={p.id} className="item-row">
                  <button type="button" className="item-main" onClick={() => switchProject(p.id)}>
                    <span className="item-name">{p.name}</span>
                    {p.archived && <span className="badge">{LABELS.project.archived}</span>}
                    <span className="item-sub">{LABELS.count.contracts(count)}</span>
                  </button>
                  <RowMenu
                    name={p.name}
                    archived={p.archived}
                    onRename={() => setRenaming({ kind: "project", id: p.id, name: p.name })}
                    onDuplicate={() => void duplicate("project", p.id)}
                    onArchive={() => void archive("project", p.id, true)}
                    onRestore={() => void archive("project", p.id, false)}
                    onExport={() => void exportProject(p.id, p.name)}
                    onDelete={() => startDelete("project", p.id, p.name)}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {engine && tab === "projects" && project && !contract && (
        <section aria-labelledby="project-heading">
          <nav className="breadcrumbs" aria-label={LABELS.breadcrumbLabel}>
            <button type="button" className="crumb-link" onClick={() => { setProjectId(""); setContractId(""); }}>
              {LABELS.project.many}
            </button>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{project.name}</span>
          </nav>

          <div className="screen-head">
            <h2 id="project-heading">{project.name}</h2>
            <button
              type="button"
              className="btn small"
              onClick={() => { setNewName(""); setNewContractOpen(true); }}
            >
              {LABELS.contract.newButton}
            </button>
          </div>
          {project.archived && <p className="hint">{LABELS.projectScreen.archivedNote}</p>}

          <div className="switcher-row">
            <label className="lbl" htmlFor="quick-project-switch">{LABELS.switchProject}</label>
            <select
              id="quick-project-switch"
              value={project.id}
              onChange={(e) => switchProject(e.target.value)}
            >
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          {newContractOpen && (
            <form
              className="new-row"
              onSubmit={(e) => { e.preventDefault(); void createContract(); }}
            >
              <label className="sr-only" htmlFor="new-contract-name">{LABELS.contract.nameLabel}</label>
              <input
                id="new-contract-name"
                ref={newInput}
                type="text"
                aria-label={LABELS.contract.nameLabel}
                placeholder={LABELS.contract.namePlaceholder}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button type="submit" className="btn small" disabled={!newName.trim()}>{LABELS.menu.save}</button>
              <button type="button" className="btn ghost small" onClick={() => { setNewContractOpen(false); setNewName(""); }}>
                {LABELS.menu.cancel}
              </button>
            </form>
          )}

          {contractsOf(project.id).length === 0 && <p className="hint">{LABELS.contract.empty}</p>}
          <ul className="card-grid">
            {contractsOf(project.id).map((c) => {
              const cRuns = runsOf(c.id);
              const cDatasets = datasetsOf(c.id);
              return (
                <li key={c.id} className="contract-card">
                  <button type="button" className="card-main" onClick={() => openContractScreen(project, c)}>
                    <span className="item-name">{c.name}</span>
                    {currentContractId === c.id && <span className="badge current">{LABELS.contract.current}</span>}
                    {c.status === "archived" && <span className="badge">{LABELS.contract.archived}</span>}
                    <span className="item-sub">
                      {LABELS.contract.lastActivity}: {lastActivity(c, cRuns, cDatasets)}
                    </span>
                    <span className="item-sub">
                      {cRuns.length} {LABELS.contract.savedCalculations}
                    </span>
                  </button>
                  <RowMenu
                    name={c.name}
                    archived={c.status === "archived"}
                    onRename={() => setRenaming({ kind: "contract", id: c.id, name: c.name })}
                    onDuplicate={() => void duplicate("contract", c.id)}
                    onArchive={() => void archive("contract", c.id, true)}
                    onRestore={() => void archive("contract", c.id, false)}
                    onExport={() => void exportContract(c.id, c.name)}
                    onDelete={() => startDelete("contract", c.id, c.name)}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {engine && tab === "projects" && project && contract && (
        <section aria-labelledby="contract-heading">
          <nav className="breadcrumbs" aria-label={LABELS.breadcrumbLabel}>
            <button type="button" className="crumb-link" onClick={() => { setProjectId(""); setContractId(""); }}>
              {LABELS.project.many}
            </button>
            <span aria-hidden="true">/</span>
            {crumbProject(project.name)}
            <span aria-hidden="true">/</span>
            <span aria-current="page">{contract.name}</span>
          </nav>

          <div className="screen-head">
            <h2 id="contract-heading">{contract.name}</h2>
            <RowMenu
              name={contract.name}
              archived={contract.status === "archived"}
              onRename={() => setRenaming({ kind: "contract", id: contract.id, name: contract.name })}
              onDuplicate={() => void duplicate("contract", contract.id)}
              onArchive={() => void archive("contract", contract.id, true)}
              onRestore={() => void archive("contract", contract.id, false)}
              onExport={() => void exportContract(contract.id, contract.name)}
              onDelete={() => startDelete("contract", contract.id, contract.name)}
            />
          </div>

          <h3 className="section-title">{LABELS.contractScreen.calculations} ({contractRuns.length})</h3>
          {methods.length > 0 && (
            <div className="tabs filter-tabs" role="tablist" aria-label={LABELS.filterByMethod}>
              <button
                role="tab"
                aria-selected={methodFilter === "*"}
                onClick={() => setMethodFilter("*")}
              >
                {LABELS.contractScreen.allMethods} ({contractRuns.length})
              </button>
              {methods.map((m) => (
                <button
                  key={m}
                  role="tab"
                  aria-selected={methodFilter === m}
                  onClick={() => setMethodFilter(m)}
                >
                  {m} ({contractRuns.filter((r) => methodOf(r) === m).length})
                </button>
              ))}
            </div>
          )}
          {contractRuns.length === 0 ? (
            <p className="hint">{LABELS.contractScreen.noRuns}</p>
          ) : shownRuns.length === 0 ? (
            <p className="hint">{LABELS.contractScreen.noRunsForMethod}</p>
          ) : (
            <ul className="item-list runs-list">
              {shownRuns
                .slice()
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                .map((r) => (
                  <li key={r.id} className="run-row">
                    <div className="run-head">
                      <strong>{catalogueById(r.calculatorId)?.title ?? r.calculatorId}</strong>
                      <span className="badge">{methodOf(r)}</span>
                    </div>
                    <div className="item-sub">{new Date(r.createdAt).toLocaleString()}</div>
                    <div className="run-summary">{r.resultSummary}</div>
                    {r.warnings.length > 0 && (
                      <div className="item-sub">{LABELS.contractScreen.warnings(r.warnings.length)}</div>
                    )}
                    {onReopenRun && (
                      <div className="row run-actions">
                        <button
                          type="button"
                          className="btn ghost small"
                          onClick={() => {
                            onClose();
                            onReopenRun(r, contract.name);
                          }}
                        >
                          {LABELS.reopen.action}
                        </button>
                      </div>
                    )}
                  </li>
                ))}
            </ul>
          )}

          <h3 className="section-title">{LABELS.contractScreen.dataFiles} ({contractDatasets.length})</h3>
          {contractDatasets.length === 0 ? (
            <p className="hint">{LABELS.contractScreen.noFiles}</p>
          ) : (
            <ul className="item-list">
              {contractDatasets.map((d) => (
                <li key={d.id} className="run-row">
                  <div className="run-head">
                    <strong>{d.fileName ?? d.name}</strong>
                    <span className="badge">{LABELS.contractScreen.rows(d.rows.length)}</span>
                  </div>
                  {d.sha256 && <div className="item-sub run-hash">SHA-256 {d.sha256}</div>}
                </li>
              ))}
            </ul>
          )}

          <h3 className="section-title">{LABELS.contractScreen.reports}</h3>
          <p className="hint">{LABELS.contractScreen.reportNote}</p>
          <div className="row">
            <button type="button" className="btn ghost small" onClick={() => void showReport(contract)}>
              {LABELS.contractScreen.openReport}
            </button>
          </div>
        </section>
      )}

      {engine && (
        <div className="dialog-foot">
          <p className="hint" role="status" aria-live="polite">
            {save.status === "saving" && save.message}
            {save.status === "saved" && LABELS.storage.statusSaved(save.savedAt)}
            {save.status === "failed" && LABELS.storage.statusFailed}
            {save.status === "idle" && LABELS.storage.statusIdle}
          </p>
          <p className="hint">
            {LABELS.storage.usage(
              engine.kind === "indexeddb" ? LABELS.storage.kindIndexedDb : LABELS.storage.kindMemory,
              usage?.usage ?? 0,
              usage?.quota ?? 0,
            )}
            {persistent === true ? LABELS.storage.persistentYes : persistent === false ? LABELS.storage.persistentNo : ""}
          </p>
          <p className="hint">{LABELS.storage.intro}</p>
        </div>
      )}

      {/* Rename (inline, so Escape closes only this step) */}
      {renaming && (
        <div className="inline-panel" role="dialog" aria-modal="false" aria-label={renaming.kind === "project" ? LABELS.project.renameHeading : LABELS.contract.renameHeading}>
          <h3>{renaming.kind === "project" ? LABELS.project.renameHeading : LABELS.contract.renameHeading}</h3>
          <form onSubmit={(e) => { e.preventDefault(); void rename(); }}>
            <label className="lbl" htmlFor="rename-input">
              {renaming.kind === "project" ? LABELS.project.nameLabel : LABELS.contract.nameLabel}
            </label>
            <input
              id="rename-input"
              ref={renameInput}
              type="text"
              aria-label={renaming.kind === "project" ? LABELS.project.nameLabel : LABELS.contract.nameLabel}
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setRenaming(null); } }}
            />
            <div className="row">
              <button type="submit" className="btn" disabled={!renameText.trim()}>{LABELS.menu.save}</button>
              <button type="button" className="btn ghost" onClick={() => setRenaming(null)}>{LABELS.menu.cancel}</button>
            </div>
          </form>
        </div>
      )}

      {/* Delete confirmation (inline, destructive action needs an explicit answer) */}
      {deleting && (() => {
        const counts = deleteCounts(deleting.kind, deleting.id);
        return (
          <div
            className="inline-panel danger-panel"
            role="alertdialog"
            aria-modal="false"
            aria-label={deleting.kind === "project" ? LABELS.project.deleteHeading : LABELS.contract.deleteHeading}
          >
            <h3>{deleting.kind === "project" ? LABELS.project.deleteHeading : LABELS.contract.deleteHeading}</h3>
            <p>
              {deleting.kind === "project"
                ? LABELS.deleteConfirm.projectBody(deleting.name)
                : LABELS.deleteConfirm.contractBody(deleting.name)}
            </p>
            <p className="delete-counts-title">{LABELS.deleteConfirm.willDelete}</p>
            <ul className="delete-counts" data-testid="delete-counts">
              {deleting.kind === "project" && (
                <li data-count="contracts">{LABELS.count.contracts(counts.contracts)}</li>
              )}
              <li data-count="calculations">{LABELS.count.savedCalculations(counts.runs)}</li>
              <li data-count="data-files">{LABELS.count.dataFiles(counts.datasets)}</li>
            </ul>
            <div className="row">
              <button type="button" className="btn ghost" onClick={() => void exportBeforeDelete()}>
                {LABELS.deleteConfirm.exportFirst}
              </button>
            </div>
            <p className="hint">{LABELS.deleteConfirm.exportFirstNote}</p>
            {deleteExportNote && (
              <p className="hint" role="status" aria-live="polite" data-testid="delete-export-note">
                {deleteExportNote}
              </p>
            )}
            <div className="row">
              <button type="button" className="btn danger-solid" onClick={() => void confirmDelete()}>
                {deleting.kind === "project" ? LABELS.deleteConfirm.deleteProject : LABELS.deleteConfirm.deleteContract}
              </button>
              <button type="button" className="btn ghost" onClick={() => setDeleting(null)}>
                {LABELS.deleteConfirm.cancel}
              </button>
            </div>
          </div>
        );
      })()}

      {report && <ProjectReportDialog data={report} onClose={() => setReport(null)} />}
    </Modal>
  );
}

/** Named export so tests can construct a dialog backed by memory. */
export function createTestEngine() {
  return createMemoryEngine();
}

