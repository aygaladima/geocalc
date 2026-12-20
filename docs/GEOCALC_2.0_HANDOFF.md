# GeoCalc 2.0 — handoff

Nine points, for whoever picks this up next. Written 2026-12-09.

## 1. Where the work is

Branch **`arena/fbb47878-geocalc`**, pushed to `origin`. It was branched from `main` at `33b36e3`. Nothing has been merged, tagged or deployed, and nothing has been committed to `main`.

Download the branch as a ZIP: <https://github.com/aygaladima/geocalc/archive/refs/heads/arena/fbb47878-geocalc.zip>
That address was checked on 2026-12-09: it redirects to codeload and returns the archive. The ZIP always holds the current tip of the branch.

## 2. What is finished

| Phase | Result |
| --- | --- |
| 0 Baseline audit | Done. 63 calculators counted and tested |
| 1 Inventory, taxonomy, navigation | Done. 63 catalogue entries in 14 groups and 4 professional domains, synonym search, status badges |
| 2–4 Foundations | Done or partly done. Storage, projects, import and export work; per-calculator provenance fields are only partly filled |
| 5 Backup package | Done. One JSON file holds saved calculations, data files and the hidden default level, with original files as base64 and their SHA-256 |
| 6 Validation and edge cases | Done. Every calculator has a verdict; one real defect was found and fixed with a failing test first |
| 7 Workflows, knowledge pages, JSON export | Done. Five guided workflows, an "About" page for every calculator, and JSON export |
| 8 Offline, PWA, accessibility | **Partly done.** The manifest is linked, an update notice exists, base paths are relative, and accessible names are tested. Real-browser offline, install and update checks are outstanding, so the gate is not passed |
| 9 Documentation, QA, handoff | Done in this commit, except the items in point 7 |

## 3. How to run it

```bash
npm install
npm run dev        # development server
npm test           # 1301 tests
npm run typecheck  # tsc --noEmit
npm run build      # dist/index.html, one self-contained file
npm run bundle     # build, check it is self-contained, write dist/geocalc-offline.html, print sizes
```

No dependency was added in Phase 9. `package.json` was renamed from the template's `react-vite-tailwind@0.0.0` to `geocalc@2.0.0-dev`, which matches `APP_VERSION` in `src/appVersion.ts`.

## 4. Test evidence

- **1301 tests in 61 files, all passing.**
- **Type check clean.**
- **Build clean:** `dist/index.html` 928.69 kB (gzip 368.81 kB); the offline copy 928.64 kB.
- **Validation matrix:** 1 calculator passes in full, 62 pass partially, 0 fail, 0 not verifiable. A partial pass names what is missing, row by row.
- **Status badges:** 5 stable and independently tested, 58 beta and source-identified, 0 expert-reviewed.
- **Secret scan:** 0 secrets.

## 5. What was found in review

Five defects were found by reading the shipping code, each fixed with a failing test written first: a background cache write that could be cut short, a cache name that was never bumped after the shell changed, a duplicated manifest link, a manifest link left in the single-file offline copy, and a stored workflow state that could report 100 % progress without being finished. The full table is in [`GEOCALC_2.0_QA_REPORT.md`](GEOCALC_2.0_QA_REPORT.md) section 3.

A naming problem was also fixed: two different features were both called "project". The one that saves typed numbers is now **Saved inputs**.

## 6. What is not verified

Nothing here has been checked by a qualified surveyor, and no calculator is expert-reviewed. In particular:

- No real browser has loaded the app. Layout at 360 px, the focus ring and the update notice are asserted from source, not seen.
- The service worker has never been installed by a browser here, so offline load and update are unverified.
- No screen reader, no keyboard-only run, no measured contrast ratio.
- No instrument has been connected; NMEA is tested against written sentences.
- No datum decision has been made for any survey site.

The list, and what would close each item, is in [`GEOCALC_2.0_HUMAN_ACTIONS.md`](GEOCALC_2.0_HUMAN_ACTIONS.md).

## 7. What to do next, in order

1. Run the ten browser checks in `GEOCALC_2.0_HUMAN_ACTIONS.md` section 2 and record each result.
2. Have a surveyor or geodesist review the formulas and tolerances for the calculators that matter to them.
3. Fill the per-calculator provenance fields left from Phase 4: CRS overrides and activity history.
4. Wire the checked Mahun traverse example into a test as an independent fixture; it is recorded in [`TECHNICAL_REFERENCES.md`](TECHNICAL_REFERENCES.md) but unused.
5. Audit the 58 calculators that have no line-by-line source audit, or say plainly that they will not be audited.
6. Decide the three open security items in `SECURITY_REPORT.md`.
7. Decide when this branch replaces the 1.0 interface. It is ready for owner review, not for deployment.

## 8. Documents to read first

| Document | What it is for |
| --- | --- |
| [`GEOCALC_2.0_QA_REPORT.md`](GEOCALC_2.0_QA_REPORT.md) | What passed, what was found in review, and what is still unverified |
| [`GEOCALC_2.0_HUMAN_ACTIONS.md`](GEOCALC_2.0_HUMAN_ACTIONS.md) | The checks and decisions a person must make |
| [`VALIDATION_MATRIX.md`](VALIDATION_MATRIX.md) | One row per calculator: reference used, tolerance, verdict |
| [`TECHNICAL_REFERENCES.md`](TECHNICAL_REFERENCES.md) | Every source opened in this build, and what was taken from it |
| [`OFFLINE_AND_PWA.md`](OFFLINE_AND_PWA.md) | What the offline shell promises and what is not tested |
| [`GEOCALC_2.0_DECISIONS.md`](GEOCALC_2.0_DECISIONS.md) | Why the work is shaped this way |
| [`sources.md`](sources.md) | Each constant with its VERIFIED or UNVERIFIED status |

## 9. The one-line summary

GeoCalc 2.0 is a local-first surveying workbench with 63 calculators, guided workflows, a per-calculator knowledge page, an atomic backup export and a versioned offline shell. Its mathematics is tested against independent references wherever one was available, and it says plainly where one was not. It is ready for a person to review, and it is not professionally validated.
