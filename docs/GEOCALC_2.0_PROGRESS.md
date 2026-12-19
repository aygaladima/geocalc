# GeoCalc 2.0 — Progress

Last updated: 2026-12-13.

## Status

| Phase | State | Notes |
| --- | --- | --- |
| 0 Baseline audit | **Done** | 63 calculators, 927/927 tests, build and bundle green |
| 1 Inventory, taxonomy, navigation | **Done** | Catalogue with 63 entries, four-domain navigation, synonym search, status badges |
| 2 Typed architecture | **Done** | Tool and workflow definitions, cross-kind validation, 6 new tests |
| 3 Workspace data foundation | **Partly done** | Engine, repositories, workspace UI and legacy migration exist; migration and failure paths tested with fake-indexeddb, but real-browser reload is still unverified |
| 4 Project integration and provenance | **Partly done** | Runs saved with provenance when a project is open; an imported data set is now stored with the run that used it, and the run points back to it and to the file's SHA-256. CRS overrides and activity history still to do |
| 5 Portable packages | **Done** | One JSON file for the whole store, one workspace or one project; validated before any write; never overwrites (a taken id gets a new one and its children are re-pointed); carries original observation files with SHA-256 and refuses a checksum mismatch. Format in docs/PROJECT_FORMAT.md. |
| 6 Scientific verification | **Done** | Every citation fetched or marked not checked; edge-case tests; deterministic data-quality rules with severity and remedy; provenance visible after each run. Gate recorded in the plan. |
| 7 Workflows, reports, knowledge | **Done** | Five workflows with persisted progress and safe resume; knowledge page on every calculator; CSV and JSON result exports; the project report is reachable from a completed workflow. |
| 8 PWA/offline/accessibility | **Partly done** | Manifest linked, update notice, relative base path checked, cache rules tested, accessible names and 360 px layout tested. Real-browser offline, install and update checks are outstanding, so the gate is not passed. |
| 9 Documentation, QA, handoff | **Done** | README and catalogue synced; `test`, `typecheck`, `build` and `bundle` scripts; three review passes found five defects, all fixed with a failing test first; QA, human-actions and technical-references reports written; handoff with the branch ZIP URL. |
| Validation matrix | **Done** | All 63 calculators assessed: 1 pass, 62 pass (partial), 0 fail, 0 not verifiable; see docs/VALIDATION_MATRIX.md |
| Saved projects in a real browser | **Not done — manual checklist** | No browser in this environment; see docs/PROJECT_BROWSER_TEST.md |

## Completed

- Repository reconciled to the merged 1.x state; no work lost.
- Security fixes committed (`faa1eae`): malformed URL hash, untrusted project JSON, corrupted storage, quick-import size limit.
- Baseline audit, architecture, plan, decisions and verification policy written.
- **Validation, steps 1–4 of the 2026-12-13 request (uncommitted at the time of writing):**
  - `scripts/validation/crs_reference.py` now loads every CRS and operation by EPSG code (`CRS.from_epsg`, `TransformerGroup` with a description match) and retypes no parameters. Tool versions: pyproj 3.7.2, PROJ 9.5.1, EPSG dataset v11.022. pyproj 3.8.0 could not be installed (it needs Python ≥ 3.12; this environment has 3.11.2), so the re-check of EPSG:1168 and EPSG:1754 was done with 3.7.2 and that is what the notes say.
  - EPSG:1168 and EPSG:1754 re-checked against the registry: parameters, accuracy (15 m and 5 m) and areas of use match; EPSG:1754 is now VERIFIED and is refused outside “Nigeria - onshore south”, with a test for the refusal.
  - Published worked examples added for traverse (WSDOT agency webinar deck, fetched 2026-12-09) and levelling (Open Access Surveying Library, Chapter E, page 3, fetched 2026-12-09). The Diaz slide deck was never fetched and is no longer cited: the least-squares values are computed independently by `scripts/validation/lsq_reference.py`. The Geoscience Australia Vincenty page and the Titterton & Weston textbook could not be accessed, so those claims are marked not checked.
  - Untested modes and outputs closed in the five requested disciplines: UTM reverse and southern hemisphere, convergence and point scale, Vincenty on all seven ellipsoids, every ellipsoid's parameters and meridian arc, Molodensky, the Minna belts and zones, the UNVERIFIED override, the height-of-collimation reduction (the old test passed an invalid option value and silently exercised rise and fall), the traverse direction convention, the adjustment-table selection and the check pass/fail flags.

## Phase 5 differences from the prompt

- **One JSON file, not a ZIP.** The architecture note described a ZIP container with a `manifest.json`, a `project.json` and folders. Decision D-010 records why the package is one JSON file instead: the browser can write and read it with no compression library, and one file is easier to keep and inspect. The format and version are at the top level of the JSON.
- **Original observation files travel inside the JSON.** A file read through the import wizard is stored with its data set as base64 `sourceBytes`, with its SHA-256, not as separate entries in a folder. Data pasted into the wizard has no file to carry, so only its cells and the hash of the pasted text are kept.
- **Conflicts keep both records.** "New project" and "replace with backup" are not offered. A record whose id is taken is copied under a new id and its children are re-pointed; a repeated import of the same file is recognised by content and writes nothing (D-010).
- **Limits are 100 MB and 5,000 entries** for the one file (D-009), not a per-entry limit.
- **Three export sizes** are offered: the whole store, one workspace (added 2026-12-09) and one project.
- **A printed report of a project's runs** is part of Phase 5, and was built here rather than left to a later phase.

