// A printed report of a project's runs: what was computed, when, by which
// method, from which data, and with which warnings. The report is data only —
// nothing in it is recomputed, so it cannot disagree with the saved runs.
import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { CalculationRunRecord, DatasetRecord, ProjectRecord, WorkPackageRecord } from "../domain/models";
import { catalogueById } from "../catalogue";

/** Printed on every report. The same words as the calculator's print view. */
export const REPORT_DISCLAIMER =
  "For education and checking; professional or legal work must be verified by a licensed surveyor.";

export interface ProjectReportData {
  project: ProjectRecord;
  workspaceName: string;
  workPackages: WorkPackageRecord[];
  datasets: DatasetRecord[];
  runs: CalculationRunRecord[];
  generatedAt: string;
  appVersion: string;
}

const when = (iso: string) => new Date(iso).toLocaleString();

/** The calculator's name, or its id when the catalogue no longer knows it. */
function calculatorTitle(id: string) {
  return catalogueById(id)?.title ?? id;
}

/**
 * The report itself. Runs are listed newest first. A run whose numbers came
 * from an imported file shows that file and its checksum; a run typed by hand
 * shows its inputs, because there is no file to point at.
 */
export function ProjectReport({ data }: { data: ProjectReportData }) {
  const runs = [...data.runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const datasets = new Map(data.datasets.map((d) => [d.id, d]));
  const packages = new Map(data.workPackages.map((w) => [w.id, w]));
  const warnings = runs.filter((r) => r.warnings.length > 0);

  return (
    <article className="report">
      <header className="report-head">
        <p className="report-kicker">GeoCalc {data.appVersion} — project report</p>
        <h1>{data.project.name}</h1>
        <div className="kv">
          <div>Workspace</div>
          <div>{data.workspaceName}</div>
          <div>Project</div>
          <div>{data.project.name}</div>
          <div>Status</div>
          <div>{data.project.status}</div>
          <div>Generated</div>
          <div>{when(data.generatedAt)}</div>
          <div>Application</div>
          <div>GeoCalc {data.appVersion}</div>
        </div>
        {data.project.description && <p className="report-desc">{data.project.description}</p>}
      </header>

      <section aria-labelledby="report-packages">
        <h2 id="report-packages">Work packages</h2>
        {data.workPackages.length === 0 ? (
          <p className="report-empty">No work packages in this project.</p>
        ) : (
          <ul className="report-list">
            {data.workPackages.map((w) => (
              <li key={w.id}>
                <strong>{w.name}</strong>
                {w.discipline ? ` — ${w.discipline}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="report-runs">
        <h2 id="report-runs">Calculation runs ({runs.length})</h2>
        {runs.length === 0 ? (
          <p className="report-empty">No calculations have been saved for this project yet.</p>
        ) : (
          <ol className="report-runs">
            {runs.map((r) => {
              const sources = (r.sourceDatasetIds ?? []).map((id) => datasets.get(id)).filter((d): d is DatasetRecord => Boolean(d));
              return (
                <li key={r.id} className="report-run" data-run-at={r.createdAt}>
                  <h3>{calculatorTitle(r.calculatorId)}</h3>
                  <div className="kv">
                    <div>Date</div>
                    <div>{when(r.createdAt)}</div>
                    <div>Method</div>
                    <div>{r.method}</div>
                    {r.crs ? (
                      <>
                        <div>CRS</div>
                        <div>{r.crs}</div>
                      </>
                    ) : null}
                    <div>Evidence</div>
                    <div>{r.evidence}</div>
                  </div>
                  <p className="report-result">{r.resultSummary}</p>
                  {r.warnings.length > 0 && (
                    <ul className="report-warnings">
                      {r.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}
                  {sources.length > 0 && (
                    <p className="report-source">
                      Source data: {sources.map((d) => `${d.fileName ?? d.name} (SHA-256 ${d.sha256 ?? "not recorded"})`).join("; ")}
                    </p>
                  )}
                  {sources.length === 0 && (
                    <pre className="report-inputs">{Object.entries(r.inputs).map(([k, v]) => `${k}: ${String(v)}`).join("\n")}</pre>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {warnings.length > 0 && (
        <section aria-labelledby="report-warnings">
          <h2 id="report-warnings">Warnings in this report</h2>
          <p className="report-empty">
            {warnings.length} of {runs.length} runs carry a warning. Each warning is printed with its run above.
          </p>
        </section>
      )}

      <section aria-labelledby="report-data">
        <h2 id="report-data">Observation files ({data.datasets.length})</h2>
        {data.datasets.length === 0 ? (
          <p className="report-empty">No observation files are stored with this project.</p>
        ) : (
          <div className="tablewrap">
            <table className="data">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Work package</th>
                  <th>Rows</th>
                  <th>SHA-256</th>
                </tr>
              </thead>
              <tbody>
                {data.datasets.map((d) => (
                  <tr key={d.id}>
                    <td>{d.fileName ?? d.name}</td>
                    <td>{d.workPackageId ? packages.get(d.workPackageId)?.name ?? "—" : "—"}</td>
                    <td>{d.rows.length}</td>
                    <td className="report-hash">{d.sha256 ?? "not recorded"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <footer className="report-foot">
        <p>{REPORT_DISCLAIMER}</p>
        <p>Generated locally by GeoCalc {data.appVersion} on {when(data.generatedAt)}. No data left this device.</p>
      </footer>
    </article>
  );
}

/**
 * The report in its own full-screen layer. While it is open the body carries
 * `report-open`, and the print styles print the report and nothing else.
 */
export function ProjectReportDialog({ data, onClose }: { data: ProjectReportData; onClose: () => void }) {
  useEffect(() => {
    document.body.classList.add("report-open");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("report-open");
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div className="report-root" role="dialog" aria-modal="true" aria-label={`Report of ${data.project.name}`}>
      <div className="report-toolbar no-print">
        <button className="btn" onClick={() => window.print()}>Print or save as PDF</button>
        <button className="btn ghost" onClick={onClose}>Close</button>
      </div>
      <ProjectReport data={data} />
    </div>,
    document.body,
  );
}
