import { describe, expect, it } from "vitest";
import type { Result } from "../src/calculators/types";
import { buildCalculationRun, buildDatasetRecord, resultWarnings, summarizeResult } from "../src/domain/provenance";

const result: Result = {
  blocks: [
    { kind: "kv", title: "Result", rows: [["Distance", "123.456 m"], ["Bearing", "45°00'00\""]] },
    { kind: "table", columns: ["Point", "E"], rows: [["A", "1"], ["B", "2"]] },
    { kind: "checks", items: [{ label: "Angular misclosure", pass: true, detail: "within tolerance" }, { label: "Linear precision", pass: false, detail: "1:4000" }] },
    { kind: "note", text: "Check the control points." },
  ],
};

describe("calculation provenance", () => {
  it("copies the inputs instead of aliasing them", () => {
    const inputs = { a: "1", b: "2" };
    const run = buildCalculationRun({
      projectId: "p1",
      calculatorId: "traverse",
      calculatorVersion: 1,
      inputs,
      result,
      appVersion: "2.0.0-dev",
    });
    inputs.a = "changed";
    expect(run.inputs.a).toBe("1");
  });

  it("records the calculator, version, app version and project", () => {
    const run = buildCalculationRun({
      projectId: "p1",
      workPackageId: "wp1",
      calculatorId: "traverse",
      calculatorVersion: 3,
      inputs: { a: "1" },
      result,
      appVersion: "2.0.0-dev",
    });
    expect(run.projectId).toBe("p1");
    expect(run.workPackageId).toBe("wp1");
    expect(run.calculatorId).toBe("traverse");
    expect(run.calculatorVersion).toBe(3);
    expect(run.appVersion).toBe("2.0.0-dev");
    expect(run.kind).toBe("calculationRun");
  });

  it("extracts failed checks and notes as warnings", () => {
    expect(resultWarnings(result)).toEqual(["Linear precision: 1:4000", "Check the control points."]);
  });

  it("summarises the result and truncates long text", () => {
    const summary = summarizeResult(result);
    expect(summary).toContain("Distance 123.456 m");
    expect(summary).toContain("2 rows");
    expect(summary).toContain("1/2 checks pass");
    expect(summarizeResult(result, 10).length).toBeLessThanOrEqual(10);
  });
});

describe("imported data set records", () => {
  it("keeps the original cells, not the values converted for the calculator", () => {
    const dataset = buildDatasetRecord({
      projectId: "p1",
      workPackageId: "wp1",
      fileName: "level-book.csv",
      sha256: "abc123",
      rows: [
        ["BM1", "1,524"],
        ["A", "1,800"],
      ],
      appVersion: "2.0.0",
    });
    expect(dataset.kind).toBe("dataset");
    expect(dataset.projectId).toBe("p1");
    expect(dataset.workPackageId).toBe("wp1");
    expect(dataset.name).toBe("level-book");
    expect(dataset.fileName).toBe("level-book.csv");
    expect(dataset.sha256).toBe("abc123");
    // The cells are copied, so a later edit of the source cannot change them.
    expect(dataset.rows).toEqual([["BM1", "1,524"], ["A", "1,800"]]);
  });

  it("links a run to the data set it used, with the file's checksum", () => {
    const dataset = buildDatasetRecord({
      projectId: "p1",
      fileName: "traverse.csv",
      sha256: "deadbeef",
      rows: [["A", "90 00 00", "100"]],
      appVersion: "2.0.0",
    });
    const run = buildCalculationRun({
      projectId: "p1",
      calculatorId: "traverse",
      calculatorVersion: 1,
      inputs: { rows: "A, 90 00 00, 100" },
      result,
      appVersion: "2.0.0",
      sourceDatasetIds: [dataset.id],
      sourceDatasetHashes: { [dataset.id]: dataset.sha256! },
    });
    expect(run.sourceDatasetIds).toEqual([dataset.id]);
    expect(run.sourceDatasetHashes).toEqual({ [dataset.id]: "deadbeef" });
  });
});
