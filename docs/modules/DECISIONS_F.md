# Stage F decisions

Choices the prompt did not fix. Newest checkpoint at the bottom.

## Checkpoint F-1 (hydro-fix)

1. **Working environment was empty.** It was a bare Vite + React template with no SurveyCalc Pro files. I created the six reference copies from Appendix B word for word (see MERGE_F.md) and a stand-in registry and viewer so the calculators can be run and the build checked.
2. **Vitest was not installed.** The stack names Vitest and the tests need it, so I ran `npm install -D vitest` (a dev dependency only; the real project already has it). No other package was added. `package.json` was changed only by that command.
3. **Internet:** available during this checkpoint. Sources were checked for Tienstra's formula and the 30°–150° rule (see sources_F.md).
4. **One calculator, one select.** `hydro-fix` has a `method` select (range-range, angle intersection, three-point resection). Each method has its own input fields that show only for that method. Every field key is in `example`.
5. **Range-range input.** The ranges are the 4th column of the station rows (name, E, N, range), two rows, station 1 first.
6. **Side rule for range-range.** Stand at station 1, look towards station 2. Port is on your left, starboard on your right. In an E,N frame the left-hand perpendicular of the unit vector (uE, uN) is (−uN, uE).
7. **Angle of cut definition.** For range-range it is the angle at the fix between the directions to the two stations (this equals the angle between the two circles). For angle intersection it is the difference of the two bearings, taken to 0°–180°. Warning below 30° or above 150°, labelled "rule of thumb, not a standard" (IHO C-13 quotes it as the simplest rule).
8. **Angle intersection input.** A select chooses bearings (clockwise from grid north) or horizontal angles. For angles, the reference direction is the baseline to the *other* station, and angles are measured clockwise from it, at both stations. Lines that cross behind a station are refused (usually a bearing 180° out).
9. **Resection convention.** α is the clockwise angle at the boat from A to B, β from B to C, γ = 360° − α − β from C to A. A, B, C must be named so that they are seen from left to right from the boat. Angles above 180° are accepted, because the boat may be inside the triangle or beyond a side.
10. **Tienstra, with orientation sign.** Interior angles of ABC are given the sign +1 for a clockwise triangle and −1 for an anticlockwise one. This makes the formula work for oriented areas. Proved by tests on 1500 random layouts. Method name shown in the working: "Tienstra's formula".
11. **Danger circle.** The circle through A, B, C is drawn on the plot. Warning when the fix is closer to the circle than a warning distance. The user may type the distance; blank means 10 % of the radius (UNVERIFIED design choice, labelled on screen). When the boat is exactly on the circle (any Tienstra denominator below 1e-9) the tool refuses with a plain sentence, because the fix is indeterminate.
12. **Back-check.** After solving, the angles are recomputed from the fix and compared with α and β. Shown as a pass/fail check.
13. **Stations in a straight line** (resection) are refused with a plain sentence.
14. **Example data.** Range-range and angle intersection use two beacons on the Lagos Lagoon (UTM zone 31N style numbers), resection uses three beacons near the Escravos channel. All three examples were generated from known boat positions (541800, 708300 and 743500, 618900) and rounded.
15. **Viewer.** `src/App.tsx`, `src/standin/PlotView.tsx` and `src/calculators/index.ts` are environment stand-ins so that the build gives a working page. They are not part of the merge.
16. **tsc and test files.** The working environment `tsconfig.json` only includes `src`. I additionally type-checked the test file with the same strict flags (no errors).
