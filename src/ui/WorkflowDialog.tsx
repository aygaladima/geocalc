// The workflow panel.
//
// Opened from a workflow card on a discipline page or from a card on a
// calculator's Workflows tab (initialWorkflowId), it shows the existing
// workflow panel: stages, progress, mark done and resume. Workflows are
// reached from those two places and from search; there is no separate index.
import { useState } from "react";
import { Modal } from "./Modal";
import { ProjectReportDialog, type ProjectReportData } from "./ProjectReport";
import { workflowById } from "../workflows/definitions";
import { completeStage, isComplete, nextStage, startWorkflow, type WorkflowState } from "../workflows/state";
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
  initialWorkflowId,
}: {
  project: CurrentProject | null;
  onClose: () => void;
  /** Opens a calculator named by a stage. */
  onOpenCalculator?: (calculatorId: string) => void;
  /** The workflow whose panel this dialog shows. */
  initialWorkflowId: string;
}) {
  const storage = browserStorage();
  const projectId = project?.projectId ?? "";
  const definition = workflowById(initialWorkflowId);
  const [state, setState] = useState<WorkflowState | null>(() => {
    if (!definition || definition.stages.length === 0) return null;
    return loadWorkflowState(storage, projectId, initialWorkflowId) ?? startWorkflow(initialWorkflowId, projectId) ?? null;
  });
  const resumed = Boolean(initialWorkflowId && loadWorkflowState(storage, projectId, initialWorkflowId));
  const [report, setReport] = useState<ProjectReportData | null>(null);
  const [reportError, setReportError] = useState("");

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

  // A planned workflow has no stages, so there is no panel to open: the card
  // that would open it shows a Planned badge instead of a button.
  if (!definition || definition.stages.length === 0 || !state) return null;

  const workflow = definition;
  const done = state.completed.length;
  const total = workflow.stages.length;
  const upNext = nextStage(state);

  return (
    <Modal title="Workflows" onClose={onClose}>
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
                  <button key={id} className="btn ghost small" onClick={() => onOpenCalculator?.(id)}>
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

      {report && <ProjectReportDialog data={report} onClose={() => setReport(null)} />}
    </Modal>
  );
}
