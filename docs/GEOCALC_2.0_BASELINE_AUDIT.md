# GeoCalc 2.0 — Baseline Audit

Audit date: 2026-12-09. Auditor: coding agent (automated inspection and checks). This document records what the repository **actually** contains before any 2.0 change. Claims here are traced to code, tests or command output; nothing is inferred from the README alone.

## 1. Repository identity and state

| Item | Value |
| --- | --- |
| Repository | `https://github.com/aygaladima/geocalc` |
| Local path | `/home/user/geocalc` |
| Branch at audit start | `arena/fbb47878-geocalc` |
| Base of that branch | `33b36e3` ("Create tests.yml") |
| Latest `origin/main` | `3a88c10` ("Merge pull request #1 from aygaladima/arena/fbb47878-geocalc") |
| Existing tag | `1.0.0` |
| Working tree | Clean after the security commit; `IO1A_HANDOFF.md`, `IO1B_HANDOFF.md`, `IO1C_HANDOFF.md` remain untracked by design |
| Licence | MIT (`LICENSE`, `README.md`); `package.json` has no `license` field |

**Branch constraint (recorded, not hidden):** the hosting environment pins this session to `arena/fbb47878-geocalc` and forbids creating or switching branches. The requested `geocalc-2.0/local-workspace-architecture` branch therefore **could not be created**. All 2.0 work is committed to `arena/fbb47878-geocalc`, which already contains the merged 1.x work and is a descendant of the same content as `origin/main` (tree-identical at audit time). No commit is made to `main`.

**History reconciliation performed:** the working tree held the 1.x data-import work as untracked files while the branch pointer was 14 commits behind its remote. The tree was stashed, the branch fast-forwarded to `0730832` (tree-identical to `origin/main`), the stash re-applied and one import conflict resolved by hand. No work was lost; the security fixes were then committed as `faa1eae`.

## 2. Environment

| Item | Value |
| --- | --- |
| Node.js | v22.22.3 |
| npm | 10.9.8 |
| Package manager install | `npm ci` (lockfile present and committed) |
| Dependency audit | `npm audit` → 0 vulnerabilities (0 info, low, moderate, high, critical) |

`node_modules` is not persisted between sessions in this environment, so `npm ci` was run before the checks. It is a reproducible install from the committed lockfile.

## 3. Baseline checks (before 2.0 changes)

| Command | Result |
| --- | --- |
| `npm ci` | success, 0 vulnerabilities |
| `npx tsc --noEmit` | exit 0, no errors |
| `npx vitest run` | **927 passed / 927**, 28 files, ~10.5 s |
| `npm run build` | success, `dist/index.html` 888.60 kB (gzip 360.48 kB) |
| `node scripts/bundle.mjs` | success, `dist/geocalc-offline.html` 864 kB, self-contained check passed |

No pre-existing test failures. No warnings that affect correctness.

## 4. What the application actually is

A client-only React 19 + TypeScript 5.9 + Vite 7 + Tailwind 4 single-page application. There is **no server, no account system, no database and no runtime network request**. The build inlines all JavaScript, CSS and fonts into one HTML file (`vite-plugin-singlefile`).

### 4.1 Entry points and routing

| Entry point | File | Behaviour |
| --- | --- | --- |
| App shell | `src/main.tsx` | Renders `<App />`, adds the PWA manifest link over http(s), registers `sw.js` when `import.meta.env.PROD` |
| Routing | `src/App.tsx` | Hash-based: `#/<calculator-id>`; unknown ids fall back to the last used or the first calculator |
| Navigation | `src/App.tsx` | Menu, global search over the registry, favourites, recent list |
| Calculator view | `src/ui/CalculatorView.tsx` | Field form, compute, working, results, CSV/text export, print |
| Dialogs | `src/ui/Dialogs.tsx`, `src/ui/Modal.tsx` | Settings, projects, import (quick import or four-step wizard) |
| Results/plots | `src/ui/Results.tsx`, `src/ui/Plot.tsx`, `src/ui/LevelSketch.tsx` | Typed result blocks, SVG plots and sketches |

### 4.2 Calculator registry (authoritative count)

`src/calculators/index.ts` exports `CALCULATORS` and `grouped()`. **63 calculators in 14 groups**:

| Group | Count |
| --- | --- |
| Coordinate geometry | 3 |
| Traverse | 1 |
| Levelling & heights | 2 |
| Areas & volumes | 3 |
| Curves & alignment | 2 |
| Triangles & field | 3 |
| Adjustment & transformation | 4 |
| Geodesy & projections | 4 |
| Basics & units | 3 |
| Photogrammetry, UAV & remote sensing | 10 |
| Hydrographic surveying | 10 |
| GNSS & positioning | 9 |
| Cadastral, construction & mining | 7 |
| Astronomy (optional) | 2 |
| **Total** | **63** |

The `Calculator` contract (`src/calculators/types.ts`) is: `id`, `group`, `title`, `hint`, optional `keywords`, `fields`, `example`, `compute(v, ctx)`. There is **no implementation-status, evidence-status, domain or discipline metadata** in the registry today.

### 4.3 Tests

