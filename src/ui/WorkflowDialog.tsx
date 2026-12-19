// The Workflows dialog: pick a recognisable task, open the calculators its
// stages need, and mark each stage done. Progress is kept in local storage, so
// the work can be resumed after a reload.
import { useState } from "react";
import { Modal } from "./Modal";
import { ProjectReportDialog, type ProjectReportData } from "./ProjectReport";
import { WORKFLOW_DEFINITIONS, workflowById } from "../workflows/definitions";
import { completeStage, isComplete, nextStage, progress, startWorkflow, type WorkflowState } from "../workflows/state";
import { browserStorage, loadWorkflowState, saveWorkflowState } from "../workflows/storage";
import { catalogueById } from "../catalogue";
import type { CurrentProject } from "../storage/currentProject";
import type { ProjectRecord } from "../domain/models";
import { openStorage } from "../storage/engine";
import { CalculationRunRepository, DatasetRepository, WorkPackageRepository } from "../storage/repositories";
import { APP_VERSION } from "../appVersion";

export function WorkflowDialog({
  project,
  onClose,
  onOpenCalculator,
}: {
  project: CurrentProject | null;
  onClose: () => void;
  /** Opens a calculator in the main view; the workflow stays saved. */
  onOpenCalculator: (calculatorId: string) => void;
}) {
  const storage = browserStorage();
  const projectId = project?.projectId ?? "";
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [state, setState] = useState<WorkflowState | null>(null);
  const [resumed, setResumed] = useState(false);
  const [report, setReport] = useState<ProjectReportData | null>(null);
  const [reportError, setReportError] = useState("");

  const open = (id: string) => {
    const saved = loadWorkflowState(storage, projectId, id);
    const next = saved ?? startWorkflow(id, projectId);
    if (!next) return;
    setState(next);
    setResumed(Boolean(saved));
    setSelectedId(id);
    setReportError("");
  };

  const update = (next: WorkflowState) => {
    setState(next);
    saveWorkflowState(storage, next);
  };

  const openReport = async () => {
    if (!project) {
      setReportError("Open a project first: the report lists the runs saved in it.");
      return;
    }
    try {
      const engine = await openStorage();
      const record = await engine.get<ProjectRecord>("projects", project.projectId);
      if (!record) {
        setReportError("That project is no longer in this browser, so there is no report to open.");
        return;
      }
      const [runs, datasets, workPackages] = await Promise.all([
        new CalculationRunRepository(engine).list(project.projectId),
        new DatasetRepository(engine).list(project.projectId),
        new WorkPackageRepository(engine).list(project.projectId),
      ]);
      setReport({
        project: record,
        workspaceName: "",
        workPackages,
        datasets,
        runs,
        generatedAt: new Date().toISOString(),
        appVersion: APP_VERSION,
      });
    } catch {
      setReportError("The report could not be read from this browser, so nothing was shown.");
    }
  };

  const workflow = selectedId ? workflowById(selectedId) : undefined;
  const done = state ? state.completed.length : 0;
  const total = workflow?.stages.length ?? 0;
  const upNext = state ? nextStage(state) : null;

  return (
    <Modal title="Guided workflows" onClose={onClose}>
      <p className="hint">
        A workflow is a checklist of calculators for one task. It records which stages you have finished; it does not
        change how any calculator works. Progress is kept in this browser.
      </p>

      {!workflow && (
        <ul className="ws-list">
          {WORKFLOW_DEFINITIONS.map((w) => {
            const saved = loadWorkflowState(storage, projectId, w.id);
            const finished = saved ? progress(saved) : 0;
            return (
              <li key={w.id} className="ws-item">
                <div style={{ flex: 1, minWidth: 200 }}>
                  <strong>{w.title}</strong>
                  <div className="hint">{w.description}</div>
                  <div className="hint">
                    {w.stages.length} stages
                    {saved ? ` · ${Math.round(finished * 100)} % done` : ""}
                  </div>
                </div>
                <button className="btn small" onClick={() => open(w.id)}>
                  {saved && !isComplete(saved) ? "Resume" : saved ? "Review" : "Start"}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {workflow && state && (
        <section aria-label={`Workflow: ${workflow.title}`}>
          <h3>{workflow.title}</h3>
          <p className="hint" role="status">
            {done} of {total} stages done
            {resumed ? " · resumed from where you left it" : ""}
            {isComplete(state) ? " · complete" : ""}
          </p>
          <ol className="ws-list">
            {workflow.stages.map((stage) => {
              const stageDone = state.completed.includes(stage.id);
              return (
                <li key={stage.id} className="ws-item" style={{ alignItems: "flex-start" }}>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <strong>{stage.title}</strong>
                    <div className="hint">
                      Uses: {stage.uses.map((id) => catalogueById(id)?.title ?? id).join(", ")}
                    </div>
                  </div>
                  {stage.uses.map((id) => (
                    <button key={id} className="btn ghost small" onClick={() => onOpenCalculator(id)}>
                      Open {catalogueById(id)?.title ?? id}
                    </button>
                  ))}
                  <button
                    className="btn small"
                    disabled={stageDone}
                    onClick={() => update(completeStage(state, stage.id))}
                  >
                    {stageDone ? "Done" : "Mark done"}
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn ghost" onClick={() => setSelectedId(null)}>Back to workflows</button>
            <button
              className="btn ghost"
              onClick={() => update({ ...state, completed: [], updatedAt: new Date().toISOString() })}
            >
              Start over
            </button>
            <button className="btn" disabled={!isComplete(state)} onClick={() => void openReport()}>
              Project report
            </button>
          </div>
          {upNext && <p className="hint">Next: {workflow.stages.find((s) => s.id === upNext)?.title}</p>}
          {!isComplete(state) && upNext && (
            <button className="btn" onClick={() => update(completeStage(state, upNext))}>
              Mark “{workflow.stages.find((s) => s.id === upNext)?.title}” done
            </button>
          )}
          {reportError && <p className="error" role="alert">{reportError}</p>}
        </section>
      )}

      {report && <ProjectReportDialog data={report} onClose={() => setReport(null)} />}
    </Modal>
  );
}
