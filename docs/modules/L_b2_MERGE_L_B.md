# Merge notes for Part L, Stage L-b (Stage L-b2 only)

**Read this first.** Stage L-b1 files were not in the working environment where Stage L-b2 was built. The files below contain only L-b2 content. If your real project already has L-b1 versions of the same file names, **do not overwrite them: add the L-b2 parts into them.**

## New files (L-b2 content only)

| File | What to do |
|---|---|
| `src/lib/photo-b.ts` | If the real file exists (it holds the L-b1 lidar-density maths), append everything below the header comment (Section 1 map accuracy, Section 2 collinearity) to it, and merge the imports (`UserError` from `./angles`, `type Matrix` from `./matrix`). If it does not exist, copy as is. |
| `src/calculators/photo-b.ts` | If the real file exists, move the code from `parseCheckpoints` to the end of `collinearityCalc` into it, merge the imports, and use the single array `export const PHOTO_B_CALCULATORS = [...L-b1 calculators, mapAccuracyCalc, collinearityCalc]`. Keep only one copy of the `GROUP` constant. |
| `tests/klmn-photo-b.test.ts` | If the real file exists, add the `describe` blocks for map-accuracy and collinearity (and merge imports and the `ctx`, `calc`, `run`, `kinds` helpers). If the real smoke tests loop over `PHOTO_B_CALCULATORS` they already cover the new ones. |
| `scripts/bundle-l-b.mjs` | Copy (it skips missing files, so it works at any stage). |
| `docs/DECISIONS_L_B.md`, `docs/PROGRESS_L_B.md`, `docs/MERGE_L_B.md`, `docs/sources_L_B.md` | Append the L-b2 sections to the L-b1 ones. `docs/sources_L_B.md` goes into the real `docs/sources.md` under "Module L, Stage L-b". |

No file is split (no lib file is near 600 lines), so there are no `SPLIT:` lines.

`src/lib/remote-b.ts` is not part of this stage (it belongs to L-b1: world file and georeferencing).

## Registration (one line, in the real project)

In `src/calculators/index.ts`:

```ts
import { PHOTO_B_CALCULATORS } from "./photo-b";
// ... and after the existing entries in the exported array:
...PHOTO_B_CALCULATORS,
```

If L-b1 is already registered, nothing more is needed: the array `PHOTO_B_CALCULATORS` just gains two entries. `GROUPS` is not edited; the group name is `Photogrammetry, UAV & remote sensing`.

In this environment the stand-in `src/calculators/index.ts` has `export const CALCULATORS = [...PHOTO_B_CALCULATORS]`.

## Reference copies (identical to the real project, do not merge)

- `src/lib/angles.ts`
- `src/lib/parse.ts`
- `src/lib/matrix.ts`
- `src/lib/cogo.ts` (only `export interface Pt`)
- `src/calculators/types.ts`
- `src/calculators/helpers.ts`

## Stand-ins for this environment only (do not merge)

- `src/calculators/index.ts` (stand-in registry)
- `src/App.tsx` (small demo shell: form, results, Show working tab, CSV download, simple plot)
- `index.html` (title changed)
- `package.json` / lock file: `vitest` added as a dev dependency. The real project already has it.

## Mistake to avoid when merging

The real `helpers.ts` `str()` trims the text. The new calculators read multi-line inputs with their own untrimmed `raw()` helper, so that "Line N" in errors is the line the user sees. Keep it.
