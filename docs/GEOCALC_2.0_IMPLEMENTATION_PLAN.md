# GeoCalc 2.0 — Implementation Plan

Phases follow the master prompt. Each phase lists tasks, the gate that must pass before moving on, and its current status. Status is updated in `GEOCALC_2.0_PROGRESS.md`.

## Phase 0 — Baseline audit and safety — DONE
- [x] Confirm repository, branch, HEAD, working tree.
- [x] Fetch remote branches; inspect `origin/main`.
- [x] Preserve uncommitted work (stash → fast-forward → re-apply).
- [x] Read entry points, registry, libraries, import pipeline, storage, PWA, bundle, CI.
- [x] Run baseline checks and record them.
- [x] Inventory every calculator (63 in 14 groups) and trace tests.
- [x] Write baseline, architecture, plan, decisions, progress and verification-policy documents.
- Gate: architecture and baseline failures can be explained without guessing. **Met** — no baseline failures; 927/927 tests.

## Phase 1 — Feature inventory, taxonomy and navigation
- [ ] Generate the catalogue from `CALCULATORS` with domain, discipline, keywords and statuses.
- [ ] Add catalogue invariants test (no missing, no duplicate, no orphan).
- [ ] Add the four-domain navigation with collapsible groups; Core Surveying open by default.
- [ ] Add global search over calculators, tools, workflows and knowledge; synonyms (`RL`, `UTM`, `bowditch`).
- [ ] Keep favourites and recents working for the new kinds.
- [ ] Verify every one of the 63 calculators is reachable.
- Gate: registry/catalogue tests pass; no working feature disappears.

## Phase 2 — Type-safe calculator/tool/workflow architecture
- [ ] Add `ItemKind` discriminated union and metadata types.
- [ ] Add tool and workflow interfaces; keep the `Calculator` contract unchanged.
- [ ] Validate metadata at build/test time (duplicate ids, missing fields).
- [ ] Keep maths free of React/DOM (test by import boundary).
- Gate: all calculators compute as before; typecheck passes.

## Phase 3 — Project and contract data foundation
- [ ] IndexedDB schema v1 and repositories.
- [ ] Default Project; Project and Contract create, read, update, delete.
- [ ] Hidden per-contract default level; links to data files and calculations.
- [ ] Debounced autosave, transactions, truthful save state, quota handling.
- [ ] Persistence request and usage display where supported.
- [ ] Migrations with fixtures.
- Gate: data survives reload and offline use; failure cases lose nothing.

## Phase 4 — Project integration and provenance
- [ ] Link imports, calculations, checks and reports to projects.
- [ ] Calculation-run snapshots with input, method, units, CRS and app version.
- [ ] Project-level units/CRS with per-calculation override.
- [ ] Activity history (local only).
- [ ] Standalone calculator use remains possible without a project.
- Gate: a sample project can be created, processed, saved, reopened and audited.

## Phase 5 — Portable packages
- [x] Export/import of the whole store and of a single project — one JSON file, not a zip archive (decision D-010).
- [x] Backup package for a Project.
- [x] Size, duplicate and malformed-JSON validation before any write; paths do not apply to a single file.
- [x] Conflict handling: a taken id is copied under a new id and its children re-pointed; a copy already made from the same file is recognised and not written again. "New project" and "replace with backup" are not offered (D-010 explains why).
- [x] Round-trip, corruption and malicious-file tests (`tests/package.test.ts`).
- [x] `docs/PROJECT_FORMAT.md`.
- [x] Gate: export → clean database → import restores equivalent data (tested with a fresh store).
- [x] A printed report of a contract's saved calculations: from a Contract screen, **Open report** opens a full-page report naming the Project and Contract, listing each saved calculation newest first with date, method, result, warnings and source data, and the observation files with their SHA-256, with the standard disclaimer. **Print or save as PDF** prints the report and nothing else.
- [x] Carry the original observation files in a package, with their checksums. A file read through the import wizard is stored with its data set as base64 `sourceBytes` with `mediaType`, beside the SHA-256 of those bytes; the package is refused when the two disagree. Data pasted into the wizard has no file to carry, so only its cells and the hash of the pasted text are kept.

