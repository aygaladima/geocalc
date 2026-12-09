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
