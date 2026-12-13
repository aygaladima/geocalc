# GeoCalc 2.0 — Progress

Last updated: 2026-12-09.

## Status

| Phase | State | Notes |
| --- | --- | --- |
| 0 Baseline audit | **Done** | 63 calculators, 927/927 tests, build and bundle green |
| 1 Inventory, taxonomy, navigation | **Done** | Catalogue with 63 entries, four-domain navigation, synonym search, status badges |
| 2 Typed architecture | **Done** | Tool and workflow definitions, cross-kind validation, 6 new tests |
| 3 Workspace data foundation | **Done** | IndexedDB engine, repositories, workspace UI, legacy migration, 19 new tests |
| 4 Project integration and provenance | **Partly done** | Runs saved with provenance when a project is open; dataset links, CRS overrides and activity history still to do |
| 5 Portable packages | Not started | |
| 6 Scientific verification | Not started | |
| 7 Workflows, reports, knowledge | Not started | |
| 8 PWA/offline/accessibility | Not started | |
| 9 Documentation, QA, handoff | Not started | |

## Completed

- Repository reconciled to the merged 1.x state; no work lost.
- Security fixes committed (`faa1eae`): malformed URL hash, untrusted project JSON, corrupted storage, quick-import size limit.
- Baseline audit, architecture, plan, decisions and verification policy written.

## Test state

`tsc` 0 errors · 968/968 tests in 34 files · build 909.70 kB · offline bundle 885 kB · build 888.60 kB (gzip 360.48 kB) · offline bundle 864 kB self-contained.

## Resume point

Finish Phase 4: link imported datasets to a work package, add project-level CRS and unit overrides, and record project activity. Then Phase 5: the `.geocalc` package (ZIP reader and writer, manifest, checksums, path and size validation, round-trip tests).

## Blockers

- The requested branch name cannot be created (environment constraint). Work continues on `arena/fbb47878-geocalc`.
