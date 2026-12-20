# Stage N-a: merge instructions

## New files (copy these into the real project)
- src/lib/cadastral-a.ts   (maths, 323 lines, not split)
- src/calculators/cadastral-a.ts   (exports CADASTRAL_A_CALCULATORS)
- tests/klmn-cadastral-a.test.ts
- docs/DECISIONS_N_A.md, docs/PROGRESS_N_A.md, docs/MERGE_N_A.md
- docs/sources_N_A.md: append its "Stage N-a" section to the real docs/sources.md
- scripts/bundle-n-a.mjs

No split lib files (the lib is under 600 lines).

## The one registration edit (real src/calculators/index.ts)
Add this import with the other imports:

    import { CADASTRAL_A_CALCULATORS } from "./cadastral-a";

and add this after the existing entries of the calculator array:

    ...CADASTRAL_A_CALCULATORS,

Do not edit GROUPS. The group name used is "Cadastral, construction & mining".

## Reference copies created in this environment (reference copy, identical to the real project, do not merge)
- src/lib/angles.ts
- src/lib/parse.ts
- src/lib/matrix.ts
- src/lib/cogo.ts   (only `export interface Pt { e: number; n: number }`)
- src/calculators/types.ts
- src/calculators/helpers.ts

## Stand-in files in this environment only (do not merge)
- src/calculators/index.ts   (stand-in registry; contains the registration lines above, marked "Stage N-a")
- src/App.tsx   (small stand-in viewer so the build shows the calculators)
- index.html title change
- vitest added as a dev dependency (the real project already has it)

## Things to check when merging
- `importColumns` role words used: ["bearing", "distance"] (deed calls) and ["name", "E", "N"] (corners). Change them if the real CSV import uses different words.
- Stage N-b calculators are independent. This stage's names (cadastral-a) cannot collide with them.
