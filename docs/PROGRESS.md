# Progress

## What works (all tests pass: `npx vitest run`)

* Foundation: modular pure maths in `src/lib`, calculator registry, generic form and result renderer, settings (decimals, angle format, theme), projects in localStorage with JSON export/import, favourites, recents, search, data import for every multi-line input (paste or file; automatic separator, header and decimal-sign detection; column mapping, preview and validation), Copy / Export CSV / Print, SVG diagrams, PWA shell, light/dark theme.
* 63 calculators across 14 groups (see README): the original 25 plus modules K (GNSS), L (photogrammetry, UAV and remote sensing), M (hydrographic) and N (cadastral, construction, mining and astronomy). The new modules were built in separate parts and merged; the per-part notes are in `docs/modules/`.
* Four reference tools ported: join & polar, Bowditch traverse, area by coordinates, rise-and-fall levelling (the reference file was not present, so behaviour follows the prompt).
* Priority core items 1–4 complete (traverse without Crandall); item 5 mostly; item 6 partly (see `docs/PLAN.md`).

## UNVERIFIED

The new modules carry their own source lists and UNVERIFIED items in `docs/sources.md` (section "Modules K to N"); every UNVERIFIED value is also labelled UNVERIFIED on screen. The items below are from the original modules.

* Ellipsoids Clarke 1866, Bessel 1841, Airy 1830, International 1924.
* Transformation EPSG:1754 (7-parameter Minna → WGS 84), and the "about 15 m" accuracy of EPSG:1168.
* Default tolerances (c = 30″, 12 mm, 1:5000) are examples, not official limits.
* The textbook worked examples named in section 7 have not yet been reproduced; tests use hand solutions and published reference values (and say so).

## Done by you (I could not do these here)

The build environment has no `gh`, no GitHub login and no push access, so none of the GitHub steps were performed. Do these in order:

1. Install and sign in: `winget install --id GitHub.cli -e`, reopen the terminal, `gh auth login`.
2. Fix the repository:
   ```
   gh repo rename geocalc --repo aygaladima/suveycalc
   gh repo edit aygaladima/geocalc --visibility public --accept-visibility-change-consequences
   gh repo edit aygaladima/geocalc --description "Free, open-source survey calculators that work offline" --homepage https://aygaladima.github.io/geocalc/ --add-topic surveying,geomatics,gis,geodesy,survey-calculations,calculator,open-source
   ```
   No `gh`? On GitHub: repository **Settings → General → Repository name** (rename to `geocalc`), then **Danger Zone → Change repository visibility → Make public**.
3. Put this project in the repository: `git init`, `git add .`, `git commit -m "GeoCalc"`, `git branch -M main`, `git remote add origin https://github.com/aygaladima/geocalc.git`, `git push -u origin main`.
4. Turn on Pages: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The site appears at https://aygaladima.github.io/geocalc/.
5. Release: `git tag v1.0.0 && git push --tags` (attaches `geocalc-offline.html`).

## Next steps

1. Reproduce textbook worked examples in the tests (cite book, edition, example number) and verify the UNVERIFIED constants, including the ones listed per module in `docs/sources.md`.
2. Phase 3 rest: angle/direction/GNSS observations in the least-squares engine, relative ellipses, minimal detectable bias, land resection and intersection, figure adjustment.
3. Transition curves, mass haul, total-station rounds, Crandall adjustment, Lambert/Mercator/stereographic.
4. Accessibility audit in a real browser, screenshots, user guide, length-unit setting.
