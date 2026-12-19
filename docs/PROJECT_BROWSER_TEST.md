# Saved projects: browser test checklist

**Status: not run in a real browser.** This sandbox has no browser binary and no browser automation (no Chromium, Firefox or WebKit; `jsdom` only, which has no service worker and no real IndexedDB). Everything below therefore has to be done by hand. Nothing in this file is a claim that the browser behaviour has been verified.

What *is* verified without a browser, and what that does not prove:

| Check | How it was done | What it does not show |
| --- | --- | --- |
| Saved calculator inputs survive a reload of the same in-memory store | `tests/workspace-storage.test.ts`, `tests/indexeddb.test.ts` (jsdom + `fake-indexeddb`) | that a real browser keeps the database after the tab or the browser is closed, or after a crash |
| The offline bundle is one self-contained file | `npm run build`: `dist/index.html` 910.59 kB, the only external URL inside it is React's error-message link; no script, style or font is fetched | that a service worker installs, caches and answers offline in a real browser |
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

## B. Workspace, project and work package (the Workspaces dialog)

7. Press **Workspaces**. **Expected:** a workspace exists (or you can add one), and the panel says that data stays in this browser.
8. Add a project, for example `Browser test`, and a work package under it. **Expected:** both appear in the list.
9. Select the project. **Expected:** the top bar shows `Project: Browser test`.
10. Open a calculator, enter values, press **Compute**. **Expected:** the result appears, and a run is recorded under the open project (check the project's activity or run list if the interface shows one).
   - Then press **Report** next to the project's name. **Expected:** a full-page report opens naming the project and its workspace, listing the runs newest first with date, method, result, warnings and source data, and listing the observation files with their SHA-256. Press **Print or save as PDF**: the print preview must show the report and nothing of the app behind it. Press **Close** (or Escape): the report goes away.
11. Press the project name in the top bar and choose **Archive** on the project. **Expected:** it leaves the active list. Undo it if the interface allows, or create a new one for the rest of the test.

## C. Reload

12. With a project open and a saved calculator input, press **F5** (or reload). **Expected:** the app loads, the open project is still named in the top bar, and the saved inputs are still in the Projects dialog.
13. Close the tab, open a new tab and load the page again. **Expected:** the same.
14. Close the browser completely, reopen it and load the page. **Expected:** the same. This is the step jsdom cannot stand in for.
15. Open the browser's developer tools and look at **Application → IndexedDB** (Chrome) or **Storage → IndexedDB** (Firefox). **Expected:** a database named `geocalc` with the stores `workspaces`, `projects`, `workPackages`, `datasets`, `calculationRuns` and `meta`.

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
- There is no sync, no account and no server, by design. Workspace and project backup files are the way data leaves this browser.
