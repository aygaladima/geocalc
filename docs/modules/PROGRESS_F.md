# Stage F progress

## Checkpoint F-1: DONE

**hydro-fix** (group "Hydrographic surveying") is finished and tested.

- Range-range: two stations and two ranges, port/starboard side select, refusal when the circles do not meet (too far apart, or one inside the other), angle of cut and the 30°–150° warning, both intersection points in an exportable table, plot with circles.
- Angle intersection: bearings or baseline angles, refusal of parallel lines and of lines that cross behind a station, angle of cut and warning, plot.
- Three-point resection: Tienstra's formula (works for clockwise and anticlockwise triangles, boat inside or outside), third angle γ, danger circle (centre, radius, distance of the fix, warning distance, refusal when exactly on the circle), back-check of the angles, plot with the danger circle.
- Every method has a "Show working" text with the user's numbers.

Checks at the end of F-1: `npx tsc --noEmit` passes, `npx vitest run` passes (30 tests), `npm run build` passes.

## UNVERIFIED so far

- Default danger-circle warning distance of 10 % of the radius (design choice, labelled on screen).
- The 30°–150° rule wording was read in a secondary copy of IHO C-13 chapter 6, not the official PDF (it is labelled on screen as a rule of thumb, not a standard).

## What remains: checkpoint F-2

1. `river-discharge` (velocity-area; mid-section and mean-section; one-point and two-point velocity; CSV table; 10 % warning; few-verticals warning; plot).
2. `gnss-atmosphere` (Saastamoinen troposphere and Klobuchar ionosphere), only if room remains.

Resume point: read this file, then add the new maths to `src/lib/finish.ts` (or `src/lib/finish-extra.ts` if the file passes about 600 lines, and then list it in MERGE_F.md), add each calculator to `FINISH_CALCULATORS` in `src/calculators/finish.ts` as it passes its tests, extend `tests/klmn-finish.test.ts`, update the four docs, then run `node scripts/bundle-f.mjs`. Do not rebuild hydro-fix.
