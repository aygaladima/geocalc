# Progress: river-discharge

## Works
- Calculator `river-discharge` ("River discharge (velocity-area)"), group Hydrographic surveying.
- One-point and two-point velocities; mid-section and mean-section computations.
- Outputs: total area, mean velocity, total discharge, per-vertical or per-panel table with CSV
  export (width, depth, velocity, area, discharge, % of total), cross-section plot with velocity labels.
- Warnings: any segment over 10 % (check fails, warning note); 5 % to 10 % (info note);
  fewer sampling verticals than ISO 748:2021 recommends for the width (warning note).
- "Show working" lists every vertical and panel with the user's numbers.
- Plain-sentence errors with line numbers: bad number, wrong column count, negative depth or
  velocity, distances not increasing, fewer than 3 rows, all depths zero, empty input.
- Worked example: River Benue at Makurdi, 360 m, 25 verticals, Q = 1988.490 m3/s (made-up data).

## Tests (tests/klmn-river-discharge.test.ts)
29 tests: hand-solved one-point and two-point cases for both methods; rectangular channel with
uniform velocity (both methods = width x depth x velocity); linear-depth area; shares add to 100 %;
scaling; refusal cases; warnings; smoke checks.

## UNVERIFIED
- ISO clause numbers (the rules themselves were checked). The 0.5 m / 5 m width boundaries are a decision.
  See docs/sources_RIVER.md.

## Not done / out of scope
- Edge-velocity estimates for vertical walls, reverse flow, unsteady-flow correction, uncertainty
  budget (ISO 748 Annex), one-point at 0.5 of the depth, three-point or velocity-profile integration.
- Real-project merge not tested (this environment had none). See docs/MERGE_RIVER.md.
