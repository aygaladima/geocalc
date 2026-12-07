# Stage N-a progress

## Checkpoint N-a1: DONE
Built and tested (42 tests passing):
- deed-closure: Deed closure from bearings and distances
- beacon-subdivision: Plot subdivision and beacon list
- tolerance-check: Tolerance check (editable profile)

Checks run at the end of N-a1: `npx tsc --noEmit` OK, `npx vitest run` OK (42 tests), `npm run build` OK. Test files were also type-checked with a temporary config.

## UNVERIFIED so far
- The example tolerance profile values (c = 10″, 1 : 5 000, c = 12 mm). Shown as "EXAMPLE, NOT AN OFFICIAL NIGERIAN LIMIT (UNVERIFIED)".
- The 1 : 1 000 warning level in deed-closure is a rule of thumb, labelled "not a standard".
- Everything else (foot, acre, hectare) is verified against NIST (see docs/sources_N_A.md).

## Checkpoint N-a2: NOT STARTED
Resume point: build plumb-check and deformation, in this order.
1. In src/lib/cadastral-a.ts: add the maths (structure plumb check; instrument tilt error i·tan α·sin β; epoch comparison with σd = √(σ1² + σ2²) and chi-square tests). If the file passes about 600 lines, put the new maths in src/lib/cadastral-a-extra.ts and write "SPLIT: src/lib/cadastral-a-extra.ts" in docs/MERGE_N_A.md.
2. In src/calculators/cadastral-a.ts: add the two calculators to CADASTRAL_A_CALCULATORS.
3. Tests go in tests/klmn-cadastral-a.test.ts (update the "has the Stage N-a1 calculators" test to include the two new ids).
4. Name the textbook source for the tilt formula in docs/sources_N_A.md, or mark it UNVERIFIED. Confirm the chi-square limits 3.841, 5.991, 7.815 in a test by an independent route.
5. Run the three checks, update the docs, run `node scripts/bundle-n-a.mjs`.
