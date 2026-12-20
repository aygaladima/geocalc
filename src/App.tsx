import { useCallback, useEffect, useMemo, useState } from "react";
import { CALCULATORS, byId } from "./calculators";
import { catalogueById, domainGroups, menuLabel, searchCatalogue } from "./catalogue";
import type { Values } from "./calculators/types";
import { CalculatorView } from "./ui/CalculatorView";
import { HomeView } from "./ui/HomeView";
import { ProjectsDialog as SavedInputsDialog, SettingsDialog } from "./ui/Dialogs";
import { ProjectsDialog } from "./ui/ProjectsDialog";
import { GuidedSaveDialog } from "./ui/GuidedSave";
import { WorkflowDialog } from "./ui/WorkflowDialog";
import { UpdateNotice } from "./ui/UpdateNotice";
import { LABELS } from "./ui/labels";
import { getCurrentProject, setCurrentProject, type CurrentProject } from "./storage/currentProject";
import { openStorage } from "./storage/engine";
import { CalculationRunRepository, DatasetRepository, ProjectRepository, WorkspaceRepository } from "./storage/repositories";
import { ensureDefaultWorkPackage } from "./storage/tree";
import { DEFAULT_SETTINGS, makeCtx, useStored, type Project, type Settings } from "./ui/storage";
import type { ProjectRecord, WorkspaceRecord } from "./domain/models";

const idFromHash = () => {
  try {
    return decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  } catch {
    // A malformed hash (bad percent-encoding) must not crash the app.
    return "";
  }
};

