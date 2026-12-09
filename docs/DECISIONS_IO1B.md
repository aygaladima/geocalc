# Decisions: Prompt 1B (numbers, units, roles, data set and presets)

## What I found (15 lines)

1. `src/ui/Dialogs.tsx` has `Modal` and the old `ImportDialog`: header checkbox, role mapping, 8-row preview, empty-cell warning and `, `-joined output. It is used by working features and was not changed.
2. `src/ui/CalculatorView.tsx` shows "Import CSV…" for a field with `importColumns` and puts the applied text into that field.
3. `src/ui/exporters.ts` has the old `parseCsv`, `resultToCsv` and `resultToText`.
4. `src/ui/storage.ts` has `download`, `useStored`, `Settings` and `Project`.
5. `src/calculators/types.ts` defines `Field` (with `importColumns`), `Calculator`, `Block` and `Result`.
6. `src/lib/parse.ts` has `splitRows` (skips `#` and `//`), `splitCells` (comma, semicolon or tab) and `num`, which deletes every comma.
7. `src/lib/angles.ts` has `parseAngle` and `UserError`; `parseAngle` reads DMS, decimal degrees and quadrant bearings.
8. `src/lib/crs.ts` has the `CRS` keys with VERIFIED or UNVERIFIED status, `convertPoint` and `conversionInfo`.
9. Calculators use about 100 role names, including `name`, `E`, `N`, `dx`, `az`, `el`, `bearing`, `distance`, `depth`, `tide`, `chainage`, `offset`, `time`, `GHA`, `X_meas`, `col`, `row`, `blue`, `nir` and `dn`.
10. Most calculators that take rows of records already have an Import button.
11. `num()` turns an unconverted decimal comma into a wrong number (`1,5` becomes 15), so the data set must always hold dot decimals.
12. `splitCells` splits a row at a comma, semicolon or tab, so a name containing one shifts every later column.
13. A name that starts with `#` or `//` is dropped as a comment.
14. `parseCsv` and `ImportDialog` must keep working exactly as today; no existing file was changed except the documentation section this prompt asks for.
15. `src/lib/dataio/types.ts` already exists from Prompt 1A and matches Appendix A, so it was left unchanged.

## Decisions and readings of gaps

- **Decimal before thousands.** When the decimal mark and the thousands separator are the same character (`decimal ","` with `thousands "comma"`, or `decimal "."` with `thousands "dot"`), the character is read as a decimal mark and no thousands group is removed.
- **Strict groups.** A thousands separator must split the whole integer part into a first group of 1 to 3 digits and further groups of exactly 3 digits. `1,234,567` is read; `12,34` and `1234,567` are rejected, so a damaged group is never silently repaired.
- **One record per changed cell.** When a cell needs more than one change, one `ChangeRecord` is written. Its `kind` is the most important change (unit, angle, decimal-mark, thousands, odd-space, minus-sign) and its `reason` names every change.
- **Missing tokens are not changes.** A declared missing token such as `NA` becomes an empty cell and is not listed as a change: the token is part of the confirmed format, and the typed text stays in `original` for later inspection.
- **Ragged lines.** Every record whose cell count differs from the table's column count gets at least one `ParseProblem`; a missing column also gets its own problem naming the role.
- **Unit-free values.** `Value`, `Sigma`, `Area`, `speed`, `velocity`, `T`, `S`, `t0`, `k` and the image and band values are kind `number`, because they are not lengths in metres.
- **The role `el`.** The prompt lists `el` with the angle roles, so `el` is an angle. The ECEF calculator also uses `el` for a local easting; with the default angle unit `geocalc` a plain number is returned unchanged, so both uses work until the user chooses a unit.
- **Dual roles.** `X / Easting / Lat` is kind `easting` and `Y / Northing / Lon` is kind `northing`, because a role has one default. The default unit `m` leaves a geographic value unchanged.
- **Preset encoding.** A preset does not store the encoding, so `applyPreset` fills `utf-8`; the file intake supplies the real encoding later.
- **Preset ranking.** `rankPresets` keeps presets with the same roles in the same order and scores a header-signature match 3, the same calculator 2 and the same column count 1.
- **Preset storage.** One JSON array is stored under `geocalc.importPresets.v1`. Names are unique ignoring case; any string over 200 characters makes an entry invalid, and invalid entries are counted in `skipped`, never thrown.
- **Preset names.** `save` refuses an empty name or one over 60 characters, and refuses a duplicate name unless `overwrite` is set.
