# GeoCalc 2.0 — Progress

Last updated: 2026-12-09.

## Status

| Phase | State | Notes |
| --- | --- | --- |
| 0 Baseline audit | **Done** | 63 calculators, 927/927 tests, build and bundle green |
| 1 Inventory, taxonomy, navigation | **Done** | Catalogue with 63 entries, four-domain navigation, synonym search, status badges |
| 2 Typed architecture | **Done** | Tool and workflow definitions, cross-kind validation, 6 new tests |
| 3 Workspace data foundation | **Partly done** | Engine, repositories, workspace UI and legacy migration exist; migration and failure paths tested with fake-indexeddb, but real-browser reload is still unverified |
| 4 Project integration and provenance | **Partly done** | Runs saved with provenance when a project is open; dataset links, CRS overrides and activity history still to do |
| 5 Portable packages | Not started | |
| 6 Scientific verification | Not started | |
| 7 Workflows, reports, knowledge | Not started | |
| 8 PWA/offline/accessibility | Not started | |
| 9 Documentation, QA, handoff | Not started | |
| Validation matrix | **Done** | All 63 calculators assessed: 1 pass, 62 pass (partial), 0 fail, 0 not verifiable; see docs/VALIDATION_MATRIX.md |

## Completed

- Repository reconciled to the merged 1.x state; no work lost.
- Security fixes committed (`faa1eae`): malformed URL hash, untrusted project JSON, corrupted storage, quick-import size limit.
- Baseline audit, architecture, plan, decisions and verification policy written.

## Test state

`tsc` 0 errors · 1141/1141 tests in 44 files · build 910.07 kB · offline bundle 885 kB self-contained.

## Resume point

The validation matrix is complete (63 of 63 assessed, 0 fail). Every row is pass or pass (partial): the partial rows name the modes and outputs that are not yet asserted, so the next validation step is to close those gaps. Feature work (Phases 3–9) can resume from the plan.

## Blockers

- The requested branch name cannot be created (environment constraint). Work continues on `arena/fbb47878-geocalc`.