export default function App() {
  const [settings, setSettings] = useStored<Settings>("sc.settings", DEFAULT_SETTINGS, true);
  const [all, setAll] = useStored<Record<string, Values>>("sc.values", {});
  const [favs, setFavs] = useStored<string[]>("sc.favs", []);
  const [recent, setRecent] = useStored<string[]>("sc.recent", []);
  const [projects, setProjects] = useStored<Project[]>("sc.projects", []);
  const [last, setLast] = useStored<string>("sc.last", CALCULATORS[0].id);
  const [currentId, setCurrentId] = useState<string | null>(() => {
    const id = idFromHash();
    if (id && byId(id)) return id;
    // A bare URL, or "#/", is the home page.
    if (id === "") return null;
    return byId(last) ? last : null;
  });
  const [query, setQuery] = useState("");
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<null | "settings" | "projects" | "workspace" | "workflows">(null);
  /** Which tab the Projects dialog opens on. */
  const [projectsTab, setProjectsTab] = useState<"projects" | "backup">("projects");
  /** The guided two-step flow (create a Project, then its first Contract). */
  const [guided, setGuided] = useState(false);
  /** Bumped after the guided flow creates a contract, so the calculator saves into it. */
  const [saveToken, setSaveToken] = useState(0);
  /** Known projects and contracts, for the top-bar switcher. */
  const [tree, setTree] = useState<{ projects: WorkspaceRecord[]; contracts: ProjectRecord[] }>({ projects: [], contracts: [] });
  const [switchOpen, setSwitchOpen] = useState(false);
  /** Pick the contract in the guided flow: 0 = none. */
  const [refreshTree, setRefreshTree] = useState(0);
  /** A domain chosen on the home page, opened in the menu. */
  const [focusDomain, setFocusDomain] = useState<string | null>(null);
  /** The top-bar actions, folded away on a phone. */
  const [more, setMore] = useState(false);
  const [project, setProject] = useState<CurrentProject | null>(() => getCurrentProject());
  const [projName, setProjName] = useState<string>(() => {
    try {
      return localStorage.getItem("sc.currentProjectName") ?? "";
    } catch {
      return "";
    }
  });
  const [rev, setRev] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const engine = await openStorage();
        const [projects, contracts] = await Promise.all([
          new WorkspaceRepository(engine).list(),
          new ProjectRepository(engine).list(),
        ]);
        if (!cancelled) setTree({ projects, contracts });
      } catch {
        /* storage blocked: the top bar simply shows no contract */
      }
    })();
    return () => { cancelled = true; };
  }, [refreshTree, dialog, guided, project]);

  const calc = currentId ? byId(currentId) ?? CALCULATORS[0] : null;
  const ctx = useMemo(() => makeCtx(settings), [settings]);

  useEffect(() => {
    const t = settings.theme;
    if (t === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
  }, [settings.theme]);

  useEffect(() => {
    const onHash = () => {
      const id = idFromHash();
      if (byId(id)) setCurrentId(id);
      else if (id === "") setCurrentId(null);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // On a phone the menu is a drawer, so a search typed into the top bar has to
  // open it: the results live inside the menu.
  // Escape closes the phone drawer, like any dialog.
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  useEffect(() => {
    if (!query.trim()) return;
    if (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 880px)").matches) setMenu(true);
  }, [query]);

  useEffect(() => {
    if (!calc) {
      document.title = "GeoCalc · Surveying & geomatics calculations";
      return;
    }
    document.title = `${calc.title} · GeoCalc`;
    setLast(calc.id);
    setRecent((r) => [calc.id, ...r.filter((x) => x !== calc.id)].slice(0, 5));
  }, [calc, setLast, setRecent]);

  const go = useCallback((id: string) => {
    location.hash = "/" + id;
    setCurrentId(id);
    setMenu(false);
    setQuery("");
    window.scrollTo({ top: 0 });
  }, []);

  const goHome = useCallback(() => {
    location.hash = "/";
    setCurrentId(null);
    setMenu(false);
    setQuery("");
    window.scrollTo({ top: 0 });
  }, []);

  const values: Values = useMemo(() => (calc ? { ...calc.example, ...(all[calc.id] ?? {}) } : {}), [calc, all]);
  const setValues = useCallback((v: Values) => setAll((a) => ({ ...a, [calc?.id ?? ""]: v })), [calc, setAll]);

  const results = query.trim() ? searchCatalogue(query) : null;
  /** A menu entry: the short name, so the rail stays readable. */
  const item = (id: string) => {
    const c = byId(id);
    return c ? (
      <button key={id} className="item" aria-current={id === calc?.id ? "page" : undefined} onClick={() => go(id)}>{menuLabel(catalogueById(id)?.menuTitle ?? c.title)}</button>
    ) : null;
  };
  /** A search result: the full name, because the menu name may be too terse to recognise. */
  const itemFull = (id: string) => {
    const c = byId(id);
    return c ? (
      <button key={id} className="item" aria-current={id === calc?.id ? "page" : undefined} onClick={() => go(id)}>{c.title}</button>
    ) : null;
  };

  /** Make a stored contract (a stored project record) the current one. */
  // Escape closes the top-bar contract switcher; it also closes on outside click.
  useEffect(() => {
    if (!switchOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSwitchOpen(false);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const items = Array.from(document.querySelectorAll<HTMLButtonElement>('.tb-switcher [role="menuitem"]'));
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        if (items.length) {
          e.preventDefault();
          items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [switchOpen]);

  const openContract = (project: WorkspaceRecord, contract: ProjectRecord) => {
    const next: CurrentProject = {
      projectId: contract.id,
      projectName: contract.name,
      // Keep the stored project name on the current-contract record too, under
      // an existing optional field, for the report: nothing in storage changes.
      workPackageId: undefined,
      workPackageName: undefined,
    };
    setProject(next);
    setCurrentProject(next);
    setProjName(project.name);
    setRefreshTree((n) => n + 1);
  };
  useEffect(() => {
    try {
      if (projName) localStorage.setItem("sc.currentProjectName", projName);
      else localStorage.removeItem("sc.currentProjectName");
    } catch {
      /* storage blocked */
    }
  }, [projName]);

  const saveProject = (name: string) =>
    setProjects([{ name, saved: new Date().toISOString(), values: all, current: calc?.id ?? "" }, ...projects.filter((p) => p.name !== name)]);
  const loadProject = (p: Project) => {
    setAll(p.values);
    setRev((r) => r + 1);
    if (byId(p.current)) go(p.current);
  };

  const actions = [
    { id: "workspace", label: LABELS.topbar.projectsButton, title: LABELS.topbar.projectTitle, run: () => { setProjectsTab("projects"); setDialog("workspace"); } },
    { id: "workflows", label: "Workflows", title: "Guided sequences of calculators for a whole task", run: () => setDialog("workflows") },
    { id: "inputs", label: "Saved inputs", title: "Save or load the numbers typed into every calculator", run: () => setDialog("projects") },
    { id: "settings", label: "Settings", title: "Decimals, angle format and theme", run: () => setDialog("settings") },
  ];

  /** Switch the current contract without opening the dialog. */
  const switchToContract = (id: string) => {
    const contract = tree.contracts.find((c) => c.id === id);
    if (!contract) return;
    const proj = tree.projects.find((p) => p.id === contract.workspaceId);
    const next: CurrentProject = { projectId: contract.id, projectName: contract.name };
    setProject(next);
    setCurrentProject(next);
    if (proj) setProjName(proj.name);
    setSwitchOpen(false);
  };

  return (
    <>
      <a className="skip" href="#main">Skip to the calculator</a>
      <header className="topbar no-print">
        <button className="btn ghost small menu-btn" aria-label="Open calculator menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>☰ Menu</button>
        <button className="brand" onClick={goHome} aria-label="GeoCalc home">GeoCalc</button>
        <div className="search">
          <input type="search" aria-label="Search calculators and tools" placeholder="Search: bowditch, curve, UTM, RL…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="tb-contract">
          <button
            type="button"
            className="btn ghost small tb-contract-btn"
            aria-haspopup="menu"
            aria-expanded={switchOpen}
            aria-label={LABELS.topbar.contractButtonLabel}
            title={LABELS.topbar.switcherTitle}
            onClick={() => setSwitchOpen((v) => !v)}
          >
            <span className="tb-contract-name">{project ? project.projectName : LABELS.topbar.noContract}</span>
            {project && projName && <span className="tb-contract-project">{projName}</span>}
            <span aria-hidden="true"> ▾</span>
          </button>
          {switchOpen && (
            <div className="menu tb-switcher" role="menu" aria-label={LABELS.topbar.switcherTitle}>
              {tree.contracts.length === 0 && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setSwitchOpen(false); setProjectsTab("projects"); setDialog("workspace"); }}
                >
                  {LABELS.topbar.createFirst}
                </button>
              )}
              {tree.contracts
                .filter((c) => c.status !== "archived")
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="menuitem"
                    aria-current={c.id === project?.projectId ? "true" : undefined}
                    onClick={() => switchToContract(c.id)}
                  >
                    {c.name}
                    <span className="menu-sub">
                      {tree.projects.find((p) => p.id === c.workspaceId)?.name ?? ""}
                    </span>
                  </button>
                ))}
              <button
                type="button"
                role="menuitem"
                onClick={() => { setSwitchOpen(false); setProjectsTab("projects"); setDialog("workspace"); }}
              >
                {LABELS.topbar.browse}
              </button>
            </div>
          )}
        </div>
        <div className="tb-actions">
          {actions.map((a) => (
            <button key={a.id} className="btn ghost small" title={a.title} onClick={a.run}>{a.label}</button>
          ))}
        </div>
        <button
          className="btn ghost small tb-more"
          aria-expanded={more}
          aria-label="More actions"
          onClick={() => setMore((open) => !open)}
        >
          More
        </button>
      </header>
      {more && (
        <nav className="tb-sheet no-print" aria-label="More actions">
          {actions.map((a) => (
            <button key={a.id} className="btn ghost" title={a.title} onClick={() => { setMore(false); a.run(); }}>{a.label}</button>
          ))}
        </nav>
      )}

      <UpdateNotice />
      <div className="shell">
        <nav className={`rail no-print ${menu ? "open" : ""}`} aria-label="Calculators">
          <div className="rail-head">
            <span>Calculators</span>
            <button type="button" className="btn ghost small" onClick={() => setMenu(false)}>Close</button>
          </div>
          {results ? (
            <>
              <h3>{results.length} found</h3>
              {results.map((c) => itemFull(c.id))}
              {results.length === 0 && <p style={{ margin: "8px 14px", color: "var(--muted)" }}>Nothing matches. Try “traverse”, “level”, “area” or “UTM”.</p>}
            </>
          ) : (
            <>
              {favs.length > 0 && (<><h3>Favourites</h3>{favs.map(item)}</>)}
              {recent.length > 1 && (<><h3>Recently used</h3>{recent.slice(0, 4).map(item)}</>)}
              {domainGroups().map((g) => (
                <details key={g.domain.id} className="domain" open={g.domain.id === (focusDomain ?? "A")}>
                  <summary>{g.domain.name}</summary>
                  {g.disciplines.map((d) => (
                    <details key={d.discipline} className="discipline">
                      <summary>{menuLabel(d.discipline)}</summary>
                      {d.items.map((entry) => item(entry.id))}
                    </details>
                  ))}
                </details>
              ))}
            </>
          )}
        </nav>
        {menu && <div className="no-print" style={{ position: "fixed", inset: 0, zIndex: 35 }} onClick={() => setMenu(false)} aria-hidden="true" />}

        <main id="main" className="main" tabIndex={-1}>
          {calc === null ? (
            <HomeView
              query={query}
              setQuery={setQuery}
              favs={favs}
              recent={recent}
              project={project}
              onOpen={go}
              onOpenWorkspaces={() => { setProjectsTab("projects"); setDialog("workspace"); }}
              onOpenDomain={(id) => { setFocusDomain(id); setMenu(true); }}
            />
          ) : (
          <CalculatorView
            key={calc.id + ":" + rev}
            calc={calc}
            values={values}
            setValues={setValues}
            ctx={ctx}
            fav={favs.includes(calc.id)}
            toggleFav={() => setFavs((f) => (f.includes(calc.id) ? f.filter((x) => x !== calc.id) : [...f, calc.id]))}
            contract={project}
            saveToken={saveToken}
            onSaveRequest={() => setGuided(true)}
            onRunSaved={async (record) => {
              const engine = await openStorage();
              // Saved calculations go into the contract's default hidden work
              // package automatically; the stored level is kept, never shown.
              const hidden = await ensureDefaultWorkPackage(engine, record.projectId);
              await new CalculationRunRepository(engine).put({ ...record, workPackageId: hidden.id });
            }}
            onDatasetSaved={async (dataset) => {
              const engine = await openStorage();
              const hidden = await ensureDefaultWorkPackage(engine, dataset.projectId);
              await new DatasetRepository(engine).put({ ...dataset, workPackageId: hidden.id });
            }}
          />
          )}
        </main>
      </div>

      <footer className="footer">
        <p><strong>Disclaimer.</strong> GeoCalc is for education and checking. Professional or legal work must be verified by a licensed surveyor. Results come with no warranty.</p>
        <p className="no-print">Free and open source (MIT). Everything runs in your browser: no account, no server, no tracking. Your inputs stay on this device.</p>
      </footer>

      {dialog === "workspace" && (
        <ProjectsDialog
          onClose={() => setDialog(null)}
          onOpenContract={openContract}
          currentContractId={project?.projectId ?? null}
          initialTab={projectsTab}
        />
      )}
      {guided && (
        <GuidedSaveDialog
          onClose={() => setGuided(false)}
          onCreated={async (proj, contract) => {
            openContract(proj, contract);
            setGuided(false);
            // Return to the calculation and save it into the new contract.
            setSaveToken((n) => n + 1);
          }}
        />
      )}
      {dialog === "workflows" && (
        <WorkflowDialog project={project} onClose={() => setDialog(null)} onOpenCalculator={(id) => { setDialog(null); go(id); }} />
      )}
      {dialog === "settings" && <SettingsDialog settings={settings} set={setSettings} onClose={() => setDialog(null)} />}
      {dialog === "projects" && <SavedInputsDialog projects={projects} setProjects={setProjects} onSave={saveProject} onLoad={loadProject} onClose={() => setDialog(null)} />}
    </>
  );
}
