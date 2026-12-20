# Merge list for modules K to N

Status: Part K finished. Parts L, M, N not started (see docs/PROGRESS_KLMN.md).

## Import mapping (the new files were built against src/compat because the real project was not in the working environment)

| In the new files | Change to, in the real project |
|---|---|
| `../compat/angles` (from src/lib and src/calculators) | `./angles` (in src/lib) or `../lib/angles` (in src/calculators) |
| `../compat/parse`, `../compat/matrix`, `../compat/lsq`, `../compat/geodesy` | the same names in `src/lib` (`./` from src/lib, `../lib/` from src/calculators) |
| `../compat/helpers` (from src/calculators) | `./helpers` |
| `../compat/types` (from src/calculators) | `./types` |
| `../src/compat/…` (in tests) | `../src/lib/…`, `../src/calculators/…` |

Things to check in the real files (the real signature wins):
1. `solveLsq`, `globalTest`, `chiSquareLimits95`, `errorEllipse` result shapes. In `src/lib/gnss.ts` only the function `adjust`, plus the use of `globalTest` and `errorEllipse` inside `adjustNetwork`, depend on them. Compat shapes are written in docs/DECISIONS_KLMN.md.
2. `ecefToGeodetic` return fields: compat returns `{ lat, lon, h }` in degrees and metres.
3. `reqNum`, `parseAng`, `kv`, `note` from helpers: used with the Appendix A signatures.
4. `UserError` must be the same class the existing tests check for.

## New files
- `src/lib/gnss.ts`
- `src/lib/gnss-time.ts`
- `src/lib/gnss-nmea.ts`
- `src/lib/klmn-util.ts`
- `src/calculators/gnss.ts`
- `tests/klmn-gnss.test.ts`
- `tests/klmn-registry.test.ts`
- `docs/DECISIONS_KLMN.md`
- `docs/PROGRESS_KLMN.md`
- `docs/MERGE_KLMN.md`
- `scripts/bundle-klmn.mjs`

## Compatibility files (reference only: do NOT copy into the real project; they show the signatures the new code was built against)
- `src/compat/types.ts`
- `src/compat/angles.ts`
- `src/compat/parse.ts`
- `src/compat/matrix.ts`
- `src/compat/lsq.ts`
- `src/compat/geodesy.ts`
- `src/compat/helpers.ts`
- `src/compat/ctx.ts`
- `src/compat/registry.ts`
- `src/compat/ui.tsx`

## Edits to existing files (before/after snippets are in the files named after "snippet:")
- `src/calculators/types.ts` | snippet: `docs/merge-edits/types.ts.txt`
- `src/calculators/index.ts` | snippet: `docs/merge-edits/index.ts.txt`
- `README.md` | snippet: `docs/merge-edits/README.md.txt`
- `docs/sources.md` | snippet: `docs/sources.md`

Notes:
* The file docs/sources.md here contains only the new section "Modules K to N": append it to the real file.
* The existing tests/calculators.test.ts and tests/ui.test.tsx were not available; tests/klmn-registry.test.ts repeats their generic checks for the new calculators and can be dropped after the merge.
* Vitest was installed as a dev dependency in this environment only because it was missing; the real project already has it.
