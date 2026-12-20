# Decisions for Part L, Stage L-b (Stage L-b2 entries)

## Working environment situation (most important)

The prompt said Stage L-b1 was finished and its files were in the working environment. They were not. The working environment was an empty Vite template with no `docs/PROGRESS_L_B.md`, no `src/lib/remote-b.ts`, and no L-b1 calculators. I did not rebuild L-b1 because the prompt says "build only Stage L-b2". I built L-b2 into the file names the prompt fixes. This means:

- `src/lib/photo-b.ts`, `src/calculators/photo-b.ts` and `tests/klmn-photo-b.test.ts` in this environment contain **only** the L-b2 parts. In the real project the same file names also hold L-b1 (lidar-density maths, world-file, georef-fit). **Do not overwrite the real files with these. Merge by adding the L-b2 parts** (see docs/MERGE_L_B.md).
- `src/lib/remote-b.ts` does not exist here (it is L-b1 only).
- The array `PHOTO_B_CALCULATORS` here holds 2 calculators, not 5.

## Environment

- The working environment had no registry, no Vitest and no reference project files. I installed `vitest` as a dev tool (npm install -D vitest), because the stack requires it and the prompt requires `npx vitest run`. It is the only package added. It changes `package.json` and the lock file only.
- I created the reference copies of `angles.ts`, `parse.ts`, `matrix.ts`, `cogo.ts`, `types.ts` and `helpers.ts` word for word from Appendix B. Reference copies, do not merge.
- I created a stand-in `src/calculators/index.ts` and replaced the template `src/App.tsx` with a small demo shell so that `npm run build` serves something usable. Both are stand-ins, do not merge. I changed the `<title>` in `index.html` for the same reason.

## map-accuracy

- **Error sign:** error = measured − reference (NSSDA "dataset minus independent source").
- **Standard deviation:** sample standard deviation (n − 1). RMSE uses n (it is the NSSDA definition and includes bias).
- **RMSEr:** √(RMSEx² + RMSEy²). It equals the RMS of the radial errors; a test checks this.
- **When 1.7308 applies:** the prompt says 1.7308 applies when RMSEx ≈ RMSEy and must be flagged when they differ too much. NSSDA gives one number for "too much": its approximation is valid when RMSEmin / RMSEmax is from 0.6 to 1.0. I use that same 0.6 as the limit.
  - Ratio ≥ 0.6: the headline value is 1.7308 × RMSEr. By the AM-QM inequality this is never smaller than 2.4477 × 0.5 × (RMSEx + RMSEy), so it is on the safe side. The 0.5-sum value is shown as a cross-check, with an info note if the axes are not identical.
  - Ratio < 0.6: a warning says 1.7308 does not apply. The headline is the radius R with P(radial error ≤ R) = 0.95 for independent zero-mean normal errors with σx = RMSEx and σy = RMSEy, solved numerically (bisection over a 2000-step angular integral). With σx = σy it reproduces 2.4477 σ exactly (tested). It is the tool's own method, marked UNVERIFIED as a standard value.
- **Minimum number of checkpoints:** fewer than 20 gives a warning that cites both NSSDA (20) and ASPRS Edition 2 (30). 20 to 29 gives a shorter warning. The ASPRS number is UNVERIFIED (docs/sources_L_B.md).
- **Class table:** user-typed. Format `name, horizontal limit, vertical limit` in metres. A limit can be `-` (skipped) or `2g` (2 × the GSD typed in the GSD box). The comparison uses **RMSE** (RMSEr against the horizontal limit, RMSEz against the vertical limit), which is how ASPRS Edition 2 defines accuracy classes. No limits are built in. The example's limits are invented and are shown as UNVERIFIED example limits.
- **GSD box:** optional. When given, the tool shows RMSEr / GSD and RMSEz / GSD.
- **Systematic error:** the tool shows mean error per axis and states that NSSDA assumes bias was removed. No invented threshold is used to flag bias.
- **No gross-error rule:** the worst point is shown, but no automatic "outlier" limit is applied, because I have no sourced limit.
- **Line numbers:** text areas are read untrimmed so that "Line N" matches the line the user sees (the shared `str()` helper trims leading blank lines).

## collinearity

- **Textbook:** Wolf, Dewitt and Wilkinson, Elements of Photogrammetry with Applications in GIS, 4th ed. (2014).
- **Rotation-matrix convention:** M = Rκ · Rφ · Rω, where Rω, Rφ and Rκ are the passive (coordinate-axis) rotations about x, y and z:
  - Rω = [[1,0,0],[0,cosω,sinω],[0,−sinω,cosω]]
  - Rφ = [[cosφ,0,−sinφ],[0,1,0],[sinφ,0,cosφ]]
  - Rκ = [[cosκ,sinκ,0],[−sinκ,cosκ,0],[0,0,1]]
  - M maps a ground-space vector (X − X0, Y − Y0, Z − Z0) into image space. M⁻¹ = Mᵀ.
  - Sign check: ω = φ = 0, κ = +90° gives M = [[0,1,0],[−1,0,0],[0,0,1]].
- **Equations:** x − xp = −f · (row 1 · d) / (row 3 · d), y − yp = −f · (row 2 · d) / (row 3 · d), with d = (X − X0, Y − Y0, Z − Z0). Inverse: d = λ · Mᵀ · (x − xp, y − yp, −f), with λ chosen so that the third component of d is Z − Z0.
- **Units:** f, xp, yp, x, y in mm; X, Y, Z in metres. Angles in degrees at the edge, parsed with `parseAngle` (decimal degrees or 45 30 15 style, comma between the three angles).
- **Down-looking photos:** points are in front of the camera when the denominator (row 3 · d) is negative (the image looks along −z). A point with a non-negative denominator is refused as "behind the camera". A point whose Z equals Z0 (within 1 nm) is refused as "at the camera height", as the prompt requires. This also means a horizontal-looking terrestrial photo of points at exactly camera height is refused. The on-screen note says the tool is for photos that look down.
- **Round trip:** ground → image → ground at the same Z is always computed and shown per point in mm, with a Passes/Fails check at 1 mm. In image-to-ground mode the computed ground point is sent through the same round trip.
- **Lens distortion:** not modelled. A note says so.
- **Plot:** image plane in mm (ground-to-image mode) or ground plan (image-to-ground mode). The axis meaning is in the plot title.
- **Two point lists:** the two directions use two separate text areas (`ptsG` and `ptsI`), shown by the mode select (`showIf`). Both are in `example`.

## Tests

- Tolerances of 1e-12 on ratios were relaxed to 1e-9 because `1000.1 − 1000` loses about 1e-13 in double precision. This is a test-data effect, not a weaker check.
- The check value for the unequal-axes 95 % radius is an independent 2-D grid integral (a different route from the 1-D angular integral in the code). No published value was available.
- No published numeric example from Wolf and Dewitt was used, because the book was not available. The collinearity checks are hand calculations written out in the test comments, plus a comparison of the closed-form matrix against the product of three elementary rotations.
