# Merge notes for Prompt 1C

NEW: src/ui/ImportWizard.tsx
NEW: src/ui/importWizardLogic.ts
NEW: tests/importWizardLogic.test.ts
NEW: tests/importWizard.test.tsx
NEW: tests/fixtures/dataio/european.csv
NEW: docs/DECISIONS_IO1C.md
NEW: docs/MERGE_IO1C.md
NEW: scripts/bundle-io1c.mjs
CHANGED: src/ui/Dialogs.tsx
CHANGED: src/ui/CalculatorView.tsx
CHANGED: src/index.css
CHANGED: docs/IMPORT_EXPORT.md
CHANGED: src/ui/DataImportDialog.tsx
CHANGED: src/lib/dataio/intake.ts
CHANGED: src/lib/dataio/sniff.ts
CHANGED: src/lib/dataio/decode.ts
CHANGED: src/lib/dataio/sha256.ts

## Changes to existing files

- src/ui/Dialogs.tsx: `ImportDialog` now renders the four-step wizard inside the existing `Modal`; its exported name and props are kept, with optional `calcId` and `calcTitle` and an `onApply` that may also pass the dataset.
- src/ui/CalculatorView.tsx: passes `calcId` to the dialog, keeps the last imported dataset in state, and shows the "Imported from …" line under the field, which becomes "Edited after import (<file>)" when the field is edited.
- src/index.css: appended the "import wizard" styles (step indicator, drop zone, highlighted cells, 40 px buttons and narrow-screen rules).
- docs/IMPORT_EXPORT.md: appended the section "Phase 1C: the import wizard".
- src/ui/DataImportDialog.tsx: added optional `bare` and `initialText` props so the existing quick import can render inside the wizard's dialog; with the defaults its behaviour is unchanged.
- src/lib/dataio/intake.ts, src/lib/dataio/sniff.ts, src/lib/dataio/decode.ts, src/lib/dataio/sha256.ts: replaced `instanceof Uint8Array` with `ArrayBuffer.isView`. Bug found while testing: a typed array created in another realm (jsdom's `TextEncoder`) was treated as empty, so a good file was rejected with "This file is empty."
