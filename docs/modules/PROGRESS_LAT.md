# Progress: astro-latitude

## Works
- Calculator `astro-latitude` (group "Astronomy (optional)"): index error, refraction (typed or formula), Sun semi-diameter,
  corrected altitude, zenith distance, latitude for three cases, step table (CSV), checks, meridian-section plot, working tab.
- 30 tests in tests/klmn-astro-latitude.test.ts: hand-calculated example (Sun, near Kano, φ = 11°59′51″), three relations from
  known geometry with an independent hour-angle route, grid round trips, edge cases, bad input, smoke checks.
- npx tsc --noEmit, npx vitest run and npm run build pass.

## UNVERIFIED
- Refraction coefficient 58.3″ and its 75° range: only seen in secondary papers quoting Smart. Shown as UNVERIFIED on screen.
- Textbook editions and page numbers for the three relations (confirmed in online sources instead; see sources_LAT.md).

## Remains
- Check the three relations and 58.294″ against Smart / Mueller (edition + page) and update sources_LAT.md.
- Optional: sun parallax field, pressure/temperature refraction correction, southern-observer lower culmination.
