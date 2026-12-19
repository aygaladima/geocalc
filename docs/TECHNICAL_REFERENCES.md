# Technical references

Every source behind a GeoCalc value, and exactly how far each one was checked. This document is deliberately narrower than [`sources.md`](sources.md): `sources.md` lists each constant with its VERIFIED or UNVERIFIED status, while this one records **what was actually opened during the 2.0 build** and what was taken from it.

**Rule.** A page, slide or equation number is claimed only for a source that was fetched. A source that was named but not opened says so, and no value in GeoCalc depends on it.

## 1. Sources opened

| Source | What was opened | What was taken from it | Status |
| --- | --- | --- | --- |
| WSDOT, *Traversing — Computations* (agency webinar deck, `wsdot.wa.gov/publications/fulltext/design/Webinar/5_2011/Lecture-traverse-comps.pptx`) | Chunk 0 | The "Co-ordinate Computations" table, confirmed exactly | **Checked.** The slide number could not be verified, so none is cited |
| Vincenty, T. (1975), *Direct and inverse solutions of geodesics on the ellipsoid with application of nested equations*, NGA `inverse.pdf` | Chunk 0 | Equations (1)–(23) | **Checked.** The worked example was not fetched, so no published Vincenty example is claimed |
| GDA2020 Technical Manual v1.8 | Chunks 0 and 8 | GDA2020 = ITRF2014 at epoch 2020.0, on GRS80 | **Checked.** It does not contain the Flinders Peak–Buninyong example |
| GDA Technical Manual (2002) / Deakin, Mt Gambier (PDF) | Search snippet only | Buninyong–Flinders Peak azimuth 127°10′23.097″ and distance 54 972.161 m | **Not checked.** A snippet is not a page. A secondary source quotes 54 972.271 m for the same line, so the published example is recorded as not checked |
| Mahun, surveying and levelling text, Chapter E | Page 3 | Examples E-1, E-3, E-4 and Table E-3, confirmed exactly: A 827.642 / 827.626, TP1 818.115 / 818.101, B 815.798 / 815.775, BM Q 820.120, distance 1100 ft, misclosure −0.09 ft | **Checked** |
| Mahun, Chapter D | Chunk 0 | An 8-observation levelling circuit, degrees of freedom 6, standard error of the mean ±0.028 | **Checked but unused.** The benchmark heights were not fetched, so the example is not used as a fixture |
| Mahun, Traverse Chapter I | Fetched in full, 2026-12-15 | A loop traverse A (500.00 N, 2000.00 E): AB S 68°05′35″W 472.68, BC N 19°46′00″W 216.13, CD N 45°55′20″E 276.52, DA S 54°59′15″E 382.24; perimeter 1347.57; misclosures +0.083 and +0.075. A link traverse Q (2600.480, 1391.670) to T (2713.835, 1727.740); misclosures +0.555 and −0.070. Compass Rule corrections | **Checked.** Recorded as a candidate fixture; not yet wired into a test |
| Geoscience Australia, Vincenty calculator page | The page | Nothing | **Not cited.** It is a calculator, not a published value |

## 2. Sources named but not opened

| Source | Why it matters | Status |
| --- | --- | --- |
| Diaz, traverse computation deck | It was cited for a traverse value in an earlier draft | **Never fetched.** The citation was removed in `85a73ff`; no value depends on it |
| Wolf and Ghilani, adjustment text | Standard reference for least squares | **Not accessible from this environment.** Named as not used |
| Titterton and Weston, inertial navigation text | Reference for inertial methods | **Not accessible from this environment.** Named as not used |
| NGA TR8350.2, EPSG dataset, Moritz (1980) | The ellipsoid parameters listed in [`sources.md`](sources.md) | **Not re-opened in the 2.0 build.** They are recorded there with the status given when they were checked; this build did not re-verify them |

## 3. Software used as an independent reference

Expected values are never taken from GeoCalc output. Where a value is not computed by a formula written in the test, it comes from one of these tools.

| Tool | Version | Used for |
| --- | --- | --- |
| pyproj | 3.7.2 | EPSG:1168, EPSG:1754, UTM zones and Minna belt reference values |
| PROJ | 9.5.1 | The transformation grid behind pyproj |
| EPSG dataset | 11.022 | Parameter definitions resolved by pyproj |
| GeographicLib | 2.1 | Vincenty direct and inverse reference values for the Flinders Peak–Buninyong line |
| Python | 3.11.2 | Running the reference scripts. pyproj 3.8.0 needs Python 3.12 or later, so 3.7.2 is pinned |

The two reference scripts are `scripts/validation/lsq_reference.py` and `scripts/validation/crs_reference.py`. They are independent of the TypeScript implementation: they do not import it and are not derived from its output.

## 4. Provenance by calculator

A status badge records what has actually been checked. It is not a certification.

| Badge | Count | Meaning |
| --- | --- | --- |
| stable / independently-tested | 5 | `geodesic-vincenty`, `utm-wgs84`, `crs-convert`, `lsq-network2d`, `lsq-levelling`. Each has reference values from a named tool or test, stated in `src/catalogue.ts` |
| beta / source-identified | 58 | Implemented and covered by its example and empty-input tests. The formula source has not been audited line by line |
| expert-reviewed | 0 | Never set by software. It requires a named qualified human, recorded with the date |

## 5. Known gaps in provenance

1. **Per-calculator provenance fields are only partly populated.** CRS override records and activity history were designed in Phase 4 but are not yet filled for every calculator. Until they are, the badge is the only provenance a calculator carries.
2. **58 calculators have no line-by-line source audit.** Their formula is implemented and their example is tested, but no one has compared each line with a published source.
3. **The published Vincenty example is not checked**, because the page containing it was not fetched. The test uses GeographicLib values instead, and says so.
4. **The Mahun traverse example is checked but unused.** It is a good independent fixture for the traverse adjustment and should be wired into a test.
