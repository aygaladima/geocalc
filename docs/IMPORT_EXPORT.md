# Import and export

## Phase 1A: intake and detection

This phase is the engine only: it reads a CSV or TXT file in the browser, works out how the file is written, and returns a table for later phases. No screen uses it yet. Nothing is sent anywhere; the original file is never modified.

| File | What it does |
| --- | --- |
| `src/lib/dataio/types.ts` | Shared types for every import and export phase. |
| `src/lib/dataio/sha256.ts` | Pure TypeScript SHA-256, used to identify a file. |
| `src/lib/dataio/decode.ts` | Turns bytes into text: UTF-8, UTF-8 BOM, UTF-16LE/BE BOM, or Windows-1252. Never throws. |
| `src/lib/dataio/sniff.ts` | `checkFile(name, bytes)` rejects empty, oversized, binary, Excel, zip, PDF, image, DXF, JSON, XML and wrong-extension files with plain words. |
| `src/lib/dataio/detect.ts` | `detectFormat(text, encoding)` guesses separator, decimal mark, thousands, header and skipped lines, with notes and confidence. |
| `src/lib/dataio/parse.ts` | `parseTable(text, choice)` parses quoted CSV/TSV, keeps original line numbers and raw text, records ignored lines and detects an unterminated quote. |
| `src/lib/dataio/intake.ts` | `openBytes(name, bytes)` runs the checks, decodes, detects and enforces the limits; returns text, encoding, notes, size, SHA-256 and the guess. |

**Limits:** 25 MB (26,214,400 bytes), 100,000 data rows, 200 columns and 10,000 characters per cell. A file over a limit is rejected with a message; it never hangs or crashes.

| Kind | Message | Hint |
| --- | --- | --- |
| `empty` | This file is empty. | Choose a file that contains rows of data. |
| `too-large` | This file is larger than 25 MB, which is too large to import safely. | Split it into smaller files, or remove columns and rows you do not need. |
| `excel` | This is an Excel workbook, not a CSV or TXT file. | Open it in Excel, choose File, Save As, CSV (comma delimited), then import that file. |
| `zip` | This is a compressed (zip) file. | Extract it first, then choose the CSV or TXT file inside. |
| `excel` (old) | This is an old Excel (.xls) file, not a CSV or TXT file. | Open it in Excel, choose File, Save As, CSV (comma delimited), then import that file. |
| `pdf` | This is a PDF document, not a data file. | Export the table from the program that made it as CSV or TXT. |
| `image` | This is an image, not a data file. | Choose a CSV or TXT file with the numbers. |
| `binary` | This is not a text file: it contains binary data, so it may be damaged or in an unsupported format. | GeoCalc reads CSV and TXT text files. Export your data again as CSV or TXT. |
| `dxf` | This is a DXF drawing. DXF import is planned but is not available yet. | Export the point list from your CAD program as CSV or TXT. |
| `json` | This is a JSON or GeoJSON file. Importing it is not available yet. | Export the points as CSV or TXT. |
| `xml` | This is an XML file (for example KML, GPX or LandXML). Importing it is not available yet. | Export the points as CSV or TXT. |
| `unsupported-extension` | GeoCalc can import only .csv, .txt and .tsv files, and this file is "<name>". | If it is a text file, rename it to end in .txt and try again. |
| `too-many-rows` | This file has more than 100,000 rows, which is too many to import safely. | Split it into smaller files. |
| `too-many-columns` | This file has more than 200 columns, which is too many to import safely. | Remove the columns you do not need and try again. |
| `damaged` | A value in this file is longer than 10,000 characters, so the file may be damaged. | Export the data again as CSV or TXT. |
| `unreadable-text` | Too much of this file could not be read as text, so it may be damaged or in an unsupported format. | Export the data again as CSV or TXT. |

## Phase 1B: numbers, units, roles, data set, presets

This phase is still the engine only: it turns the raw table from Phase 1A into the rows a calculator can read. No screen uses it yet, and nothing is sent anywhere.

| File | What it does |
| --- | --- |
| `src/lib/dataio/numbers.ts` | `readNumber(cell, format)` reads one number, removes declared thousands groups, changes a decimal comma to a point, and reports a bad value in plain words. It never repairs a value. |
| `src/lib/dataio/units.ts` | `lengthToMetresText` converts mm, cm, km, feet and US survey feet to metres; `angleToText` converts gons, radians and DDD.MMSSss to decimal degrees or checks a GeoCalc angle. |
| `src/lib/dataio/roles.ts` | `roleInfo` gives every role used by the calculators a kind; `suggestAssignments` matches roles to headings (exact, synonym, then position) and adds default units. |
| `src/lib/dataio/dataset.ts` | `buildDataset` applies the layout to every row, keeps the original text, records every change and every problem; `datasetToText` joins the cells with `, `. |
| `src/lib/dataio/presets.ts` | Saves and re-applies a confirmed layout without confirming anything; `PresetStore` keeps presets in local storage and survives damaged text. |

