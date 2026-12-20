# Stage N-a: decisions the prompt did not fix

## Working environment and set-up
- The working environment was a bare Vite + React + Tailwind template. None of the Appendix B reference files existed, so I created all of them word for word: src/lib/angles.ts, src/lib/parse.ts, src/lib/matrix.ts, src/lib/cogo.ts, src/calculators/types.ts, src/calculators/helpers.ts.
- Vitest was not installed. I ran `npm install -D vitest` (v4.1.12) because the stack in the prompt includes Vitest. No other package was added. The real project already has Vitest, so nothing needs merging for this.
- There was no registry, so I made a stand-in src/calculators/index.ts (marked as a stand-in) and a small stand-in viewer in src/App.tsx so the build shows a working page. Neither file is to be merged into the real project.
- The index.html title was changed to a SurveyCalc title (stand-in this environment only).
- `tsc --noEmit` in this environment only covers `src` (tsconfig `include`). I also type-checked tests/ with a temporary config; it passes.
- Internet was available. The foot and acre constants were checked against NIST Handbook 44 (2026) App. C and SP 811 (see sources_N_A.md).

## deed-closure
- Beacons are always lettered A, B, C… (then AA, AB…). The typed start-point name is shown in the result but the first beacon is still "A". The computed end of the last call is "A′" (or "A" if the deed closes exactly, under 1 mm).
- Misclosure is computed end minus start. The bearing of the closing line runs from the computed end back to the start (this is the direction that would close the figure). Under 1 mm the bearing is shown as "none (exact closure)".
- Precision = perimeter (sum of the calls) / closing error. The closing line is not part of the perimeter.
- A call row with no bearing, no distance, the wrong number of parts, a zero or negative distance, or a bad bearing stops the calculation with a plain sentence naming the line. I chose this over "warn and skip" because skipping a call would silently give a wrong figure.
- A row must have exactly two parts separated by a comma (bearing, distance). A row such as "N 45 30 E 100" (no comma) is refused with an explanation, because splitting on spaces would read the wrong distance.
- Bearings between −360° and 360° are accepted and normalised to 0–360°.
- The area always includes the closing line. If the deed lines cross each other, the area is still shown but a warning appears.
- Bowditch is shown when the checkbox is ticked. The maths is always calculated, the display is optional.
- Distances typed in feet are converted with 0.3048. All results are in metres.
- importColumns for the calls box is ["bearing", "distance"] and for corners is ["name", "E", "N"]. I do not know the real app's role words, so check these when merging.

## beacon-subdivision
- Pair "1–2 and 3–4" divides side P1→P2 at fractions k/N from P1, and side P4→P3 at fractions k/N from P4. New boundaries join matching fractions. Pair "2–3 and 4–1" does the same after turning the corner list by one (Q1..Q4 = P2, P3, P4, P1).
- Beacons B1… are numbered walking round the perimeter starting at the first typed corner. Division points on a divided side are numbered in the direction of the walk.
- Corner names typed by the user are kept in the "Type" column (for example "Corner (C1)"). The B-numbers are always used for the beacon names.
- Both clockwise and anticlockwise corner orders work. Areas are always positive.
- Refused with a plain sentence: a crossed or touching quadrilateral, four corners with no area, a number of plots under 2, not a whole number, or over 200, and a shape so irregular that a dividing line would fall outside the parcel (a plot whose area sign flips or whose outline crosses itself).
- The area check passes when the plot total and the parcel area differ by no more than 1 mm² (1e-6 m²). Areas are computed relative to the first vertex so large grid coordinates do not lose precision.

## tolerance-check
- The user types every limit. No official tolerance is built in. A warning note is always shown, and the example profile name is "EXAMPLE, NOT AN OFFICIAL NIGERIAN LIMIT (UNVERIFIED)".
- Each of the three tests (angular, linear, levelling) runs only when its result boxes are filled. At least one must be filled. If a test has one box filled and the other empty, the empty one is named in the error.
- Angular misclosure is typed in seconds of arc (sign ignored). Linear precision is typed as n or "1:n". A larger n is better. A value equal to the limit passes.
- The number of stations must be a whole number of 1 or more.

## Checkpoints
- I stopped after Checkpoint N-a1 as the prompt requires. plumb-check and deformation are not built yet (see PROGRESS_N_A.md).
