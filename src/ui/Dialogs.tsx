import { useRef, useState } from "react";
import { isProject } from "./storage";
import type { Settings, Project } from "./storage";
import { download } from "./storage";
import { Modal } from "./Modal";
import { DataImportDialog } from "./DataImportDialog";
import { ImportWizard } from "./ImportWizard";
import type { ImportedDataset } from "../lib/dataio/types";
import type { ImportedFile } from "./importWizardLogic";

export { Modal } from "./Modal";
export { DataImportDialog } from "./DataImportDialog";

/** The four-step import wizard. Pasting data shows the existing quick import instead. */
export function ImportDialog({ roles, onApply, onClose, calcId, calcTitle }: {
  roles: string[];
  onApply: (text: string, dataset?: ImportedDataset, file?: ImportedFile) => void;
  onClose: () => void;
  calcId?: string;
  calcTitle?: string;
}) {
  const [quickText, setQuickText] = useState<string | null>(null);
  const title = calcTitle ?? "Import data";
  return (
    <Modal title={title} onClose={onClose}>
      {quickText !== null ? (
        <DataImportDialog
          bare
          initialText={quickText}
          roles={roles}
          title={title}
          onClose={onClose}
          onApply={(text) => onApply(text)}
        />
      ) : (
        <ImportWizard roles={roles} onApply={onApply} onClose={onClose} calcId={calcId} onPaste={setQuickText} />
      )}
    </Modal>
  );
}

export function SettingsDialog({ settings, set, onClose }: { settings: Settings; set: (s: Settings) => void; onClose: () => void }) {
  return (
    <Modal title="Settings" onClose={onClose}>
      <div className="fields">
        <div>
          <label className="lbl" htmlFor="s-dec">Decimal places in results</label>
          <select id="s-dec" value={settings.dec} onChange={(e) => set({ ...settings, dec: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div>
          <label className="lbl" htmlFor="s-ang">Angle format</label>
          <select id="s-ang" value={settings.angle} onChange={(e) => set({ ...settings, angle: e.target.value as Settings["angle"] })}>
            <option value="dms">Degrees-minutes-seconds</option>
            <option value="deg">Decimal degrees</option>
            <option value="gon">Gon (grad)</option>
          </select>
        </div>
        <div>
          <label className="lbl" htmlFor="s-theme">Theme</label>
          <select id="s-theme" value={settings.theme} onChange={(e) => set({ ...settings, theme: e.target.value as Settings["theme"] })}>
            <option value="auto">Follow my device</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
      </div>
      <p className="hint" style={{ marginTop: 12 }}>Lengths are entered and shown in metres. Calculations use full double precision; decimals only affect what is displayed.</p>
    </Modal>
  );
}

/** The saved-inputs list and its save / load / export / import controls. */
export function SavedInputsPanel({ projects, setProjects, onSave, onLoad }: {
  projects: Project[];
  setProjects: (p: Project[]) => void;
  onSave: (name: string) => void;
  onLoad: (p: Project) => void;
}) {
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) {
      setMsg("That file is larger than 5 MB, so it is not a GeoCalc project.");
      return;
    }
    try {
      const p = JSON.parse(await f.text()) as unknown;
      if (!isProject(p)) throw new Error("bad");
      setProjects([p, ...projects.filter((x) => x.name !== p.name)]);
      setMsg(`Imported "${p.name}".`);
    } catch {
      setMsg("That file is not a GeoCalc project (JSON expected).");
    }
  };
  return (
    <>
      <p className="hint">This saves the numbers typed into every calculator under one name, in this browser only. It is separate from a Project: a Project holds its Contracts, and each Contract keeps saved calculations and data files. Export to keep a copy or move it to another device.</p>
      <div className="row" style={{ marginTop: 0 }}>
        <input type="text" aria-label="Project name" placeholder="Project name, e.g. Plot 14 Garki" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
        <button className="btn" disabled={!name.trim()} onClick={() => { onSave(name.trim()); setMsg(`Saved "${name.trim()}".`); setName(""); }}>Save current work</button>
      </div>
      {msg && <p role="status" className="pass">{msg}</p>}
      <div style={{ marginTop: 12 }}>
        {projects.length === 0 && <p className="hint">No saved projects yet.</p>}
        {projects.map((p) => (
          <div className="proj" key={p.name}>
            <span className="name">{p.name} <small>{new Date(p.saved).toLocaleString()}</small></span>
            <button className="btn small" onClick={() => onLoad(p)}>Load</button>
            <button className="btn ghost small" onClick={() => download(`${p.name.replace(/[^\w-]+/g, "_")}.geocalc.json`, JSON.stringify(p, null, 2), "application/json")}>Export</button>
            <button className="btn ghost small danger" onClick={() => setProjects(projects.filter((x) => x.name !== p.name))}>Delete</button>
          </div>
        ))}
      </div>
      <div className="row">
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button className="btn ghost" onClick={() => fileRef.current?.click()}>Import project file…</button>
      </div>
    </>
  );
}

/** The saved-inputs feature on its own, kept for callers that open it directly. */
export function ProjectsDialog({ projects, setProjects, onSave, onLoad, onClose }: {
  projects: Project[];
  setProjects: (p: Project[]) => void;
  onSave: (name: string) => void;
  onLoad: (p: Project) => void;
  onClose: () => void;
}) {
  return (
    <Modal title="Saved inputs" onClose={onClose}>
      <SavedInputsPanel
        projects={projects}
        setProjects={setProjects}
        onSave={onSave}
        onLoad={(p) => { onLoad(p); onClose(); }}
      />
    </Modal>
  );
}