**What the user sees.** A changed cell is listed with its line, its role, the old text, the new text and the reason, for example "decimal comma changed to a decimal point (confirmed format)" or "length converted from feet to metres (1 ft = 0.3048 m)". A bad value keeps its original text and gets a problem such as "not a number" with "this row will stop the calculation until the value is fixed". A name with a comma, semicolon or tab, or one starting with `#` or `//`, is reported because GeoCalc would split or drop the row.

**Rules.** A missing token stays empty and is never filled in. A ragged line gets a problem. Every row is kept. Applying a preset leaves the columns, units and coordinate system unconfirmed until the user confirms them.

## Phase 1C: the import wizard

The wizard replaces the inside of `ImportDialog` and keeps its name and props, so every calculator's "Import data…" button opens it. It is in `src/ui/ImportWizard.tsx`; its rules and messages are in `src/ui/importWizardLogic.ts` so they can be tested without a browser.

**The four steps.** A step indicator at the top shows where you are and marks the current step with `aria-current="step"`. Back and Next move between steps, and focus moves to the step heading each time.

1. **File.** Choose a CSV or TXT file or drop it on the zone (Enter or Space also opens the chooser). The file is read with `openBytes`. A rejected file shows its message and hint in an alert and offers "Choose another file". A good file shows its name, size, number of lines, encoding and the first 8 characters of its SHA-256, with a "Copy full checksum" button. "Checking the file…" is shown while it is read.
2. **Format.** The detected separator and decimal mark are shown as guesses with their confidence, together with every note from the detection. Every control can override the guess: separator, decimal mark, thousands, header, lines to skip and encoding. The raw text and the parsed table are previewed side by side, ragged records are highlighted, and damage (a quote that is never closed) blocks Next.
3. **Columns.** Each role shows its kind in words, a file-column select (with the heading and first value) and, for numeric roles, a unit select. Suggestions come from `suggestAssignments` with their confidence and reason. When easting and northing, or latitude and longitude, are mapped, a coordinate-system select offers the local grid and every fitting entry of `CRS`, with its EPSG code, area of use and any UNVERIFIED status. A live preview shows the first 8 rows as GeoCalc will receive them, with changed cells marked.
4. **Confirm.** The summary shows the file, its full SHA-256, the rows to import and the ignored lines. Every kind of automatic change is listed with a count and three examples, and problems are listed with line, column, value, what is wrong and why it matters (the first 20, then "and N more"). Three boxes must be ticked before "Use these N rows" works: columns, units (when they apply) and the coordinate system (when it applies). Changing anything on an earlier step clears the ticks, and applying a preset never ticks a box.

**Presets.** Steps 3 and 4 can load, save, delete, export and import layouts. The best preset for the calculator and heading is marked as suggested but is not applied until chosen. A note says whether each column was found by its heading or by position. Presets live in `localStorage` under `geocalc.importPresets.v1`; if storage is blocked or full, the wizard says so and continues.

**After "Use these rows".** `onApply(datasetToText(dataset), dataset)` fills the calculator field and the dialog closes. `CalculatorView` remembers the last import and shows under the field: "Imported from <file> · <N> rows · SHA-256 <8 characters> · <K> values converted · coordinate system <name or 'none'>". Editing the field changes the line to "Edited after import (<file>)".

**The quick import stays.** Pasting data on step 1 opens the existing quick import, so the old header checkbox, mapping, preview and `, `-joined output keep working unchanged.

**Not done here.** Full validation (Phase 2), corrections (Phase 3) and export (Phase 4) are later prompts. No browser was available in this workspace, so the sample file `tests/fixtures/dataio/european.csv` was checked through the engine and jsdom tests, not by hand in a browser.

## Project backup (Phase 5, first item)

A project backup is one JSON file holding every workspace, project, work package, data set and calculation run in the browser. It is written by **Workspaces → Backup → Export backup file** and read by **Import backup file…**.

The format, the limits (100 MB and 5,000 entries, from D-009) and the import rules are in `docs/PROJECT_FORMAT.md`. The code is `src/storage/package.ts`; the tests are `tests/package.test.ts` and two cases in `tests/workspace-dialog.test.tsx`.

The rules that matter:

- **Nothing is written before the whole file is validated.** A refused file leaves the browser's data untouched.
- **Nothing is overwritten.** A record whose id is already in use with different content is imported under a new id, and its children are re-pointed. Both copies survive.
- **Nothing is executed.** The file is JSON, read field by field into new records, and names such as `__proto__` are refused.

This is the backup for the workspace records. The older **Projects** dialog still exports and imports calculator inputs on their own (a `.geocalc.json` file), and that format is unchanged.
