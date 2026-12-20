# Merge notes for Stage N-b

## New files (merge these)
- `src/lib/mining-astro.ts` (no split file at the moment)
- `src/calculators/mining-astro.ts` (exports `MINING_ASTRO_CALCULATORS`)
- `tests/klmn-mining-astro.test.ts`
- `docs/DECISIONS_N_B.md`, `docs/PROGRESS_N_B.md`, `docs/MERGE_N_B.md`
- `docs/sources_N_B.md` (append the "Stage N-b" section to the real `docs/sources.md`)
- `scripts/bundle-n-b.mjs`

## Reference copies (reference copy, identical to the real project, do not merge)
- `src/lib/angles.ts`
- `src/lib/parse.ts`
- `src/lib/matrix.ts`
- `src/lib/cogo.ts` (only the `Pt` interface)
- `src/calculators/types.ts`
- `src/calculators/helpers.ts`

## Stand-ins (do not merge)
- `src/calculators/index.ts` (stand-in registry)
- `src/App.tsx` (stand-in viewer)
- `index.html` (title changed for this environment)

## The registration lines for the real `src/calculators/index.ts`
Add this import:

    import { MINING_ASTRO_CALCULATORS } from "./mining-astro";

and add this after the existing entries of the exported array:

    ...MINING_ASTRO_CALCULATORS,

## Other notes
- `vitest` was installed as a dev dependency in this environment only, because it was missing. The real project already has it.
- The groups "Cadastral, construction & mining" and "Astronomy (optional)" are not in the stand-in `GROUPS` list. The prompt said not to edit `GROUPS`, so add them in the real project if its menu needs them.
