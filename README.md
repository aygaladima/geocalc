# GeoCalc

Free, open-source survey calculators for students and working surveyors, starting with Nigeria and open to the world. No account, no server, no tracking: everything runs in your browser and works offline.

**Live website:** https://aygaladima.github.io/geocalc/ (after GitHub Pages is switched on, see below)

**Offline copy:** https://aygaladima.github.io/geocalc/geocalc-offline.html (one file; save it and double-click it, no internet needed). It is also attached to every release.

> **Disclaimer.** GeoCalc is for education and checking. Professional or legal work must be verified by a licensed surveyor. No warranty.

## Use it

* **Online, no sign-up:** open the live website, pick a calculator from the menu (or search "bowditch", "curve", "UTM"), edit the example data, press **Compute**, then **Show working**, **Copy results**, **Export CSV** or **Print or save as PDF**.
* **Download the source:** *Code → Download ZIP*, or `git clone https://github.com/aygaladima/geocalc.git`.
* **Offline copy:** download `geocalc-offline.html` from the latest **Releases** page and double-click it. It is one self-contained file (fonts included).

### Importing data

Every multi-line input has an **Import data…** button. Paste text or choose a file, and GeoCalc detects the separator (comma, semicolon, tab, pipe or spaces), whether the first row is a header, and whether numbers use a decimal comma. Tell it which column is which, check the preview and any empty cells, then press **Use these rows**. Nothing is uploaded: the file is read in your browser.

## What is in it

Every calculator opens pre-filled with a working example.

GeoCalc is organised into four professional domains: **Core Surveying**, **Geodesy, Positioning & Adjustment**, **Specialist Surveying**, and **Data Tools & Project Management**. The menu groups the calculators this way, with Core Surveying open by default and the specialist groups collapsed.

Every calculator shows two independent badges: **implementation** status (`planned`, `experimental`, `beta`, `stable`) and **evidence** status (`source-identified`, `source-checked`, `independently-tested`, `expert-reviewed`). They record what has actually been checked; they are not a professional certification, and no calculator is marked expert-reviewed until a named qualified human reviews it.

| Module | Calculators |
| --- | --- |
| Coordinate geometry | Join & polar (distance, bearing, ΔE/ΔN, quadrant, back bearing); intersections (bearing–bearing, distance–distance, line–circle); chainage and offset |
| Traverse | Closed loop and link traverses from interior angles or bearings; angular misclosure with ±c√n; linear misclosure and 1:n precision; **Bowditch and Transit** adjustment; adjusted coordinates; data import |
| Levelling & heights | Rise & fall and height of collimation with arithmetic checks, ±c√K closing check, error distribution by distance or set-ups; curvature, refraction and horizon; a side-view sketch of the instrument set-ups and staff readings; data import |
| Areas & volumes | Area by coordinates (shoelace with working, self-intersection warning, m² / ha / acres); trapezoidal and Simpson areas; end-area and prismoidal volumes |
| Curves & alignment | Simple circular curve with deflection-angle setting-out table; vertical parabolic curve with levels, K-value and turning point |
| Triangles & field | Triangle solver (SSS, SAS, ASA, AAS, SSA with ambiguous-case warning); tape corrections; stadia tacheometry |
| Adjustment & transformation | Least-squares levelling network and 2D network (distances and azimuths) with residuals, redundancy numbers, chi-square test and 95 % error ellipses; 2D conformal and affine transformation from common points; weighted mean |
| Geodesy & projections | Coordinate conversion between WGS 84, Minna, UTM 31–33N, Nigeria West / Mid / East belts with every parameter shown first; UTM converter for any zone; Vincenty direct and inverse; ellipsoid parameters |
| Basics & units | Angle conversion (DMS, decimal, gon, radians, mils, quadrant); length / area / slope units; map scale and precision ratio |
| GNSS & positioning | Baselines to local ΔE/ΔN/ΔU with precision in ppm; loop and triangle closure; GNSS network adjustment (minimally constrained and constrained) with 95 % error ellipses; DOP and sky plot; site calibration (localisation); expected accuracy; NMEA 0183 decoder with checksums; time scales (UTC, GPS, TAI, Julian date, GPS week); troposphere (Saastamoinen) and ionosphere (Klobuchar) delay |
| Photogrammetry, UAV & remote sensing | UAV flight planning (GSD, footprint, overlaps, photos, flight time, GCPs); photo scale, relief displacement and parallax; collinearity equations; accuracy against checkpoints (NSSDA / ASPRS); georeferencing (affine and polynomial); world files; LiDAR density and swath; spectral indices (NDVI, NDWI, EVI, SAVI); DN to radiance and TOA reflectance; classification accuracy (confusion matrix, kappa) |
| Hydrographic surveying | Sounding reduction to chart datum; tide interpolation and datum conversion; sound velocity (profile, Mackenzie, bar check); IHO S-44 limits; cross-line analysis; transducer position from GNSS with lever arms and attitude; survey line planning; position fixing (range-range, angle intersection, three-point resection with danger circle); dredging volumes; river discharge (velocity-area) |
| Cadastral, construction & mining | Deed bearings and distances to coordinates with Bowditch; plot subdivision and beacon list; tolerance check with editable profiles; plumb and verticality check; deformation monitoring (two epochs, chi-square tests); Weisbach triangle for shaft azimuth transfer; dip and strike |
| Astronomy (optional) | Astronomical azimuth by the hour-angle method; astronomical latitude from a meridian altitude |

