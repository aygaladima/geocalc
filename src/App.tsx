import { useCallback, useEffect, useMemo, useState } from "react";
import { CALCULATORS, byId } from "./calculators";
import { catalogueById, domainGroups, menuLabel, searchCatalogue } from "./catalogue";
import type { Values } from "./calculators/types";
import { CalculatorView } from "./ui/CalculatorView";
import { HomeView } from "./ui/HomeView";
import { ProjectsDialog, SettingsDialog } from "./ui/Dialogs";
import { WorkspaceDialog } from "./ui/WorkspaceDialog";
import { WorkflowDialog } from "./ui/WorkflowDialog";
import { UpdateNotice } from "./ui/UpdateNotice";
import { getCurrentProject, setCurrentProject, type CurrentProject } from "./storage/currentProject";
import { openStorage } from "./storage/engine";
import { CalculationRunRepository, DatasetRepository } from "./storage/repositories";
import { DEFAULT_SETTINGS, makeCtx, useStored, type Project, type Settings } from "./ui/storage";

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
  /** A domain chosen on the home page, opened in the menu. */
  const [focusDomain, setFocusDomain] = useState<string | null>(null);
  /** The top-bar actions, folded away on a phone. */
  const [more, setMore] = useState(false);
  const [project, setProject] = useState<CurrentProject | null>(() => getCurrentProject());
  const [rev, setRev] = useState(0);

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

  const openProject = (p: { id: string; name: string }, workPackage?: { id: string; name: string }) => {
    const next: CurrentProject = {
      projectId: p.id,
      projectName: p.name,
      workPackageId: workPackage?.id,
      workPackageName: workPackage?.name,
    };
    setProject(next);
    setCurrentProject(next);
  };

  const saveProject = (name: string) =>
    setProjects([{ name, saved: new Date().toISOString(), values: all, current: calc?.id ?? "" }, ...projects.filter((p) => p.name !== name)]);
  const loadProject = (p: Project) => {
    setAll(p.values);
    setRev((r) => r + 1);
    if (byId(p.current)) go(p.current);
  };

  const actions = [
    { id: "workspace", label: "Workspaces", title: "Workspaces hold projects, work packages, runs and backups", run: () => setDialog("workspace") },
    { id: "workflows", label: "Workflows", title: "Guided sequences of calculators for a whole job", run: () => setDialog("workflows") },
    ...(project
      ? [{ id: "project", label: `Project: ${project.projectName}`, title: "Change the open project", run: () => setDialog("workspace") }]
      : []),
    { id: "inputs", label: "Saved inputs", title: "Save or load the numbers typed into every calculator", run: () => setDialog("projects") },
    { id: "settings", label: "Settings", title: "Decimals, angle format and theme", run: () => setDialog("settings") },
  ];

  return (
    <>
      <a className="skip" href="#main">Skip to the calculator</a>
      <header className="topbar no-print">
        <button className="btn ghost small menu-btn" aria-label="Open calculator menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>☰ Menu</button>
        <button className="brand" onClick={goHome} aria-label="GeoCalc home">GeoCalc</button>
        <div className="search">
          <input type="search" aria-label="Search calculators and tools" placeholder="Search: bowditch, curve, UTM, RL…" value={query} onChange={(e) => setQuery(e.target.value)} />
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
              onOpenWorkspaces={() => setDialog("workspace")}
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
            project={project}
            onRunSaved={async (record) => {
              const engine = await openStorage();
              await new CalculationRunRepository(engine).put(record);
            }}
            onDatasetSaved={async (dataset) => {
              const engine = await openStorage();
              await new DatasetRepository(engine).put(dataset);
            }}
          />
          )}
        </main>
      </div>

      <footer className="footer">
        <p><strong>Disclaimer.</strong> GeoCalc is for education and checking. Professional or legal work must be verified by a licensed surveyor. Results come with no warranty.</p>
        <p className="no-print">Free and open source (MIT). Everything runs in your browser: no account, no server, no tracking. Your inputs stay on this device.</p>
      </footer>

      {dialog === "workspace" && <WorkspaceDialog onClose={() => setDialog(null)} onOpenProject={openProject} />}
      {dialog === "workflows" && (
        <WorkflowDialog project={project} onClose={() => setDialog(null)} onOpenCalculator={(id) => { setDialog(null); go(id); }} />
      )}
      {dialog === "settings" && <SettingsDialog settings={settings} set={setSettings} onClose={() => setDialog(null)} />}
      {dialog === "projects" && <ProjectsDialog projects={projects} setProjects={setProjects} onSave={saveProject} onLoad={loadProject} onClose={() => setDialog(null)} />}
    </>
  );
}
