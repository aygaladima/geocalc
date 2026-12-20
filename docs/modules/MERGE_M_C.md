# Merge instructions for Stage M-c

## New files to copy into the real project
- `src/lib/hydro-c.ts` (no split files in this checkpoint)
- `src/calculators/hydro-c.ts` (exports `HYDRO_C_CALCULATORS`)
- `tests/klmn-hydro-c.test.ts`
- `docs/sources_M_C.md` (append its section "Module M, Stage M-c" to the real `docs/sources.md`)
- `docs/DECISIONS_M_C.md`, `docs/PROGRESS_M_C.md`, `docs/MERGE_M_C.md`
- `scripts/bundle-m-c.mjs`

## Registration (the only edit to an existing file), in `src/calculators/index.ts`
Add the import:
```ts
import { HYDRO_C_CALCULATORS } from "./hydro-c";
```
and after the existing entries in the exported array add:
```ts
  ...HYDRO_C_CALCULATORS,
```
Do not edit `GROUPS`. The group name is exactly `Hydrographic surveying`. (If the real app builds its menu only from `GROUPS`, the group must be shown there by whoever merges; this stage does not edit it.)

## Reference copies (reference copy, identical to the real project, do not merge)
Created because they were missing in this environment:
- `src/lib/angles.ts`
- `src/lib/parse.ts`
- `src/lib/matrix.ts`
- `src/lib/cogo.ts`
- `src/calculators/types.ts`
- `src/calculators/helpers.ts`

## Stand-ins for this environment only (do not merge)
- `src/calculators/index.ts` (stand-in registry, marked inside the file)
- `src/standin/Viewer.tsx`
- `src/App.tsx` (replaced the template placeholder)
- `index.html` (title only)
- `package.json`, `package-lock.json` (Vitest added as a dev dependency in this environment)
