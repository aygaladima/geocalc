import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";
import type { ProjectRecord, WorkPackageRecord, WorkspaceRecord } from "../domain/models";
import {
  DEFAULT_WORKSPACE_NAME,
  CalculationRunRepository,
  DatasetRepository,
  ProjectRepository,
  WorkPackageRepository,
  WorkspaceRepository,
  type SaveState,
} from "../storage/repositories";
import { createMemoryEngine, openStorage, type StorageEngine } from "../storage/engine";
import { requestPersistence, estimateUsage } from "../storage/persistence";
import { buildPackage, buildProjectPackage, buildWorkspacePackage, importPackage, parsePackageText, serialisePackage } from "../storage/package";
import { download } from "./storage";
import { APP_VERSION } from "../appVersion";
import { ProjectReportDialog, type ProjectReportData } from "./ProjectReport";

interface Props {
  onClose: () => void;
  /** Opens a project (and optionally a work package) in the calculator view. */
  onOpenProject?: (project: ProjectRecord, workPackage?: WorkPackageRecord) => void;
  /** Test seam: the real app opens IndexedDB. */
  engineFactory?: () => Promise<StorageEngine>;
}

const IDLE: SaveState = { status: "idle", message: "" };

/**
 * Local workspace manager. Everything here stays in this browser profile;
 * "Saved locally" never means "backed up".
 */
