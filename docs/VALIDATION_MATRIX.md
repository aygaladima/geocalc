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
| pass (partial) | 41 |
| fail | 0 |
| not verifiable | 0 |
| not yet assessed | 21 |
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
| gnss-atmosphere | GNSS & positioning | no published source checked — formulas as recorded in docs/sources_ATMO.md (Saastamoinen 1972, Davis et al. 1985, WMO Magnus form, IS-GPS-200 Klobuchar) | P = 957 hPa, t = 27 °C, RH = 65 %, φ = 9°04′30″, h = 476 m, elevation 35°; ionosphere at φ = 6°27′, λ = 3°24′, azimuth 60°, 13:00 GPS time | ZHD 2.1847 m, ZWD 0.2227 m, ZTD 2.4075 m, mapping 1.7434, slant total 4.1973 m; Klobuchar L1 delay 24.7624 ns = 7.4236 m, L2 12.2262 m | matches | 5e-5 m (zenith and slant delays), 5e-4 hPa (vapour pressures), 5e-4 m (elevation table), 5e-13 s (amplitude), 0.05 s (period) | plots; notes; working text | pass (partial) |
| gnss-baseline | GNSS & positioning | no published source checked — ECEF to east-north-up rotation at the reference station; slope, horizontal distance, azimuth and vertical angle by plane trigonometry | reference station 9.0579° N, 7.4951° E, 476.2 m; three ECEF baseline vectors | ΔE 1250.399936728, ΔN 830.696344070, ΔU 12.403063986 m; slope 1501.236241841 m; azimuth 56°24′07.712″; vertical angle 0°28′24.159″ | matches | 5e-10 m (coordinates and distances), 1e-6° (angles), 0.05 mm and 0.005 ppm (precision) | plan plot; working text | pass (partial) |
| gnss-loop-closure | GNSS & positioning | no published source checked — vector sum around the loop with rows reversed to the loop direction | three baselines P1–P2–P3–P1, the last one entered against the loop | misclosure −0.0011, −0.0038, −0.0029 m; linear 0.0049 m; loop length 16828.349750588 m; closure 0.29 ppm | matches | 5e-5 m (misclosure), 5e-9 m (lengths), 0.005 ppm (closure) | plan plot; note; working text | pass (partial) |
| gnss-time | GNSS & positioning | no published source checked — GPS epoch 1980-01-06, TAI − GPS = 19 s exactly, TAI − UTC = 37 s from the leap-second table in the example | 2026-12-05 14:30:15 UTC, entered in all seven modes (UTC, GPS, TAI, JD, MJD, day of year, GPS week) | GPS time 14:30:33, TAI 14:30:52, JD 2461380.104340, MJD 61379.604340, GPS week 2447, time of week 570633 s, day 6 | matches | 5e-7 d (JD and MJD), 5e-4 s (seconds and time of week), exact for counts and strings | leap-second note; working text | pass (partial) |
| gnss-dop | GNSS & positioning | no published source checked — design matrix [−cos el sin az, −cos el cos az, −sin el, 1] and Q = (AᵀA)⁻¹ | 7 satellites above a 10° mask, one below it | GDOP 2.40, PDOP 2.07, HDOP 1.07, VDOP 1.77, TDOP 1.22; 7 used, R07 below the mask | matches | 0.005 (all DOPs) | sky plot; cofactor matrix in the working text | pass (partial) |
| nmea-decoder | GNSS & positioning | no published source checked — NMEA 0183 checksum (XOR of the characters between $ and *) and ddmm.mmmm coordinate conversion | 9 sentences: GGA, RMC, GLL, VTG, GSA, two GSV, a GGA with a wrong checksum and PGRMM | checksums 4A 5A 6C 33 2D 7F 71 and 7D (given 00); latitude 6.52440000°, longitude 3.37920000°, time 09:27:50.00 | matches | 5e-9° (coordinates), exact for checksums and decoded strings | undecoded-lines table; notes; working text | pass (partial) |
| gnss-accuracy | GNSS & positioning | no published source checked — σ = √(a² + (b·L)²), 95 % horizontal 2.4477σ and vertical 1.96σ, minimum time t₀ + kL (the coefficients are the user's own) | 12 km baseline, 45 min session, five example modes | σh 6.7 to 14.4 mm, σv 7.8 to 20.0 mm; 95 % horizontal 16.4 to 35.3 mm; minimum times 44, 20, 1, 3 and 30 min | matches | 0.05 mm (sigma and 95 % values), 0.5 min (minimum time) | notes; working text | pass (partial) |
| gnss-calibration | GNSS & positioning | no published source checked — four-parameter similarity and plane height model, solved independently in scripts/validation/lsq_reference.py | 5 control points with GNSS grid and local coordinates and heights | scale 1.00011976, rotation 0°07′13.391″, translations −310249.360 m and −884120.539 m; residuals within ±0.009 m; RMS horizontal 0.0082 m | matches | 5e-9 (scale), 5e-6° (rotation), 5e-4 m (translations), 5e-11 (a and b), 5e-5 m (residuals and RMS) | working text | pass (partial) |
| gnss-network | GNSS & positioning | no published source checked — linear ECEF observation equations with fixed stations, solved independently in scripts/validation/lsq_reference.py | 7 baselines between CORS1, CORS2 and P1–P3, σ = 5 mm per component | s₀² 0.435, vᵀPv 5.220, 12 degrees of freedom; P1 (6245488.6907, 822951.9864, 998384.0006) m; σE 2.9 to 3.4 mm | matches | 5e-5 m (coordinates), 5e-7° (latitudes and longitudes), 0.05 mm (precision), 0.005 mm (residuals), 0.005 (chi-square bounds) | network plot; working text; ellipse azimuth (indeterminate when a = b) | pass (partial) |
| uav-flight-plan | Photogrammetry, UAV & remote sensing | no published source checked — GSD = H × pixel pitch / f, footprint = H × sensor size / f, base and spacing from the overlaps, counts by ceiling | 13.2 × 8.8 mm sensor, 5472 × 3648 pixels, f = 8.8 mm, H = 100 m, 80 % forward and 70 % side overlap, 500 × 300 m area, 8 m/s, 15 s turns | pixel pitch 2.412280702 µm, GSD 2.741228070 cm/pixel, footprint 150 × 100 m, base 20 m, spacing 45 m, 21 photos × 5 strips = 105, flight time 310.0 s, 24 GCPs | matches | 5e-10 m (lengths and GSD), 0.05 s (flight time), 5e-9 m (height from GSD) | plot; working text | pass (partial) |
| photo-scale-relief | Photogrammetry, UAV & remote sensing | no published source checked — S = f/H, relief displacement d = r·h/H, parallax height h = H·dp/(p + dp) and Z = H − B·f/p | f = 152 mm, H = 1500 m, h = 300 m, r = 95 mm, d = 3.5625 mm, p = 88 mm, dp = 1.7 mm, B = 800 m | scale 1:9868.4 and 1:7894.7, ground distance 667.105 m, displacement 3.5625 mm, height 45.000 m, object height 28.428 m, elevations 448.889 and 471.038 m | matches | 0.05 (scale denominator), 5e-10 m (distances and heights) | working text | pass (partial) |
| band-indices | Photogrammetry, UAV & remote sensing | no published source checked — NDVI, NDWI, EVI (G = 2.5, C1 = 6, C2 = 7.5, L = 1) and SAVI (L = 0.5) as published | five samples with blue, green, red and NIR reflectance; two more given as DN with a scale of 10 000 | NDVI 0.811550152, NDWI −0.702857143, EVI 0.523940345, SAVI 0.483112183 for the first sample; DN mode gives 0.714285714 for the first | matches | 5e-10 (all indices) | note; working text | pass (partial) |
| dn-reflectance | Photogrammetry, UAV & remote sensing | no published source checked — L = gain × DN + offset and ρ = π L d² / (ESUN cos z), with d = 1 − 0.01672 cos(0.9856(D − 4)) | six DN values 38 to 120, gain 1.0591, offset −6.0591, ESUN 1533, sun elevation 62.4°, day 35 | radiance 34.1867 to 121.0329 W/m²/sr/µm, TOA reflectance 0.0768 to 0.2719, d = 0.98560 AU, cos z = 0.88620 | matches | 5e-10 (radiance), 5e-5 (reflectance), 5e-6 (distance and cosine) | Earth-Sun distance entered directly; notes; working text | pass (partial) |
| class-accuracy | Photogrammetry, UAV & remote sensing | no published source checked — confusion-matrix totals, kappa and its large-sample variance (Congalton & Green 2009 as recorded in the calculator) | 4 × 4 confusion matrix with 434 samples, in both orientations | overall accuracy 73.963133641 %, kappa 0.6535, variance 0.000770, standard error 0.0277, producer and user accuracies per class | matches | 5e-9 (percentages), 5e-5 (kappa and standard error), 5e-7 (variance) | working text | pass (partial) |
| world-file | Photogrammetry, UAV & remote sensing | no published source checked — Esri world-file convention x = A·col + B·row + C, y = D·col + E·row + F | A = 0.05, E = −0.05, upper-left centre (555000, 713500), 6000 × 4000 pixels, forward and reverse | six lines 0.05, 0, 0, −0.05, 555000, 713500; corners at ±0.025 m of the extent; area 60 000 m² | matches | 5e-11 (10-dp lines), 5e-10 (corners and extent), 5e-7 (pixel width) | footprint plot; working text | pass (partial) |
| georef-fit | Photogrammetry, UAV & remote sensing | no published source checked — affine least squares by normal equations, solved again in the test file | 8 control points with pixel and map coordinates | RMSE E 0.0095 m, RMSE N 0.0112 m, horizontal 0.0147 m; coefficients a1 = 0.0500004198, b2 = −0.0500004301 | matches | 5e-5 (RMSE and residuals), 1e-9 (coefficients) | poly1, poly2 and poly3 models; plot; working text | pass (partial) |
| lidar-density | Photogrammetry, UAV & remote sensing | no published source checked — swath = 2H tan(FOV/2), density = PRR / (speed × swath), spacing = 1/√density | H = 120 m, FOV 60°, PRR 240 kHz, 20 m/s, 30 % overlap, 0.5 mrad divergence | swath 138.564064606 m, effective 96.994845224 m, density 86.602540378 and 123.717914826 points/m², spacing 0.107456993 and 0.089904971 m, footprint 0.0600 m | matches | 5e-10 (lengths and densities), 5e-5 (footprint) | swath plot; note; working text | pass (partial) |
| map-accuracy | Photogrammetry, UAV & remote sensing | no published source checked — NSSDA formulas as recorded in the calculator (FGDC-STD-007.3-1998); no published source opened | 12 checkpoints with measured and reference coordinates, GSD 0.03 m, three example class limits | RMSEx 0.038997863, RMSEy 0.044824658, RMSEr 0.059414504, RMSEz 0.063337061; 95 % horizontal 0.102834624 and vertical 0.124140640 | matches | 5e-10 (RMSE and residuals), 5e-4 (ratio), 0.005 (RMSE/GSD) | error plot; notes; working text | pass (partial) |
| collinearity | Photogrammetry, UAV & remote sensing | no published source checked — collinearity equations and M = Rκ·Rφ·Rω in the convention of Wolf, Dewitt & Wilkinson (2014) as recorded in the calculator | f = 152 mm, principal point (0.010, −0.005) mm, camera (336500, 1001800, 1250) m, ω = 1°15′, φ = −0°45′, κ = 92°30′, five ground points | rotation matrix orthonormal to 1.11e-16; image coordinates −61.800674702 / 66.032362144 mm for GCP1; round trip below 1 mm | matches | 5e-9 (matrix), 5e-10 (image coordinates), 5e-7 (round trip) | image-to-ground mode; plot; note; working text | pass (partial) |

## Not yet assessed

These calculators have not been compared with an independent reference. No claim is made about their correctness. They are assessed in the order: traverse, levelling, least squares, GNSS, then the remaining disciplines.

| Calculator | Discipline | Status |
| --- | --- | --- |
| tape-corrections | Triangles & field | not yet assessed |
| transform-2d | Adjustment & transformation | not yet assessed |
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
| astro-azimuth | Astronomy (optional) | not yet assessed |
| deformation | Cadastral, construction & mining | not yet assessed |
| plumb-check | Cadastral, construction & mining | not yet assessed |
| astro-latitude | Astronomy (optional) | not yet assessed |

## Defects found

None in the assessed set. No fix was required, so no failing-test-first cycle was triggered.

## Human validation still required

A qualified surveyor or geodesist must review the formulas, conventions and tolerances, and must decide which datum transformation suits each survey site, before GeoCalc is represented as professionally validated.
