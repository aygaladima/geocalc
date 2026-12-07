# Merge notes: astro-azimuth

## New files (copy as they are)
- src/lib/astro-azimuth.ts
- src/calculators/astro-azimuth.ts          exports `ASTRO_AZIMUTH_CALCULATORS`
- tests/klmn-astro-azimuth.test.ts
- docs/DECISIONS_AZIM.md, docs/PROGRESS_AZIM.md, docs/MERGE_AZIM.md
- docs/sources_AZIM.md   append its "astro-azimuth" section to the real docs/sources.md
- scripts/bundle-astro-azimuth.mjs

## Reference copies (identical to the real project, DO NOT MERGE)
- src/lib/angles.ts, src/lib/parse.ts, src/lib/matrix.ts, src/lib/cogo.ts
- src/calculators/types.ts, src/calculators/helpers.ts
(These were missing in the sandbox and were created word for word from Appendix B.)

## Sandbox stand-ins (DO NOT MERGE)
- src/calculators/index.ts   stand-in registry (the sandbox had none)
- src/App.tsx, src/standin/BlockView.tsx   minimal viewer so the tool can be tried
- index.html title was changed; package.json got `vitest` as a devDependency from `npm install -D vitest`
  (the real project already has vitest)

## The one registration edit in the real src/calculators/index.ts
Add the import:
    import { ASTRO_AZIMUTH_CALCULATORS } from "./astro-azimuth";
and add after the existing entries of the array:
    ...ASTRO_AZIMUTH_CALCULATORS,
Do not edit GROUPS. The group name is the string "Astronomy (optional)"; the real app must list that
group (or show unknown groups) for the calculator to appear in the menu.

## Checks to run after merging
npx tsc --noEmit ; npx vitest run ; npm run build
