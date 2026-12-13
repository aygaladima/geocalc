# Validation Matrix

Independent validation of every GeoCalc calculator. One row per calculator.

**Method.** For each calculator the formula, sign convention, units and assumptions are checked against a named source, then results are compared with an independent reference: a formula implemented in the test file itself, or an authoritative external tool. Expected values are never taken from GeoCalc output. Tests live in `tests/validation-domain-a.test.ts` unless a row names another file.

**Tolerances.** Each tolerance is tied to the display precision of the value being compared (for example 0.01 m³ where the result is shown to two decimals) or to a stated arithmetic precision. A tolerance is never widened to make a failing test pass; if a value disagrees beyond display precision, the row is a **fail**.

**Verdicts.**
- **pass** — every mode the calculator offers was compared and agreed.
- **pass (partial modes)** — the modes listed agreed; the named modes were not verified this pass.
- **fail** — a value disagreed beyond tolerance. A failing test is written before any fix.
- **not verifiable** — no independent reference could be produced in this pass.

No calculator is marked **expert-reviewed**: that status requires a named qualified human.

## Summary

| Count | Value |
| --- | --- |
| Calculators in the registry | 63 |
| pass | 9 |
| pass (partial modes) | 5 |
| fail | 0 |
| not verifiable (not yet assessed) | 49 |

## Verified calculators

| Calculator | Discipline | Source | Reference type | Inputs | Expected (independent) | Actual (GeoCalc) | Tolerance | Verdict |
| angles | Basics & units | Definitional: 1 gon = 0.9°, 1 rad = 180/π°, 6400 mils = 360° | independent calculation (test) | 45 30 15; N 45 30 E; S 20 15 W; 270; −12 30 00; 359 59 59.9 | decimal 45.504167; gon 50.560185; rad 0.7941975; mils 808.96296; −12°30′ → WCB 347.5°, back 167.5° | matches | 1e-6 (6–7 dp display) | pass |
| units | Basics & units | International Yard and Pound Agreement 1959 (1 ft = 0.3048 m); Mendenhall Order 1893 (US survey foot = 1200/3937 m); acre = 4046.8564224 m² | independent calculation (test) | 1000 US survey feet; 10 000 m² | 304.8006096 m; 1000.002 ft; 15.1515 chains; 1 ha; 2.47105 acres | matches | 1e-6 | pass (length and area modes; slope not verified) |
| map-scale | Basics & units | Definitional representative fraction 1:n | independent calculation (test) | 1:2500, 84.6 mm, 12.4 cm², 0.025 m over 480 m | 211.5 m; 7750 m²; 1:19200; 0.625 m | matches | 1e-6 | pass |
| cogo-join-polar | Coordinate geometry | Plane trigonometry: d = √(ΔE²+ΔN²), bearing = atan2(ΔE,ΔN) | independent calculation (test) | A(1000,1000) → B(1100,1050) | 111.803399 m; 63.434949°; back 243.434949° | matches | 1e-6 m / 1e-5° | pass (join mode; polar mode not verified) |
| cogo-intersection | Coordinate geometry | Plane trigonometry: line–line and circle–circle intersection | independent calculation (test) | A(1000,1000) az 45°, B(1100,1000) az 315°; radii 70.711 m | bb: (1050,1050); dd: (1050, 949.9995) and (1050, 1050.0005) | matches | 1e-6 m | pass (bb and dd modes; line–circle not verified) |
| cogo-offset | Coordinate geometry | Plane trigonometry: projection and cross product | independent calculation (test) | A(1000,1000), B(1200,1100), P1(1050,1060) | chainage 71.554175; offset 31.304952 left | matches | 1e-6 m | pass (offset mode; chainage-from-mode not verified) |
| area-coordinates | Areas & volumes | Shoelace (Gauss) area formula | independent calculation (test) | 5 boundary points of the example parcel | 15 208.38 m²; 1.520838 ha; 3.758073 acres | matches | 1e-6 m² | pass |
| area-offsets | Areas & volumes | Trapezoidal rule and Simpson's 1/3 rule | independent calculation (test) | h = 10 m, offsets 0, 4.2, 5.8, 6.1, 5.0, 3.3, 0 | trapezoidal 244.000 m²; Simpson 253.333333 m² | matches | 1e-6 m² | pass |
| volumes-sections | Areas & volumes | Average end area; Simpson's 1/3 rule | independent calculation (test) | areas 0, 12.5, 30.2, 28.4, 9.6 m² at 20 m | end area 1518.00 m³; Simpson 1557.33 m³ | matches | 0.01 m³ (2 dp display) | pass |
| curve-simple | Curves & alignment | Circular curve geometry: T = R tan(Δ/2), L = RΔ, chord = 2R sin(Δ/2), E = R(sec(Δ/2)−1), M = R(1−cos(Δ/2)) | independent calculation (test) | R = 300 m, Δ = 40°, PI 1000, interval 20 m | T 109.191070; L 209.439510; chord 205.212086; E 19.253332; M 18.092214 | matches | 1e-6 | pass |
| curve-vertical | Curves & alignment | Parabolic vertical curve: y = yPVC + g1x + (g2−g1)x²/(2L); e = \|g1−g2\|L/8 | independent calculation (test) | g1 = 2 %, g2 = −3 %, L = 100 m, PVI 500 / 100 | PVC 450 / 99.000; curve at PVI 99.375; e 0.625 | matches | 1e-6 m | pass |
| triangle-solver | Triangles & field | Sine rule and cosine rule | independent calculation (test) | a = 5, A = 30°, b = 8 (SSA, ambiguous) | B = 53.130102°; C = 96.869898°; c = 9.9282; area 19.856 m² | matches | 1e-3 (3–4 dp display) | pass (SSA first solution; SSS/SAS/ASA/AAS and second solution not verified) |
| tacheometry | Triangles & field | Stadia: D = Ks cos²θ, V = Ks sinθ cosθ | independent calculation (test) | K = 100, C = 0, s = 1.100, θ = 3°20′ | D 109.628 m; V 6.385 m; RL 106.035 m | matches | 1e-3 m | pass |
| weighted-mean | Adjustment & transformation | Weighted mean with weights 1/σ²; standard error = 1/√Σw | independent calculation (test) | four observations 152.344–152.351 m with σ 0.003–0.005 | mean 152.34863; standard error 0.00190 | matches | 1e-5 m / 1e-6 m | pass |

