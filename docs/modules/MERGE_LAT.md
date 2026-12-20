# Merge notes for astro-latitude

## New files (merge these)
- src/lib/astro-latitude.ts
- src/calculators/astro-latitude.ts  (exports ASTRO_LATITUDE_CALCULATORS)
- tests/klmn-astro-latitude.test.ts
- docs/DECISIONS_LAT.md, docs/PROGRESS_LAT.md, docs/MERGE_LAT.md
- docs/sources_LAT.md  (append its "astro-latitude" section to the real docs/sources.md)
- scripts/bundle-astro-latitude.mjs

## Reference copies (identical to the real project, do not merge)
- src/lib/angles.ts, src/lib/parse.ts, src/lib/matrix.ts, src/lib/cogo.ts
- src/calculators/types.ts, src/calculators/helpers.ts

## Not for merging (environment scaffolding)
- src/calculators/index.ts: STAND-IN registry (working environment had none)
- src/App.tsx: demo UI; index.html title change; the vitest dev dependency in package.json

## The one registration edit in the real src/calculators/index.ts
Add this import:
    import { ASTRO_LATITUDE_CALCULATORS } from "./astro-latitude";
and after the existing entries in the CALCULATORS array add:
    ...ASTRO_LATITUDE_CALCULATORS,
Do not edit GROUPS. The group name is "Astronomy (optional)".
