# Decisions for modules K to N

Every point the prompt did not fix is listed here, with the choice made.

## Working environment
- The existing SurveyCalc Pro project (modules A to J) was NOT in the working environment (it held only an empty Vite + React + Tailwind starter). Following section 0 of the prompt, compatibility files were written in `src/compat/` with the exact Appendix A/B signatures: `types.ts`, `angles.ts`, `parse.ts`, `matrix.ts`, plus the extra files `lsq.ts`, `geodesy.ts`, `helpers.ts`, `ctx.ts`, `registry.ts` and `ui.tsx`. All new code imports from `../compat/…`. At merge, change those imports to the real modules (table in `docs/MERGE_KLMN.md`).
- `src/App.tsx` was replaced by a small stand-in shell (menu, search, form, result cards, working tab, CSV export, SVG plot) so the calculators can be used in the built page. It is not part of the merge.
- Vitest was installed as a dev dependency (`npm install -D vitest`) because the project's tests need it; no runtime dependency was added.
- tsconfig `include` covers `src` only, so tests are checked by Vitest, not by `tsc`.

## Extra files (not in the section 4 list)
- `src/lib/klmn-util.ts`: row/column parsing with "Line n: …" errors, shared by all four calculator files.
- `src/lib/gnss-time.ts` and `src/lib/gnss-nmea.ts`: split from `gnss.ts` to stay under about 600 lines.

## Least squares
- `solveLsq` in the real project may have different result field names. In `src/lib/gnss.ts` the result is read in one function only (`adjust`). The compat `solveLsq(A, l, w)` returns `{ x, v, qxx, vtpv, dof, s02 }` with model `A x = l + v`, i.e. `v = A x − l`.
- `errorEllipse(vEE, vNN, vEN, k)` in compat returns `{ a, b, az }` with `az` of the major axis in degrees from north, clockwise (mod 180).

## Module K
- **Baseline precision (gnss-baseline).** The prompt asks for "ppm = σ / length and as a mm + b ppm". ppm = σ[mm] / length[km]. The "a" part is an optional input (fixed part, mm); then b = √(σ² − a²) / length[km] (0 if σ ≤ a).
- **Loop closure.** A row is reversed if the user ticks the option and either the row has R in column 6 or its station names show it runs against the loop (its "to" equals the current station and its "from" does not). The plot needs an approximate latitude and longitude (optional inputs) to rotate the ECEF vectors into plan.
- **Network (gnss-network).** Fixed stations are given as geodetic latitude, longitude, ellipsoidal height (WGS 84) and converted to ECEF. In minimally constrained mode only the first fixed station is held; the other listed stations become free and the table shows adjusted minus given. Approximate coordinates come from walking the baselines; because the model is linear in ECEF coordinates the approximate values do not affect the answer. The covariance uses the stated σ (a-priori σ₀ = 1) unless the user ticks "scale by the a-posteriori variance factor". The ellipses in the plot are enlarged by a stated factor so they are visible.
- **Global test.** Two-sided: v'Pv must lie between χ²(2.5 %) and χ²(97.5 %). The 5.991 / 7.815 values quoted in the prompt are the one-sided 95 % values for 2 and 3 degrees of freedom (these appear in the deformation module in Part N).
- **Time.** The leap-second instant 23:59:60 is accepted only on a day that is followed by a +1 s step in the table. JD and MJD of UTC are counted as 86400 s per day; the app says so. UTC before 1972 is refused.
- **DOP.** Satellites below 0° elevation are refused as input errors; the mask removes those below the user's mask.
- **NMEA.** A line that does not start with `$` is listed as "not a sentence"; the run only fails if no line is a sentence. A sentence with no `*hh` is reported as "none given" (neither Passes nor Fails). A wrong coordinate format is an error that names the line.
- **Accuracy.** σ from the a + b·L rule is treated as a per-axis σ, so the 95 % horizontal value is K95_2D × σ.
- **Site calibration.** Coordinates are reduced to their centroids before the 4-parameter fit. Rotation is reported counter-clockwise (mathematical sense, GNSS grid onto local grid). Warnings: fewer than 4 points; nearly collinear points; |scale − 1| above 0.001. All thresholds are my own heuristics and are marked UNVERIFIED in `docs/sources.md`.