## Phase 6 — Scientific verification and data quality
- [~] Audit every formula, constant and CRS transformation against sources. Every calculator has a row in `docs/VALIDATION_MATRIX.md` that says whether a published source was checked or only a formula or an independent tool was used; the rows that are not checked say so.
- [x] Independent reference fixtures per module. All 63 rows have expected values from pyproj, GeographicLib, a closed formula in the test, an independent Python solver, or a fetched published example.
- [x] Edge-case and error-path tests (bearings at 0/90/180/360, SSA, collinear, singular networks) — `tests/validation-edge-cases.test.ts`, `tests/validation-least-squares.test.ts`.
- [x] Deterministic data-quality rules with severity and remedy — `src/domain/quality.ts`, shown under the imported file's provenance line.
- [x] Provenance visible in the UI — the saved-run line shows method, units, CRS, evidence, application version and the source file with its SHA-256.
- [x] Gate: no known high-severity mathematical or status misrepresentation; uncertainty documented. Every catalogue status basis now names a test file that exists (guarded by a test), the unfetched Diaz deck is no longer cited, and the matrix has an Uncertainty section.

## Phase 7 — Workflows, reports and knowledge
- [x] Workflow framework reusing calculators (traverse, levelling, GNSS, total station, setting out) — `src/workflows/definitions.ts`, registered in the catalogue. Each workflow is attached to a discipline page and found from search with its discipline shown (the top bar keeps only search, Project · Contract and Settings). Setting out has one variant per method (total station, GNSS, level), built only from calculators that exist; the rest show as Planned.
- [x] Persisted workflow state and safe resume — `src/workflows/state.ts` and `storage.ts`; a damaged or unknown record is ignored instead of resumed.
- [x] Local report generation with provenance and disclaimer; CSV/JSON exports. The printed report of a project's runs was built in Phase 5; results can also be exported as CSV and now as JSON (`resultToJson`).
- [x] Knowledge pages with purpose, inputs, assumptions, formulae, worked example, references — `src/knowledge/pages.ts` and the **About** button on every calculator.
- [x] Gate: selected workflows complete end to end with tests and reports. `tests/workflow-dialog.test.tsx` starts a workflow, marks every stage done and opens the project report containing a saved run.

## Phase 8 — PWA, offline, performance and accessibility
- [x] Manifest/service-worker review and update notice. The review found that the manifest was never linked from `index.html`; it is now. A new worker taking control shows an update notice with a reload.
- [x] `/geocalc/` base-path verification. Manifest, shell paths and registration are relative; a build with `--base=/geocalc/` was checked.
- [x] Cache invalidation and data-survival tests. The worker deletes only its own old caches and never opens IndexedDB or local storage (asserted on the shipped file).
- [ ] Offline acceptance tests; document the tested matrix and limits. `docs/OFFLINE_AND_PWA.md` records what is tested without a browser and what is not. A real-browser offline load, install and update test has **not** been run and remains outstanding.
- [x] Responsive and keyboard review at 360 px; contrast and focus. Every control in a calculator has an accessible name (tested); a 360 px layout rule and a visible focus ring are in the stylesheet. Real screen-reader and keyboard-only use remain outstanding.
- [ ] Gate: offline tests pass; no project data lost on update. **Not passed:** the data-survival and cache rules are tested statically, but the offline acceptance test needs a real browser.

## Phase 9 — Documentation, QA and handoff
- [x] Synchronise README, catalogue, docs and progress. README now describes projects, workflows, knowledge pages and export, and the new scripts; the catalogue's stale "source audit pending (Phase 6)" text is replaced; `package.json` is renamed from the template's `react-vite-tailwind@0.0.0` to `geocalc@2.0.0-dev`.
- [x] Add `test`, `typecheck`, `build`, `bundle` scripts (no dependency changes). `bundle` builds, checks the page is self-contained, writes the offline copy and prints sizes; it needs no coverage package.
- [x] Three review passes (correctness, architecture/safety, UX/regression) recorded in `docs/GEOCALC_2.0_QA_REPORT.md`. They found five defects, each fixed with a failing test first, and one naming problem.
- [x] Final tests, build, bundle and secret scan: 1301 tests in 61 files, type check clean, build 928.69 kB, offline copy 928.64 kB, 0 secrets.
- [x] Push branch; do not merge. A pull request was **not** opened: it was not authorised.
- [x] Handoff report with branch ZIP URL: `docs/GEOCALC_2.0_HANDOFF.md`.
- Gate: **passed for owner review.** The branch is ready for a person to review. Nothing is merged, tagged or deployed, and Phase 8's real-browser gate is still open.
