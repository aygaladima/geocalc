import { describe, expect, it } from "vitest";
import { CALCULATORS } from "../src/calculators";
import { validateCatalogue, validateItems, type CatalogueItem } from "../src/catalogue";

const known = new Set(CALCULATORS.map((c) => c.id));

function calculator(overrides: Partial<CatalogueItem> = {}): CatalogueItem {
  return {
    id: "traverse",
    kind: "calculator",
    domain: "A",
    discipline: "Traverse computation",
    title: "Traverse",
    description: "Traverse computation",
    keywords: ["traverse"],
    implementation: "beta",
    evidence: "source-identified",
    statusBasis: "test fixture",
    version: 1,
    ...overrides,
  };
}

describe("catalogue validation", () => {
  it("accepts the real catalogue", () => {
    expect(validateCatalogue()).toEqual([]);
  });

  it("reports a duplicate id across kinds", () => {
    const problems = validateItems([calculator(), calculator({ kind: "tool" })], known);
    expect(problems.some((p) => p.includes("duplicate id: traverse"))).toBe(true);
  });

  it("reports an unknown implementation status", () => {
    const problems = validateItems([calculator({ implementation: "perfect" as never })], known);
    expect(problems.some((p) => p.includes("unknown implementation status: traverse"))).toBe(true);
  });

  it("refuses expert-reviewed unless a human assigned it", () => {
    const problems = validateItems([calculator({ evidence: "expert-reviewed" })], known);
    expect(problems.some((p) => p.includes("expert-reviewed"))).toBe(true);
  });

  it("reports a workflow stage that uses an unknown calculator", () => {
    const workflow: CatalogueItem = {
      ...calculator({ id: "traverse-flow", kind: "workflow" }),
      stages: [{ id: "compute", title: "Compute", uses: ["does-not-exist"] }],
    };
    const problems = validateItems([workflow], known);
    expect(problems.some((p) => p.includes("uses unknown calculator: does-not-exist"))).toBe(true);
  });

  it("reports an empty title", () => {
    const problems = validateItems([calculator({ title: "   " })], known);
    expect(problems.some((p) => p.includes("empty title"))).toBe(true);
  });
});