### Working through a Project

* A **Project** is the whole undertaking, and a **Contract** is a piece of work within it, such as a contract, assignment or engagement. Each Contract keeps its saved calculations and data files in your browser. Work without a Contract for a quick check, or press **Save** to create a Project and its first Contract. One top-bar control reads **Project · Contract** (or **Projects** when nothing is open): it lists your recent projects, opens the full manager with **Browse projects…**, and the manager has the **Projects**, **Saved inputs** and **Backup and import** tabs. On a Contract screen, **Reopen in calculator** opens a saved calculation's calculator with its saved inputs filled in, without changing the saved calculation.
* **Workflows** are guided checklists of calculators for a traverse, levelling, GNSS, a total station and setting out. Each discipline's page in the left menu lists its own workflows; each stage names the calculator to open and shows its progress; a finished workflow prints a project report. Setting out has its own workflows by method (with a total station, with GNSS, with a level), and a planned variant is shown greyed with no Start button. The top bar holds only the search box, the **Project · Contract** control and **Settings**; search finds workflows with their discipline shown, and every discipline page keeps its **Workflows** section. Every calculator page also has a **Workflows** tab with a count badge: the workflows of its discipline and the workflows with a stage that uses it, with Start, Resume or Review, the stage this calculator serves, and - after a calculation, when this calculator is the current stage of a workflow in progress - one line above the result with a **Mark stage done** button. Nothing is marked automatically. Workflows do not read instrument files or raw formats. Where a stage is only approximate against surveying practice, [`docs/WORKFLOWS.md`](docs/WORKFLOWS.md) says so.
* **About** on any calculator opens a knowledge page: what it needs, what it assumes, the formula and method it uses, the worked example, and the source of each value with its evidence status.
* **Export** gives CSV, text or JSON for any result.

Also: favourites and recent tools, search, light/dark theme that follows your device, settings for decimals and angle format, and an installable offline app (PWA).

### Not built yet

Transition curves, mass haul diagrams, Crandall adjustment, land resection and figure adjustment (the hydrographic tool has a three-point resection), 3D networks, Lambert / Mercator / stereographic projections, and the length-unit setting. See [`docs/PROGRESS.md`](docs/PROGRESS.md) for the full honest list and [`docs/sources.md`](docs/sources.md) for every constant and its source or UNVERIFIED status.

## Run it locally

```bash
npm install
npm run dev        # development server
npm run build      # builds dist/index.html (one self-contained file)
npm run bundle     # build, check it is self-contained, write dist/geocalc-offline.html, print sizes
npm run typecheck  # tsc --noEmit
npm test           # the full suite
```

## Run the tests

```bash
npm test
```

The maths is in plain functions in `src/lib` and `src/domain` (no DOM), so it can be tested without a browser. Tests in `tests/` check textbook-style hand solutions, known values (UTM meridian arc, the Geoscience Australia Vincenty example, EPSG belt origins), round trips to better than 1 mm, noise-free least-squares recovery and edge cases. Every calculator is also opened with its example in a simulated browser.

## Publish on GitHub Pages

1. Settings → Pages → *Build and deployment* → Source: **GitHub Actions**.
2. Push to `main`. The `Deploy to GitHub Pages` workflow tests, builds and publishes `dist/`.
3. To publish the offline file: `git tag v1.0.0 && git push --tags`; the `Release offline copy` workflow attaches `geocalc-offline.html` to a GitHub Release.

## Constants and accuracy

Every ellipsoid, projection and datum parameter is listed with its source and a **VERIFIED / UNVERIFIED** status in [`docs/sources.md`](docs/sources.md). The conversion tool refuses to run with UNVERIFIED parameters unless you tick an explicit override, and prints the parameters beside every result. Minna ↔ WGS 84 shifts are only good to metres.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Licence: [MIT](LICENSE).
