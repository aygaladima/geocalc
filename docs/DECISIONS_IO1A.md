# Decisions: Prompt 1A (file intake and format detection)

## What I found (15 lines)

1. `src/ui/Dialogs.tsx` has `Modal` and the old `ImportDialog`; both are used by working features and were not changed.
2. `src/ui/CalculatorView.tsx` shows "Import CSV…" when a field has `importColumns` and puts the applied text into that field.
3. `src/ui/exporters.ts` has `parseCsv`, `resultToCsv` and `resultToText`; `parseCsv` is the old simple parser.
4. `src/ui/storage.ts` has `download`, `useStored`, `Settings` and `Project`.
5. `src/calculators/types.ts` defines `Field` (with `importColumns`), `Calculator`, `Block` and `Result`.
6. `src/lib/parse.ts` has `splitRows` (skips `#` and `//`), `splitCells` (comma, semicolon or tab; spaces only if none) and `num` (removes every comma).
7. `src/lib/angles.ts` has `parseAngle` and `UserError`.
8. `src/lib/crs.ts` has the `CRS` keys, `DATUMS`, `TRANSFORMS`, `convertPoint` and `conversionInfo`, each marked VERIFIED or UNVERIFIED.
9. Role names used by calculators include `name`, `E`, `N`, `dx`, `az`, `el`, `bearing`, `distance`, `depth`, `tide`, `chainage`, `offset`, `time`, `GHA`, `X_meas`, `col`, `row`, `blue`, `nir` and `dn`.
10. Most calculators that take rows of records already have an Import button.
11. A decimal comma that reaches `num()` unchanged is silently read as a decimal point removed (`1,5` becomes 15), so the importer must always hand over dot decimals.
12. A calculator splits each row on commas, semicolons and tabs, so a point name containing one of those shifts every later column.
13. A name that starts with `#` or `//` is dropped as a comment.
14. The old `parseCsv` and `ImportDialog` are used by working features; this prompt leaves them and every existing file unchanged.
15. This prompt builds the pure engine only: no screen, no network and no new dependency.

## Decisions and readings of gaps

- **Separator ties.** Section 4.5 says larger field count, then fixed priority. Test 5 (`A 1000,5 2000,25`) needs spaces, not commas, so a tie is broken first by the share of cells that look like numbers, then by the fixed priority. The prompt does not say how to tell decimal commas from a comma separator, so this is recorded.
- **Skipped lines.** `skipLines` is a physical line count: the number of physical lines before the first line with the modal field count, capped at 20. This lets `parseTable` skip titles even when blank or comment lines are among them.
- **A lone `1,234`.** It is ambiguous only when it has no decimal part and there is no other decimal evidence. `1,234.50` is thousands with a point decimal; `1,234` alone keeps thousands `none`, decimal `,`, confidence `low` and the "could mean" note.
- **Comma separator with thousands.** Quoted `1.234,5` and `1 234,5` are treated as dot/space thousands with a comma decimal, by analogy with the non-comma rule.
- **No decimal numbers.** The "No decimal numbers were found." note is added for a comma-separated file too, because the user still needs to know why the decimal confidence is low.
- **Column count.** `openBytes` parses the table once to count columns and check cell lengths. The guessed column count is the larger of the modal data count and the header length, so a header-only 201-column file is rejected.
- **SHA-256.** A standard 32-bit implementation; Node `crypto` is used only in tests as a reference.
- **UTF-16.** Decoded manually so UTF-16BE does not depend on ICU; Windows-1252 uses `TextDecoder` with a manual fallback table.
- **Empty files.** A fast byte scan (ASCII and UTF-16 whitespace) rejects a whitespace-only file before the size check, as the order in section 4.4 requires.
