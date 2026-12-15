# GeoCalc 2.0 — QA report

Date: 2026-12-09. Branch `arena/fbb47878-geocalc`. Nothing in this report has been checked by a qualified surveyor, and no calculator is marked expert-reviewed.

## 1. Verdicts at a glance

| Check | Result | Count |
| --- | --- | --- |
| Automated tests | **pass** | 1301 tests in 61 files, 0 failed, 0 skipped |
| Type check (`tsc --noEmit`) | **pass** | clean |
| Production build (`npm run build`) | **pass** | `dist/index.html` 928.69 kB, gzip 368.81 kB |
| Offline copy (`npm run bundle`) | **pass** | `dist/geocalc-offline.html` 928.64 kB, self-contained |
| Validation matrix | **pass (partial)** for 62 of 63 calculators; **pass** for 1 | 0 fail, 0 not verifiable |
| Calculator status badges | 5 stable / independently-tested, 58 beta / source-identified | 0 expert-reviewed |
| Secret scan | **pass** | 0 secrets in the tree |
| Real-browser, offline, instrument and surveyor checks | **not done** | see section 6 |

A calculator is marked **pass** in the matrix only when every mode it offers and every output it produces is asserted against an independent reference. 62 calculators do not meet that bar yet, so they are **pass (partial)** with the missing items named row by row in [`VALIDATION_MATRIX.md`](VALIDATION_MATRIX.md).

## 2. What the automated tests check

| Area | Files | What is asserted |
| --- | --- | --- |
| Mathematics and adjustment | `tests/validation-*.test.ts` | Known values from sources actually fetched, round trips, noise-free least-squares recovery, residuals, redundancy numbers, error ellipses |
| Geodesy and projections | `tests/validation-geodesy.test.ts`, `tests/geo.test.ts` | pyproj 3.7.2 (PROJ 9.5.1) and GeographicLib 2.1 reference values, not GeoCalc output |
| Every calculator's example | registry tests | Each calculator opens with its example, produces a result and does not throw |
| Error paths | `tests/validation-*.test.ts` | Impossible triangle, singular or datum-defect network, zero-length leg, empty level book, zero curve radius, duplicate and collinear common points |
| Import and export | `tests/import-*.test.ts`, `tests/package-*.test.ts` | Atomic import, descendant ids, repeated import writes nothing, SHA-256 of source bytes, 100 MB and 5 000-entry limits |
| Storage and recovery | `tests/storage*.test.ts` | Corrupt records are rejected, a failed write aborts the transaction, nothing is silently dropped |
| Interface | `tests/*.test.tsx` | Every calculator renders and computes in a simulated browser; dialogs open and close; workflow stages open the right calculator |
| Offline shell | `tests/pwa.test.ts`, `tests/offline-copy.test.ts` | Relative manifest and shell paths, versioned cache name, only old caches deleted, IndexedDB and local storage never touched, cached page for a failed navigation, no manifest link in the single-file copy |
| Accessibility | `tests/accessibility.test.tsx` | Every control in a calculator has an accessible name, a visible focus ring exists, a 360 px layout rule exists |

## 3. Review pass 1 — correctness

Read the code that ships, not only the tests. Five defects were found and fixed, each with a failing test written first.

| # | Defect | Effect before the fix | Fix | Test |
| --- | --- | --- | --- | --- |
| 1 | `public/sw.js` started a background cache write without `waitUntil` | The browser could stop the worker before the fresh copy was stored, so a visitor could stay on the old page indefinitely | The write is wrapped in `e.waitUntil(...)` | `tests/pwa.test.ts` "keeps a background cache write alive with waitUntil" |
| 2 | Cache name stayed `geocalc-v1` after the shell changed | Returning visitors would keep the previous page, because the old cache is never replaced | Bumped to `geocalc-v2` | `tests/pwa.test.ts` "has a cache name newer than the first shell it shipped with" |
| 3 | `index.html` linked the manifest and `src/main.tsx` injected a second one | Two manifest links; browsers use the first, so the injected one was dead code and confusing | The page owns the link; the runtime injection was removed | `tests/pwa.test.ts` "links the manifest and icon by relative path, once" |
| 4 | The single-file offline copy still referenced `./manifest.webmanifest` | The file promised to be self-contained but pointed at a sibling that is not there | `scripts/bundle.mjs` strips the link and refuses to write the copy if any remains | `tests/offline-copy.test.ts` |
| 5 | A stored workflow state could list one stage twice | Progress could read 100 % for a workflow that was not finished | Repeated ids are removed when the record is read | `tests/workflows.test.ts` "does not let a repeated stage inflate the progress" |

