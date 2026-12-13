# Validation Matrix

Independent validation of every GeoCalc calculator, one row per calculator.

**Rules applied**
- A row is **pass** only when every mode the calculator offers and every output it produces is asserted against an independent reference. Anything less is **pass (partial)**, with the missing items named.
- Expected values are computed independently: a formula implemented in the test file, or an authoritative external tool (`pyproj`, `GeographicLib`). They are never taken from GeoCalc output.
- Every tolerance below is the exact number used in the test code, and is tied to the display precision of that value.
- **Sources.** Where a published source or an external tool was used it is named. Where only a definition or formula was used, the row says **no published source checked**; no page or equation number is claimed for those rows.
- Unassessed rows are labelled **not yet assessed**. **Not verifiable** is reserved for a row where a reference was attempted and could not be obtained.
- No calculator is marked **expert-reviewed**: that status requires a named qualified human.

## Tool versions and reference script

| Tool | Version |
| --- | --- |
| Python | 3.11.2 |
| pyproj | 3.7.2 |
| PROJ | 9.5.1 |
| GeographicLib | 2.1 |

The reference values are produced by `scripts/validation/crs_reference.py` (CRS and geodesic rows) and `scripts/validation/lsq_reference.py` (least-squares rows). Neither imports GeoCalc. Re-run them to reproduce every number in those rows.

## Minna transformations: exact operations used

| Operation | Method | Parameters | Area | Used in tests |
| --- | --- | --- | --- | --- |
| EPSG:1168 “Minna to WGS 84 (2)” | geocentric translations | dx = −92 m, dy = −93 m, dz = +122 m | Nigeria | Yes |
| EPSG:1754 “Minna to WGS 84 (3)” | 7-parameter position vector | tx −111.92, ty −87.85, tz 114.5, rx 1.875″, ry 0.202″, rz 0.219″, ppm 0.032 | Nigeria onshore south | No — GeoCalc marks it UNVERIFIED |

**What this does and does not prove.** Agreement with pyproj shows that GeoCalc reproduces the EPSG:1168 operation as implemented in PROJ 9.5.1. It does **not** show that EPSG:1168 is appropriate for a particular survey site. EPSG:1168 is a national transformation with a stated accuracy of about 15 m; sub-metre work needs a local transformation derived from common points in the area of interest.

## Summary

| Verdict | Count |
| --- | --- |
| pass | 1 |
| pass (partial) | 22 |
| fail | 0 |
| not verifiable | 0 |
| not yet assessed | 40 |
| **Total** | **63** |

## Assessed calculators

