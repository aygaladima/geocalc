# GeoCalc 2.0 — what a person must do

GeoCalc is not professionally validated. These are the actions that software cannot take. Each one says who should do it, what to do, and how to record the result.

## 1. Surveyor or geodesist — review the mathematics

**Why:** every formula, convention and tolerance was implemented and tested by software against sources that were fetched, but no qualified person has reviewed it.

| # | Action | How to record it |
| --- | --- | --- |
| 1.1 | Review the formula and convention for each calculator you use, starting with the ones you would sign | Name, date, and the calculator ids reviewed, in `docs/GEOCALC_2.0_QA_REPORT.md` section 7 |
| 1.2 | Check the tolerances in `docs/VALIDATION_MATRIX.md`. Each is the exact number used in a test and is tied to the display precision of that value. Say whether each is right for the work you do | Keep or change the number, with a reason |
| 1.3 | Decide the datum transformation for each survey site. Minna ↔ WGS 84 shifts are good to metres only; the conversion tool refuses UNVERIFIED parameters unless an override is ticked | A note per site, kept with the contract |
| 1.4 | Say which calculators may carry the **expert-reviewed** badge. No calculator has it today, and software must never set it | The badge is set in `src/catalogue.ts` only with a named reviewer and a date |

## 2. A person with a browser — run the checks this environment cannot

**Why:** the app has only been tested in a simulated browser. The following are unverified, not passed.

| # | Check | Passes when |
| --- | --- | --- |
| 2.1 | Load the built app over HTTP in Chrome, Firefox and Safari | Every calculator opens from the menu and computes its example |
| 2.2 | Load it on a phone at 360 px wide | The top bar wraps, the search field is usable, and no control is cut off |
| 2.3 | Use the app with the keyboard alone | Every control can be reached, the focus ring is always visible, and no dialog traps the focus |
| 2.4 | Listen with a screen reader (VoiceOver, NVDA or TalkBack) | Each control announces a name, and the update notice announces itself when it appears |
| 2.5 | Measure contrast against WCAG 2.1 | Text and controls meet 4.5:1 (normal text) or 3:1 (large text and UI borders) |
| 2.6 | Install the app from the browser | The install prompt appears and the app opens without an address bar |
| 2.7 | Turn the network off and reload | The app loads from the cache and every calculator still computes |
| 2.8 | Deploy a new build and return | The update notice appears, reload shows the new version, and every project, run and saved input is still there |
| 2.9 | Open `geocalc-offline.html` by double-clicking it, with no network | It runs with no console error about a missing file |
| 2.10 | Leave a project for some months, then reopen it | Everything is still readable; if a schema migration runs, nothing is lost |

Record each as pass or fail with the browser and version in `docs/GEOCALC_2.0_QA_REPORT.md` section 6.

## 3. Instrument checks — a surveyor with equipment

**Why:** GNSS and total-station tools are tested against written examples, not against receivers and instruments.

| # | Check |
| --- | --- |
| 3.1 | Connect a GNSS receiver and compare decoded NMEA sentences with the receiver's own display |
| 3.2 | Observe a short baseline and compare GeoCalc's ΔE, ΔN, ΔU and precision with the receiver's processing |
| 3.3 | Run a total-station setup and a set-out with a real instrument and compare the displayed directions and distances |
| 3.4 | Book a levelling run by hand and compare reduced levels with the level-book tool |

## 4. Repository owner — decisions only you can make

| # | Decision | Where it is described |
| --- | --- | --- |
| 4.1 | Pin GitHub Actions to a commit instead of a tag, or accept the risk | `SECURITY_REPORT.md` |
| 4.2 | Add a content security policy, or accept the risk | `SECURITY_REPORT.md` |
| 4.3 | Cap the size of pasted text, or accept the risk | `SECURITY_REPORT.md` |
| 4.4 | Decide whether GeoCalc 2.0 replaces the 1.0 interface, and when to merge this branch | The branch is not merged and nothing is deployed |
| 4.5 | Decide who may say a calculator is expert-reviewed | Section 1.4 above |

## 5. What has already been done and needs no action

- 1301 automated tests pass; the type check and the production build are clean.
- Every calculator has a validation row with the reference it was checked against, or a statement that no published source was checked.
- No secret is in the repository.
- Import is atomic, a repeated import writes nothing, and a damaged record never resumes a workflow that does not exist.
