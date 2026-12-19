# GeoCalc 2.0 — Architecture

Status: **target architecture, being implemented**. "Current" sections describe verified code at the baseline audit; "Target" sections describe the design being built. Where the two differ, the difference is intentional and recorded in `GEOCALC_2.0_DECISIONS.md`.

## 1. Current architecture (verified at baseline)

```
index.html
  └─ src/main.tsx            React root, manifest link, service-worker registration (PROD)
      └─ src/App.tsx         hash routing, menu, search, favourites, recents, dialogs
          ├─ src/ui/CalculatorView.tsx   form → compute → working/results → export/print
          ├─ src/ui/Dialogs.tsx          settings, projects, import (quick or wizard)
          ├─ src/ui/Results.tsx / Plot.tsx / LevelSketch.tsx
          └─ src/calculators/index.ts    CALCULATORS: 63 entries, 14 groups
                └─ src/lib/*.ts          pure maths (no DOM)
```

Properties that must be preserved: pure maths in `src/lib`, a single flat calculator registry, hash routing, no network calls, one-file offline build.

## 2. Target architecture

### 2.1 Layers

| Layer | Responsibility | Depends on |
| --- | --- | --- |
| `src/domain/` (new) | Types, statuses, catalogue metadata, validation rules, package schema | nothing |
| `src/lib/` (existing) | Pure mathematical functions | nothing |
| `src/storage/` (new) | IndexedDB repositories, migrations, localStorage preferences, save-state | `src/domain` |
| `src/workflows/` (new) | Guided workflow definitions and state machines | `src/domain`, `src/lib` |
| `src/ui/` (existing, extended) | Components only; no IndexedDB or maths calls | all above |
| `src/catalogue.ts` (new) | One authoritative registry of calculators, tools, workflows and knowledge pages | `src/domain` |

Rule: UI components never call IndexedDB directly and never contain calculation formulas. Domain functions never import React or touch `window`/`document`.

### 2.2 Professional domains and the existing groups

The 14 existing groups map onto the four required domains without deleting or renaming any calculator:

| Domain | Existing registry groups | Calculators |
| --- | --- | --- |
| **A — Core Surveying** | Coordinate geometry, Traverse, Levelling & heights, Areas & volumes, Curves & alignment, Triangles & field, Basics & units | 17 |
| **B — Geodesy, Positioning and Adjustment** | Adjustment & transformation, Geodesy & projections, GNSS & positioning | 17 |
| **C — Specialist Surveying** | Photogrammetry/UAV/remote sensing, Hydrographic, Cadastral/construction/mining, Astronomy (optional) | 29 |
| **D — Data Tools and Project Management** | none of the calculators; holds tools, workflows and knowledge pages | 0 |

Total: 63. A calculator keeps its `group` string for backward compatibility; the catalogue adds `domain` and `discipline` metadata keyed by id, so no calculator file needs rewriting.

### 2.3 Typed catalogue

```ts
type ItemKind = "calculator" | "tool" | "workflow" | "knowledge";
type ImplementationStatus = "planned" | "experimental" | "beta" | "stable";
type EvidenceStatus = "source-identified" | "source-checked" | "independently-tested" | "expert-reviewed";

interface CatalogueBase {
  id: string;
  kind: ItemKind;
  domain: "A" | "B" | "C" | "D";
  discipline: string;
  title: string;
  description: string;
  keywords: string[];
  implementation: ImplementationStatus;
  evidence: EvidenceStatus;
  version: number;
}
```

`kind` discriminates the union. A `calculator` entry references the existing `Calculator` by id; a `tool` and a `workflow` have their own component and state types. A test enforces three invariants: every `CALCULATORS` id has exactly one catalogue entry, every catalogue entry resolves, and no id is duplicated.

**Status truth:** `expert-reviewed` is never assigned by the agent. It is set only when a named qualified human reviews the method, and the reviewer's name and date are stored with the status.

### 2.4 Workspace data model (versioned)

```
Workspace 1─n Project 1─n WorkPackage 1─n Dataset
                                  │ 1─n CalculationRun
                                  │ 1─n ValidationReport
                                  │ 1─n Deliverable
                                  └ 1─n Attachment
Activity (project-scoped, local only)
```

Every record has `schemaVersion`, `id` (UUID), `createdAt`, `updatedAt` and explicit foreign keys. IDs never derive from names. Dates are ISO strings. `CalculationRun` stores the calculator id and version, the input snapshot, dataset references and hashes, method/units/CRS, the result snapshot, warnings and the app version. Functions and components are never serialised.

### 2.5 Storage

- **IndexedDB** is the primary database: one store per record type, indices on project/work-package foreign keys, a `meta` store for schema version.
- **LocalStorage** keeps only small preferences: theme, decimals, angle format, favourites, last opened item.
- A repository interface (`WorkspaceRepository`, `ProjectRepository`, …) sits between the UI and IndexedDB.
- Every write is transactional; the UI shows `Saving`, `Saved locally`, `Save failed` or `Needs attention`.
- Migration: each schema version has an upgrade function; fixtures for every earlier version are tested.
- Existing 1.x `localStorage` projects are imported into IndexedDB on first run and left in place until the user confirms the migration succeeded.

### 2.6 Portable package (`.geocalc`)

A ZIP container with a versioned `manifest.json`, `project.json`, and folders only for entities that exist. The reader validates entry names (no absolute paths, no `..`, no backslashes), rejects duplicate entries, enforces size and entry-count limits, verifies checksums, and parses JSON defensively before touching the database. Nothing in a package is executed. Compression uses the platform `CompressionStream`/`DecompressionStream` (deflate-raw), so no new dependency is added.

### 2.7 Offline

Unchanged principles: static GitHub Pages under `/geocalc/`, a cache-first service worker for the shell, and the single-file offline bundle. Additions: an update notice, a cache-version bump on release, and a guarantee that cache cleanup never touches IndexedDB.

## 3. Migration path

1. Catalogue and statuses wrap the existing registry (no calculator changes).
2. IndexedDB repositories are added beside the existing `localStorage` code; the app writes through both until migration is verified.
3. Projects move from the flat `sc.projects` list to the workspace model; a one-time importer converts them.
4. Tools and workflows are added as new kinds; calculators keep working standalone, with no project required.