Defect 5 is a data-integrity defect, not a display defect: the record is accepted and resumed, so the wrong number would persist.

## 4. Review pass 2 — architecture and safety

| Question | Finding |
| --- | --- |
| Any HTML injection sink? | No. There is no `dangerouslySetInnerHTML`, `innerHTML`, `document.write`, `eval` or `new Function` anywhere in `src/`. |
| Any request to another origin? | No. No `http(s)://` URL appears in `src/`; the app makes no network call of its own. |
| Any secret in the tree? | No. Six secret patterns were searched: 0 hits. The matches were a GitHub Actions permission keyword (`id-token: write`), parsing helpers named `tokens`, and the two security reports describing this scan. |
| Does the service worker touch user data? | No. It opens only its own cache. The test asserts the file contains no `indexedDB` or `localStorage` and exactly one `caches.delete(`. |
| Can a damaged record crash the app or resume something that does not exist? | No. `parseWorkflowState` rejects an unknown workflow, an unknown stage, a bad shape and a repeated stage; unreadable local storage returns null instead of throwing. |
| Is an import atomic? | Yes, and it is tested: everything is validated before one `putAll`, and a failed write aborts the transaction. |
| Does the app still depend on a template name? | It did: `package.json` was `react-vite-tailwind@0.0.0`. It is now `geocalc@2.0.0-dev`, matching `APP_VERSION`. No dependency changed. |

Open, unchanged, and needing a human decision (carried from `SECURITY_REPORT.md`): pinning CI actions to a commit, a content security policy, and a size cap on pasted text.

## 5. Review pass 3 — UX and regression

| Finding | What was done |
| --- | --- |
| Two different features were both called "project": **Projects** saved the numbers typed into calculators, while **Workspaces** held projects, work packages, runs and backups. A user could not tell which to open. | The inputs feature is now labelled **Saved inputs**, and its dialog says how it differs from a workspace. The workspace button gained a title listing what a workspace holds. |
| The top bar has six controls and did not fit a 360 px screen. | It wraps, the search field takes a full row, and paddings and fonts shrink below 400 px. Asserted by `tests/accessibility.test.tsx`. |
| A visitor could keep using an old page for days after a deployment. | An update notice with a **Reload** button appears when a new service worker takes control, and says that saved projects and inputs are not affected. |
| Every control must be usable without a mouse. | Every calculator control has an accessible name (tested). The stylesheet keeps a visible `:focus-visible` ring. Keyboard-only use in a real browser is still untested. |
| The matrix's summary said "Defects found: None" while its own `transform-2d` row described a fixed defect. | Corrected: the section now names the defect, the old and new behaviour, and the test that guards it. |

## 6. Not verified here — outstanding

None of the following can be done in this environment. They are **not** claimed as passed.

1. **Real browser.** No test opened the built app in Chrome, Firefox or Safari. Layout at 360 px, the focus ring, and the update notice are asserted from source, not seen.
2. **Offline load.** The service worker has never been installed by a browser in this environment. Cache-first behaviour, the offline fallback and an update over a real network are unverified.
3. **Install.** No install prompt or standalone window has been observed.
4. **Screen reader and keyboard-only use.** Accessible names are asserted; actual VoiceOver, NVDA or TalkBack output has not been heard.
5. **Contrast.** No contrast ratio has been measured against WCAG 2.1. The colours have not been checked with a contrast tool.
6. **Instrument.** No total station, level, GNSS receiver or echo sounder has been connected. NMEA decoding is tested against written sentences, not against a receiver.
7. **Surveyor review.** No qualified surveyor or geodesist has reviewed a formula, a convention, a tolerance or a datum choice. GeoCalc must not be represented as professionally validated.
8. **Long-lived data.** No project has been left in a browser for months and reopened. Schema migration is untested against real aged data.

## 7. What would change this report

| Action | Owner |
| --- | --- |
| Run the checks in section 6 in a real browser and on a real device, and record pass or fail for each | A person with a browser and a phone |
| Review the formulas, conventions and tolerances, and decide the datum transformation for each survey site | A qualified surveyor or geodesist |
| Decide the three open security items in `SECURITY_REPORT.md` | The repository owner |
