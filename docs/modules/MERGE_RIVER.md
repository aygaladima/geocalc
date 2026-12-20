# Merging river-discharge into the real SurveyCalc Pro

## New files (copy as they are)
- src/lib/river-discharge.ts
- src/calculators/river-discharge.ts   (exports RIVER_DISCHARGE_CALCULATORS)
- tests/klmn-river-discharge.test.ts
- docs/DECISIONS_RIVER.md, docs/PROGRESS_RIVER.md, docs/MERGE_RIVER.md
- docs/sources_RIVER.md  (append its section "river-discharge" to docs/sources.md)
- scripts/bundle-river-discharge.mjs

## Reference copies: identical to the real project, do not merge
- src/lib/angles.ts, src/lib/parse.ts, src/lib/matrix.ts, src/lib/cogo.ts
- src/calculators/types.ts, src/calculators/helpers.ts

## Stand-ins: do not merge
- src/App.tsx, src/ui/Blocks.tsx (viewer only), index.html title
- src/calculators/index.ts is a STAND-IN registry (only here because the working environment had none)

## The one registration edit in the real src/calculators/index.ts
Add the import:
    import { RIVER_DISCHARGE_CALCULATORS } from "./river-discharge";
Add after the existing entries in the CALCULATORS array:
    ...RIVER_DISCHARGE_CALCULATORS,

## Notes
- The group "Hydrographic surveying" is not in GROUPS. I did not edit GROUPS. The real menu must
  show this group (add it to GROUPS only if the real app needs it to list the calculator).
- The tests import ../src/calculators/index; in the real project that file also lists the
  calculator, so the registration test still passes.
- Tests need vitest (already in the real project). It was added here as a dev dependency only.
