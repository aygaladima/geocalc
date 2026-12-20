# Merge notes for Module M, Stage M-b

## New files to copy into the real project

- `src/lib/hydro-b.ts`
- `src/calculators/hydro-b.ts` (exports `HYDRO_B_CALCULATORS`)
- `tests/klmn-hydro-b.test.ts`
- `docs/DECISIONS_M_B.md`, `docs/PROGRESS_M_B.md`, `docs/MERGE_M_B.md`
- `docs/sources_M_B.md` (append its section "Module M, Stage M-b" to the real `docs/sources.md`)
- `scripts/bundle-m-b.mjs`

No split lib files (the lib is about 340 lines).

## Reference copies (identical to the real project, do not merge)

Created only because this environment did not have them:

- `src/lib/angles.ts`: reference copy, identical to the real project, do not merge
- `src/lib/parse.ts`: reference copy, identical to the real project, do not merge
- `src/lib/matrix.ts`: reference copy, identical to the real project, do not merge
- `src/lib/cogo.ts` (only `export interface Pt { e: number; n: number }`): reference copy, identical to the real project, do not merge
- `src/calculators/types.ts`: reference copy, identical to the real project, do not merge
- `src/calculators/helpers.ts`: reference copy, identical to the real project, do not merge

## Stand-in files (do NOT merge)

- `src/calculators/index.ts`: stand-in registry
- `src/App.tsx` and `src/app/Blocks.tsx`: stand-in page that draws the calculators
- `index.html` title was changed; `package.json` gained the dev dependency `vitest`.

## The only edit to an existing file: registration

In the real `src/calculators/index.ts`, add this import with the other imports:

```ts
import { HYDRO_B_CALCULATORS } from "./hydro-b";
```

and add this after the existing entries of the exported array:

```ts
...HYDRO_B_CALCULATORS,
```

Do not edit `GROUPS`. The group name is `Hydrographic surveying`. The reference `types.ts` has no such group in `GROUPS`, as the prompt says. The real app must list the group in its menu some other way (or the merge owner adds it).

In this environment the same two lines are in the stand-in `src/calculators/index.ts`.

## Test count

34 tests in `tests/klmn-hydro-b.test.ts` after Checkpoint M-b1.
