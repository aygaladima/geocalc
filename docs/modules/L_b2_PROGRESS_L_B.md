# Progress: Part L, Stage L-b

## Stage L-b1: not present in this environment

The prompt said L-b1 was finished, but `docs/PROGRESS_L_B.md` and the L-b1 files (world-file, georef-fit, lidar-density, `src/lib/remote-b.ts`) were not in the working environment. They were **not** rebuilt here. Merge notes are in docs/MERGE_L_B.md. The real L-b1 files and results are not verified by this stage.

## Stage L-b2: DONE (2 calculators)

| id | Title | State |
|---|---|---|
| `map-accuracy` | Map accuracy against checkpoints | Works. Tested: hand calculation, parts-add-up, brute-force check of the unequal-axes 95 % value, class table, bad input, empty input. |
| `collinearity` | Collinearity equations | Works in both directions. Tested: three hand calculations, rotation matrix against the product of elementary rotations, orthonormality, round trip far below 1 mm, refusals (behind the camera, at the camera height, parallel ray), bad input. |

Checks run: `npx tsc --noEmit`, `npx vitest run` (37 tests), `npm run build`. All pass.

## UNVERIFIED (see docs/sources_L_B.md)

1. ASPRS minimum of 30 checkpoints and the Edition 2 end of the 95 % figure (read in published summaries only).
2. ASPRS Edition 1 (2014) 95 % numbers (not used by the tool).
3. Example class limits in the map-accuracy example (invented; shown as UNVERIFIED on screen).
4. The numerically solved 95 % radius used when RMSEmin / RMSEmax is below 0.6 (the tool's own method).
5. Textbook page numbers for the rotation matrix (book not opened; chapter and appendix named).

## What remains

- Stage L-b1 in this environment, if you want it here: world-file, georef-fit, lidar-density.
- Nothing else remains for L-b2.
