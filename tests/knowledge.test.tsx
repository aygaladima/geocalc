// @vitest-environment jsdom
// Knowledge pages: purpose, inputs, assumptions, formulae, worked example and
// references, generated from the calculator and its catalogue entry.
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { knowledgePage } from "../src/knowledge/pages";
import { KnowledgeDialog } from "../src/ui/KnowledgeDialog";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("knowledge pages", () => {
  it("builds a page for a calculator from its own definition", () => {
    const page = knowledgePage("level-book");
    expect(page).toBeTruthy();
    expect(page!.title).toContain("Levelling");
    expect(page!.purpose.length).toBeGreaterThan(0);
    expect(page!.inputs.map((i) => i.label)).toContain("Method");
    expect(page!.formulae.length).toBeGreaterThan(0);
    expect(page!.example.inputs.length).toBeGreaterThan(0);
    expect(page!.example.result.length).toBeGreaterThan(0);
    expect(page!.references.join(" ")).toMatch(/Evidence status/);
    expect(page!.evidence).not.toBe("expert-reviewed");
  });

  it("returns undefined for an unknown calculator", () => {
    expect(knowledgePage("not-a-calculator")).toBeUndefined();
  });

  it("shows the page in a dialog with every section", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<KnowledgeDialog calculatorId="traverse" onClose={() => undefined} />));
    const text = host.textContent ?? "";
    for (const heading of ["Inputs", "Assumptions and cautions", "Formulae and method", "Worked example", "References and status"]) {
      expect(text).toContain(heading);
    }
    expect(text).toContain("For education and checking");
  });
});
