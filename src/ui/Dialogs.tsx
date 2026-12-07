import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Settings, Project } from "./storage";
import { download } from "./storage";
import { parseCsv } from "./exporters";

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <h2>{title}</h2>
        {children}
        <div className="row"><button className="btn ghost" onClick={onClose}>Close</button></div>
      </div>
    </div>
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

export function ProjectsDialog({ projects, setProjects, onSave, onLoad, onClose }: {
  projects: Project[];
  setProjects: (p: Project[]) => void;
  onSave: (name: string) => void;
  onLoad: (p: Project) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const p = JSON.parse(await f.text()) as Project;
      if (!p || typeof p.name !== "string" || typeof p.values !== "object") throw new Error("bad");
      setProjects([p, ...projects.filter((x) => x.name !== p.name)]);
      setMsg(`Imported "${p.name}".`);
    } catch {
      setMsg("That file is not a GeoCalc project (JSON expected).");
    }
  };
  return (
    <Modal title="Projects" onClose={onClose}>
      <p className="hint">A project stores the inputs of every calculator under a name, in this browser only. Export to keep a copy or move it to another device.</p>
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
            <button className="btn small" onClick={() => { onLoad(p); onClose(); }}>Load</button>
            <button className="btn ghost small" onClick={() => download(`${p.name.replace(/[^\w-]+/g, "_")}.geocalc.json`, JSON.stringify(p, null, 2), "application/json")}>Export</button>
            <button className="btn ghost small danger" onClick={() => setProjects(projects.filter((x) => x.name !== p.name))}>Delete</button>
          </div>
        ))}
      </div>
      <div className="row">
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button className="btn ghost" onClick={() => fileRef.current?.click()}>Import project file…</button>
      </div>
    </Modal>
  );
}

export function ImportDialog({ roles, onApply, onClose }: { roles: string[]; onApply: (text: string) => void; onClose: () => void }) {
  const [rows, setRows] = useState<string[][]>([]);
  const [header, setHeader] = useState(true);
  const [map, setMap] = useState<number[]>(roles.map((_, i) => i));
  const [fileName, setFileName] = useState("");
  const [err, setErr] = useState("");
  const load = async (f: File | undefined) => {
    if (!f) return;
    const parsed = parseCsv(await f.text());
    if (parsed.length === 0) { setErr("The file is empty."); return; }
    setErr("");
    setFileName(f.name);
    setRows(parsed);
    // guess mapping from header names
    const h = parsed[0].map((x) => x.toLowerCase());
    setMap(roles.map((r, i) => { const k = h.findIndex((x) => x.includes(r.toLowerCase().split(/[ /]/)[0])); return k >= 0 ? k : Math.min(i, parsed[0].length - 1); }));
  };
  const cols = rows[0]?.length ?? 0;
  const data = header ? rows.slice(1) : rows;
  const problems: string[] = [];
  data.forEach((r, i) => {
    map.forEach((c, j) => {
      if (c >= 0 && (r[c] ?? "") === "") problems.push(`Row ${i + 1 + (header ? 1 : 0)}: "${roles[j]}" is empty`);
    });
  });
  const text = data.map((r) => map.map((c) => (c >= 0 ? r[c] ?? "" : "")).join(", ")).join("\n");
  return (
    <Modal title="Import a CSV file" onClose={onClose}>
      <p className="hint">Choose a CSV file, tell GeoCalc which column is which, check the preview, then press Use these rows.</p>
      <input type="file" accept=".csv,.txt,text/csv" aria-label="CSV file" onChange={(e) => load(e.target.files?.[0])} />
      {err && <p className="error">{err}</p>}
      {rows.length > 0 && (
        <>
          <p>{fileName}: {rows.length} rows, {cols} columns.</p>
          <label className="check"><input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} /> First row is a header</label>
          <div className="fields" style={{ marginTop: 10 }}>
            {roles.map((r, j) => (
              <div key={r}>
                <label className="lbl" htmlFor={`map-${j}`}>{r}</label>
                <select id={`map-${j}`} value={map[j]} onChange={(e) => setMap(map.map((m, k) => (k === j ? Number(e.target.value) : m)))}>
                  <option value={-1}>(leave empty)</option>
                  {rows[0].map((h, i) => <option key={i} value={i}>{header ? `${i + 1}: ${h}` : `Column ${i + 1}`}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="tablewrap" style={{ marginTop: 10 }}>
            <table className="data">
              <thead><tr>{roles.map((r) => <th key={r}>{r}</th>)}</tr></thead>
              <tbody>{data.slice(0, 8).map((r, i) => <tr key={i}>{map.map((c, j) => <td key={j}>{c >= 0 ? r[c] ?? "" : ""}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {problems.length > 0 ? (
            <div className="note warn" style={{ marginTop: 10 }}>
              {problems.length} empty cell{problems.length > 1 ? "s" : ""} in the mapped columns (empty cells are fine for levelling readings that are not taken):
              <ul style={{ margin: "4px 0 0 18px" }}>{problems.slice(0, 6).map((p) => <li key={p}>{p}</li>)}{problems.length > 6 && <li>… and {problems.length - 6} more</li>}</ul>
            </div>
          ) : <p className="pass">No empty cells found. Numbers are checked when you press Compute, with the row number in any error.</p>}
          <div className="row"><button className="btn" onClick={() => { onApply(text); onClose(); }}>Use these {data.length} rows</button></div>
        </>
      )}
    </Modal>
  );
}
