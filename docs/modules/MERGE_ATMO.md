# Merge notes: gnss-atmosphere

## New files (copy into the real project)
- `src/lib/gnss-atmosphere.ts`
- `src/calculators/gnss-atmosphere.ts` (exports `GNSS_ATMOSPHERE_CALCULATORS`)
- `tests/klmn-gnss-atmosphere.test.ts`
- `docs/DECISIONS_ATMO.md`, `docs/PROGRESS_ATMO.md`, `docs/MERGE_ATMO.md`
- `docs/sources_ATMO.md` (append its "gnss-atmosphere" section to the real `docs/sources.md`)
- `scripts/bundle-gnss-atmosphere.mjs`

## Registration (the only edit to an existing file), in `src/calculators/index.ts`
```ts
import { GNSS_ATMOSPHERE_CALCULATORS } from "./gnss-atmosphere";
// ...and after the existing entries in the list:
...GNSS_ATMOSPHERE_CALCULATORS,
```
`GROUPS` is not edited. The calculator's group is the plain string `GNSS & positioning`.

## Reference copies: identical to the real project, do not merge
`src/lib/angles.ts`, `src/lib/parse.ts`, `src/lib/matrix.ts`, `src/lib/cogo.ts`,
`src/calculators/types.ts`, `src/calculators/helpers.ts`

## Stand-ins for this environment only, do not merge
- `src/calculators/index.ts`: no registry existed, so I created one with `CALCULATORS = [...GNSS_ATMOSPHERE_CALCULATORS]`.
  In the real project, use the registration lines above instead.
- `src/App.tsx`: small host page that draws fields, result cards, plots, CSV buttons and the working tab.
- `index.html` title, `package.json` / `package-lock.json` (vitest devDependency added; the real project has it).
- `ATMO_HANDOFF.md`: generated file; run `node scripts/bundle-gnss-atmosphere.mjs` to rebuild.

## Note for the real project
The real `GROUPS` list does not include "GNSS & positioning". If the menu is built only from `GROUPS`, the group
must be added there by the project owner (this build was told not to edit it).