## Phase 6 started

The first edge-case pass over the core calculators found one defect and confirmed the rest. `transform-2d` accepted a repeated common point and counted it as redundancy, so a fit could look better checked than it was; duplicates are now refused with a message naming both points, and a conformal fit with no redundancy says so. The other error paths probed (an impossible triangle, a singular or datum-defect network, a zero-length traverse leg, an empty level book, a zero curve radius) already fail with plain messages.

## Phase 5: original observation files

A file read through the import wizard is now carried with its data set: the record holds the original bytes as base64 `sourceBytes`, the media type and the SHA-256 of those bytes. A backup package therefore holds the observation file itself, not only the cells read from it. `parsePackage` recomputes the checksum and refuses a package whose bytes disagree with it, naming the data set, and `importPackage` repeats the check before planning anything, so a damaged package writes nothing. The same import is stored once however many times the user computes with it; a later compute reuses the record and points its run at it.

## Phase 5: printed report of a project's runs

**Report** next to a project in the Workspaces dialog opens a full-page report of that project: its name, workspace and status, its work packages, every saved run newest first with date, method, result, warnings, evidence and source data, and the observation files with their SHA-256, ending with the standard disclaimer and the time and version that generated it. A run whose numbers came from an imported file names that file and its checksum; a run typed by hand prints its inputs instead, because there is no file to point at. The report only reads saved records — it recomputes nothing, so it cannot disagree with them. **Print or save as PDF** prints the report alone; the print styles hide the rest of the app while the report is open.

## Test state

`tsc` 0 errors · 1370/1370 tests in 66 files · `dist/index.html` 1,121.84 kB (gzip 499.81 kB) · offline copy 1,121.78 kB, self-contained. The build grew by about 170 kB when Barlow 400, 500 and 600 were added and inlined for offline use.

## Stage 2 of the redesign

The home page is the landing page: it searches the catalogue, lists the recent and favourite calculators and the open project from storage, and shows the four domains with their real calculator counts; every list has an empty state that says what to do. Every calculator page now ends with a Sources section built from its knowledge page, and the first block that answers the question — a value list or a table — carries the accent edge. Every multi-line field is a table, including the offset list, the IHO depth list, the confusion matrix, the world-file numbers and the NMEA log (one sentence per cell, commas intact). The phone menu has its own heading, a Close button and Escape, a top-bar search opens it, and the More actions sit under the bar in normal flow. Result values stay right-aligned at every width, warnings carry a sign as well as a colour, and a chart label at the right edge is anchored inside the drawing.

## Resume point

Steps 1–4 of the 2026-12-13 request are done. Step 5 could not be run as asked: this sandbox has no browser binary and no browser automation, so a real-browser test of saved projects, reload and offline is impossible here. `docs/PROJECT_BROWSER_TEST.md` gives the manual checklist (saved inputs, workspace and project records, reload, offline, install) and states plainly what was checked without a browser and what that does not prove. Step 6 is complete: Phases 5–9 are done, with Phase 8's real-browser gate still open. The next work is the list in `docs/GEOCALC_2.0_HANDOFF.md` point 7.

The built app is served for the checklist with `npx vite preview --port 4173` (the single-file build, so the service worker can register). `vite.config.ts` now sets `preview.allowedHosts` so the proxied preview host is accepted; this affects the preview server only, not the published build.

Step 6 has started with its first item, project export/import: `src/storage/package.ts` writes and reads one JSON backup file, `docs/PROJECT_FORMAT.md` describes the format and the import rules, and the Workspaces dialog has Export backup file and Import backup file…. A defect found by hand is fixed: importing a package twice after renaming a project produced a copy with no work packages, because an unchanged child was skipped even though its parent had been given a new id. A record now counts as "already here" only when its own fields and every record it points at are unchanged; a copied parent always brings its whole subtree, and a run's `sourceDatasetIds` are re-pointed. The import is also now one transaction across every store, so a failure partway through writes nothing (tested on both engines).

A second defect found by hand is fixed: importing the same backup three times after a rename made three copies, because each import made a new copy instead of recognising the one it had already made. A copy is now recognised by content with the id ignored, so the first import makes one copy and later imports of the same file write nothing and say so. A copy that has been edited here is not recognised, so it is never silently replaced.

Per-project export is also done: **Export** next to a project writes that project with its workspace, work packages, data sets and runs, and the same import reads it. Phase 5 is complete: packages carry the original observation files with their checksums, and a project's runs can be printed as a report. Next is Phase 6, scientific verification and data quality, which has started with an edge-case pass over the core calculators.

Still open from the validation work: the matrix rows that remain pass (partial) name the outputs not yet asserted (mostly CSV export, working text and plots). The Wolf & Ghilani level-net example and the Klobuchar worked example were not accessible as pages and are not used.

## Blockers

- The requested branch name cannot be created (environment constraint). Work continues on `arena/fbb47878-geocalc`.
