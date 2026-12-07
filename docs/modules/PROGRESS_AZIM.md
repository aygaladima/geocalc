# Progress: astro-azimuth (5 December 2026)

## Works (all tested)
- Calculator `astro-azimuth`, group "Astronomy (optional)", title "Astronomical azimuth (hour-angle method)".
- Inputs: latitude, longitude (east +), rows `id, GHA, declination, horizontal angle`.
- Output: per-row table (LHA, body azimuth, altitude, azimuth of the mark, residual, CSV export), mean
  azimuth + quadrant bearing, SD (n−1), SD of the mean, range, Passes/Fails check per row (3 SD rule of
  thumb), plot (x = east, y = north), notes, and a "Show working" text with the user's numbers.
- Plain-sentence errors name the line and the column; no NaN/undefined reaches the screen.
- 31 tests pass: hand calculation, published Moon example, meridian / rising / setting cases,
  rotation-matrix cross-check on a grid, round trip, mean across north, SD by hand, outlier flag,
  bad input, empty input, smoke checks.
- `npx tsc --noEmit`, `npx vitest run`, `npm run build` all pass. AZIM_HANDOFF.md lists every file.

## UNVERIFIED
- The "3 SD" flag is a rule of thumb (no standard). Shown as such on screen.
- Samuelson (1968) citation and the printed books (Meeus 1991, Explanatory Supplement 1992) were not
  opened; see docs/sources_AZIM.md. The formula itself is verified against the USNO page and by tests.

## Not done / limits
- No real almanac data is embedded by design; the example GHA/declination values are illustrative.
- No refraction, parallax or semi-diameter handling (not asked for; azimuth does not need them).
- The sandbox had no real project, so the registration was done in a stand-in registry. The real
  two-line registration is in docs/MERGE_AZIM.md. Nothing could be tested against the real app UI.
- importColumns role names are a guess (see DECISIONS_AZIM.md item 11).
