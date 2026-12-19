// A knowledge page for one calculator, generated from the calculator itself:
// its purpose, inputs, the formulae in its working text, the notes it shows for
// its worked example, and the evidence recorded for it. Nothing is invented:
// if the calculator has no working text, the page says so.
import { byId } from "../calculators";
import type { Ctx, Result } from "../calculators/types";
import { catalogueById, type EvidenceStatus, type ImplementationStatus } from "../catalogue";
import { formatAngle } from "../lib/angles";

export interface KnowledgeExampleInput {
  label: string;
  value: string;
}

export interface KnowledgePage {
  calculatorId: string;
  title: string;
  purpose: string;
  inputs: KnowledgeExampleInput[];
  /** The formulae and method, from the calculator's working text. */
  formulae: string[];
  /** Assumptions and cautions the calculator itself prints for its example. */
  assumptions: string[];
  /** The worked example, field by field, and what it produces. */
  example: { inputs: KnowledgeExampleInput[]; result: string };
  references: string[];
  implementation: ImplementationStatus;
  evidence: EvidenceStatus;
}

const ctx: Ctx = {
  dec: 6,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 6) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 6),
};

function exampleResult(result: Result): string {
  const kv = result.blocks.find((b) => b.kind === "kv");
  if (kv && kv.kind === "kv") return kv.rows.map(([k, v]) => `${k}: ${v}`).join("; ");
  const table = result.blocks.find((b) => b.kind === "table");
  if (table && table.kind === "table") return `${table.rows.length} row(s) in “${table.title ?? "result"}”`;
  const note = result.blocks.find((b) => b.kind === "note");
  if (note && note.kind === "note") return note.text;
  return "The example produced no printable summary.";
}

/** Build the page for a calculator, or undefined when the id is unknown. */
export function knowledgePage(calculatorId: string): KnowledgePage | undefined {
  const calc = byId(calculatorId);
  const entry = catalogueById(calculatorId);
  if (!calc || !entry) return undefined;

  let result: Result | undefined;
  let assumptions: string[] = [];
  let formulae: string[] = [];
  let summary = "";
  try {
    result = calc.compute({ ...calc.example }, ctx);
    formulae = result.working ?? [];
    assumptions = result.blocks.filter((b) => b.kind === "note").map((b) => (b.kind === "note" ? b.text : ""));
    summary = exampleResult(result);
  } catch {
    // A calculator whose example does not compute still gets a page; the
    // worked example then says so rather than showing a wrong result.
    summary = "The example could not be computed, so no result is shown.";
  }

  const inputs = calc.fields.map((field) => ({
    label: field.label,
    value: String(calc.example[field.key] ?? ""),
  }));

  return {
    calculatorId,
    title: calc.title,
    purpose: calc.hint,
    inputs,
    formulae,
    assumptions,
    example: { inputs, result: summary },
    references: [entry.statusBasis, `Evidence status: ${entry.evidence}.`],
    implementation: entry.implementation,
    evidence: entry.evidence,
  };
}
