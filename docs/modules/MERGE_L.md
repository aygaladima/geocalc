# Merging Module L into the real SurveyCalc Pro

## New files to copy (Stage L-a)

- `src/lib/photo.ts`
- `src/lib/remote.ts`
- `src/calculators/photo.ts` (exports `PHOTO_CALCULATORS`)
- `tests/klmn-photo.test.ts`
- `docs/DECISIONS_L.md`, `docs/PROGRESS_L.md`, `docs/MERGE_L.md`
- `docs/sources_L.md` (append its "Module L" section to the real `docs/sources.md`)
- `scripts/bundle-l.mjs`

## The only edit to an existing file

In the real `src/calculators/index.ts`, add the import and the spread after the existing entries:

```ts
import { PHOTO_CALCULATORS } from "./photo";
// ... inside the array of calculators, after the existing entries:
...PHOTO_CALCULATORS,
```

Do not edit `GROUPS`. The group name used by Module L is exactly `Photogrammetry, UAV & remote sensing`.

## Reference copies (identical to the real project, do not merge)

These files were missing from the working environment and were created word for word from Appendix B:

- `src/lib/angles.ts` (reference copy, identical to the real project, do not merge)
- `src/lib/parse.ts` (reference copy, identical to the real project, do not merge)
- `src/lib/matrix.ts` (reference copy, identical to the real project, do not merge)
- `src/lib/cogo.ts` (reference copy, only the `Pt` type, do not merge)
- `src/calculators/types.ts` (reference copy, identical to the real project, do not merge)
- `src/calculators/helpers.ts` (reference copy, identical to the real project, do not merge)

## Working environment stand-ins (do not merge)

- `src/calculators/index.ts`: stand-in registry. It contains the registration line above.
- `src/App.tsx`: stand-in host app so the module can be tried in a browser.
- `index.html`: title changed to "SurveyCalc Pro: Photogrammetry, UAV & remote sensing" (this environment only).
- `package.json` / `package-lock.json`: Vitest added as a dev dependency (the real project already has it).
- The `GROUPS` array was not edited. The stand-in app builds its menu from the calculators' own `group` values.

## Split lib files

None. `src/lib/photo.ts` and `src/lib/remote.ts` are each well under 600 lines.

## Module K

No Module K files exist in this environment, so nothing was left alone or changed.
