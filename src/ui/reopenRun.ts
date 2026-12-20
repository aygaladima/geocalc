// Prepare the inputs of a saved calculation to be opened again in its
// calculator. Nothing here writes to storage: reopening only fills the form,
// so the saved calculation stays exactly as it was.
import type { Calculator, Values } from "../calculators/types";
import { LABELS } from "./labels";

export type ReopenResult =
  | { ok: true; values: Values }
  | { ok: false; message: string };

/**
 * Load the saved inputs for a calculator. Every field the calculator still
 * has is taken from the saved record when it is a string or a boolean; fields
 * the record does not hold keep the calculator's example value so the page is
 * never left half-empty. A record with nothing usable is refused in plain words.
 */
export function reopenInputs(calc: Calculator, rawInputs: unknown): ReopenResult {
  const isRecord = typeof rawInputs === "object" && rawInputs !== null && !Array.isArray(rawInputs);
  if (!isRecord) {
    return { ok: false, message: `${LABELS.reopen.failed}: ${LABELS.reopen.failedBadInputs}` };
  }
  const loaded: Values = {};
  for (const field of calc.fields) {
    const value = (rawInputs as Record<string, unknown>)[field.key];
    if (typeof value === "string" || typeof value === "boolean") loaded[field.key] = value;
  }
  if (Object.keys(loaded).length === 0) {
    return { ok: false, message: `${LABELS.reopen.failed}: ${LABELS.reopen.failedBadInputs}` };
  }
  return { ok: true, values: { ...calc.example, ...loaded } };
}

/** The message shown when the calculator a saved run came from no longer exists. */
export function calculatorGoneMessage(): string {
  return `${LABELS.reopen.failed}: ${LABELS.reopen.failedNoCalculator}`;
}
