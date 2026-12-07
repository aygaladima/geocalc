# Progress for Stage N-b

## Checkpoint N-b1: DONE
- `weisbach`: works and is tested. The tests cover the published lecture value (5′47″), recovery of the wire-line azimuth and the underground line to 0.001″ from coordinates over many azimuths and both set-up sides, closure, refused geometry, and bad input.
- `dip-strike`: works and is tested, with all 3 modes. The tests cover a hand-calculated plane, recovery of planes of known strike and dip in every point order, flat, collinear and coincident points, apparent dip (including the Dutch example), a two-apparent-dips round trip, parallel sections, and bad input.
- Checks run: `npx tsc --noEmit`, `npx vitest run` and `npm run build` all pass (see the end-of-checkpoint message for the test count).

## UNVERIFIED (see docs/sources_N_B.md)
- Textbook page for the Weisbach formulas (the formula is the sine rule and is tested).
- Closure tolerance default of 10″, and the 10° largest-γ guard.
- The 17′ and 45′ γ rule of thumb and the "nearer wire closer than c" rule (lecture notes only).

## Remaining: Checkpoint N-b2
- RESUME POINT: build `astro-azimuth` and `astro-latitude` in `src/lib/mining-astro.ts` (append) and `src/calculators/mining-astro.ts` (add to the `MINING_ASTRO_CALCULATORS` array). Add their tests to `tests/klmn-mining-astro.test.ts`. Both belong in the group "Astronomy (optional)". Then update the docs and run `node scripts/bundle-n-b.mjs`.
- Update the smoke-test `expected` map in the tests to include the two new ids and their group.
