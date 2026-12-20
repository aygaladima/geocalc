// The Workflows tab inside a calculator page.
//
// It shows only workflows that belong to this calculator: those whose home
// discipline is the calculator's discipline, and those with a stage that uses
// this calculator. That set is derived from the catalogue and the workflow
// definitions, never copied into a list here.
//
// Progress is the same record the discipline page and the Workflows index use:
// sc.workflow.v1.<project>.<workflow> in local storage. A stage is only ever
// marked done by an explicit press; nothing is marked automatically.
import { useEffect, useState } from "react";
import { isPlannedWorkflow, stagesUsingCalculator, workflowsForCalculator, type CalculatorStage } from "../workflows/definitions";
import { completeStageForCalculator, isComplete, nextStageInfo, progress, startWorkflow, type WorkflowState } from "../workflows/state";
import { browserStorage, loadWorkflowState, saveWorkflowState } from "../workflows/storage";
import { LABELS } from "./labels";
import { CALCULATORS } from "../calculators";
import type { WorkflowDefinition } from "../catalogue";

interface Props {
  calculatorId: string;
  /** The calculator's catalogue discipline; relevance is by this name. */
  discipline: string;
  projectId: string;
  /** Changes when a stage is marked done elsewhere on the page, to reload the records. */
  revision?: number;
  /** Tells the page that a stage was marked done, so the banner refreshes too. */
  onChanged?: () => void;
  /** Opens the existing workflow panel for a workflow on this tab. */
  onOpenPanel?: (workflowId: string) => void;
}

/** The cards in order: in-progress workflows first, then the rest. */
export function orderForCalculator(workflows: WorkflowDefinition[], states: Map<string, WorkflowState>): WorkflowDefinition[] {
  const inProgress = (w: WorkflowDefinition) => {
    const state = states.get(w.id);
    return state !== undefined && state.completed.length > 0 && !isComplete(state);
  };
  return [...workflows.filter(inProgress), ...workflows.filter((w) => !inProgress(w))];
}

