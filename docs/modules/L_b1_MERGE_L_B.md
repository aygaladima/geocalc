# Merge notes for Module L, Stage L-b

## New files (copy into the real project as they are)
- src/lib/photo-b.ts
- src/lib/remote-b.ts
- src/calculators/photo-b.ts   (exports PHOTO_B_CALCULATORS)
- tests/klmn-photo-b.test.ts
- docs/DECISIONS_L_B.md, docs/PROGRESS_L_B.md, docs/MERGE_L_B.md
- docs/sources_L_B.md   (append the section "Module L, Stage L-b" to the real docs/sources.md)
- scripts/bundle-l-b.mjs

No lib file passes 600 lines, so there are no split files. (If one is ever split, a line starting `SPLIT: <path>` goes here and the bundle script picks it up.)

## The one registration edit (real project: src/calculators/index.ts)
Add this import:

    import { PHOTO_B_CALCULATORS } from "./photo-b";

and add `...PHOTO_B_CALCULATORS` after the existing entries (after `...PHOTO_CALCULATORS` if present) in the exported calculators array. Do not edit GROUPS.

In this environment the stand-in `src/calculators/index.ts` does exactly that and nothing else.

## Reference copies created in this environment (reference copy, identical to the real project, do not merge)
- src/lib/angles.ts
- src/lib/parse.ts
- src/lib/matrix.ts
- src/lib/cogo.ts
- src/calculators/types.ts
- src/calculators/helpers.ts

## Stand-ins for this environment only (do not merge)
- src/calculators/index.ts   (stand-in registry, see above)
- src/App.tsx                (small viewer so the build serves something)
- index.html title change; `vitest` dev dependency in package.json (the real project already has it)
