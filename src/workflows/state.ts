// The state of one workflow run. It is a plain, serialisable object so it can
// be kept in local storage and resumed after a reload. Nothing here computes a
// survey result: the stages open calculators, and the calculators do the work.
import { workflowById } from "./definitions";
import type { WorkflowStage } from "../catalogue";

export interface WorkflowState {
  /** The workflow definition this state belongs to. */
  workflowId: string;
  /** The project the work belongs to, or "" for standalone use. */
  projectId: string;
  /** Stage ids already marked done, in the order they were finished. */
  completed: string[];
  updatedAt: string;
}

export function startWorkflow(workflowId: string, projectId: string, now = new Date().toISOString()): WorkflowState | undefined {
  const workflow = workflowById(workflowId);
  // A planned workflow has no stages, so it cannot be started.
  if (!workflow || workflow.stages.length === 0) return undefined;
  return { workflowId, projectId, completed: [], updatedAt: now };
}

/**
 * Stage ids are only unique within a workflow (several workflows share the
 * setup stage). Find a stage by the calculator it uses as well, so marking a
 * stage from a calculator page cannot touch a same-named stage of another kind.
 */
export function stageByCalculator(state: WorkflowState, calculatorId: string, stageId?: string): string | null {
  const workflow = workflowById(state.workflowId);
  if (!workflow) return null;
  const stage = workflow.stages.find((s) => s.uses.includes(calculatorId) && (stageId === undefined || s.id === stageId));
  return stage ? stage.id : null;
}

/** Mark a stage done. Unknown stages and repeats are ignored, never invented. */
export function completeStage(state: WorkflowState, stageId: string, now = new Date().toISOString()): WorkflowState {
  const workflow = workflowById(state.workflowId);
  if (!workflow || !workflow.stages.some((stage) => stage.id === stageId)) return state;
  if (state.completed.includes(stageId)) return state;
  return { ...state, completed: [...state.completed, stageId], updatedAt: now };
}

/**
 * Mark the stage of this workflow that uses the calculator done. The current
 * stage wins when it uses the calculator; otherwise the first undone stage that
 * uses it; otherwise the first stage that uses it (a repeat press is a no-op).
 */
export function completeStageForCalculator(state: WorkflowState, calculatorId: string, now = new Date().toISOString()): WorkflowState {
  const workflow = workflowById(state.workflowId);
  if (!workflow) return state;
  const uses = workflow.stages.filter((s) => s.uses.includes(calculatorId));
  if (uses.length === 0) return state;
  const current = uses.find((s) => !state.completed.includes(s.id));
  return current ? completeStage(state, current.id, now) : state;
}

export function resetWorkflow(state: WorkflowState, now = new Date().toISOString()): WorkflowState {
  return { ...state, completed: [], updatedAt: now };
}

/** The first stage not yet done as `{ stage, number, total }`, or null when every stage is done. */
export function nextStageInfo(state: WorkflowState): { stage: WorkflowStage; number: number; total: number } | null {
  const workflow = workflowById(state.workflowId);
  if (!workflow) return null;
  const index = workflow.stages.findIndex((stage) => !state.completed.includes(stage.id));
  if (index < 0) return null;
  return { stage: workflow.stages[index], number: index + 1, total: workflow.stages.length };
}

/** The first stage not yet done, or null when every stage is done. */
export function nextStage(state: WorkflowState): string | null {
  const workflow = workflowById(state.workflowId);
  if (!workflow) return null;
  return workflow.stages.find((stage) => !state.completed.includes(stage.id))?.id ?? null;
}

export function isComplete(state: WorkflowState): boolean {
  return nextStage(state) === null;
}

/** Share of stages finished, from 0 to 1. */
export function progress(state: WorkflowState): number {
  const workflow = workflowById(state.workflowId);
  if (!workflow || workflow.stages.length === 0) return 0;
  return state.completed.filter((id) => workflow.stages.some((stage) => stage.id === id)).length / workflow.stages.length;
}

/**
 * Read a stored state. Anything that is not a state for a known workflow is
 * rejected, so a damaged or hand-edited record cannot resume a workflow that
 * does not exist.
 */
export function parseWorkflowState(value: unknown): WorkflowState | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.workflowId !== "string" || typeof record.projectId !== "string") return null;
  if (!Array.isArray(record.completed) || !record.completed.every((id) => typeof id === "string")) return null;
  const workflow = workflowById(record.workflowId);
  if (!workflow) return null;
  const known = new Set(workflow.stages.map((stage) => stage.id));
  if (!record.completed.every((id) => known.has(id as string))) return null;
  return {
    workflowId: record.workflowId,
    projectId: record.projectId,
    // One entry per stage: a repeated id must not count twice.
    completed: Array.from(new Set(record.completed as string[])),
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : "",
  };
}