export function CalculatorWorkflows({ calculatorId, discipline, projectId, revision = 0, onChanged, onOpenPanel }: Props) {
  const storage = browserStorage();
  const relevant = workflowsForCalculator(calculatorId, discipline);
  const [states, setStates] = useState<Map<string, WorkflowState>>(() => new Map());

  useEffect(() => {
    const map = new Map<string, WorkflowState>();
    for (const w of workflowsForCalculator(calculatorId, discipline)) {
      const saved = loadWorkflowState(storage, projectId, w.id);
      if (saved) map.set(w.id, saved);
    }
    setStates(map);
  }, [calculatorId, discipline, projectId, storage, revision]);

  const put = (state: WorkflowState) => {
    saveWorkflowState(storage, state);
    const next = new Map(states);
    next.set(state.workflowId, state);
    setStates(next);
    onChanged?.();
  };

  const start = (w: WorkflowDefinition) => {
    // Starting is always an explicit press: write the record, then open the
    // existing workflow panel on it.
    if (!states.has(w.id)) {
      const next = startWorkflow(w.id, projectId);
      if (next) put(next);
    }
    onOpenPanel?.(w.id);
  };

  const markDone = (state: WorkflowState) => put(completeStageForCalculator(state, calculatorId));

  const ordered = orderForCalculator(relevant, states);

  return (
    <section className="card calc-wf" aria-label={LABELS.calculatorTab.workflowsPanel} data-testid="calc-workflows">
      <h2>{LABELS.calculatorTab.workflowsHeading}</h2>
      <p className="sub">{LABELS.calculatorTab.workflowsIntro}</p>
      {ordered.length === 0 ? (
        <p className="hint">{LABELS.calculatorTab.workflowsEmpty}</p>
      ) : (
        <ul className="wf-cards">
          {ordered.map((w) => {
            const planned = isPlannedWorkflow(w);
            const state = planned ? undefined : states.get(w.id);
            const placed = planned ? undefined : stageFor(w, calculatorId, state);
            const stageHere = placed?.entry;
            const isCurrent = placed?.isCurrent ?? false;
            const stageDone = Boolean(state && stageHere && state.completed.includes(stageHere.stage.id));
            const percent = state ? Math.round(progress(state) * 100) : 0;
            const finished = state ? isComplete(state) : false;
            const action = state && !finished ? LABELS.calculatorTab.resume : state && finished ? LABELS.calculatorTab.review : LABELS.calculatorTab.start;
            return (
              <li key={w.id} className={`wf-card${planned ? " planned" : ""}`} data-workflow={w.id}>
                <div className="wf-card-main">
                  <h3>{w.title}</h3>
                  <p className="hint">{w.description}</p>
                  <p className="wf-meta">
                    {planned
                      ? LABELS.calculatorTab.plannedMeta
                      : `${w.stages.length} ${w.stages.length === 1 ? "stage" : "stages"}${
                          state ? ` · ${percent} % done${finished ? " · complete" : ""}` : ""
                        }`}
                  </p>
                  {planned && (
                    <p className="wf-meta">{LABELS.calculatorTab.plannedNote(w.home.instrument ?? LABELS.calculatorTab.plannedMethod)}</p>
                  )}
                  {state && !planned && (
                    <progress className="wf-progress" max={100} value={percent} aria-label={`${w.title}: ${percent} % done`} />
                  )}
                  {stageHere && !planned && (
                    <div className="wf-stage-here">
                      <p className="wf-meta" data-testid="stage-here">
                        {LABELS.calculatorTab.stageOf(stageHere.number, stageHere.total, stageHere.stage.title)}
                      </p>
                      {state && isCurrent && (
                        <button type="button" className="btn small" onClick={() => markDone(state)}>
                          {LABELS.calculatorTab.markStageDone}
                        </button>
                      )}
                      {stageDone && <span className="badge">{LABELS.calculatorTab.stageDone}</span>}
                      {state && !isCurrent && !stageDone && <p className="hint">{LABELS.calculatorTab.stageNotYet}</p>}
                    </div>
                  )}
                </div>
                {planned ? (
                  <span className="badge planned" aria-label={LABELS.calculatorTab.planned}>{LABELS.calculatorTab.planned}</span>
                ) : (
                  <button type="button" className="btn small" onClick={() => start(w)}>
                    {action}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="hint">{LABELS.calculatorTab.workflowsNote}</p>
    </section>
  );
}

/**
 * The stage of a workflow to show for this calculator. A calculator can appear
 * in more than one stage (a level book feeds two stages of levelling; a
 * traverse calculator serves every traverse stage). The current stage is shown
 * when it uses this calculator; otherwise the first undone stage that uses it;
 * otherwise the first stage that uses it. `isCurrent` decides whether a Mark
 * stage done button belongs here: only the current stage can be marked.
 */
export function stageFor(
  workflow: WorkflowDefinition,
  calculatorId: string,
  state?: WorkflowState,
): { entry: CalculatorStage; isCurrent: boolean } | undefined {
  const entries = stagesUsingCalculator(calculatorId).filter((s) => s.workflow.id === workflow.id);
  if (entries.length === 0) return undefined;
  if (state) {
    const current = nextStageInfo(state)?.stage.id;
    const currentEntry = entries.find((e) => e.stage.id === current);
    if (currentEntry) return { entry: currentEntry, isCurrent: true };
    const undone = entries.find((e) => !state.completed.includes(e.stage.id));
    if (undone) return { entry: undone, isCurrent: false };
  }
  return { entry: entries[0], isCurrent: false };
}

/**
 * The workflow that is in progress and whose current stage is this calculator.
 * Used for the one-line banner above a computed result. A workflow with no
 * stage done yet counts as started until it is started: only an explicit
 * Start creates a record, so a workflow that was never started shows no banner.
 */
export function bannerWorkflow(calculatorId: string, discipline: string, projectId: string): { workflow: WorkflowDefinition; stage: CalculatorStage; state: WorkflowState } | null {
  const storage = browserStorage();
  for (const workflow of workflowsForCalculator(calculatorId, discipline)) {
    const state = loadWorkflowState(storage, projectId, workflow.id);
    if (!state || isComplete(state)) continue;
    const next = nextStageInfo(state);
    if (!next || !next.stage.uses.includes(calculatorId)) continue;
    return {
      workflow,
      stage: { workflow, stage: next.stage, index: next.number - 1, number: next.number, total: next.total },
      state,
    };
  }
  return null;
}

/** Every calculator id that appears in any workflow stage; used to keep the catalogue honest in tests. */
export function stageCalculatorIds(): string[] {
  return CALCULATORS.map((c) => c.id).filter((id) => stagesUsingCalculator(id).length > 0);
}