| Calculator | Discipline | Source | Inputs | Expected (independent) | Actual (GeoCalc) | Tolerance (test code) | Not asserted | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| angles | Basics & units | no published source checked — definitional: 1 gon = 0.9°, 1 rad = 180/π°, 6400 mils = 360° | 45 30 15; N 45 30 E; S 20 15 W; 270; −12 30 00; 359 59 59.9 | decimal 45.504167; gon 50.560185; rad 0.7941975; mils 808.96296; −12°30′ → 347.5° | matches | 1e-6 (decimal), 1e-5 (gon), 1e-6 (rad), 0.005 (mils), 5e-8 (DMS) | quadrant bearing and back bearing of row 1; sum and arithmetic-mean rows | pass (partial) |
| units | Basics & units | no published source checked — international foot 0.3048 m, US survey foot 1200/3937 m, acre 4046.8564224 m² | 1000 US survey feet; 10 000 m² | 304.8006096 m; 1000.002 ft; 15.1515 chains; 1 ha; 2.47105 acres | matches | 1e-6 (metre), 1e-5 (foot), 1e-6 (chain), 1e-6 (ha), 1e-6 (acre) | slope mode; yard and link outputs | pass (partial) |
| map-scale | Basics & units | no published source checked — representative fraction 1:n | 1:2500, 84.6 mm, 12.4 cm², 0.025 m over 480 m | 211.5 m; 7750 m²; 1:19200; 0.625 m | matches | 1e-6 (distance), 1e-3 (area), 1e-3 (ratio), 1e-9 (plot distance) | representative-fraction text; hectares | pass (partial) |
| cogo-join-polar | Coordinate geometry | no published source checked — plane trigonometry d = √(ΔE²+ΔN²), bearing = atan2(ΔE,ΔN) | A(1000,1000) → B(1100,1050) | 111.803399 m; 63.434949°; back 243.434949° | matches | 1e-6 (distance), 1e-5 (bearing), 1e-5 (back bearing) | polar mode; ΔE/ΔN, quadrant and quadrant-bearing columns | pass (partial) |
| cogo-intersection | Coordinate geometry | no published source checked — line–line and circle–circle intersection | A(1000,1000) az 45°, B(1100,1000) az 315°; radii 70.711 m | bb (1050,1050); dd (1050,949.9995) and (1050,1050.0005) | matches | 1e-6 (all) | line–circle mode; distances A→P and B→P | pass (partial) |
| cogo-offset | Coordinate geometry | no published source checked — projection and cross product | A(1000,1000), B(1200,1100), P1(1050,1060) | chainage 71.554175; offset 31.304952 left | matches | 1e-6 (all) | chainage-from mode; line length | pass (partial) |
| area-coordinates | Areas & volumes | no published source checked — shoelace formula | 5 boundary points of the example parcel | 15 208.38 m²; 1.520838 ha; 3.758073 acres | matches | 1e-6 (m²), 1e-9 (ha), 1e-6 (acres) | perimeter, point order, cross-product table | pass (partial) |
| area-offsets | Areas & volumes | no published source checked — trapezoidal rule and Simpson's 1/3 rule | h = 10 m, offsets 0, 4.2, 5.8, 6.1, 5.0, 3.3, 0 | trapezoidal 244.000 m²; Simpson 253.333333 m² | matches | 1e-9 (trapezoidal), 1e-6 (Simpson) | offset count; difference | pass (partial) |
| volumes-sections | Areas & volumes | no published source checked — average end area; Simpson's 1/3 rule | areas 0, 12.5, 30.2, 28.4, 9.6 m² at 20 m | end area 1518.00 m³; Simpson 1557.33 m³ | matches | 1e-9 (end area), 0.005 (Simpson) | per-segment table rows | pass (partial) |
| curve-simple | Curves & alignment | no published source checked — T = R tan(Δ/2), L = RΔ, chord = 2R sin(Δ/2), E = R(sec(Δ/2)−1), M = R(1−cos(Δ/2)) | R = 300 m, Δ = 40°, PI 1000, interval 20 m | T 109.191070; L 209.439510; chord 205.212086; E 19.253332; M 18.092214 | matches | 1e-6 (all) | setting-out table; closure checks | pass (partial) |
| curve-vertical | Curves & alignment | no published source checked — y = yPVC + g1x + (g2−g1)x²/(2L); e = \|g1−g2\|L/8 | g1 = 2 %, g2 = −3 %, L = 100 m, PVI 500 / 100 | PVC 450 / 99.000; curve at PVI 99.375; e 0.625 | matches | 1e-6 (all) | PVT, K, station table beyond PVI, turning point | pass (partial) |
| triangle-solver | Triangles & field | no published source checked — sine rule and cosine rule | a = 5, A = 30°, b = 8 (SSA, ambiguous) | B 53.130102°; C 96.869898°; c 9.9282; area 19.856 m² | matches | 1e-4 (C), 1e-4 (c), 1e-4 (area) | SSS/SAS/ASA/AAS modes; second SSA solution; perimeter | pass (partial) |
| tacheometry | Triangles & field | no published source checked — D = Ks cos²θ, V = Ks sinθ cosθ | K = 100, C = 0, s = 1.100, θ = 3°20′ | D 109.628 m; V 6.385 m; RL 106.035 m | matches | 5e-4 (all) | P2/P3 rows; intercept and angle columns | pass (partial) |
| weighted-mean | Adjustment & transformation | no published source checked — weights 1/σ²; standard error 1/√Σw | four observations 152.344–152.351 m, σ 0.003–0.005 | mean 152.34863; standard error 0.00190 | matches | 1e-5 (mean), 1e-5 (standard error) | residuals, s₀, a posteriori standard error | pass (partial) |
| crs-convert | Geodesy & projections | pyproj 3.7.2 (PROJ 9.5.1); EPSG:1168 “Minna to WGS 84 (2)”, geocentric translations dx=−92, dy=−93, dz=+122 m. EPSG:1754 is not tested. | 10 Nigerian cities across Minna West, Mid and East belts, to WGS 84 geographic and to UTM 31N/32N/33N | pyproj values for every point (scripts/validation/crs_reference.py) | matches | 1e-6 (projected), 1e-8° (geographic) | Molodensky method; EPSG:1754 override; convergence and scale columns; EPSG:26331 and EPSG:26332 | pass (partial) |
| utm-wgs84 | Geodesy & projections | pyproj 3.7.2 (PROJ 9.5.1), EPSG:32631/32632/32633 | 10 Nigerian cities from WGS 84 geographic | pyproj eastings and northings for every point | matches | 1e-6 (all) | UTM→lat/lon mode; southern hemisphere; convergence and scale columns | pass (partial) |
| geodesic-vincenty | Geodesy & projections | GeographicLib 2.1, WGS 84 ellipsoid | Geoscience Australia example (−37°57′03.72030″, 144°25′29.52440″ to −37°39′10.15610″, 143°55′35.38390″) | distance 54 972.2711392 m; forward azimuth 306.868159203°; reverse 307.173630629° | matches | 5e-4 (distance), 1e-5° (azimuths), 1e-6° (direct coordinates) | the other six ellipsoids | pass (partial) |
| ellipsoid-params | Geodesy & projections | EPSG:7012 Clarke 1880 (RGS); derived quantities by standard closed forms | latitude 9°04′ | a 6 378 249.145 m; 1/f 293.465; b 6 356 514.86955 m; e² 0.0068035112828; M 6 336 460.393 m; N 6 378 788.012 m | matches | 5e-7 (a, 1/f), 5e-5 (b), 5e-14 (e², e′²), 5e-4 (radii) | the other six ellipsoids; meridian arc | pass (partial) |
| traverse | Traverse | no published source checked — angular misclosure (n−2)·180°, equal angular correction, Bowditch (compass) rule and transit rule | closed loop A–D: angles 90°00′20″, 89°59′40″, 90°00′30″, 90°00′00″, distances 120.000, 80.020, 120.050, 79.985 m, first bearing 45° | misclosure 30″, correction −7.5″, tolerance ±60″; bearings 45°, 135°00′27.5″, 225°00′05″, 315°00′12.5″; ΣΔN −0.0622 m, ΣΔE −0.0168 m, closing error 0.0644 m, 1:6213 | matches | 0.05″ (angular), 1e-7° (bearings), 5e-5 m (linear), 1e-6 m (coordinates), 2 (ratio) | observed and corrected angle columns; plot; working text | pass (partial) |
| level-book | Levelling & heights | no published source checked — rise and fall reduction, height of collimation, closing error, adjustment proportional to distance or set-ups | 7-row booking BM1–BM1 with BS/IS/FS and distances, start and known RL 100.000, c = 12 | RLs 99.724, 100.609, 100.979, 99.854, 100.019, 100.005 m; closing error +5.0 mm; allowable ±6.1 mm at K = 0.260 km; corrections −0.769 to −5.000 mm by distance and −1.667 to −5.000 mm by set-ups | matches | 5e-4 m (levels), 0.05 mm (closing error and allowable), 5e-5 m (corrections), 5e-4 m (sketch) | sketch staff positions; working text; CSV export | pass (partial) |
| curvature-refraction | Levelling & heights | no published source checked — curvature d²/2R with mean Earth radius 6 371 000 m; refraction k × curvature; horizon √(2Rh/(1−k)) | d = 200 m, k = 0.14, h = 1.7 m | curvature 3.139 mm, refraction 0.439 mm, combined 2.700 mm, horizon 5.019 km | matches | 0.005 mm (corrections), 5e-4 km (horizon) | none — every output and the working text are asserted | pass |
| lsq-levelling | Adjustment & transformation | no published source checked — observation equations h_to − h_from = Δh + v, weights 1/σ² with σ² = σ₀² × distance (km); solved independently in scripts/validation/lsq_reference.py | 5 height differences over lines 650–1200 m, one fixed benchmark at 100.000 m, σ = 10 mm per √km | heights A 101.2487, B 100.7665, C 102.8692 m; σ 5.97, 7.37, 6.38 mm; s₀² 0.646; vᵀPv 1.293; residuals −5.26 to −7.50 mm | matches | 5e-5 m (heights and adjusted Δh), 0.005 mm (σ and residuals), 5e-4 (variance factor, redundancy and chi-square bounds) | working text; data-snooping note | pass (partial) |
| lsq-network2d | Adjustment & transformation | no published source checked — linearised distance and azimuth observation equations, weights 1/σ², iterated to below 1 nm; solved independently in scripts/validation/lsq_reference.py | fixed A(1000, 1000) and B(1200, 1000); 4 distances and 2 azimuths with σ = 5 mm and 5″ | P (1100.004555186, 1150.000582211), Q (1280.001942768, 1160.002830336); σE/σN 0.0011/0.0010 and 0.0017/0.0012 m; s₀ 0.283; vᵀPv 0.160; residuals −0.43 to 1.52 mm and −0.12 to 1.21″ | matches | 1e-9 m (coordinates), 5e-5 m (σ and ellipse axes), 1e-6° (ellipse azimuth), 0.005 (residuals), 5e-4 (redundancy and s₀) | network plot; working text | pass (partial) |

