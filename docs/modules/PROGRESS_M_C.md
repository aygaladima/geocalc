# Progress, Stage M-c

## Checkpoint M-c1: dredging-volume — DONE
- Maths in `src/lib/hydro-c.ts`; calculator in `src/calculators/hydro-c.ts` (registered in the stand-in registry).
- Tests in `tests/klmn-hydro-c.test.ts`: hand-solved three-section example (exact), brute-force integral cross-check (two data sets), parts-add-up, shift invariance, mirror symmetry, negative depths, zero result, coverage warning, parsing (km+m, unordered rows), bad-input messages naming line or field, and the generic smoke checks.
- `npx tsc --noEmit`, `npx vitest run`, `npm run build` all pass.

## UNVERIFIED
- Over-depth template shape (design template moved straight down). Shown on screen and in `sources_M_C.md`.
- Page number of EM 1110-2-1003 (2013 edition) and the textbook edition for the average-end-area method (see `sources_M_C.md`).

## Remaining
- **Checkpoint M-c2: river-discharge** (not started). Resume point: add `river-discharge` maths (mid-section and mean-section) to `src/lib/hydro-c.ts`, the calculator to `src/calculators/hydro-c.ts` (append to `HYDRO_C_CALCULATORS`), tests to `tests/klmn-hydro-c.test.ts`, then update the docs and run `node scripts/bundle-m-c.mjs`.
