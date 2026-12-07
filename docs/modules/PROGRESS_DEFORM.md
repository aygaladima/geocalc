# Progress (deformation)

## Works
- Calculator `deformation` (group "Cadastral, construction & mining") with worked example (Kainji Dam crest pillars, 2025 vs 2026).
- Per-point output: dE, dN, dH, horizontal displacement and direction, 3D length, σ of each displacement.
- Tests: T vertical (1 df), T horizontal (2 df) and T 3D (3 df) against 3.841 / 5.991 / 7.815, with Significant / Not significant flags.
- Points in only one epoch are listed and skipped.
- Plot of horizontal displacement vectors with a user scale or an automatic scale. Checks block, CSV tables, Show working tab with the user's numbers.
- Units: metres or international feet. Plain-sentence errors name the epoch and the line.
- 27 tests in tests/klmn-deformation.test.ts pass. Covered: a hand-calculated shift (T = 12.5, 2.0 and 14.5), identical epochs, swapping the epochs, thresholds, directions, feet, zero and negative values, bad input, smoke checks.
- `npx tsc --noEmit`, `npx vitest run` and `npm run build` pass.

## UNVERIFIED
- Nothing. All constants are verified (sources_DEFORM.md).

## Not done / limits
- Only 95 % confidence (as specified).
- No full covariance between components or points. Epoch σ values are taken as given, with no variance-factor rescaling.
- No datum-stability (reference point) test. The result note reminds the user to check the references.
- The stand-in front end (App.tsx, shell/) is minimal and is not for merging.
