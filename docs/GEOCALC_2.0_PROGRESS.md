# GeoCalc 2.0 — Progress

Last updated: 2026-12-09.

## Status

| Phase | State | Notes |
| --- | --- | --- |
| 0 Baseline audit | **Done** | 63 calculators, 927/927 tests, build and bundle green |
| 1 Inventory, taxonomy, navigation | Not started | Next |
| 2 Typed architecture | Not started | |
| 3 Workspace data foundation | Not started | |
| 4 Project integration and provenance | Not started | |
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

`tsc` 0 errors · 927/927 tests in 28 files · build 888.60 kB (gzip 360.48 kB) · offline bundle 864 kB self-contained.

## Resume point

Start Phase 1: create `src/catalogue.ts` mapping all 63 calculator ids to domain, discipline, keywords and statuses, with a test that fails on any missing or duplicate entry. Then add the four-domain navigation in `src/App.tsx` without removing the existing menu, search, favourites or recents.

## Blockers

- The requested branch name cannot be created (environment constraint). Work continues on `arena/fbb47878-geocalc`.
