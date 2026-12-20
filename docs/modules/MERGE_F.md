# Stage F merge instructions

## New files to copy into the real project

| File | Notes |
|---|---|
| `src/lib/finish.ts` | All Stage F maths (pure functions). Currently contains the hydro-fix functions. |
| `src/calculators/finish.ts` | Exports `FINISH_CALCULATORS` (currently 1 calculator: `hydro-fix`). |
| `tests/klmn-finish.test.ts` | All Stage F tests. |
| `docs/DECISIONS_F.md`, `docs/PROGRESS_F.md`, `docs/MERGE_F.md` | Documentation. |
| `docs/sources_F.md` | Append its "Stage F" section to the real `docs/sources.md`. |
| `scripts/bundle-f.mjs` | Writes `F_HANDOFF.md`. |

No split lib files so far.

## Reference copies (reference copy, identical to the real project, do not merge)

These were created because they were missing in this environment. They are word for word Appendix B of the build prompt:

- `src/lib/angles.ts`
- `src/lib/parse.ts`
- `src/lib/matrix.ts`
- `src/lib/cogo.ts` (only `export interface Pt { e: number; n: number }`)
- `src/calculators/types.ts`
- `src/calculators/helpers.ts`

## Working environment stand-ins (do not merge)

- `src/calculators/index.ts` (stand-in registry)
- `src/App.tsx`, `src/standin/PlotView.tsx` (stand-in viewer)
- `index.html` title change
- `package.json` / `package-lock.json`: `vitest` added as a dev dependency by `npm install -D vitest` (the real project already has Vitest)

## The registration (the only edit to an existing real file)

In the real `src/calculators/index.ts` add:

```ts
import { FINISH_CALCULATORS } from "./finish";
```

and add `...FINISH_CALCULATORS` after the existing entries of the exported calculator array.

In this environment the stand-in registry contains exactly:

```ts
import { FINISH_CALCULATORS } from "./finish";
export const CALCULATORS: Calculator[] = [...FINISH_CALCULATORS];
```

`GROUPS` is not edited. The group names used are exactly `Hydrographic surveying` (hydro-fix, river-discharge) and `GNSS & positioning` (gnss-atmosphere). Note: the real `GROUPS` constant in `types.ts` does not list these two names, so whoever merges must make sure the menu can show them (the prompt says not to edit `GROUPS` in this stage).
