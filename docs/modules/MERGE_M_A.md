# Merge notes, Stage M-a

## New files to copy into the real project
- `src/lib/hydro-a.ts` (about 330 lines, no split needed)
- `src/calculators/hydro-a.ts` (exports `HYDRO_A_CALCULATORS`)
- `tests/klmn-hydro-a.test.ts`
- `docs/DECISIONS_M_A.md`, `docs/PROGRESS_M_A.md`, `docs/MERGE_M_A.md`
- `docs/sources_M_A.md` (append its section "Module M, Stage M-a" to the real `docs/sources.md`)
- `scripts/bundle-m-a.mjs`

## Registration (the only edit to an existing file)
In the real `src/calculators/index.ts` add:

```ts
import { HYDRO_A_CALCULATORS } from "./hydro-a";
```
and append `...HYDRO_A_CALCULATORS` after the existing entries of the exported calculator array. Do not edit `GROUPS`; the group name is `Hydrographic surveying`.

## Reference copies created in this environment (reference copy, identical to the real project, do not merge)
- `src/lib/angles.ts`
- `src/lib/parse.ts`
- `src/lib/matrix.ts`
- `src/lib/cogo.ts`
- `src/calculators/types.ts`
- `src/calculators/helpers.ts`

## Working environment-only files (do not merge)
- `src/calculators/index.ts` (stand-in registry, marked as such; it contains `...HYDRO_A_CALCULATORS` only)
- `src/App.tsx`, `src/ui/Plot.tsx`, `src/ui/Blocks.tsx` (small viewer so the calculators can be tried)
- `index.html` title change, `package.json` / lock file (vitest added as a dev dependency)

## Split lib files
None.
