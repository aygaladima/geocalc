// Keep a workflow state in local storage so it survives a reload. The store is
// versioned by key, and anything unreadable is treated as "no saved state"
// rather than crashing the app or resuming a workflow that cannot be trusted.
import { parseWorkflowState, type WorkflowState } from "./state";

const PREFIX = "sc.workflow.v1.";

export function workflowKey(projectId: string, workflowId: string): string {
  return `${PREFIX}${projectId || "standalone"}.${workflowId}`;
}

export function loadWorkflowState(storage: Storage | null, projectId: string, workflowId: string): WorkflowState | null {
  if (!storage) return null;
  try {
    const text = storage.getItem(workflowKey(projectId, workflowId));
    if (!text) return null;
    return parseWorkflowState(JSON.parse(text));
  } catch {
    return null;
  }
}

export function saveWorkflowState(storage: Storage | null, state: WorkflowState): void {
  if (!storage) return;
  try {
    storage.setItem(workflowKey(state.projectId, state.workflowId), JSON.stringify(state));
  } catch {
    // A full or blocked store must not stop the work; the state is still in
    // memory for this session.
  }
}

export function clearWorkflowState(storage: Storage | null, projectId: string, workflowId: string): void {
  if (!storage) return;
  try {
    storage.removeItem(workflowKey(projectId, workflowId));
  } catch {
    // Nothing to do: the state may already be gone.
  }
}

/** The browser's local storage, or null when it is not available. */
export function browserStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
