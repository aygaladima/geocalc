# Decisions for Module L

Choices the build prompt did not fix. Stage L-a is written; Stage L-b is added later.

## Working environment

1. The working environment was a blank Vite + React template with no Vitest and none of the real project files. I created reference copies of `src/lib/angles.ts`, `parse.ts`, `matrix.ts`, `cogo.ts`, `src/calculators/types.ts` and `helpers.ts` from Appendix B. I changed nothing in them.
2. **Vitest was missing, so I installed it as a dev dependency** (`npm install -D vitest`, version 4.1.12). The real project already has Vitest, so this does not matter for the merge. No other package was added.
3. The `GROUPS` array in the `types.ts` reference copy is unchanged (it does not contain the Module L group). I did not edit it. The environment app takes the group names from the calculators themselves.
4. The working environment had no registry, so I created a stand-in `src/calculators/index.ts` (exports `CALCULATORS`) and a stand-in host `src/App.tsx` so the calculators can be tried in a browser. Do not merge either of them.
5. `tsconfig.json` only includes `src`, so `npx tsc --noEmit` does not check the test file. Vitest runs it.
6. The environment host does not implement the real app's CSV-import dialog; textareas with `importColumns` get a simple file picker that loads the file text. The `importColumns` data is set correctly for the real app.

## uav-flight-plan

1. Convention: sensor width and image width lie across the flight direction; sensor height and image height lie along it. Strips run along the area length.
2. In target-GSD mode the height is H = GSD × f / (larger pixel pitch), so that the worse of the two GSDs equals the target.
3. Counts: photos per strip = ceil((length − footprint_along) / base) + 1, and strips = ceil((width − footprint_across) / line spacing) + 1. If one footprint already covers the extent, the count is 1. A tiny tolerance (1e-9) stops an exact division (such as 400/20) from rounding up.
4. The first photo centre is half a footprint inside the area edge, so the footprint reaches the edge. The last photo overshoots the far edge by less than one base.
5. Flown length per strip is (photos − 1) × base (first to last exposure). Flight time = strips × strip length / speed + (strips − 1) × turn time. Take-off, landing and the transit to the first strip are not included.
6. GCP grid: (ceil(length/spacing) + 1) × (ceil(width/spacing) + 1), so there are GCPs on all four edges. Spacing 0 or blank means no GCP grid.
7. The 2 s warning is a hint from the prompt, not a legal or sensor limit.

## photo-scale-relief

1. One select with five options: scale; relief displacement from height; height from relief displacement; object height from parallax difference; elevations from parallax. This splits "task 2" and "task 3" of the prompt so each has clear inputs.
2. In the scale task, H is the flying height above datum and h is the terrain elevation. "Flat ground" means the ground is at datum (f/H); "terrain" means f/(H − h). With h = 0 both agree, and the calculator says so.
3. An optional photo distance gives a ground distance at both scales.
4. For relief displacement, H is the height above the base of the object. The object must be lower than the camera, and d cannot exceed r.

## band-indices

1. Units select: reflectance or DN. In DN mode the user gives the DN that equals reflectance 1.0 (default 10000) and values are divided by it before the indices. NDVI and NDWI do not change with this scale, but EVI and SAVI do (they contain additive constants).
2. Negative inputs are refused with the line number. Values above 1 in reflectance mode give a warning, not an error.
3. L for SAVI must be from 0 to 1 (Huete 1988 range). The default is 0.5 if the field is blank.
4. A zero denominator shows "n/a" in that cell and a plain sentence in a note. EVI's and SAVI's denominators contain constants, so an all-zero pixel still gives valid zeros for them.
5. No land-cover labels or thresholds are shown.

## dn-reflectance

1. One DN per line. A line with more than one value is refused.
2. Gain must be greater than 0. Offset can be negative. A negative radiance or reflectance is shown as it is, with a warning note (never silently set to 0). Reflectance above 1 also gives a warning.
3. Earth–Sun distance uses the Achard & D'Souza approximation (day of year 1 to 366), or the user types d. The screen says the formula is approximate and its primary source was not retrieved.
4. The calculator has no built-in sensor tables (ESUN, gain, offset); the user must type them from the scene metadata.

## class-accuracy

1. The select decides whether rows are map classes or reference classes. A "reference rows" matrix is transposed internally so the output is always shown with rows = map, columns = reference. The working states the orientation.
2. Class names are optional (Class 1, Class 2, … if blank) and must match the matrix size.
3. If all samples fall in one class, kappa is undefined and shown as "n/a" with a note. A class with no samples gives "n/a" for its producer's or user's accuracy.
4. Standard error of kappa = square root of the approximate variance (extra to the prompt).
