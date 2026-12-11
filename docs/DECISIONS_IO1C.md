# Decisions: Prompt 1C (the import wizard)

## What I found (15 lines)

1. `src/ui/Dialogs.tsx` does not define `ImportDialog` any more: it re-exports `DataImportDialog` from `src/ui/DataImportDialog.tsx` under that name, a change made by the earlier data-import work in this repository.
2. `src/ui/DataImportDialog.tsx` is the quick import flow the prompt describes: a paste area or file, header checkbox, mapping selects, preview, empty-cell warning and `, `-joined output.
3. `src/ui/Modal.tsx` has the shared `Modal` with focus handling and Escape to close; `Dialogs.tsx` re-exports it.
4. `src/ui/CalculatorView.tsx` shows "Import data…" under a textarea and calls `onApply(text)` with the field key; `run(v)` then computes.
5. `src/ui/exporters.ts` has `parseCsv`, `resultToCsv` and `resultToText`; `src/ui/storage.ts` has `download`, `useStored`, `Settings` and `Project`.
6. `src/calculators/types.ts` defines `Field` with `importColumns`, `Calculator`, `Block` and `Result`.
7. `src/lib/parse.ts` has `splitRows`, `splitCells` and `num`, which removes every comma.
8. `src/lib/angles.ts` has `parseAngle` and `UserError`; `src/lib/crs.ts` has `CRS` with name, EPSG, area of use and a VERIFIED or UNVERIFIED status.
9. The engine files from Prompts 1A and 1B are all present and their tests pass; `openBytes` returns either a rejection or text, encoding, notes, size, SHA-256 and a format guess.
10. `tests/data-import-ui.test.tsx` opens the quick import flow through the "Import data…" button and checks its paste area, mapping and output, so that flow must stay reachable.
11. `tests/ui.test.tsx` opens every calculator; the wizard must not add an error to any of them.
12. A decimal comma that reaches `num()` unchanged is read wrongly, so the wizard always hands over the converted text from `datasetToText`.
13. A name with a comma, semicolon or tab would shift the columns, and a name starting with `#` or `//` would be dropped; `buildDataset` reports both.
14. The wizard uses only browser APIs and the existing engine; no new dependency and no network.
15. `src/lib/dataio/types.ts` is used as it is; no engine bug was found.

## Decisions and readings of gaps

- **The quick flow stays reachable.** `ImportDialog` renders the wizard inside the existing `Modal`; step 1 also has a paste area, and pasting shows the existing quick import (`DataImportDialog`) in the same dialog, because the prompt requires the quick import flow to keep working. `DataImportDialog` gained optional `bare` and `initialText` props, with defaults that leave its old behaviour unchanged.
- **CalculatorView.** It passes `calcId` so presets can rank for the calculator. It does not pass `calcTitle`, so the dialog stays titled "Import data", which the existing UI test expects.
- **Coordinate system.** The default is "Local or site grid" when coordinate roles exist and "none" otherwise; it is never guessed. "none" is used when there are no coordinate roles.
- **Ticks.** Any change on steps 1 to 3, and applying a preset, clears every tick. A preset can never tick a box.
- **Raw-text fields.** When a field has no roles, the wizard applies the original text and passes no dataset; the provenance line then has nothing to show.
- **Problems warning.** The warning counts every problem, because any of them can stop the calculation.
- **Storage.** Presets use `PresetStore` over `window.localStorage`; if access is blocked, an in-memory store keeps the wizard working and the message says why.
