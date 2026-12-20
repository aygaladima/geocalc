# Decisions for river-discharge (choices the prompt did not fix)

1. **Working environment was empty.** Only the Vite template existed, so I created the Appendix B files
   (angles, parse, matrix, cogo, types, helpers) word for word as reference copies.
2. **Stand-in app and registry.** `src/App.tsx`, `src/ui/Blocks.tsx` and `src/calculators/index.ts`
   are a small viewer so the build shows the calculator. They are NOT part of the real project.
3. **vitest.** It was not installed. I ran `npm install -D vitest` (a dev tool the real project
   already has). No runtime dependency was added.
4. **Internet.** Available. ISO 748:2021 values were read from the public ISO preview and
   cross-checked with USGS course notes (see sources_RIVER.md).
5. **One textarea, two column layouts.** Rows are `distance, depth, v0.6` (one-point) or
   `distance, depth, v0.2, v0.8` (two-point). A wrong column count gives a line-numbered error.
6. **Minimum 3 rows** (two edges plus one measuring vertical).
7. **Negative depth or velocity is refused.** Reverse flow (tidal reaches) is not handled.
8. **Equal or decreasing distances are refused** with the line number.
9. **Sampling vertical** = vertical with depth above zero. ISO 748:2021 says edge depth
   measurements are additional to the minimum, so zero-depth edge rows are not counted.
10. **Width classes for the minimum** (ISO leaves 0.5 m and 5 m open): up to 0.5 m: 15;
    up to 5 m: 20; above 5 m: 22.
11. **Shares.** Over 10 % gives a warning and a "Fails" check; 5 % to 10 % gives an info note only
    (ISO says "less than 5 % as far as possible", not a hard limit).
12. **Mid-section total area** is the sum of depth x strip width (it is not the trapezoid area);
    both are equal only for evenly spaced, linear depth. Mean-section area is the trapezoid area.
13. **Zero total discharge** gives shares of 0 % and a warning, never NaN. Zero area is refused.
14. **Plot.** x = distance (m), y = -depth x vertical exaggeration k (a tidy 1, 2, 5, 10...). The
    title states k. Labels are the mean velocity of each vertical.
15. **Example.** River Benue at Makurdi, 25 verticals 15 m apart, 360 m wide, two-point, mid-section.
    The values are made up but plausible; they are not a real gauging.
16. **Group name** "Hydrographic surveying" is not in `GROUPS`; I did not edit GROUPS (as instructed).