- `tests/calculators.test.ts` iterates **every** registered calculator: the example must compute without `NaN`/`Infinity`/`undefined` and must produce working; empty input must produce an error rather than a number.
- Domain tests cover the mathematical libraries (`tests/*.test.ts`), the data-import pipeline (`tests/data-import*.test.ts`, `tests/dataio-*.test.ts`) and the import wizard UI (`tests/importWizard*.test.ts(x)`).
- `tests/security.test.tsx` (added in this audit) covers malformed URL hash, untrusted project JSON, corrupted storage and the quick-import size limit.
- UI tests use React DOM in jsdom; there is **no browser automation** (no Playwright/Cypress) and **no coverage tooling**.

### 4.4 Storage (current)

Everything is in `localStorage` as JSON strings:

| Key | Contents |
| --- | --- |
| `sc.settings` | decimals, angle format, theme |
| `sc.values` | calculator inputs, keyed by calculator id |
| `sc.favs` | favourite calculator ids |
| `sc.recent` | last five calculator ids |
| `sc.projects` | flat list of `{ name, saved, values, current }` |
| `sc.last` | last opened calculator id |
| `geocalc.importPresets.v1` | saved import layouts (validated, capped at 200) |

There is no IndexedDB use, no schema version, no migration path and no quota handling beyond a `try/catch` that keeps the app working in memory. `storage.ts` now rejects stored values with the wrong shape so corrupted data cannot crash the app.

### 4.5 Import pipeline (current)

Two paths, both local:

1. **Quick import** (`src/ui/DataImportDialog.tsx`): paste or choose a CSV/TSV/TXT file, detect delimiter/header/decimal, map columns, preview, apply. File size now capped at 25 MB.
2. **Four-step wizard** (`src/ui/ImportWizard.tsx`, `src/lib/dataio/`): sniff → decode (UTF-8, UTF-16, Windows-1252) → detect format → parse → assign roles/units/CRS → build a typed `ImportedDataset` with a SHA-256 provenance hash. Rejections are typed (`too-large`, `too-many-columns`, `damaged`, `unreadable-text`, `empty`).

Supported formats today: CSV, TSV, TXT, JSON (projects and presets). There is **no** GeoJSON, DXF, LandXML or PDF import.

### 4.6 PWA and offline

- `public/manifest.webmanifest`: name, short name, description, `start_url: "./"`, `scope: "./"`, standalone display, SVG icon.
- `public/sw.js`: cache-first for same-origin GET, `ignoreSearch: true`, background refresh, fallback to the cached shell. Registered only in production builds over http(s).
- `scripts/bundle.mjs`: verifies that the built HTML loads nothing external, then writes `dist/geocalc-offline.html`.
- **GitHub Pages base path `/geocalc/` is not exercised by any test.** Relative URLs (`./`) are used, which is compatible, but this is unverified in a browser.

### 4.7 Build and CI

| Workflow | Trigger | Effect |
| --- | --- | --- |
| `.github/workflows/tests.yml` | push, pull_request | `npm ci`, `npx vitest run`, `npm run build`, `node scripts/bundle.mjs` |
| `.github/workflows/pages.yml` | push to `main` | build and deploy `dist/` to GitHub Pages |
| `.github/workflows/release.yml` | tag `v*` | build and attach the offline file to a release |

Production deployment is already restricted to `main`, so pushing a feature branch does not deploy. No workflow needs changing for branch safety.

## 5. Feature status as actually implemented

The README's module table matches the registry: all advertised modules exist and compute. The README's "Not built yet" list is accurate for: transition curves, mass haul diagrams, total-station rounds, Crandall adjustment, land resection and figure adjustment, 3D networks, Lambert/Mercator/stereographic projections, and the length-unit setting.

**Missing 2.0 capabilities (none exist in code):** workspaces, projects with work packages, IndexedDB, `.geocalc` packages, calculation-run provenance, guided workflows, a tool/workflow/knowledge type system, implementation and evidence statuses in the UI, data-quality rules, report generation beyond CSV/text/print, knowledge pages, and accessibility testing.

## 6. Risk register

| ID | Risk | Severity | Mitigation planned |
| --- | --- | --- | --- |
| R-01 | Session cannot create the requested branch | Medium | Work on the pinned feature branch; disclosed here and in the handoff |
| R-02 | `localStorage` ~5 MB quota; large survey datasets can be lost | High | IndexedDB repository with quota handling and explicit save state (Phase 3) |
| R-03 | No schema versioning in stored projects | High | Versioned models and tested migrations (Phase 3) |
| R-04 | Service worker is cache-first and may serve a stale shell | Medium | Review cache strategy and update notice (Phase 8) |
| R-05 | 888 kB single-file bundle on low-end phones | Medium | Measure first; split only if measured need (Phase 8) |
| R-06 | Evidence status lives only in `docs/sources.md`, not in the UI | Medium | Catalogue statuses and badges (Phase 1/2) |
| R-07 | No browser automation, so offline and mobile claims are unverified | Medium | Add jsdom-level integration tests; document the untested matrix honestly |
| R-08 | Mathematical correctness rests on hand-checked tests, not independent reference data for every module | Medium | Reference fixtures per module (Phase 6); never claim expert review |

## 7. Baseline conclusion

The repository is a working, well-tested 1.x application with 63 calculators, a real import pipeline and an offline bundle. It is **not** a project-oriented workbench yet: storage is flat and unversioned, there is no project hierarchy, no portable package, no provenance and no status metadata. The 2.0 work builds on this base without removing any registered calculator.