## Not yet assessed

These calculators have not been compared with an independent reference. No claim is made about their correctness. They are assessed in the order: traverse, levelling, least squares, GNSS, then the remaining disciplines.

| Calculator | Discipline | Status |
| --- | --- | --- |
| tape-corrections | Triangles & field | not yet assessed |
| transform-2d | Adjustment & transformation | not yet assessed |
| uav-flight-plan | Photogrammetry, UAV & remote sensing | not yet assessed |
| photo-scale-relief | Photogrammetry, UAV & remote sensing | not yet assessed |
| band-indices | Photogrammetry, UAV & remote sensing | not yet assessed |
| dn-reflectance | Photogrammetry, UAV & remote sensing | not yet assessed |
| class-accuracy | Photogrammetry, UAV & remote sensing | not yet assessed |
| world-file | Photogrammetry, UAV & remote sensing | not yet assessed |
| georef-fit | Photogrammetry, UAV & remote sensing | not yet assessed |
| lidar-density | Photogrammetry, UAV & remote sensing | not yet assessed |
| map-accuracy | Photogrammetry, UAV & remote sensing | not yet assessed |
| collinearity | Photogrammetry, UAV & remote sensing | not yet assessed |
| sounding-reduction | Hydrographic surveying | not yet assessed |
| tide-datum | Hydrographic surveying | not yet assessed |
| sound-velocity | Hydrographic surveying | not yet assessed |
| iho-s44 | Hydrographic surveying | not yet assessed |
| cross-line | Hydrographic surveying | not yet assessed |
| sounding-position | Hydrographic surveying | not yet assessed |
| hydro-planning | Hydrographic surveying | not yet assessed |
| dredging-volume | Hydrographic surveying | not yet assessed |
| hydro-fix | Hydrographic surveying | not yet assessed |
| deed-closure | Cadastral, construction & mining | not yet assessed |
| beacon-subdivision | Cadastral, construction & mining | not yet assessed |
| tolerance-check | Cadastral, construction & mining | not yet assessed |
| weisbach | Cadastral, construction & mining | not yet assessed |
| dip-strike | Cadastral, construction & mining | not yet assessed |
| river-discharge | Hydrographic surveying | not yet assessed |
| gnss-atmosphere | GNSS & positioning | not yet assessed |
| astro-azimuth | Astronomy (optional) | not yet assessed |
| deformation | Cadastral, construction & mining | not yet assessed |
| plumb-check | Cadastral, construction & mining | not yet assessed |
| astro-latitude | Astronomy (optional) | not yet assessed |
| gnss-baseline | GNSS & positioning | not yet assessed |
| gnss-loop-closure | GNSS & positioning | not yet assessed |
| gnss-time | GNSS & positioning | not yet assessed |
| gnss-dop | GNSS & positioning | not yet assessed |
| nmea-decoder | GNSS & positioning | not yet assessed |
| gnss-accuracy | GNSS & positioning | not yet assessed |
| gnss-calibration | GNSS & positioning | not yet assessed |
| gnss-network | GNSS & positioning | not yet assessed |

## Defects found

None in the assessed set. No fix was required, so no failing-test-first cycle was triggered.

## Human validation still required

A qualified surveyor or geodesist must review the formulas, conventions and tolerances, and must decide which datum transformation suits each survey site, before GeoCalc is represented as professionally validated.