## Not yet verified

These calculators have not been compared with an independent reference in this pass. They are **not** marked as validated, and no claim is made about their correctness. Each will be assessed in a later pass, discipline by discipline.

| Calculator | Discipline | Status | Reason |
| --- | --- | --- | --- |
| traverse | Traverse | not verifiable | not yet assessed — no independent reference run this pass |
| level-book | Levelling & heights | not verifiable | not yet assessed — no independent reference run this pass |
| curvature-refraction | Levelling & heights | not verifiable | not yet assessed — no independent reference run this pass |
| tape-corrections | Triangles & field | not verifiable | not yet assessed — no independent reference run this pass |
| lsq-levelling | Adjustment & transformation | not verifiable | not yet assessed — no independent reference run this pass |
| lsq-network2d | Adjustment & transformation | not verifiable | not yet assessed — no independent reference run this pass |
| transform-2d | Adjustment & transformation | not verifiable | not yet assessed — no independent reference run this pass |
| crs-convert | Geodesy & projections | not verifiable | not yet assessed — no independent reference run this pass |
| utm-wgs84 | Geodesy & projections | not verifiable | not yet assessed — no independent reference run this pass |
| geodesic-vincenty | Geodesy & projections | not verifiable | not yet assessed — no independent reference run this pass |
| ellipsoid-params | Geodesy & projections | not verifiable | not yet assessed — no independent reference run this pass |
| uav-flight-plan | Photogrammetry, UAV & remote sensing | not verifiable | not yet assessed — no independent reference run this pass |
| photo-scale-relief | Photogrammetry, UAV & remote sensing | not verifiable | not yet assessed — no independent reference run this pass |
| band-indices | Photogrammetry, UAV & remote sensing | not verifiable | not yet assessed — no independent reference run this pass |
| dn-reflectance | Photogrammetry, UAV & remote sensing | not verifiable | not yet assessed — no independent reference run this pass |
| class-accuracy | Photogrammetry, UAV & remote sensing | not verifiable | not yet assessed — no independent reference run this pass |
| world-file | Photogrammetry, UAV & remote sensing | not verifiable | not yet assessed — no independent reference run this pass |
| georef-fit | Photogrammetry, UAV & remote sensing | not verifiable | not yet assessed — no independent reference run this pass |
| lidar-density | Photogrammetry, UAV & remote sensing | not verifiable | not yet assessed — no independent reference run this pass |
| map-accuracy | Photogrammetry, UAV & remote sensing | not verifiable | not yet assessed — no independent reference run this pass |
| collinearity | Photogrammetry, UAV & remote sensing | not verifiable | not yet assessed — no independent reference run this pass |
| sounding-reduction | Hydrographic surveying | not verifiable | not yet assessed — no independent reference run this pass |
| tide-datum | Hydrographic surveying | not verifiable | not yet assessed — no independent reference run this pass |
| sound-velocity | Hydrographic surveying | not verifiable | not yet assessed — no independent reference run this pass |
| iho-s44 | Hydrographic surveying | not verifiable | not yet assessed — no independent reference run this pass |
| cross-line | Hydrographic surveying | not verifiable | not yet assessed — no independent reference run this pass |
| sounding-position | Hydrographic surveying | not verifiable | not yet assessed — no independent reference run this pass |
| hydro-planning | Hydrographic surveying | not verifiable | not yet assessed — no independent reference run this pass |
| dredging-volume | Hydrographic surveying | not verifiable | not yet assessed — no independent reference run this pass |
| hydro-fix | Hydrographic surveying | not verifiable | not yet assessed — no independent reference run this pass |
| deed-closure | Cadastral, construction & mining | not verifiable | not yet assessed — no independent reference run this pass |
| beacon-subdivision | Cadastral, construction & mining | not verifiable | not yet assessed — no independent reference run this pass |
| tolerance-check | Cadastral, construction & mining | not verifiable | not yet assessed — no independent reference run this pass |
| weisbach | Cadastral, construction & mining | not verifiable | not yet assessed — no independent reference run this pass |
| dip-strike | Cadastral, construction & mining | not verifiable | not yet assessed — no independent reference run this pass |
| river-discharge | Hydrographic surveying | not verifiable | not yet assessed — no independent reference run this pass |
| gnss-atmosphere | GNSS & positioning | not verifiable | not yet assessed — no independent reference run this pass |
| astro-azimuth | Astronomy (optional) | not verifiable | not yet assessed — no independent reference run this pass |
| deformation | Cadastral, construction & mining | not verifiable | not yet assessed — no independent reference run this pass |
| plumb-check | Cadastral, construction & mining | not verifiable | not yet assessed — no independent reference run this pass |
| astro-latitude | Astronomy (optional) | not verifiable | not yet assessed — no independent reference run this pass |
| gnss-baseline | GNSS & positioning | not verifiable | not yet assessed — no independent reference run this pass |
| gnss-loop-closure | GNSS & positioning | not verifiable | not yet assessed — no independent reference run this pass |
| gnss-time | GNSS & positioning | not verifiable | not yet assessed — no independent reference run this pass |
| gnss-dop | GNSS & positioning | not verifiable | not yet assessed — no independent reference run this pass |
| nmea-decoder | GNSS & positioning | not verifiable | not yet assessed — no independent reference run this pass |
| gnss-accuracy | GNSS & positioning | not verifiable | not yet assessed — no independent reference run this pass |
| gnss-calibration | GNSS & positioning | not verifiable | not yet assessed — no independent reference run this pass |
| gnss-network | GNSS & positioning | not verifiable | not yet assessed — no independent reference run this pass |

## Defects found

None in the verified set. No fix was required, so no failing-test-first cycle was triggered.

## Human validation still required

A qualified surveyor or geodesist must review the formulas, conventions and tolerances used here before GeoCalc is represented as professionally validated.
