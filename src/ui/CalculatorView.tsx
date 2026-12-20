import { useCallback, useEffect, useState } from "react";
import type { Calculator, Ctx, Field, Result, TableColumn, Values } from "../calculators/types";
import { Results } from "./Results";
import { TableInput } from "./TableInput";
import { ImportDialog } from "./Dialogs";
import { Modal } from "./Modal";
import { KnowledgeDialog } from "./KnowledgeDialog";
import { knowledgePage } from "../knowledge/pages";
import { resultToCsv, resultToJson, resultToText } from "./exporters";
import { download } from "./storage";
import { editedLine, provenanceLine } from "./importWizardLogic";
import { splitRows } from "../lib/parse";
import { DOMAINS, catalogueById } from "../catalogue";
import { buildCalculationRun, buildDatasetRecord } from "../domain/provenance";
import type { CalculationRunRecord, DatasetRecord } from "../domain/models";
import type { CurrentProject } from "../storage/currentProject";
import { APP_VERSION } from "../appVersion";
import { LABELS } from "./labels";
import { CalculatorWorkflows, bannerWorkflow } from "./CalculatorWorkflows";
import { WorkflowDialog } from "./WorkflowDialog";
import { calculatorWorkflowCount } from "../workflows/definitions";
import { byId } from "../calculators";
import { completeStageForCalculator } from "../workflows/state";
import { browserStorage, saveWorkflowState } from "../workflows/storage";
import type { ImportedDataset } from "../lib/dataio/types";
import type { ImportedFile } from "./importWizardLogic";
import { checkImportedDataset } from "../domain/quality";

/*
 * The columns a table shows: the ones the calculator declares, else its import
 * roles with a cautious guess at the unit and the kind. A guess only affects
 * the red mark and the header; it never changes how a value is read.
 */
const ANGLE_NAME = /bearing|angle|azimuth|direction|dip/i;
const NUMBER_NAME =
  /^(e|n|h|x|y|z)( from| to)?$|easting|northing|height|distance|depth|offset|chainage|length|radius|hair|sigma|deviation|limit|latitude|longitude|rmse/i;
