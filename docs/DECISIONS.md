# Decisions

Decisions taken without asking, as the master prompt requires.

1. **Stack: React + Vite + TypeScript + Tailwind (not vanilla JS).** The build environment this was produced in is a fixed React/Vite/Tailwind project whose output is one `dist/index.html`. The prompt asked for vanilla ES modules and `node --test`. Because the project is built and served as one inlined HTML file, the offline copy is simply `dist/index.html`. The maths in `src/lib` has no DOM or React dependency, so it can be moved to a vanilla project unchanged. Tests use Vitest (`npx vitest run`) instead of `node --test`, because the code is TypeScript.
2. **Fonts are self-hosted** through `@fontsource` (Barlow Condensed 500/700, IBM Plex Mono 400, Latin subset) and inlined into the build. Greek letters and some symbols fall back to system fonts.
3. **Look** follows the design spec in section 2 of the prompt (palette, 22 px graph paper, 860 px column, side rail, 4 px accent tab underline). `reference/surveycalc.html` was not present.
4. **Calculator interface:** each calculator is a data object (fields, example, `compute`) rendered by one generic form and result renderer; custom drawing is the shared SVG `plot` block.
5. **Input format:** one record per line, columns separated by commas, semicolons or tabs. Bearings accept DMS, decimal degrees and quadrant form.
6. **Traverse angles:** angle mode supports a closed loop with interior angles (clockwise or anticlockwise); bearing mode supports loops and link traverses. Angle observations on link traverses and Crandall adjustment are not built.
7. **Levelling distances** are per-row distances from the previous point in metres; K = total distance in km.
8. **Levelling network weights:** p = 1 / (σ²·length in km) with a user-entered σ per √km (default 10 mm, an assumption, user-editable); the chi-square test depends on it.
9. **Error ellipses** use the a-posteriori covariance when there is redundancy, and scale 2.4477 (95 %, two degrees of freedom).
10. **Default tolerances** (angular c = 30″, levelling c = 12 mm, relative precision 1 : 5 000) are adjustable examples, not official limits, and are not sourced; treat them as UNVERIFIED defaults.
11. **Datum transformation default** for Minna ↔ WGS 84 is EPSG:1168 (−92, −93, +122), which is the `towgs84` carried by the Nigerian Minna CRS definitions. The 7-parameter EPSG:1754 is included but UNVERIFIED, so the tool refuses it without an override.
12. **UTM zones** follow the regular 6° grid (no Norway/Svalbard exceptions); UTM covers 80°S–84°N.
13. **Length unit setting** is not implemented: all lengths are metres. Decimals, angle format and theme are implemented.
14. **No GitHub operations were performed.** The environment has no `gh`, no credentials and no network push access. The repository rename, visibility change, Pages setup and release are listed as exact steps in `docs/PROGRESS.md`.
15. **Data import format detection.** The import helper counts candidate separators outside quoted fields over the first non-empty lines and prefers an explicit separator over whitespace. A comma between digits is treated as a decimal comma when semicolons are also present. Header detection compares the first row with the rows below (numeric fraction, header vocabulary, duplicates) and defaults to "no header" when unsure. Numbers written with decimal commas are converted to dots, and commas, semicolons or tabs inside a name are replaced with spaces (the calculators use them as separators). Fields without column roles (for example the NMEA decoder) receive the pasted text unchanged. No file is uploaded.
