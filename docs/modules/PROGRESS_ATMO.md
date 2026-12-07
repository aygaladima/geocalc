# Progress: gnss-atmosphere (5 Dec 2026)

## Works
- Troposphere (Saastamoinen): ZHD, ZWD, ZTD, 1/sin(elevation) slant delay, water vapour by Magnus form,
  delay-versus-elevation table (CSV), plot, checks, warning below 15° elevation.
- Ionosphere (Klobuchar, IS-GPS-200 steps 1–10): delay in seconds, nanoseconds and metres on L1, L2 scaled
  value, every intermediate value, 24-hour table (CSV) and plot, spec limits (±0.416, AMP ≥ 0, PER ≥ 72000).
- "Show working" tab with the user's own numbers. Plain-sentence errors name the field.
- Example: Abuja (troposphere) and Lagos (ionosphere), both give a result immediately.
- 26 tests pass: 3 exact hand calculations for Klobuchar, hand calculations for the troposphere, an
  independent re-implementation over 1080 geometries, limits, wrap-around, round trips, edge cases, bad
  inputs, and the generic smoke checks.
- `npx tsc --noEmit`, `npx vitest run` and `npm run build` pass.

## UNVERIFIED (also shown in sources_ATMO.md)
- Example α/β coefficients are illustrative (RTKLIB default set, recalled from memory).
- No official numeric Klobuchar test vector was used. The model constants were checked against Navipedia
  and other published copies, but IS-GPS-200 and Saastamoinen 1972 were not opened.

## Not done / limits
- Only the simple 1/sin mapping is offered for the troposphere (as the brief asks). No Niell/VMF/GPT.
- No Galileo NeQuick or BDS models; no meteorology from height (the user must enter P, T, RH).
- Nothing was merged into a real SurveyCalc Pro menu; see MERGE_ATMO.md (the `GROUPS` note).
