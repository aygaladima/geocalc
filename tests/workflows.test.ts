// Guided workflows: definitions, state transitions and safe resume.
import { describe, expect, it } from "vitest";
import { CALCULATORS } from "../src/calculators";
import { WORKFLOW_DEFINITIONS, workflowById } from "../src/workflows/definitions";
import { completeStage, isComplete, nextStage, parseWorkflowState, progress, resetWorkflow, startWorkflow } from "../src/workflows/state";
import { clearWorkflowState, loadWorkflowState, saveWorkflowState, workflowKey } from "../src/workflows/storage";

const known = new Set(CALCULATORS.map((c) => c.id));

describe("workflow definitions", () => {
  it("offers the five workflows the plan names", () => {
    expect(WORKFLOW_DEFINITIONS.map((w) => w.id).sort()).toEqual([
      "wf-gnss",
      "wf-levelling",
      "wf-setting-out",
      "wf-total-station",
      "wf-traverse",
    ]);
  });

  it("uses only calculators that exist, in every stage", () => {
    for (const workflow of WORKFLOW_DEFINITIONS) {
      expect(workflow.stages.length).toBeGreaterThan(0);
      for (const stage of workflow.stages) {
        expect(stage.uses.length, `${workflow.id}/${stage.id}`).toBeGreaterThan(0);
        for (const id of stage.uses) expect(known.has(id), `${workflow.id}/${stage.id} uses ${id}`).toBe(true);
      }
    }
  });

  it("gives every stage a unique id within its workflow", () => {
    for (const workflow of WORKFLOW_DEFINITIONS) {
      const ids = workflow.stages.map((stage) => stage.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

describe("workflow state", () => {
  it("walks the stages in order and reports completion", () => {
    const workflow = workflowById("wf-levelling")!;
    let state = startWorkflow("wf-levelling", "p1")!;
    expect(state.completed).toEqual([]);
    expect(nextStage(state)).toBe(workflow.stages[0].id);
    expect(isComplete(state)).toBe(false);
    expect(progress(state)).toBe(0);

    for (const stage of workflow.stages) state = completeStage(state, stage.id);
    expect(isComplete(state)).toBe(true);
    expect(nextStage(state)).toBeNull();
    expect(progress(state)).toBe(1);
  });

  it("ignores an unknown stage and a repeated stage", () => {
    const state = startWorkflow("wf-traverse", "p1")!;
    expect(completeStage(state, "not-a-stage")).toBe(state);
    const once = completeStage(state, "observe");
    expect(completeStage(once, "observe")).toBe(once);
    expect(once.completed).toEqual(["observe"]);
  });

  it("refuses to start a workflow that does not exist", () => {
    expect(startWorkflow("wf-nothing", "p1")).toBeUndefined();
  });

  it("resets the stages but keeps the workflow and project", () => {
    const state = completeStage(completeStage(startWorkflow("wf-traverse", "p1")!, "observe"), "check");
    const reset = resetWorkflow(state);
    expect(reset.completed).toEqual([]);
    expect(reset.workflowId).toBe("wf-traverse");
    expect(reset.projectId).toBe("p1");
  });

  it("parses a stored state and rejects one that cannot be trusted", () => {
    const good = completeStage(startWorkflow("wf-traverse", "p1")!, "observe");
    expect(parseWorkflowState(JSON.parse(JSON.stringify(good)))).toEqual(good);
    expect(parseWorkflowState({ ...good, workflowId: "wf-nothing" })).toBeNull();
    expect(parseWorkflowState({ ...good, completed: ["not-a-stage"] })).toBeNull();
    expect(parseWorkflowState({ ...good, completed: "observe" })).toBeNull();
    expect(parseWorkflowState(null)).toBeNull();
  });

  it("does not let a repeated stage inflate the progress", () => {
    // A hand-edited or damaged record could list one stage twice. Counting it
    // twice would show 100 % for a workflow that is not finished.
    const good = completeStage(startWorkflow("wf-traverse", "p1")!, "observe");
    const repeated = parseWorkflowState({ ...good, completed: ["observe", "observe"] });
    expect(repeated?.completed).toEqual(["observe"]);
    // wf-traverse has three stages, so one distinct stage is one third, not two thirds.
    expect(progress(repeated!)).toBeCloseTo(1 / 3, 12);
    expect(isComplete(repeated!)).toBe(false);
  });
});

describe("workflow storage", () => {
  it("saves and resumes a state under its own key", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    } as unknown as Storage;

    const state = completeStage(startWorkflow("wf-traverse", "p1")!, "observe");
    saveWorkflowState(storage, state);
    expect(store.has(workflowKey("p1", "wf-traverse"))).toBe(true);
    expect(loadWorkflowState(storage, "p1", "wf-traverse")).toEqual(state);

    clearWorkflowState(storage, "p1", "wf-traverse");
    expect(loadWorkflowState(storage, "p1", "wf-traverse")).toBeNull();
  });

  it("treats a damaged record as no saved state instead of throwing", () => {
    const store = new Map<string, string>([[workflowKey("p1", "wf-traverse"), "{not json"]]);
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    } as unknown as Storage;
    expect(loadWorkflowState(storage, "p1", "wf-traverse")).toBeNull();
  });

  it("works without a store at all", () => {
    expect(loadWorkflowState(null, "p1", "wf-traverse")).toBeNull();
    expect(() => saveWorkflowState(null, startWorkflow("wf-traverse", "p1")!)).not.toThrow();
    expect(() => clearWorkflowState(null, "p1", "wf-traverse")).not.toThrow();
  });
});
