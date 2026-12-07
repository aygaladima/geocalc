# Decisions for astro-azimuth (things the prompt did not fix)

1. **Formula form.** Uses `atan2(−sin H·cos δ, sin δ·cos φ − cos δ·sin φ·cos H)`. This is the prompt's
   formula multiplied top and bottom by cos δ (never negative), so δ = ±90° works (tan δ would be infinite).
2. **Wrap fix.** The shared `norm360` returns exactly 360 for a tiny negative input (e.g. −1e-15). The
   tests found this (body at lower culmination). The lib has a private `az360` that maps 360 to 0. The
   shared file was not changed.
3. **Input limits.** Latitude: −90 < φ < 90 (poles refused, north undefined there). Longitude: −180 to +360,
   east positive. GHA: 0° to 360° (as printed in almanacs). Declination: −90° to +90°.
   Horizontal angle: −360° to +360° (any parseAngle format).
4. **Rows.** Exactly 4 comma/semicolon/tab separated values per line. Spaces inside angles are fine
   only when columns are separated by commas.
5. **Mean and SD.** Mean is taken around the circle (average of offsets from the first row), so 359°59′58″
   and 0°00′02″ average to 0°. SD uses n−1. Also shown: SD of the mean (SD/√n) and the range.
6. **3-SD flag.** Rule of thumb, not a standard. With n−1 divisor no row can exceed (n−1)/√n SD, which is
   below 3 for n ≤ 10, so the flag only works for 11+ rows. The screen says so in a note. Tested.
7. **Extras (not asked for).** Body altitude is shown as a sanity check; a warning appears if the body is
   below the horizon (altitude < 0, an exact geometric limit, not a tuned constant).
8. **Zenith.** If the body is at the zenith the azimuth is undefined; a UserError names the line.
9. **Strike.** The prompt's "strike" convention is a geology wording that does not apply here. The mean
   azimuth is shown as a quadrant bearing instead.
10. **Group.** `"Astronomy (optional)"`. GROUPS in types.ts was not edited.
11. **importColumns** names (`id, GHA, declination, horizontal angle`) are a guess; the real project's
    CSV import roles were not available. Adjust at merge if needed.
12. **Vitest.** It was not installed in this sandbox, so `npm install -D vitest` was run (dev tool only,
    no runtime dependency, nothing ships in the app). package.json was changed by npm only.
13. **Test type-checking.** The sandbox tsconfig only includes `src`; the tests were type-checked once with a
    temporary config (then deleted). tsconfig.json was not edited.
14. **Stand-in UI.** `src/App.tsx`, `src/standin/BlockView.tsx`, `src/calculators/index.ts` and `index.html`
    title are sandbox stand-ins so the tool can be used. Do not merge them.
15. **Example data.** Kano (12°00′08″ N, 8°35′31″ E), Sun, afternoon of 5 December. GHA and declination are
    illustrative (plausible but NOT from a real almanac). Horizontal angles were generated for a mark
    at 137°42′10″ with a few seconds of noise. Real work must use almanac values.
16. **Internet.** Available. The formula was checked against the USNO page and a published worked example.
