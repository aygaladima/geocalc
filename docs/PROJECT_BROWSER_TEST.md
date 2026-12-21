# Saved projects: browser test checklist

**Status: not run in a real browser.** This sandbox has no browser binary and no browser automation (no Chromium, Firefox or WebKit; `jsdom` only, which has no service worker and no real IndexedDB). Everything below therefore has to be done by hand. Nothing in this file is a claim that the browser behaviour has been verified.

What *is* verified without a browser, and what that does not prove:

| Check | How it was done | What it does not show |
| --- | --- | --- |
| Saved calculator inputs survive a reload of the same in-memory store | `tests/projects-dialog.test.tsx`, `tests/indexeddb.test.ts` (jsdom + `fake-indexeddb`) | that a real browser keeps the database after the tab or the browser is closed, or after a crash |
| The offline bundle is one self-contained file | `npm run bundle`: `dist/index.html` 1,205.41 kB, the only external URL inside it is React's error-message link; no script, style or font is fetched | that a service worker installs, caches and answers offline in a real browser |
| The service worker and manifest are well formed | `dist/sw.js` and `dist/manifest.webmanifest` read by hand | any actual install or offline behaviour |

## Before you start

Use two different browsers if you can (for example Chrome and Firefox), and a private window for the second pass. Each pass takes about ten minutes.

## A. Saved calculator inputs (the Projects dialog)

1. Open GeoCalc and pick any calculator. Enter values that you will recognise, for example a traverse with a start point of `1000, 1000`.
2. Press **Projects** (top bar), type a name, press **Save current work**. The dialog should say `Saved "<name>".`
3. Change the values in the calculator, then press **Projects → Load** on the name you saved. **Expected:** the values you saved are back, and the calculator you saved from is the one open.
4. Press **Export** next to the saved project's name and keep the file. Then press **Delete** on that project, and import the file again with **Import project file…**. **Expected:** the project reappears with the same values.
5. Try importing a file that is not a GeoCalc project (any `.txt` will do). **Expected:** a message saying it is not a GeoCalc project, and no change to the list.
6. Try importing a file larger than 5 MB. **Expected:** a message refusing it.

## B. Projects and Contracts (the Projects dialog)

7. Press **Projects**. **Expected:** the Projects list opens and says that data stays in this browser. With no projects yet it explains in one line that a Project is the whole undertaking and a Contract is a piece of work within it, and shows one **New project** button.
8. Press **New project**, enter a name such as `Yola Complete`, and save. **Expected:** the new Project screen opens with its breadcrumbs `Projects / Yola Complete` and one **New contract** button.
9. Press **New contract**, enter `FMC building`, and save. **Expected:** the Contract screen opens with breadcrumbs `Projects / Yola Complete / FMC building`, its saved calculations, data files and reports, and the top bar shows the current contract.
10. Open a calculator with no contract open: it says `Not saved to a contract` with a **Save** button. Press **Save**. **Expected:** a two-step flow opens: Step 1 of 2 create a Project, Step 2 of 2 create the first Contract inside it; after **Create contract and save** the calculation is saved into the new contract and the top bar shows it.
11. Press the contract name in the top bar. **Expected:** a switcher lists the contracts; choosing another switches the current contract.
12. In a Project or Contract ⋯ menu try **Rename**, **Duplicate**, **Archive**, **Export** and **Delete**. **Expected:** Delete asks for confirmation first and lists how many contracts, saved calculations and data files will go, with an **Export a backup first** button that downloads the item without deleting it; Archive marks the item Archived without deleting it (it stays listed with an Archived badge, can be restored from the same menu, and an archived Contract is left out of the top-bar switcher); Export writes a file.
13. On the Contract screen, save two calculations with different methods. **Expected:** the filter tabs show All and only the methods present; choosing one filters the list. **Data files** lists imported files, and **Reports → Open report** opens a full-page report naming the Project and Contract, listing the runs newest first with date, method, result, warnings and source data, and the observation files with their SHA-256. Press **Print or save as PDF**: the print preview must show the report and nothing of the app behind it. Press **Close** (or Escape): the report goes away.
14. Open the **Backup and import** tab. **Expected:** **Export backup file** writes the backup and the tab shows the last export date; **Import backup file…** reads an old backup and the Projects and Contracts appear unchanged.
15. Set the screen to 360 px wide, switch light and dark theme, and use only the keyboard (Tab, Enter, Space, Escape, arrow keys in the ⋯ menu). **Expected:** everything stays usable with a visible focus ring and no horizontal scrolling.

## C. Reload

