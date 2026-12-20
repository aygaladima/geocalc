// The Workflows dialog.
//
// Opened from the top bar it is a read-only index grouped by discipline: each
// entry links to the discipline page where the workflow lives. Opened from a
// workflow card on that page (initialWorkflowId), it shows the existing
// workflow panel unchanged: stages, progress, mark done and resume.
import { useState } from "react";
import { Modal } from "./Modal";
import { ProjectReportDialog, type ProjectReportData } from "./ProjectReport";
import { WORKFLOW_DEFINITIONS, isPlannedWorkflow, workflowById } from "../workflows/definitions";
import { completeStage, isComplete, nextStage, startWorkflow, type WorkflowState } from "../workflows/state";
import { browserStorage, loadWorkflowState, saveWorkflowState } from "../workflows/storage";
import { DISCIPLINES, catalogueById, DOMAINS } from "../catalogue";
import type { CurrentProject } from "../storage/currentProject";
import type { ProjectRecord } from "../domain/models";
import { openStorage } from "../storage/engine";
import { CalculationRunRepository, DatasetRepository, WorkPackageRepository } from "../storage/repositories";
import { APP_VERSION } from "../appVersion";

export function WorkflowDialog({
  project,
  onClose,
  onOpenDiscipline,
  onOpenCalculator,
  initialWorkflowId,
}: {
  project: CurrentProject | null;
  onClose: () => void;
  /** Opens the discipline page a workflow lives on (the read-only index links to it). */
  onOpenDiscipline?: (discipline: string) => void;
  /** Opens a calculator named by a stage. */
  onOpenCalculator?: (calculatorId: string) => void;
  /** When set, the dialog opens straight into this workflow's panel. */
  initialWorkflowId?: string;
}) {
  const storage = browserStorage();
  const projectId = project?.projectId ?? "";
  const [selectedId, setSelectedId] = useState<string | null>(initialWorkflowId ?? null);
  const [state, setState] = useState<WorkflowState | null>(() => {
    if (!initialWorkflowId) return null;
    const definition = workflowById(initialWorkflowId);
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

  const candidate = selectedId ? workflowById(selectedId) : undefined;
  // A planned workflow has no stages, so it cannot be opened; show the index instead.
  const workflow = candidate && candidate.stages.length > 0 ? candidate : undefined;
  const done = state ? state.completed.length : 0;
  const total = workflow?.stages.length ?? 0;
  const upNext = state ? nextStage(state) : null;

  return (
    <Modal title="Workflows" onClose={onClose}>
      <p className="hint">
        A workflow is a guided checklist of calculators for one task. Choose a workflow to see its stages, progress and
        Start or Resume button on its discipline page. Workflows do not read instrument files or raw formats.
      </p>

      {!workflow && (
        <div className="wf-index">
          {DISCIPLINES.map((discipline) => {
            const workflows = WORKFLOW_DEFINITIONS.filter((w) => w.home.discipline === discipline.name);
            if (workflows.length === 0) return null;
            return (
              <section key={discipline.name} aria-label={`Workflows in ${discipline.name}`} className="wf-index-group">
                <h3>
                  {discipline.name}
                  <span className="wf-index-domain"> · {DOMAINS.find((d) => d.id === discipline.domain)?.name}</span>
                </h3>
                <ul className="ws-list">
                  {workflows.map((w) => (
                    <li key={w.id} className="ws-item">
                      <button
                        type="button"
                        className="btn ghost small wf-index-link"
                        onClick={() => onOpenDiscipline?.(discipline.name)}
                      >
                        {w.title}
                        <span className="menu-sub"> {discipline.name}</span>
                      </button>
                      {isPlannedWorkflow(w) && <span className="badge planned">Planned</span>}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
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
            {!initialWorkflowId && (
              <button className="btn ghost" onClick={() => setSelectedId(null)}>Back to workflows</button>
            )}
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
