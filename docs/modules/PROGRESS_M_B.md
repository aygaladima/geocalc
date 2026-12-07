# Progress, Module M, Stage M-b

## Checkpoint M-b1: DONE

Works and tested (34 tests in `tests/klmn-hydro-b.test.ts`):

- `sounding-position` (Transducer position from GNSS antenna): lever arm, heading, roll, pitch and heave; optional epoch table with CSV export; plan-view plot; depth below chart datum from an optional measured depth.
- `hydro-planning` (Survey line planning): multibeam and single-beam; line list with CSV export; plan plot; checks and notes.
- Registered in the stand-in registry (`src/calculators/index.ts`).
- Checks passing: `npx tsc --noEmit`, `npx vitest run`, `npm run build`.

UNVERIFIED: nothing in code (no constants are used). Partly checked sources are listed in `docs/sources_M_B.md`.

## Checkpoint M-b2: NOT STARTED

Remaining: `hydro-fix` (range-range, angle intersection, three-point resection with the danger-circle check; plot of stations, rays or circles, the fix, and the danger circle).

Resume point: add the geometry functions to `src/lib/hydro-b.ts` (keep the file under about 600 lines, otherwise split into `src/lib/hydro-b-extra.ts` and list it in `docs/MERGE_M_B.md`). Then add the `hydro-fix` calculator to `HYDRO_B_CALCULATORS` in `src/calculators/hydro-b.ts`, add tests to the same test file, update the docs and run `node scripts/bundle-m-b.mjs`.
