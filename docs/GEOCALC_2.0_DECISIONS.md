# GeoCalc 2.0 — Decisions

Each entry records a material decision, its rationale and its consequences. Decisions are numbered and dated.

## D-001 — Work on the pinned branch, not a new `geocalc-2.0/...` branch
**Date:** 2026-12-09 **Status:** accepted (constraint)
The session environment forbids creating or switching branches. The requested branch cannot exist. All 2.0 work is committed to `arena/fbb47878-geocalc`, which already contains the merged 1.x work and is tree-identical to `origin/main` at the start. **Consequence:** the owner downloads `archive/refs/heads/arena/fbb47878-geocalc.zip` instead of the suggested name. No commit touches `main`.

## D-002 — Keep the `Calculator` contract; add metadata in a catalogue layer
**Date:** 2026-12-09 **Status:** accepted
Rewriting 63 calculator definitions to add domain, discipline, keywords and statuses would be a large, risky diff with no functional gain. The catalogue is a separate typed module keyed by calculator id. **Consequence:** calculator files stay untouched; a test enforces that the catalogue and the registry agree exactly.

## D-003 — No new runtime dependencies
**Date:** 2026-12-09 **Status:** accepted
The project is offline-first and shipped as a single file; every dependency enlarges the bundle and the supply chain. ZIP support is implemented with the platform `CompressionStream`/`DecompressionStream` (deflate-raw) and a small, tested ZIP reader/writer. **Consequence:** the bundle stays dependency-free; the ZIP code must be tested carefully against corrupt input.

## D-004 — Native IndexedDB behind a repository interface, not a wrapper library
**Date:** 2026-12-09 **Status:** accepted
A wrapper would add a dependency for a small number of stores. A thin repository layer keeps the UI free of IndexedDB and makes migrations testable. **Consequence:** more handwritten code, compensated by tests and a narrow interface.

## D-005 — Four domains map onto the existing 14 groups
**Date:** 2026-12-09 **Status:** accepted
No group is renamed or deleted. Domain A holds the six core groups plus Basics & units (17 calculators), B holds adjustment, geodesy and GNSS (17), C holds the specialist groups (29), D holds tools, workflows and knowledge pages. **Consequence:** URLs and existing `group` strings keep working.

## D-006 — Two independent statuses; `expert-reviewed` is human-only
**Date:** 2026-12-09 **Status:** accepted
Implementation status (`planned`, `experimental`, `beta`, `stable`) and evidence status (`source-identified`, `source-checked`, `independently-tested`, `expert-reviewed`) are stored separately. The agent may set the first three evidence levels only with a named source or test; it must never set `expert-reviewed`. **Consequence:** some features will honestly show `beta`/`independently-tested` rather than a flattering label.

## D-007 — Migrate 1.x localStorage projects, never delete them silently
**Date:** 2026-12-09 **Status:** accepted
On first run the flat `sc.projects` list is copied into the Project model. The original key is kept until the user confirms the import, and an explicit action removes it. **Consequence:** no silent data loss; a small amount of duplicate storage until confirmed.

## D-008 — Single-file offline bundle is retained
**Date:** 2026-12-09 **Status:** accepted
`vite-plugin-singlefile` plus `scripts/bundle.mjs` already produces a self-contained file that works from `file://`. Replacing it would remove a working distribution channel. **Consequence:** the bundle grows with 2.0; size is measured in Phase 8 before any splitting.

## D-009 — Package limits are enforced before parsing
**Date:** 2026-12-09 **Status:** accepted
A `.geocalc` package is rejected if it exceeds 100 MB uncompressed, 5,000 entries, or contains unsafe paths, duplicates or unknown format versions. Validation happens before any database write. **Consequence:** very large legitimate archives need a documented workaround.

## D-010 — A backup is one JSON file, not a zip archive
**Date:** 2026-12-13 **Status:** accepted
The plan asked for a `.geocalc` archive with a manifest and checksums. The backup is instead **one JSON file** (`geocalc-backup-YYYY-MM-DD.json`, or `geocalc-project-<name>.json` for a single contract), holding the Project, Contract, hidden default level, data-file and calculation-run records.

**Why:** no new runtime dependency may be added (D-003), and a zip writer and reader written from scratch would be a large, security-sensitive addition for no gain: there are no archive paths to keep safe in a single file, the size limit of D-009 still applies, and JSON can be read by any tool. Integrity is covered where it matters: every imported data set already carries the SHA-256 of its original file, and a backup is refused if it is not valid JSON or does not match the format.

**Consequences:** a backup cannot carry the original observation files themselves, only their raw cells and hashes — a later phase can add the files if users ask for them. Conflict handling on import is "keep both": a record whose id is already taken with different content is imported under a new id and its children are re-pointed. "Replace with backup" is not offered, because it would delete data the user cannot see.

**Gate for Phase 5:** export → empty database → import restores equivalent records. This is tested in `tests/package.test.ts`.