export function WorkspaceDialog({ onClose, onOpenProject, engineFactory = openStorage }: Props) {
  const [engine, setEngine] = useState<StorageEngine | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [packages, setPackages] = useState<WorkPackageRecord[]>([]);
  const [workspaceId, setWorkspaceId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [newWorkspace, setNewWorkspace] = useState("");
  const [newProject, setNewProject] = useState("");
  const [newPackage, setNewPackage] = useState("");
  const [save, setSave] = useState<SaveState>(IDLE);
  const [error, setError] = useState("");
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const [backupMessage, setBackupMessage] = useState("");
  const [report, setReport] = useState<ProjectReportData | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const reload = useCallback(async (eng: StorageEngine, wsId?: string, prId?: string) => {
    const wsRepo = new WorkspaceRepository(eng);
    const prRepo = new ProjectRepository(eng);
    const wpRepo = new WorkPackageRepository(eng);
    const ws = await wsRepo.ensureDefault();
    const wsRows = await wsRepo.list();
    const activeWs = wsId ?? ws.id;
    const prRows = await prRepo.list(activeWs);
    const activePr = prId ?? prRows[0]?.id ?? "";
    setWorkspaces(wsRows);
    setProjects(prRows);
    setPackages(activePr ? await wpRepo.list(activePr) : []);
    setWorkspaceId(activeWs);
    setProjectId(activePr);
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
    return () => { cancelled = true; };
  }, [engineFactory, reload]);

  const guard = async (label: string, work: (eng: StorageEngine) => Promise<void>) => {
    if (!engine) return;
    setError("");
    setSave({ status: "saving", message: `Saving ${label}…` });
    try {
      await work(engine);
      setSave({ status: "saved", message: "Saved locally", savedAt: new Date().toISOString() });
      setUsage(await estimateUsage());
    } catch (e) {
      setSave({ status: "failed", message: "Save failed" });
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const addWorkspace = () =>
    guard("workspace", async (eng) => {
      const w = await new WorkspaceRepository(eng).create(newWorkspace);
      setNewWorkspace("");
      await reload(eng, w.id);
    });

  const addProject = () =>
    guard("project", async (eng) => {
      if (!workspaceId) return;
      const p = await new ProjectRepository(eng).create(workspaceId, newProject);
      setNewProject("");
      await reload(eng, workspaceId, p.id);
    });

  const addPackage = () =>
    guard("work package", async (eng) => {
      if (!projectId) return;
      await new WorkPackageRepository(eng).create(projectId, newPackage, "General");
      setNewPackage("");
      await reload(eng, workspaceId, projectId);
    });

  const exportBackup = () =>
    guard("backup", async (eng) => {
      const pkg = await buildPackage(eng, APP_VERSION);
      const name = `geocalc-backup-${new Date().toISOString().slice(0, 10)}.json`;
      download(name, serialisePackage(pkg), "application/json");
      const total = pkg.workspaces.length + pkg.projects.length + pkg.workPackages.length + pkg.datasets.length + pkg.calculationRuns.length;
      setBackupMessage(`Exported ${total} records to ${name}. Keep that file somewhere safe: this browser is not a backup.`);
    });

  const showReport = async (id: string) => {
    const p = projects.find((row) => row.id === id);
    if (!p || !engine) return;
    try {
      const [runs, datasets, workPackages] = await Promise.all([
        new CalculationRunRepository(engine).list(id),
        new DatasetRepository(engine).list(id),
        new WorkPackageRepository(engine).list(id),
      ]);
      setReport({
        project: p,
        workspaceName: workspaces.find((w) => w.id === p.workspaceId)?.name ?? "",
        workPackages,
        datasets,
        runs,
        generatedAt: new Date().toISOString(),
        appVersion: APP_VERSION,
      });
    } catch {
      setBackupMessage("The report could not be read from this browser, so nothing was shown.");
    }
  };

  const exportProject = (id: string) =>
    guard("project", async (eng) => {
      const pkg = await buildProjectPackage(eng, id, APP_VERSION);
      if (!pkg) {
        setBackupMessage("That project is no longer in this browser, so there is nothing to export.");
        return;
      }
      const name = `${(pkg.projects[0] as { name?: string } | undefined)?.name ?? "project"}`
        .replace(/[^\w-]+/g, "_")
        .replace(/^_+|_+$/g, "") || "project";
      download(`geocalc-project-${name}.json`, serialisePackage(pkg), "application/json");
      const total = pkg.projects.length + pkg.workPackages.length + pkg.datasets.length + pkg.calculationRuns.length;
      setBackupMessage(`Exported ${total} records of this project to geocalc-project-${name}.json.`);
    });

  const exportWorkspace = (id: string) =>
    guard("workspace", async (eng) => {
      const pkg = await buildWorkspacePackage(eng, id, APP_VERSION);
      if (!pkg) {
        setBackupMessage("That workspace is no longer in this browser, so there is nothing to export.");
        return;
      }
      const name = ((pkg.workspaces[0] as { name?: string } | undefined)?.name ?? "workspace")
        .replace(/[^\w-]+/g, "_")
        .replace(/^_+|_+$/g, "") || "workspace";
      download(`geocalc-workspace-${name}.json`, serialisePackage(pkg), "application/json");
      const total = pkg.workspaces.length + pkg.projects.length + pkg.workPackages.length + pkg.datasets.length + pkg.calculationRuns.length;
      setBackupMessage(`Exported ${total} records of this workspace to geocalc-workspace-${name}.json.`);
    });

  const importBackup = async (file: File | undefined) => {
    if (!file || !engine) return;
    setError("");
    setBackupMessage("");
    try {
      const text = await file.text();
      const parsed = parsePackageText(text);
      if (!parsed.ok) {
        setBackupMessage(`Not imported: ${parsed.error}`);
        return;
      }
      const report = await importPackage(engine, parsed.pkg);
      if (!report.ok) {
        setBackupMessage(`Not imported: ${report.error ?? "the package could not be written"}`);
        return;
      }
      const n = Object.values(report.imported).reduce((a, b) => a + b, 0);
      if (n === 0) {
        setBackupMessage("Nothing to import: these records are already here.");
      } else {
        setBackupMessage(
          `Imported ${n} records` +
            (report.remapped ? `; ${report.remapped} were given a new id because that id was already in use here, so nothing was overwritten` : "") +
            (report.recognised ? `; ${report.recognised} were already here as an unchanged copy from an earlier import` : "") +
            (report.skippedIdentical ? `; ${report.skippedIdentical} were already here and were left alone` : "") +
            ".",
        );
      }
      await reload(engine, workspaceId, projectId);
      setUsage(await estimateUsage());
    } catch (e) {
      setBackupMessage(`Not imported: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const archiveWorkspace = (id: string) =>
    guard("workspace", async (eng) => {
      await new WorkspaceRepository(eng).archive(id, true);
      await reload(eng);
    });

  const archiveProject = (id: string) =>
    guard("project", async (eng) => {
      await new ProjectRepository(eng).archive(id, true);
      await reload(eng, workspaceId);
    });

  return (
    <Modal title="My Workspaces" onClose={onClose}>
      <p className="hint">
        Workspaces, projects and work packages are stored in this browser only. Nothing is uploaded.
        Browser storage can be cleared by the browser; export a project package to keep a copy.
      </p>

      {engine && engine.kind === "memory" && (
        <p className="error" role="alert">
          This browser or file could not open IndexedDB. Your work is held in memory for this session only and will be lost when the page closes. Export it before you leave.
        </p>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {!engine && <p className="hint">Opening local storage…</p>}

      {engine && (
        <>
          <section aria-labelledby="ws-heading">
            <h2 id="ws-heading">Workspaces</h2>
            <div className="row">
              <input type="text" aria-label="New workspace name" placeholder="Workspace name, e.g. Yola Survey Office" value={newWorkspace} onChange={(e) => setNewWorkspace(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
              <button className="btn" disabled={!newWorkspace.trim()} onClick={addWorkspace}>Add workspace</button>
            </div>
            <ul className="ws-list">
              {workspaces.map((w) => (
                <li key={w.id} className="ws-item">
                  <button className="btn ghost small" aria-current={w.id === workspaceId ? "true" : undefined} onClick={() => void reload(engine, w.id)}>{w.name}</button>
                  {w.archived && <span className="badge">archived</span>}
                  {!w.archived && workspaces.length > 1 && (
                    <button className="btn ghost small" onClick={() => archiveWorkspace(w.id)}>Archive</button>
                  )}
                  <button className="btn ghost small" onClick={() => exportWorkspace(w.id)}>Export</button>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="pr-heading">
            <h2 id="pr-heading">Projects in {workspaces.find((w) => w.id === workspaceId)?.name ?? "this workspace"}</h2>
            <div className="row">
              <input type="text" aria-label="New project name" placeholder="Project name, e.g. Yola Industrial Layout" value={newProject} onChange={(e) => setNewProject(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
              <button className="btn" disabled={!newProject.trim() || !workspaceId} onClick={addProject}>Add project</button>
            </div>
            <ul className="ws-list">
              {projects.length === 0 && <li className="hint">No projects yet.</li>}
              {projects.map((p) => (
                <li key={p.id} className="ws-item">
                  <button className="btn ghost small" aria-current={p.id === projectId ? "true" : undefined} onClick={() => void reload(engine, workspaceId, p.id)}>{p.name}</button>
                  {p.status === "archived" && <span className="badge">archived</span>}
                  {p.status !== "archived" && (
                    <button className="btn ghost small" onClick={() => archiveProject(p.id)}>Archive</button>
                  )}
                  <button className="btn small" onClick={() => { onOpenProject?.(p); onClose(); }}>Open</button>
                  <button className="btn ghost small" onClick={() => exportProject(p.id)}>Export</button>
                  <button className="btn ghost small" onClick={() => void showReport(p.id)}>Report</button>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="wp-heading">
            <h2 id="wp-heading">Work packages in {projects.find((p) => p.id === projectId)?.name ?? "this project"}</h2>
            <div className="row">
              <input type="text" aria-label="New work package name" placeholder="Work package, e.g. Levelling" value={newPackage} onChange={(e) => setNewPackage(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
              <button className="btn" disabled={!newPackage.trim() || !projectId} onClick={addPackage}>Add work package</button>
            </div>
            <ul className="ws-list">
              {packages.length === 0 && <li className="hint">No work packages yet.</li>}
              {packages.map((p) => (
                <li key={p.id} className="ws-item">
                  <span>{p.name}</span>
                  <span className="badge">{p.discipline || "general"}</span>
                  <button className="btn small" onClick={() => { onOpenProject?.(projects.find((x) => x.id === projectId)!, p); onClose(); }}>Use</button>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="backup-heading">
            <h2 id="backup-heading">Backup</h2>
            <p className="hint">
              A backup is one file with every workspace, project, work package, data set and calculation run in this
              browser. Importing it never overwrites what is already here: a record whose id is taken is added under a
              new id.
            </p>
            <div className="row">
              <button className="btn" onClick={exportBackup}>Export backup file</button>
              <button className="btn ghost" onClick={() => fileInput.current?.click()}>Import backup file…</button>
              <input
                ref={fileInput}
                type="file"
                accept=".json,application/json"
                aria-label="Backup file to import"
                style={{ display: "none" }}
                onChange={(e) => { void importBackup(e.target.files?.[0]); e.target.value = ""; }}
              />
            </div>
            {backupMessage && <p className="hint" role="status" aria-live="polite">{backupMessage}</p>}
          </section>

          <p className="hint" role="status" aria-live="polite">
            {save.status === "saving" && save.message}
            {save.status === "saved" && `Saved locally${save.savedAt ? " at " + new Date(save.savedAt).toLocaleTimeString() : ""}. This is not a backup.`}
            {save.status === "failed" && "Save failed. Your latest change may not be stored; export what you can."}
            {save.status === "idle" && "Changes are saved in this browser."}
          </p>

          <p className="hint">
            Storage: {engine.kind === "indexeddb" ? "IndexedDB in this browser" : "memory only (not persistent)"}
            {usage ? ` · ${(usage.usage / 1024).toFixed(0)} kB of ${(usage.quota / 1024 / 1024).toFixed(0)} MB used` : ""}
            {persistent === true ? " · persistent storage granted" : persistent === false ? " · persistent storage not granted; the browser may clear this data" : ""}
          </p>

          <p className="hint">
            A workspace named “{DEFAULT_WORKSPACE_NAME}” is created automatically. Archive hides a workspace or project without deleting it.
          </p>
        </>
      )}
      {report && <ProjectReportDialog data={report} onClose={() => setReport(null)} />}
    </Modal>
  );
}

/** Named export so tests can construct a dialog backed by memory. */
export function createTestEngine() {
  return createMemoryEngine();
}
