# Decisions for Module L, Stage L-b

Everything the prompt did not fix, and what I chose.

## Working environment
- The working environment was an empty Vite + React template. None of the Appendix B files existed, so I created all of them word for word (`src/lib/angles.ts`, `parse.ts`, `matrix.ts`, `cogo.ts`, `src/calculators/types.ts`, `helpers.ts`). They are reference copies.
- **Vitest was not installed**, so I ran `npm install -D vitest` (v4.1.12, a dev dependency only). The real project already has Vitest, so nothing needs merging for this. `package.json` and `package-lock.json` changed only because of this.
- No registry or app existed. I made a **stand-in** `src/calculators/index.ts` (exports `CALCULATORS`) and a **stand-in** `src/App.tsx` (small viewer with inputs, results, Show working and CSV export) so that `npm run build` serves something usable. Neither is for merging.
- `index.html` title changed to "SurveyCalc Pro – Photogrammetry, UAV & remote sensing (Stage L-b)".
- `tsconfig.json` only covers `src`, so `tsc --noEmit` does not look at the tests. I type-checked the tests once with a temporary config (it passed) and removed it. I did not edit `tsconfig.json`.

## world-file
- Inputs are the raw world-file elements A, E, D, B (not an angle), because the prompt asks for "pixel size x, pixel size y and the two rotation terms". The y pixel size is typed **as stored** (negative for a north-up image). A positive value gives a clear warning that the image is upside down or mirrored.
- The upper-left coordinates can be given for the **pixel centre** (what the file stores) or for the **outer corner** of the image. For the corner case the file values are C = x0 + 0.5·(A + B) and F = y0 + 0.5·(D + E).
- Reverse mode accepts the six numbers one per line, or all on one line, and ignores blank and `#` comment lines. Anything other than exactly six numbers is refused.
- "Corners" are the **outer** corners of the image (pixel coordinates −0.5 and size − 0.5), because pixel centres are at whole numbers. The extent is the bounding box of those four corners, so for a rotated image it is larger than the image itself.
- Rotation shown is atan2(D, A), the direction of the image x-axis counter-clockwise from East. The non-orthogonality (skew) is the angle between the two axes minus 90°.
- File values are shown with 10 decimals (`ctx.f(n, 10)`) so rotation terms keep their precision.
- Round-trip checks are built into the output (lines read back; map → pixel → map to 1e-6 pixel).

## georef-fit
- "2D affine" and "polynomial order 1" are the same mathematics (3 coefficients per axis). Both are offered because the prompt lists both; both report the world file and the inverse.
- Pixel coordinates are centred (subtract the mean) and scaled (divide by the largest offset, one scale for col and row) before the QR fit. The coefficients are then converted exactly back to the original col, row by binomial expansion. Residuals are computed from the well-conditioned centred form.
- An extra select says whether pixel 0,0 is the centre of the upper-left pixel (world-file style) or the outer corner (many GIS tools). For "corner", C and F get the half-pixel shift. This is not in the prompt, but without it the world file would be half a pixel out.
- Residual sign: **computed − given**. RMSE_r = √(Σ(vE²+vN²)/n) because that is what GIS software reports. I also show σ0 = √(Σv²/r), r = 2(n − p), when there is redundancy, because with few points RMSE alone looks too good.
- With exactly the minimum number of points the calculator warns that residuals are zero by construction.
- Degenerate geometry: a covariance test on the scaled pixel coordinates (smaller eigenvalue under 1e-12 of the larger) catches straight-line points. `qrLeastSquares` "rank-deficient matrix" errors (for example 6 points on a circle for order 2) are caught and re-thrown as a plain sentence.
- The worst point is the one with the largest horizontal residual. I do not use a "3 × RMSE" outlier rule, since I have no source for it.
- Very small coefficients (for example the col³ term) cannot be shown with fixed decimals, so values under 0.001 in size are shown in scientific notation. All others use `ctx.f(n, 10)`.
- Plot: control points with residual vectors drawn from the given point, magnified by a round factor (1, 2 or 5 × 10ⁿ) shown in the plot title.

## lidar-density
- PRR is typed in **kHz** (typical sensor sheets), converted to Hz inside the maths.
- Field of view is parsed with `parseAngle`, so 60, 60°00′00″ and so on all work. It must be above 0° and below 180°.
- Overlap must be from 0 up to (not including) 100 %. Effective swath = swath × (1 − overlap/100), and it is also reported as the flight-line spacing.
- Divergence is optional. Blank gives "not calculated". Footprint = H × divergence(mrad)/1000 as in the prompt (small-angle form, at nadir).
- The assumptions (single return, uniform scan, flat ground, constant speed and height) are stated on screen and in the working.
- Plot: cross-section of the swath (x across track, y height).

## Tests
- The hand-calculated georef check (4 points) is written out step by step in the test comment. A second check uses the normal equations in the original coordinates, which is a different algorithm from QR.
- Noise-free recovery tests for orders 1, 2 and 3, each with the minimum number of points and with extra points. With exactly 10 points for order 3 the rounding of 7-digit Eastings is amplified, so each coefficient is judged by its effect at the image edge (below 10 µm) rather than by relative error. Measured prediction error over the whole image was below 1 µm.