const METRE_NAME = /^(e|n|h|x|y|z)( from| to)?$|easting|northing|height|distance|depth|offset|chainage|length|radius|hair/i;
const AREA_NAME = /^area$|area \(/i;

function tableColumns(f: Field): TableColumn[] | ((width: number) => TableColumn[]) {
  if (f.columns?.length) return f.columns;
  if (f.dynamicColumns) return f.dynamicColumns;
  return (f.importColumns ?? []).map((name) => {
    const col: TableColumn = { name };
    if (ANGLE_NAME.test(name)) col.kind = "angle";
    else if (NUMBER_NAME.test(name)) {
      col.kind = "number";
      // A unit is shown only where the column is unambiguously a length. A name
      // with a slash ("Latitude / Easting") has two meanings, so it gets none.
      if (METRE_NAME.test(name) && !name.includes("/")) col.unit = "m";
    } else if (AREA_NAME.test(name)) {
      col.kind = "number";
      col.unit = "m²";
    }
    return col;
  });
}

interface Props {
  calc: Calculator;
  values: Values;
  setValues: (v: Values) => void;
  ctx: Ctx;
  fav: boolean;
  toggleFav: () => void;
  /** When set, pressing Compute saves a provenance record into this contract. */
  contract?: CurrentProject | null;
  /** Also accepted under its previous prop name so existing callers keep working. */
  project?: CurrentProject | null;
  onRunSaved?: (run: CalculationRunRecord) => Promise<void>;
  /** When set, an imported data set is stored with the run that used it. */
  onDatasetSaved?: (dataset: DatasetRecord) => Promise<void>;
  /**
   * Called when the user presses Save with no contract open, so the app can
   * open the guided two-step flow (create a Project, then a Contract).
   */
  onSaveRequest?: () => void;
  /** Incremented by the app to save the current calculation after a contract is created. */
  saveToken?: number;
  /**
   * Set when the inputs on screen were loaded from a saved calculation. It is
   * only a notice: the saved calculation itself is never changed.
   */
  reopened?: { savedAt: string; contractName?: string } | null;
  onDismissReopened?: () => void;
  /** Opens another calculator from a workflow panel opened on this page. */
  onOpenCalculator?: (id: string) => void;
}

export function CalculatorView({ calc, values, setValues, ctx, fav, toggleFav, contract, project, onRunSaved, onDatasetSaved, onSaveRequest, saveToken = 0, reopened = null, onDismissReopened, onOpenCalculator }: Props) {
  const activeContract = contract ?? project ?? null;
  const [out, setOut] = useState<{ result?: Result; error?: string }>({});
  const [tab, setTab] = useState<"calc" | "working" | "workflows">("calc");
  const [dirty, setDirty] = useState(false);
  const [imp, setImp] = useState<Field | null>(null);
  const [copied, setCopied] = useState(false);
  const [imported, setImported] = useState<{
    dataset: ImportedDataset;
    file?: ImportedFile;
    /** The record already stored for this import, reused on later computes. */
    saved?: DatasetRecord;
    fieldKey: string;
    text: string;
  } | null>(null);
  const [lastRun, setLastRun] = useState<CalculationRunRecord | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [about, setAbout] = useState(false);
  /** The workflow whose panel is open from the Workflows tab, if any. */
  const [wfPanel, setWfPanel] = useState<string | null>(null);
  /** Bumped when a workflow stage is marked done, so the banner and the Workflows tab refresh. */
  const [wfRevision, setWfRevision] = useState(0);
  const wfProjectId = activeContract?.projectId ?? "";
  /** An import that would overwrite rows already in the field, waiting for an answer. */
  const [pending, setPending] = useState<{ field: Field; text: string; dataset?: ImportedDataset; file?: ImportedFile } | null>(null);

  const run = useCallback(
    (v: Values, saveToProject = false) => {
      try {
        const result = calc.compute(v, ctx);
        setOut({ result });
        if (saveToProject && activeContract && onRunSaved) {
          // When the numbers came from an imported file, store that file's
          // original cells and link the run to them, so the observation can be
          // traced back to what the surveyor wrote.
          // The same import is stored once: a later compute of the same data
          // reuses the record, instead of writing the file again.
          const reused = imported?.saved;
          const dataset =
            reused ??
            (imported && onDatasetSaved
              ? buildDatasetRecord({
                  projectId: activeContract.projectId,
                  workPackageId: activeContract.workPackageId,
                  fileName: imported.dataset.source.fileName,
                  sha256: imported.dataset.source.sha256,
                  sourceBytes: imported.file?.bytes,
                  mediaType: imported.file?.mediaType,
                  rows: imported.dataset.rows.map((row) => row.original),
                  appVersion: APP_VERSION,
                })
              : undefined);
          const record = buildCalculationRun({
            projectId: activeContract.projectId,
            workPackageId: activeContract.workPackageId,
            calculatorId: calc.id,
            calculatorVersion: catalogueById(calc.id)?.version ?? 1,
            inputs: v,
            result,
            appVersion: APP_VERSION,
            method: calc.title,
            evidence: catalogueById(calc.id)?.evidence,
            ...(dataset
              ? { sourceDatasetIds: [dataset.id], sourceDatasetHashes: { [dataset.id]: dataset.sha256 ?? "" } }
              : {}),
          });
          setSaveError(false);
          const save = async () => {
            // A reused record is already in the store: writing it again would
            // only repeat the file.
            if (dataset && !reused) await onDatasetSaved!(dataset);
            await onRunSaved(record);
          };
          void save()
            .then(() => {
              setLastRun(record);
              if (dataset && !reused) {
                setImported((current) => (current && current.dataset === imported?.dataset ? { ...current, saved: dataset } : current));
              }
            })
            .catch(() => setSaveError(true));
        }
      } catch (e) {
        const m = e instanceof Error ? e.message : String(e);
        setOut({ error: m.charAt(0).toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? "" : ".") });
      }
      setDirty(false);
    },
    [calc, ctx, activeContract, onRunSaved, onDatasetSaved, imported]
  );

  // Every calculator opens pre-filled and shows its result immediately.
  useEffect(() => {
    run(values);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calc.id, ctx]);

  // After the guided flow creates a contract, save the calculation into it.
  useEffect(() => {
    if (saveToken > 0 && activeContract && onRunSaved) run(values, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveToken]);

  /** Put imported rows into a field, remember where they came from, and compute. */
  const applyImport = (field: Field, text: string, dataset?: ImportedDataset, file?: ImportedFile) => {
    const v = { ...values, [field.key]: text };
    setValues(v);
    run(v);
    setImported(dataset ? { dataset, file, fieldKey: field.key, text } : null);
  };

  const change = (key: string, val: string | boolean) => {
    setValues({ ...values, [key]: val });
    setDirty(true);
  };

  const loadExample = () => {
    setValues({ ...calc.example });
    run({ ...calc.example });
  };
  const clear = () => {
    const v: Values = { ...values };
    calc.fields.forEach((f) => {
      if (f.type === "text" || f.type === "textarea") v[f.key] = "";
      if (f.type === "checkbox") v[f.key] = false;
    });
    setValues(v);
    setOut({});
    setDirty(false);
  };

  const copy = async () => {
    if (!out.result) return;
    const text = resultToText(calc.title, out.result);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  /** Save with no contract open asks the app for the guided flow. */
  const requestSave = () => {
    if (activeContract) run(values, true);
    else onSaveRequest?.();
  };
  const entry = catalogueById(calc.id);
  /** What this calculator's method rests on. Empty only if a page is missing. */
  const references = knowledgePage(calc.id)?.references ?? [];
  const visibleFields = calc.fields.filter((f) => !f.showIf || f.showIf(values));
  // A group heading appears once, above the first field that names it.
  const seenGroups = new Set<string>();
  const groupedFields = visibleFields.map((f) => {
    const start = Boolean(f.group) && !seenGroups.has(f.group!);
    if (f.group) seenGroups.add(f.group);
    return { field: f, groupStart: start };
  });

  // Workflows relevant to this calculator, derived from the catalogue and definitions.
  const wfDiscipline = entry?.discipline ?? "";
  const wfCount = calculatorWorkflowCount(calc.id, wfDiscipline);
  // The one-line banner above a result: only when a workflow is in progress and
  // this calculator is its current stage, and only after a calculation.
  const banner = out.result && !out.error ? bannerWorkflow(calc.id, wfDiscipline, wfProjectId) : null;
  // Re-read workflow progress whenever a stage is marked done or the tab changes.
  void wfRevision;

  return (
    <article>
      <div className="titlebar">
        <div>
          {entry && (
            <p className="crumb">
              {DOMAINS.find((d) => d.id === entry.domain)?.name ?? "GeoCalc"}
              {" / "}
              {entry.discipline}
            </p>
          )}
          <h1 className="page">{calc.title}</h1>
          <p className="hint">{calc.hint}</p>
          {entry && (
            <p className="status-line">
              <span className={"badge impl-" + entry.implementation} title={entry.statusBasis}>implementation: {entry.implementation}</span>
              <span className={"badge ev-" + entry.evidence} title={entry.statusBasis}>evidence: {entry.evidence}</span>
            </p>
          )}
        </div>
        <button className="star no-print" aria-pressed={fav} aria-label={fav ? "Remove from favourites" : "Add to favourites"} title="Favourite" onClick={toggleFav}>{fav ? "★" : "☆"}</button>
      </div>

      <div
        className="tabs no-print"
        role="tablist"
        aria-label={LABELS.calculatorTab.tabsLabel}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
          e.preventDefault();
          const order: Array<"calc" | "working" | "workflows"> = ["calc", "working", "workflows"];
          const at = order.indexOf(tab);
          let next = at;
          if (e.key === "ArrowRight") next = (at + 1) % order.length;
          if (e.key === "ArrowLeft") next = (at - 1 + order.length) % order.length;
          if (e.key === "Home") next = 0;
          if (e.key === "End") next = order.length - 1;
          setTab(order[next]);
          const host = e.currentTarget as HTMLElement;
          queueMicrotask(() => host.querySelector<HTMLButtonElement>(`[data-tab="${order[next]}"]`)?.focus());
        }}
      >
        <button
          role="tab"
          id={`tab-calc-${calc.id}`}
          data-tab="calc"
          aria-controls="panel-calc"
          aria-selected={tab === "calc"}
          tabIndex={tab === "calc" ? 0 : -1}
          onClick={() => setTab("calc")}
        >
          {LABELS.calculatorTab.calculator}
        </button>
        <button
          role="tab"
          id={`tab-working-${calc.id}`}
          data-tab="working"
          aria-controls="panel-working"
          aria-selected={tab === "working"}
          tabIndex={tab === "working" ? 0 : -1}
          onClick={() => setTab("working")}
        >
          {LABELS.calculatorTab.working}
        </button>
        <button
          role="tab"
          id={`tab-workflows-${calc.id}`}
          data-tab="workflows"
          aria-controls="panel-workflows"
          aria-selected={tab === "workflows"}
          tabIndex={tab === "workflows" ? 0 : -1}
          onClick={() => setTab("workflows")}
        >
          {LABELS.calculatorTab.workflows}
          <span className="tab-count" aria-label={LABELS.calculatorTab.count(wfCount)}> {wfCount}</span>
        </button>
      </div>

      {reopened && (
        <div className="note info reopen-banner no-print" role="status" aria-live="polite" data-testid="reopen-banner">
          <p>
            <strong>{LABELS.reopen.bannerTitle}.</strong>{" "}
            {LABELS.reopen.bannerDetail(reopened.savedAt, reopened.contractName)}
          </p>
          {onDismissReopened && (
            <button type="button" className="btn ghost small" onClick={onDismissReopened}>
              {LABELS.reopen.dismissed}
            </button>
          )}
        </div>
      )}

      <div className="save-bar no-print" role="status" aria-live="polite">
        {activeContract ? (
          <>
            <span className="save-state">{LABELS.contract.savedTo}: <strong>{activeContract.projectName}</strong></span>
            <button type="button" className="btn small" onClick={requestSave}>{LABELS.save}</button>
          </>
        ) : (
          <>
            <span className="save-state">{LABELS.notSaved}</span>
            <button type="button" className="btn small" onClick={requestSave}>{LABELS.save}</button>
          </>
        )}
      </div>

      <div
        id="panel-calc"
        role="tabpanel"
        aria-labelledby={`tab-calc-${calc.id}`}
        hidden={tab !== "calc"}
        style={{ display: tab === "calc" ? "block" : "none" }}
        className="print-show"
      >
        <div className="calc-grid">
        <form className="card no-print-card" onSubmit={(e) => { e.preventDefault(); if (activeContract) run(values, true); else run(values); }}>
          <h2>Inputs</h2>
          <p className="sub">The example is already loaded. Paste into any cell, or use Import data… for a file. Nothing is rounded or reformatted: a value keeps the digits you type.</p>
          <div className="fields">
            {groupedFields.map(({ field: f, groupStart }) => {
              const id = `f-${calc.id}-${f.key}`;
              const val = values[f.key];
              const cls = f.half ? "" : "full";
              const cols = f.type === "textarea" ? tableColumns(f) : null;
              const tabular = cols !== null && (typeof cols === "function" || cols.length > 0);
              if (f.type === "checkbox")
                return (
                  <div key={f.key} className={cls || "full"}>
                    <label className="check"><input type="checkbox" checked={!!val} onChange={(e) => change(f.key, e.target.checked)} /> {f.label}</label>
                  </div>
                );
              return (
                <div key={f.key} className={cls}>
                  {groupStart && <h3 className="field-group">{f.group}</h3>}
                  <label className="lbl" htmlFor={id}>{f.label}</label>
                  {f.type === "select" ? (
                    <select id={id} value={String(val ?? "")} onChange={(e) => change(f.key, e.target.value)}>
                      {f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : tabular ? (
                    <TableInput
                      value={String(val ?? "")}
                      onChange={(text) => change(f.key, text)}
                      columns={cols!}
                      raw={f.rawLines}
                      label={f.label}
                    />
                  ) : f.type === "textarea" ? (
                    <textarea id={id} rows={f.rows ?? 5} value={String(val ?? "")} spellCheck={false} autoCapitalize="off" autoCorrect="off" onChange={(e) => change(f.key, e.target.value)} />
                  ) : (
                    <input id={id} type="text" value={String(val ?? "")} spellCheck={false} autoCapitalize="off" autoCorrect="off" onChange={(e) => change(f.key, e.target.value)} />
                  )}
                  {f.type === "textarea" && (
                    <>
                      <div style={{ marginTop: 6 }}>
                        <button type="button" className="btn ghost small" onClick={() => setImp(f)} title="Import CSV, TSV or pasted data" aria-label={`Import data for ${f.label}`}>Import data…</button>
                      </div>
                      {imported && imported.fieldKey === f.key && (
                        <>
                          <p className="hint iw-provenance">
                            {String(values[f.key] ?? "") === imported.text
                              ? provenanceLine(imported.dataset)
                              : editedLine(imported.dataset.source.fileName)}
                          </p>
                          {checkImportedDataset(imported.dataset).map((finding) => (
                            <p
                              key={finding.id}
                              className={finding.severity === "error" ? "error" : "note warn"}
                              role={finding.severity === "error" ? "alert" : "status"}
                            >
                              <strong>{finding.severity === "error" ? "Data problem." : "Check."}</strong> {finding.message} {finding.remedy}
                            </p>
                          ))}
                        </>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <div className="row no-print">
            <button type="submit" className="btn">Compute</button>
            <button type="button" className="btn ghost" onClick={loadExample}>Load example</button>
            <button type="button" className="btn ghost" onClick={clear}>Clear</button>
            <button type="button" className="btn ghost" onClick={() => setAbout(true)}>About</button>
            {dirty && <span className="stale" role="status">Inputs changed: press Compute.</span>}
          </div>
        </form>

        <div className="calc-results">
        {saveError && <div className="error" role="alert">The result was computed but could not be saved to the contract. Export it now if you need a copy.</div>}
        {lastRun && activeContract && (
          <div className="hint iw-provenance" role="status">
            <p>
              {LABELS.contract.savedTo} “{activeContract.projectName}” · {lastRun.calculatorId} v{lastRun.calculatorVersion} · GeoCalc {lastRun.appVersion} · {new Date(lastRun.createdAt).toLocaleString()}
              {lastRun.warnings.length > 0 ? " · " + lastRun.warnings.length + " warning(s) recorded" : ""}
            </p>
            <p>
              Method: {lastRun.method}
              {lastRun.units && Object.keys(lastRun.units).length > 0 ? " · Units: " + Object.entries(lastRun.units).map(([k, v]) => `${k} ${v}`).join(", ") : ""}
              {lastRun.crs ? " · CRS: " + lastRun.crs : " · No CRS"}
              {" · Evidence: " + lastRun.evidence}
            </p>
            {imported?.saved && (
              <p>
                Source data: {imported.saved.fileName ?? imported.saved.name}
                {imported.saved.sha256 ? " · SHA-256 " + imported.saved.sha256 : ""}
              </p>
            )}
          </div>
        )}
        {out.error && <div className="error" role="alert">{out.error}</div>}
        {!out.error && !out.result && <div className="note">Enter your data and press Compute.</div>}
        {banner && (
          <div className="note info wf-banner no-print" role="status" aria-label={LABELS.calculatorTab.bannerAria} data-testid="wf-banner">
            <span>
              <strong>{banner.workflow.title}</strong> ·{" "}
              {LABELS.calculatorTab.stageOf(banner.stage.number, banner.stage.total, banner.stage.stage.title)}
            </span>
            <button
              type="button"
              className="btn small"
              onClick={() => {
                // Marked by calculator id: stage ids repeat across workflows.
                saveWorkflowState(browserStorage(), completeStageForCalculator(banner.state, calc.id));
                setWfRevision((r) => r + 1);
              }}
            >
              {LABELS.calculatorTab.markStageDone}
            </button>
          </div>
        )}
        {out.result && !out.error && (
          <>
            <Results blocks={out.result.blocks} />
            <div className="row no-print" style={{ marginBottom: 14 }}>
              <button className="btn ghost" onClick={copy}>{copied ? "Copied ✓" : "Copy results"}</button>
              <button className="btn ghost" onClick={() => download(`${calc.id}.csv`, resultToCsv(calc.title, out.result!), "text/csv")}>Export CSV</button>
              <button className="btn ghost" onClick={() => download(`${calc.id}.json`, resultToJson(calc.title, out.result!), "application/json")}>Export JSON</button>
              <button className="btn ghost" onClick={() => window.print()}>Print or save as PDF</button>
            </div>
          </>
        )}
        </div>
        </div>
      </div>

      <section className="card print-only" aria-hidden="true">
        <h3>Inputs used</h3>
        {calc.fields.filter((f) => f.type !== "checkbox" && (!f.showIf || f.showIf(values))).map((f) => (
          <div key={f.key} style={{ marginBottom: 6 }}>
            <div style={{ fontWeight: "var(--w-medium)", fontSize: "var(--fs-small)", lineHeight: "var(--lh-small)" }}>{f.label}</div>
            <pre className="raw-value" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{f.type === "select" ? f.options?.find((o) => o.value === values[f.key])?.label : String(values[f.key] ?? "")}</pre>
          </div>
        ))}
        <p style={{ color: "var(--muted)" }}>Printed {new Date().toLocaleString()}. For education and checking; professional or legal work must be verified by a licensed surveyor.</p>
      </section>

      <section
        id="panel-working"
        role="tabpanel"
        aria-labelledby={`tab-working-${calc.id}`}
        className={`card working ${tab === "working" ? "open" : ""}`}
        aria-label="Working"
      >
        <h2 style={{ fontFamily: "var(--text)" }}>Working</h2>
        <p className="sub" style={{ fontFamily: "var(--text)", textIndent: 0, paddingLeft: 0 }}>Formulas with your numbers substituted.</p>
        {out.result?.working?.length ? out.result.working.map((w, i) => <p key={i}>{w}</p>) : <p style={{ paddingLeft: 0, textIndent: 0 }}>Compute a result first to see the working.</p>}
      </section>

      <section className="card sources" aria-label="Sources">
        <h2>Sources</h2>
        {references.length === 0 ? (
          <p className="sub">No source is recorded for this calculator.</p>
        ) : (
          <ul className="report-list">
            {references.map((text, i) => <li key={i}>{text}</li>)}
          </ul>
        )}
        <p className="hint">For education and checking; professional or legal work must be verified by a licensed surveyor.</p>
      </section>


      <div
        id="panel-workflows"
        role="tabpanel"
        aria-labelledby={`tab-workflows-${calc.id}`}
        hidden={tab !== "workflows"}
        className="no-print"
        style={{ display: tab === "workflows" ? "block" : "none" }}
      >
        <CalculatorWorkflows
          calculatorId={calc.id}
          discipline={wfDiscipline}
          projectId={wfProjectId}
          revision={wfRevision}
          onChanged={() => setWfRevision((r) => r + 1)}
          onOpenPanel={(id) => setWfPanel(id)}
        />
      </div>

      {wfPanel && (
        <WorkflowDialog
          project={activeContract}
          initialWorkflowId={wfPanel}
          onClose={() => {
            setWfPanel(null);
            setWfRevision((r) => r + 1);
          }}
          onOpenCalculator={(id) => {
            setWfPanel(null);
            if (byId(id) && id !== calc.id) {
              location.hash = "/" + id;
            } else if (onOpenCalculator) {
              onOpenCalculator(id);
            }
          }}
        />
      )}

      {about && <KnowledgeDialog calculatorId={calc.id} onClose={() => setAbout(false)} />}
      {imp && (
        <ImportDialog
          roles={imp.importColumns ?? []}
          calcId={calc.id}
          onClose={() => setImp(null)}
          onApply={(text: string, dataset?: ImportedDataset, file?: ImportedFile) => {
            const existing = String(values[imp.key] ?? "").trim();
            // Never overwrite rows that are already there without asking.
            if (existing !== "") {
              setPending({ field: imp, text, dataset, file });
              return;
            }
            applyImport(imp, text, dataset, file);
          }}
        />
      )}
      {pending && (
        <Modal title="Replace the rows already here?" onClose={() => setPending(null)}>
          <p>
            “{pending.field.label}” already has {splitRows(String(values[pending.field.key] ?? "")).length} row
            {splitRows(String(values[pending.field.key] ?? "")).length === 1 ? "" : "s"}.
            Replace them with the {splitRows(pending.text).length} imported row{splitRows(pending.text).length === 1 ? "" : "s"}, or add the new rows after them?
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={() => { applyImport(pending.field, pending.text, pending.dataset, pending.file); setPending(null); }}>
              Replace them
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                const existing = String(values[pending.field.key] ?? "").trimEnd();
                applyImport(pending.field, existing ? `${existing}\n${pending.text}` : pending.text, pending.dataset, pending.file);
                setPending(null);
              }}
            >
              Add after them
            </button>
            <button type="button" className="btn ghost" onClick={() => setPending(null)}>Cancel</button>
          </div>
        </Modal>
      )}
    </article>
  );
}
