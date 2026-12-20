# Progress, modules K to N

## Part K: GNSS & positioning — DONE (8 of 9 calculators)

Working and tested (each has a hand-solved or independent check, a round trip or consistency check, edge cases and a bad-input test):
- `gnss-baseline`, `gnss-loop-closure`, `gnss-time`, `gnss-dop`, `nmea-decoder`, `gnss-accuracy`, `gnss-calibration`, `gnss-network`.

Not built:
- `gnss-atmosphere` (Saastamoinen + Klobuchar). The prompt says "only if room remains"; it was left out so that Part K ends clean. It can be added at the end.

Marked UNVERIFIED (on screen and in docs/sources.md): NMEA fix-quality text (paid standard), minimum observation time planning aid, the EXAMPLE receiver specifications, the 10 ppm example loop tolerance, and my two calibration heuristics.

Working environment note: the real project (modules A to J) was not present, so everything was built against `src/compat/` shims. See docs/MERGE_KLMN.md.

## Resume point
Start Part L: write `src/lib/photo.ts` and `src/lib/remote.ts`, then `src/calculators/photo.ts` (export `PHOTO_CALCULATORS`), add it to `src/compat/registry.ts`, add `tests/klmn-photo.test.ts`. Order: uav-flight-plan, photo-scale-relief, band-indices, dn-reflectance, class-accuracy, world-file, georef-fit, map-accuracy, lidar-density, collinearity.
Then Part M (hydro), Part N (cadastral, mining, astronomy).
Checks to run each Part: `npx tsc --noEmit`, `npx vitest run`, `npm run build`, `node scripts/bundle-klmn.mjs`.