12. With a project open and a saved calculator input, press **F5** (or reload). **Expected:** the app loads, the open project is still named in the top bar, and the saved inputs are still in the Projects dialog.
13. Close the tab, open a new tab and load the page again. **Expected:** the same.
14. Close the browser completely, reopen it and load the page. **Expected:** the same. This is the step jsdom cannot stand in for.
16. From a Contract screen, choose **Reopen in calculator** on a saved calculation. **Expected:** its calculator opens with the saved inputs filled in and a note saying the numbers came from a saved calculation, which is not changed. A saved calculation whose calculator no longer exists says so plainly instead.
17. Open the Projects manager and switch to the **Saved inputs** tab. **Expected:** the older save/load list of typed calculator inputs is there unchanged, with Save current work, Load, Export, Delete and Import project file….
18. Open the browser's developer tools and look at **Application → IndexedDB** (Chrome) or **Storage → IndexedDB** (Firefox). **Expected:** a database named `geocalc` with the stores the Project store, the Contract store, the hidden default store, `datasets`, `calculationRuns` and `meta` (the stored store names are unchanged).

## D. Offline

16. Load the page once while online, so the service worker can install. Check **Application → Service workers** (Chrome) and confirm GeoCalc is registered and activated.
17. Press **F5** once more while online. **Expected:** the page loads normally.
18. Turn the network off (developer tools **Network → Offline**, or the operating system's airplane mode). Reload the page. **Expected:** GeoCalc still loads and every calculator still computes — the whole application is in the one file.
19. Still offline, load a saved project and run a calculation. **Expected:** it works, because nothing is fetched.
20. Turn the network back on and reload. **Expected:** still working.

## E. Installing as an app (optional)

- Open the site over HTTPS (or on `localhost`) and look for an install or “add to home screen” control in the browser. **Expected:** GeoCalc can be installed and then starts from its own icon with no address bar. The manifest declares one SVG icon marked `any maskable`; if the browser refuses to offer installation, that is the likely reason and the icon set needs PNG sizes.

## F. Two things to watch for

- **The cache name is fixed** (`geocalc-v1` in `sw.js`) and the service worker file itself only changes when its bytes change. After a new deployment, a browser may keep serving the old cached page until `sw.js` changes. If step 20 shows an old version, that is the cause: change `CACHE` in `sw.js` when the app shell changes, or unregister the service worker while testing.
- **Clearing browser data deletes everything.** There is no server copy. Export a project before clearing site data, and check that the export/import round trip in step 4 actually restores the values.

## G. What is not built yet

- **Activity history** (who changed what, when) is not recorded; the runs and the report are the audit trail today.
- **Project-level CRS and unit overrides** are not applied to every calculator yet.
- There is no sync, no account and no server, by design. Backup files are the way data leaves this browser.

## Workflows on discipline pages

19. In the left menu, click the name of a discipline (for example `Levelling and heights`). Its page opens with a breadcrumb
    (`Core Surveying / Levelling and heights`), one line about the discipline, a **Workflows** section and its **Calculators**.
    Clicking the arrow beside the discipline still expands or collapses its calculator list.
20. On the `Traverse computation` page, the card "Traverse: observe, check and adjust" shows its title, description, stage count
    and a **Start** button when nothing is saved. Press **Start**: the workflow panel opens with its stages.
21. Open the `Setting out` page. Three variants are built (with a total station, with GNSS, with a level); any planned
    variant is greyed, marked **Planned**, says "no stages yet" and has no Start button.
22. Mark one stage done in the workflow panel and close it. The card now shows `1 of N` / the percentage and a **Resume** button.
    Reload the page: the card still shows the saved progress, and **Resume** reopens the same panel where you left it.
23. Look at the top bar. It holds only the search box, the **Project · Contract** control and **Settings** — there is no
    **Workflows** button and no Workflows dialog. At 760 px and below the actions fold into **More**, whose sheet holds
    only **Settings**.
24. Type `setting out` in search. The results include the setting-out workflows, each with its discipline shown; clicking one
    opens the `Setting out` discipline page.
25. Progress saved by an earlier version still loads: the keys are the same (`sc.workflow.v1.*`) and no saved data changed.

## Calculator Workflows tab

26. Open any calculator, for example `Traverse`. The tabs read `Calculator | Show working | Workflows` with a number badge
    on Workflows. With the mouse, and with the keyboard (Tab to the tabs, then Left and Right arrows, Home and End), the
    selected tab follows focus and has a visible outline.
27. Narrow the window to 360px: the tabs stay on one line and scroll sideways rather than wrapping.
28. Click the Workflows tab. In-progress workflows come first, then the rest. Each card shows the title, stage count,
    progress when started, and Start, Resume or Review.
29. On `transform-2d` (Transform 2D) the Workflows tab includes "Setting out with a total station"; on `gnss-calibration`
    "Setting out with GNSS"; on `level-book` "Setting out with a level (heights)". A planned variant is greyed, says no
    calculator exists for the method yet, and has no Start button.
30. On `level-book`, the level-book card says "Stage 1 of 3: Book the readings". Press Start: the existing workflow panel
    opens. Mark a stage done there, close it, and the card and badge area reflect the new progress.
31. Back on the Calculator tab with `level-book` preselected as the current stage of an in-progress workflow, press Compute:
    one line appears above the result with the workflow name, the stage and **Mark stage done**. Nothing is marked until
    that button is pressed; pressing it updates the same record the discipline page and the Workflows tab read.
32. Open the discipline page: the progress shown in its Workflows section is the same as the tab's. Progress
    saved by an earlier version still loads.
