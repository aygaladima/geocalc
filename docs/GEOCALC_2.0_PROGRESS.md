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
| Validation matrix | **In progress** | 14 of 63 verified (9 pass, 5 pass with partial modes); 49 not yet assessed; see docs/VALIDATION_MATRIX.md |

## Completed

- Repository reconciled to the merged 1.x state; no work lost.
- Security fixes committed (`faa1eae`): malformed URL hash, untrusted project JSON, corrupted storage, quick-import size limit.
- Baseline audit, architecture, plan, decisions and verification policy written.

## Test state

`tsc` 0 errors · 992/992 tests in 36 files · build 910.07 kB · build 888.60 kB (gzip 360.48 kB) · offline bundle 864 kB self-contained.

## Resume point

Validate all 63 calculators against independent references, one discipline at a time, recording every row in docs/VALIDATION_MATRIX.md. Feature work is paused until this is done.

## Blockers

- The requested branch name cannot be created (environment constraint). Work continues on `arena/fbb47878-geocalc`.
