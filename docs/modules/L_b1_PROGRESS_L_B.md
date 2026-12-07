# Progress for Module L, Stage L-b

## Stage L-b1: DONE
Working, tested, and in `PHOTO_B_CALCULATORS`:
- `world-file`: World file (.jgw / .tfw / .pgw). Both directions; corner or centre origin; rotation; corners and extent; round-trip checks.
- `georef-fit`: Georeferencing from control points. Affine and polynomial orders 1–3; centred and scaled QR fit; coefficients, residuals, RMSE, σ0, worst point; world file and inverse for the affine fit; residual-vector plot.
- `lidar-density`: LiDAR point density and swath. Swath, effective swath, density (single pass and with overlap), spacing, footprint.

Checks at the end of the stage: `npx tsc --noEmit`, `npx vitest run` (42 tests), `npm run build` all pass.

## UNVERIFIED
Nothing is marked UNVERIFIED in Stage L-b1: no tabulated constants or standard limits are used. The Esri world-file convention was confirmed from the Wikipedia article that cites Esri (the Esri page itself was not opened). See `docs/sources_L_B.md`.

## Remains: Stage L-b2
- `map-accuracy` (NSSDA / ASPRS accuracy against checkpoints). The constants 1.7308 and 1.9600 and the checkpoint minimum must be confirmed against FGDC-STD-007.3-1998 and the ASPRS Positional Accuracy Standards, or marked UNVERIFIED.
- `collinearity` (ground to image, and image plus known elevation to ground). Needs the rotation-matrix convention written in the working and in DECISIONS, with the textbook cited.
- Add each to `PHOTO_B_CALCULATORS` in `src/calculators/photo-b.ts` and the maths to `src/lib/photo-b.ts` (the file is about 70 lines now, so there is room). Extend `tests/klmn-photo-b.test.ts`. The registration is already done.
