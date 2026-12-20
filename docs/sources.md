# Sources of constants and formulas

Status **VERIFIED** means the value was checked against a named source during the build; **UNVERIFIED** means it is recalled from the registry but was not re-checked, and the app warns or refuses (conversion tool) accordingly.

## Ellipsoids (`src/lib/geodesy.ts`)

| Ellipsoid | a (m) | 1/f | Source | Status |
| --- | --- | --- | --- | --- |
| WGS 84 | 6378137 | 298.257223563 | NGA TR8350.2; EPSG:7030; PROJ `WGS84` | VERIFIED |
| GRS 1980 | 6378137 | 298.257222101 | Moritz 1980; EPSG:7019 | VERIFIED |
| Clarke 1880 (RGS) | 6378249.145 | 293.465 | EPSG:7012, read from the epsg.io definitions of EPSG:26331, 26391, 26392, 26393 | VERIFIED |
| Clarke 1866 | 6378206.4 | 294.9786982… (from b = 6356583.8) | EPSG:7008 | UNVERIFIED |
| Bessel 1841 | 6377397.155 | 299.1528128 | EPSG:7004 | UNVERIFIED |
| Airy 1830 | 6377563.396 | 299.3249646 | EPSG:7001 | UNVERIFIED |
| International 1924 | 6378388 | 297 | EPSG:7022 | UNVERIFIED |

## Coordinate systems (`src/lib/crs.ts`), retrieved during the 2026 build session

| CRS | Parameters | Source | Status |
| --- | --- | --- | --- |
| EPSG:4326 WGS 84 | geographic | EPSG | VERIFIED |
| EPSG:32631 WGS 84 / UTM 31N | k₀ 0.9996, FE 500000, λ₀ 3°E | epsg.io proj4 `+proj=utm +zone=31 +datum=WGS84` | VERIFIED |
| EPSG:32632, 32633 | UTM zones 32N (9°E), 33N (15°E) | UTM definition (same rule as zone 31) | VERIFIED |
| EPSG:4263 Minna | geographic, Clarke 1880 RGS | EPSG | VERIFIED |
| EPSG:26331 Minna / UTM 31N | `+proj=utm +zone=31 +a=6378249.145 +rf=293.465 +towgs84=-92,-93,122` | epsg.io/26331.proj4 | VERIFIED |
| EPSG:26332 Minna / UTM 32N | same, zone 32 | epsg.io/26332.proj4 | VERIFIED |
| EPSG:26391 Nigeria West Belt | φ₀ 4°, λ₀ 4.5°, k₀ 0.99975, FE 230738.26, FN 0 | epsg.io/26391.proj4 | VERIFIED |
| EPSG:26392 Nigeria Mid Belt | φ₀ 4°, λ₀ 8.5°, k₀ 0.99975, FE 670553.98, FN 0 | epsg.io/26392 (proj4 and WKT) | VERIFIED |
| EPSG:26393 Nigeria East Belt | φ₀ 4°, λ₀ 12.5°, k₀ 0.99975, FE 1110369.7, FN 0 | epsg.io/26393 (proj4 and WKT) | VERIFIED |

Cross-check: Eteje, Oduyebo & Olulade (2018), IJERAT 4(10), DOI 10.31695/IJERAT.2018.3332 gives the same belt central meridians (4°30′, 8°30′, 12°30′E) and false eastings (230738.266, 670553.984, 1110369.702 m).

## Datum transformations

| Transformation | Parameters | Source | Status |
| --- | --- | --- | --- |
| EPSG:1168 Minna to WGS 84 (2), geocentric translations | tx −92, ty −93, tz +122 m | `towgs84` of EPSG:26331/26332/26391/26392 on epsg.io. The "about 15 m" accuracy comes from a secondary summary of the EPSG dataset, not the registry itself. | VERIFIED (parameters); accuracy figure secondary |
| EPSG:1754 Minna to WGS 84 (3), position-vector 7-parameter | tx −111.92, ty −87.85, tz 114.5 m; rx 1.875″, ry 0.202″, rz 0.219″; scale 0.032 ppm | third-party transcription of EPSG v12.029; not checked against the registry | UNVERIFIED |

Note: the EPSG dataset lists many other Minna to WGS 84 transformations for oil-field blocks and offshore areas (for example EPSG:1823 with different translations). Choose the one that matches your area and client.

## Formulas and algorithms

* Transverse Mercator: Karney, C.F.F. (2011), "Transverse Mercator with an accuracy of a few nanometers", J. Geodesy 85, 475–485; Krüger series to order n⁴ (error far below 1 mm within a zone).
* Meridian arc: Krüger rectifying-latitude series, order n⁴. Test value: arc to 45° on WGS 84 = 4 984 944.378 m.
* Vincenty, T. (1975), "Direct and inverse solutions of geodesics on the ellipsoid", Survey Review 23(176). Test: Flinders Peak to Buninyong, Geoscience Australia (GRS 80), 54 972.271 m, azimuth 306°52′05.37″.
* Standard Molodensky: NIMA TR8350.2, 3rd ed., chapter 7.
* Helmert 7-parameter (position vector and coordinate frame): EPSG Guidance Note 7-2, methods 9606 and 9607.
* Least squares, redundancy numbers, data snooping: Ghilani & Wolf, *Adjustment Computations*; chi-square limits for ν ≤ 10 from standard tables, Wilson–Hilferty approximation beyond.
* Rise and fall, collimation, Bowditch, Transit, ±c√n and ±c√K rules: standard textbook methods (for example Schofield & Breach, *Engineering Surveying*; Ghilani & Wolf, *Elementary Surveying*). Tolerance coefficients (c) are user inputs; the app does not assert an official Nigerian tolerance.
* Curvature and refraction: c = (1 − k)d²/2R with k = 1/7 by default, R = 6 371 000 m.
* Units: international foot 0.3048 m (exact); US survey foot 1200/3937 m (exact); acre (international) 4046.8564224 m².

Textbook worked examples are not yet reproduced in the tests (see `docs/PROGRESS.md`); the current tests use hand solutions and published reference values, and say so.


# Modules K to N (added in this release)

Each block below is the source list that came with that part of the build. UNVERIFIED items are also shown as UNVERIFIED on screen.


---

## Part: K  GNSS (K)

## Modules K to N


Status key: VERIFIED = checked against the named source during this build; CITED = standard textbook / standard fact, name given, section number not checked; UNVERIFIED = could not confirm, shown as UNVERIFIED on screen.

### Part K: GNSS & positioning

| Item | Value or rule | Source | Status |
|---|---|---|---|
| WGS 84 ellipsoid | a = 6378137 m, 1/f = 298.257223563 | NGA.STND.0036_1.0.0_WGS84 (8 July 2014) | CITED |
| GRS 80 ellipsoid | a = 6378137 m, 1/f = 298.257222101 | H. Moritz, "Geodetic Reference System 1980", Bulletin Geodesique 54 (1980) | CITED |
| ECEF to east-north-up rotation | R = [[-sin λ, cos λ, 0], [-sin φ cos λ, -sin φ sin λ, cos φ], [cos φ cos λ, cos φ sin λ, sin φ]] | Hofmann-Wellenhof, Lichtenegger & Wasle, GNSS (2008), topocentric coordinates; also checked by hand at the equator and the pole in tests/klmn-gnss.test.ts | CITED (section number not checked) |
| DOP | design matrix rows [-cos el sin az, -cos el cos az, -sin el, 1]; Q = (AᵀA)⁻¹; GDOP = √trace Q | Kaplan & Hegarty, Understanding GPS/GNSS, 3rd ed. (2017); Hofmann-Wellenhof et al. (2008). Hand-solved geometry in the test | CITED |
| Leap seconds | 28 steps of TAI − UTC from 1972-01-01 (10 s) to 2017-01-01 (37 s) | IERS Bulletin C / Leap_Second.dat, https://hpiers.obspm.fr/iers/bul/bulc/Leap_Second.dat ("updated through IERS Bulletin 72, July 2026"; file expires 28 June 2027). Every MJD and value compared in a test | VERIFIED |
| No later leap second | The app assumes none after the last table entry | Shown on screen with "verify at iers.org" | n/a (assumption, stated) |
| GPS epoch | 1980-01-06 00:00:00 UTC | IS-GPS-200 (Navstar GPS space segment / user segment interfaces); GPS week 1024 and 2048 rollover dates used as independent checks in tests | CITED |
| TAI − GPS | 19 s exactly | IS-GPS-200; BIPM definition of TAI | CITED |
| Julian Date | JD = MJD + 2400000.5; MJD 0 = 1858-11-17; MJD 41317 = 1972-01-01 | Standard (IAU / USNO); tested | VERIFIED (tests) |
| Calendar to day-count algorithm | days_from_civil / civil_from_days | H. Hinnant, public-domain date algorithms (own implementation) | CITED |
| 95 % horizontal factor | K95_2D = 2.447746830680816 = √(χ²₀.₉₅, 2 dof) | Existing project constant (src/lib/lsq.ts); χ² 2 dof 95 % = 5.991465 | CITED |
| 95 % vertical factor | 1.96 (exact quantile 1.959964) | Two-sided 95 % normal quantile, any statistics text | CITED |
| Chi-square limits | Computed from the incomplete gamma function (own code). Checked: χ²(97.5 %) = 7.378 (2 dof), 9.348 (3 dof); χ²(2.5 %) = 0.0506 (2 dof) | Standard chi-square tables | VERIFIED (tests) |
| Global test | v'Pv between χ²(2.5 %) and χ²(97.5 %), dof = n − u | Ghilani, Adjustment Computations, 6th ed. (2017) | CITED |
| Error ellipse | semi-axes from eigenvalues of the 2×2 covariance, scaled by K95_2D | Ghilani (2017) | CITED |
| NMEA checksum | XOR of the characters between $ and *, two hex digits | NMEA 0183; the published example $GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47 is checked in a test | CITED |
| NMEA sentence layouts | GGA, RMC, GSA, GSV, VTG, GLL field order | NMEA 0183 as documented in receiver manuals and gpsd's NMEA reference. The standard itself is paid. | CITED |
| NMEA GGA fix quality text | 0 invalid, 1 GPS, 2 DGPS, 3 PPS, 4 RTK fixed, 5 RTK float, 6 estimated, 7 manual, 8 simulation | Commonly published; could not read the paid standard | **UNVERIFIED** |
| Accuracy a mm + b ppm | σ = √(a² + (b·L)²), L in km | Standard receiver-specification form | CITED |
| Minimum observation time | t0 + k·L with user-typed t0, k | Own planning aid, no official source | **UNVERIFIED** |
| Example receiver specifications | The EXAMPLE rows of gnss-accuracy | Invented round numbers for the worked example only; carry no brand | **UNVERIFIED** (labelled EXAMPLE) |
| Loop closure tolerance | Example 10 ppm | User-typed; example only, not an official limit | **UNVERIFIED** (labelled on screen) |
| Calibration scale warning | Warn if |scale − 1| > 0.001 | Own heuristic | **UNVERIFIED** (heuristic) |
| Calibration collinearity warning | Warn if perpendicular spread / length < 0.01 | Own heuristic | **UNVERIFIED** (heuristic) |

Not built: `gnss-atmosphere` (optional; see docs/PROGRESS_KLMN.md).


---

## Part: L-a Photogrammetry & remote sensing (part 1)

### Module L

Photogrammetry, UAV & remote sensing. Sources for every formula, constant and standard used, with the verification status.
"Verified" means I read the value in the named source or in at least two independent secondary sources on the web on 5 December 2026.
Anything not verified is marked **UNVERIFIED**.

#### Stage L-a

| Used in | Item | Value / formula | Source | Status |
|---|---|---|---|---|
| uav-flight-plan | Pinhole GSD, footprint | GSD = H·pixel pitch / f; footprint = H·sensor size / f | Wolf, Dewitt & Wilkinson (2014), *Elements of Photogrammetry with Applications in GIS*, 4th ed., McGraw-Hill, sections 6-2 to 6-4 (scale f/H); project planning in chapter 18 | Verified (section titles checked in the published table of contents; the formula is the scale relation itself) |
| uav-flight-plan | Photo base, line spacing | base = footprint_along × (1 − forward); spacing = footprint_across × (1 − side) | Standard definition of overlap (Wolf et al. 2014, ch. 18) | Verified (definition) |
| uav-flight-plan | Photo and strip count | ceil((extent − footprint)/step) + 1 | My own counting rule so that the area is fully covered; stated in the working and in DECISIONS_L.md | Not a published constant |
| uav-flight-plan | 2 s trigger warning | warn if interval < 2 s | Rule stated in the build prompt, not a standard. It is a hint only, not a limit | Not a standard; shown as "check your camera can trigger this fast" |
| photo-scale-relief | Photo scale | S = f/H (flat); S = f/(H − h) (terrain) | Wolf et al. (2014), sections 6-3 and 6-4 | Verified |
| photo-scale-relief | Relief displacement | d = r·h/H, h = d·H/r | Wolf et al. (2014), section 6-8 | Verified (section title); formula derived from the collinearity of a vertical photo and tested by round trip |
| photo-scale-relief | Parallax height | h = H·dp/(p_base + dp) | Wolf et al. (2014), sections 8-7 and 8-8 (simplified equation for heights of objects). Also derived from p = B·f/(H − h) | Verified (section title); round trip tested |
| photo-scale-relief | Elevation from parallax | h = H − B·f/p | Wolf et al. (2014), sections 8-6 and 8-7 | Verified (section title); round trip tested |
| band-indices | NDVI | (NIR − Red)/(NIR + Red) | Rouse, Haas, Schell & Deering (1974), *Monitoring vegetation systems in the Great Plains with ERTS*, NASA SP-351, pp. 309–317; Tucker (1979), Remote Sensing of Environment 8, 127–150 | Verified (formula, as quoted in secondary sources); original page numbers as recalled |
| band-indices | NDWI | (Green − NIR)/(Green + NIR) | McFeeters (1996), International Journal of Remote Sensing 17(7), 1425–1432 | Verified (formula, secondary sources); original not retrieved |
| band-indices | EVI | 2.5·(NIR − Red)/(NIR + 6·Red − 7.5·Blue + 1); G = 2.5, C1 = 6, C2 = 7.5, L = 1 | Huete, Didan, Miura, Rodriguez, Gao & Ferreira (2002), Remote Sensing of Environment 83, 195–213 | Verified (NASA white paper by Huete and three other sources agree) |
| band-indices | SAVI | (1 + L)(NIR − Red)/(NIR + Red + L); L = 0.5 default; L from 0 to 1 | Huete (1988), Remote Sensing of Environment 25, 295–309, doi 10.1016/0034-4257(88)90106-X | Verified (several sources agree on L = 0, 0.5, 1 meaning) |
| dn-reflectance | Radiance | L = gain·DN + offset | Landsat 7 Science Data Users Handbook (Williams 2004 / NASA), radiance scaling; the user supplies gain and offset from the scene metadata | Verified (form of the equation) |
| dn-reflectance | TOA reflectance | ρ = π·L·d² / (ESUN·cos θs), θs = 90° − sun elevation | Landsat 7 Science Data Users Handbook (NASA); Chander, Markham & Helder (2009) | Verified (equation in several university and agency tutorials quoting the handbook) |
| dn-reflectance | Earth–Sun distance | d = 1 − 0.01672·cos(0.9856·(D − 4)), argument in degrees | Quoted from Achard & D'Souza (1994) and Eva & Lambin (1998) in secondary sources. Variants with 0.016729 or 0.01674 also exist | **Verified in secondary sources only; the primary source was not retrieved.** The screen says so. Cross-check in the tests: d(day 185) ≈ 1.0167 AU, which matches the aphelion distance 1.01671 AU |
| dn-reflectance | Plausible distance range | 0.983 to 1.017 AU (warning only) | Earth perihelion 0.98329 AU and aphelion 1.01671 AU (NASA Earth Fact Sheet) | Verified; the warning uses 0.98 to 1.02 to leave a margin |
| dn-reflectance | Example inputs | gain 1.0591, offset −6.0591, ESUN 1533 | Illustrative example values in the worked example, not built-in constants. The user types their own from the scene metadata. ESUN for a Landsat 7 ETM+ band is listed in the Landsat 7 handbook; published tables differ between versions (for example 1551 and 1533 for band 3 in different tables) | **UNVERIFIED as a real sensor's values.** The calculator has no built-in sensor tables |
| class-accuracy | Overall accuracy, producer's and user's accuracy, omission and commission | n_ii / n; n_ii / column total; n_ii / row total; 1 − accuracy | Congalton & Green (2009), *Assessing the Accuracy of Remotely Sensed Data: Principles and Practices*, 2nd ed., CRC Press, chapter 4–5; Story & Congalton (1986) | Verified (definitions) |
| class-accuracy | Kappa and its large-sample variance | κ = (θ1 − θ2)/(1 − θ2); variance with θ1…θ4 as in the working | Bishop, Fienberg & Holland (1975); Hudson & Ramm (1987); presented by Congalton & Green (2009), chapter 5 | Verified numerically: the test compares the variance with an independent multinomial delta-method calculation (central differences) and they agree to 1e-5. Exact equation number in the book not checked |
| class-accuracy | Test matrix | 4 × 4 matrix, n = 434, overall 73.96 %, κ = 0.6535 | Matrix in the style of the Congalton (1991) example; the results in the test were calculated by hand, not copied from a book | Hand calculation in the test comment; I did not retrieve the published κ to compare |

#### Stage L-b

Not written yet.

#### UNVERIFIED list (Stage L-a)

1. Real ESUN and gain/offset values for any sensor (the calculator does not contain any; the example numbers are illustrative).
2. Primary source of the Earth–Sun distance formula (secondary sources only).
3. Original page numbers for Rouse et al. (1974) and McFeeters (1996), which I quote from memory and secondary sources.
4. Exact equation numbers in Wolf et al. (2014) and Congalton & Green (2009); only chapter and section titles were checked.


---

## Part: L-b1 Photogrammetry & remote sensing (part 2)

### Module L, Stage L-b

Stage L-b1 (world-file, georef-fit, lidar-density). Stage L-b2 sources (NSSDA, ASPRS, collinearity) will be added when that stage is built.

I had internet access while building, but only the world-file convention could be checked against a page I actually opened (item 1). Everything else is listed honestly as "background" or UNVERIFIED.

#### Sources actually checked

1. **Esri world-file format.** Line order A, D, B, E, C, F; x' = A·x + B·y + C, y' = D·x + E·y + F; C and F are the coordinates of the **centre** of the upper-left pixel; E is almost always negative for a north-up image. Checked on the Wikipedia article "World file" (https://en.wikipedia.org/wiki/World_file), which cites Esri, "FAQ: What is the format of the world file used for georeferencing images?" (Esri, 2016-05-05). The original Esri page was not opened directly.
2. **Falkner Island example** (800 × 600 pixels; file lines 32.0, 0.0, 0.0, −32.0, 691200.0, 4576000.0; pixel col 171, row 343 → E 696672, N 4565024). From the same Wikipedia article. Used as a published check in `tests/klmn-photo-b.test.ts`. I also re-computed it by hand (171·32 = 5472; 343·32 = 10976).
3. **Inverse of the world-file transform** (map to pixel): the formula in the same article, re-derived independently as the matrix inverse of [[A, B], [D, E]].

#### Formulas with no empirical constant (no UNVERIFIED value)

4. **Polynomial georeferencing.** E and N are each a polynomial in col, row of total degree n. A polynomial of order n has (n+1)(n+2)/2 terms, so the minimum number of points is 3, 6 and 10 for orders 1, 2 and 3. This is counting, not a published constant. Least squares by Householder QR (`qrLeastSquares`). Background reading (not checked page by page): Mikhail, Bethel & McGlone, *Introduction to Modern Photogrammetry*, Wiley 2001, chapters on least squares and transformations.
5. **RMSE definitions.** RMSE_r = √(Σ(vE² + vN²)/n) (the figure GIS software reports) and σ0 = √(Σv²/r) with r = 2(n − p) (redundancy-based). Standard least-squares definitions; background: Mikhail & Ackermann, *Observations and Least Squares*, 1976.
6. **LiDAR planning geometry.** Swath = 2·H·tan(FOV/2); density = PRR/(speed·swath); average spacing = 1/√density; footprint = H·divergence (small-angle). Plain geometry for a single return, uniform scan, flat ground. Background reading (not checked page by page): Wehr & Lohr (1999), "Airborne laser scanning – an introduction and overview", ISPRS Journal of Photogrammetry and Remote Sensing 54, 68–82. No constant is used.

#### UNVERIFIED list

- None of the Stage L-b1 calculators uses a tabulated constant or a standard limit, so nothing on screen is marked UNVERIFIED in this stage.
- The background references in items 4, 5 and 6 are named for further reading only; I did not check the page numbers. The formulas do not depend on them.


---

## Part: L-b2 Photogrammetry & remote sensing (part 3)

### Module L, Stage L-b

Stage L-b2 only (map-accuracy, collinearity). The sources for Stage L-b1 (world-file, georef-fit, lidar-density) belong to the real L-b1 docs and are not repeated here.

How these were checked: this environment had internet search but could not open the FGDC PDF as text. The NSSDA text was read through search-engine extracts of the same FGDC document and of the NSSDA "Positional Accuracy Handbook" (FGDC, 1999). Items that were not read in a primary document are marked UNVERIFIED below.

#### map-accuracy

| Item | Value | Source | Status |
|---|---|---|---|
| Horizontal 95 % factor when RMSEx = RMSEy | 1.7308 × RMSEr (= 2.4477 / 1.4142) | FGDC-STD-007.3-1998, Geospatial Positioning Accuracy Standards, Part 3: National Standard for Spatial Data Accuracy (NSSDA), chapter 3, Appendix 3-A, Case 1; also the Positional Accuracy Handbook (FGDC, Oct 1999) | Confirmed (extract of the standard text) |
| Vertical 95 % factor | 1.9600 × RMSEz | FGDC-STD-007.3-1998, same document; Positional Accuracy Handbook (1999) | Confirmed |
| Circular 95 % factor on one axis | 2.4477 (Greenwalt and Shultz, 1968, as quoted by NSSDA) | FGDC-STD-007.3-1998 | Confirmed. Also reproduced by the tool's own formula: √(−2 ln 0.05) = 2.447747 |
| Approximation for unequal axes | Accuracy_r ≈ 2.4477 × 0.5 × (RMSEx + RMSEy), valid when RMSEmin / RMSEmax is from 0.6 to 1.0 | FGDC-STD-007.3-1998 | Confirmed |
| Minimum number of checkpoints (NSSDA) | 20 | FGDC-STD-007.3-1998: "A minimum of 20 check points shall be tested" | Confirmed |
| Minimum number of checkpoints (ASPRS) | 30 (Edition 2, 2023 / Version 2, 2024). It was 20 in Edition 1 (2014). | ASPRS Positional Accuracy Standards for Digital Geospatial Data, Edition 2 (approved 23 Aug 2023; Version 2.0, 2024), as summarised in Photogrammetric Engineering & Remote Sensing, Oct 2023 and May 2025, and LIDAR Magazine, 6 Oct 2023 | UNVERIFIED against the primary ASPRS PDF (read only in published summaries that agree with each other) |
| ASPRS Edition 2 drops the 95 % figure; classes are by RMSE (RMSEH ≤ # cm) | statement | same ASPRS summaries | UNVERIFIED against the primary PDF. The 95 % values in this tool are therefore labelled NSSDA, not ASPRS |
| ASPRS Edition 1 (2014) 95 % conversions (1.7308 × RMSEr horizontal, 1.9600 × RMSEz for NVA) | same numbers as NSSDA | ASPRS Positional Accuracy Standards for Digital Geospatial Data, Edition 1, Version 1.0 (2014) | UNVERIFIED (not read in the primary document in this session). The tool does not rely on it |
| "Checkpoints should be at least twice as accurate as the product" | statement in the on-screen note | ASPRS Edition 2 summaries | UNVERIFIED against the primary PDF |
| Class limits in the example class table (0.10 / 0.15, 0.05 / 0.10, 2g / 3g) | example numbers | none. They are invented example limits | UNVERIFIED, and shown as "UNVERIFIED example limit" in the class names on screen. No limits are built in |
| 95 % radius for RMSEmin / RMSEmax below 0.6 | solved numerically by the tool | Own implementation of the radial distribution of independent zero-mean normal errors (the statistics behind the NSSDA 2.4477 factor). It is not a tabulated NSSDA value | UNVERIFIED as a standard value. Marked in the on-screen warning. Tested against an independent 2-D numerical integral |

#### collinearity

| Item | Source | Status |
|---|---|---|
| Collinearity equations x − xp = −f (m11 dX + m12 dY + m13 dZ) / (m31 dX + m32 dY + m33 dZ), y likewise with row 2 | Wolf, P. R., Dewitt, B. A. and Wilkinson, B. E., Elements of Photogrammetry with Applications in GIS, 4th ed., McGraw-Hill, 2014, chapter 11 and Appendix C | The matrix and equations were compared with several lecture notes that follow this textbook. The book itself was not opened. The convention is documented in docs/DECISIONS_L_B.md |
| Rotation matrix M = Rκ·Rφ·Rω with m11 = cosφ cosκ, m12 = sinω sinφ cosκ + cosω sinκ, m13 = −cosω sinφ cosκ + sinω sinκ, m21 = −cosφ sinκ, m22 = −sinω sinφ sinκ + cosω cosκ, m23 = cosω sinφ sinκ + sinω cosκ, m31 = sinφ, m32 = −sinω cosφ, m33 = cosω cosφ | same | The tests check the closed form against the product of the three elementary rotations, and against hand calculations |
| Inverse for known ground elevation (use of Mᵀ) | follows directly from the matrix being orthonormal; same form as in Wolf, Dewitt and Wilkinson, Appendix D | Derived and tested by round trip |

#### UNVERIFIED list (Stage L-b2)

1. The ASPRS minimum of 30 checkpoints and the end of the 95 % figure in Edition 2: read in published summaries only.
2. The ASPRS Edition 1 (2014) numbers: not read in the primary document; not used by the tool.
3. Example class limits in the map-accuracy example: invented, marked UNVERIFIED on screen.
4. The numerically solved 95 % radius used when RMSEmin / RMSEmax is below 0.6: the tool's own method, not a published table.
5. The textbook page numbers for the rotation matrix: the book was not opened. The chapter and appendix are named, but no page number is given.


---

## Part: M-a Hydrographic (sounding, tide, sound velocity, S-44, cross-line)

### Module M, Stage M-a (Hydrographic surveying)

Status words: **checked** = value agrees with the sources named; **UNVERIFIED** = could not be confirmed against the primary document and is labelled so on screen.

#### IHO S-44 (iho-s44, cross-line)
- International Hydrographic Organization, *Standards for Hydrographic Surveys*, S-44, **Edition 6.1.0 (October 2022)**, Table 1 (Edition 6.0.0, 2020, introduced the Exclusive Order; 6.1.0 keeps the values).
- TVU (95 %) = √(a² + (b·d)²). Values used:

| Order | a (m) | b | THU (95 %) |
|---|---|---|---|
| Exclusive | 0.15 | 0.0075 | 1 m |
| Special | 0.25 | 0.0075 | 2 m |
| 1a / 1b | 0.5 | 0.013 | 5 m + 5 % of depth |
| 2 | 1.0 | 0.023 | 20 m + 10 % of depth |

- How checked: the values agree in three independent published reproductions of Table 1 (QPS Qinsy documentation, a bathymetry-methods summary citing Ed. 6.0.0 Table 1, and a multibeam reference citing Ed. 6.1.0) and every value in the prompt matches. A search result confirmed that the IHO PDF is Edition 6.1.0 and describes THU and TVU at the 95 % level. **UNVERIFIED against the primary PDF**: the PDF could not be converted to text in this environment, so the table cells were not read from the IHO file itself. This is shown on screen.
- Orders 1a and 1b share the same TVU and THU values.

#### Mackenzie (1981) (sound-velocity)
- Mackenzie, K. V. (1981), "Nine-term equation for sound speed in the oceans", *J. Acoust. Soc. Am.* 70(3), 807–812, doi:10.1121/1.386920.
- Coefficients (1448.96, 4.591, 5.304e-2, 2.374e-4, 1.340, 1.630e-2, 1.675e-7, 1.025e-2, 7.139e-13) agree in four published reproductions (a Springer chapter, an acoustics technical guidance note, a sonar documentation site, a lecture note). The lecture note quotes the check value 1550.744 m/s for T = 25 °C, S = 35, D = 1000 m; our code gives 1550.7440275 (also written out term by term in the test).
- Validity range from the paper's abstract: temperature −2 to 30 °C, salinity 30 to 40 ppt, depth 0 to 8000 m. Some secondary sources print 2 to 30 °C and 25 to 40 ppt; the abstract wording was used and the calculator warns outside it.
- **UNVERIFIED against the paper itself**: the paper PDF could not be opened (paywalled). This is shown on screen.

#### Sounding-reduction convention (sounding-reduction)
- Depth below surface = reading + draft + squat + settlement − heave; reduced depth = depth below surface − tide; seabed height = −reduced depth. This is the convention given in the prompt. Squat and settlement are typed as positive sinkage. Reference: IHO *Manual on Hydrography*, C-13 (the exact chapter and edition were not looked up). **UNVERIFIED citation**; the arithmetic is the standard "add the transducer's depth below water, subtract the tide" reduction. Shown on screen.

#### Other formulas (no constants involved)
- Layer-thickness-weighted harmonic mean sound speed c = Σh / Σ(h/c), layer speed = mean of the layer's end speeds: standard travel-time averaging; the layer-speed choice is the prompt's rule.
- Bar check: c_true = c_assumed × bar depth / measured depth; depth correction d_true = d_measured × c_true / c_assumed: standard echo-sounder scaling, since depth = c·t/2 with the same travel time t.
- Tide interpolation: linear in time at each gauge, then linear in space; co-tidal lag handling is a documented design choice (docs/DECISIONS_M_A.md).
- Cross-line √2 rule: statistical reasoning (the difference of two independent equal-variance quantities has σ·√2). It is **not** a rule written in S-44, and is therefore an optional checkbox (default off).

#### UNVERIFIED list
1. S-44 Table 1 values against the primary IHO PDF (agree with three secondary reproductions).
2. Mackenzie coefficients against the original paper (agree with four reproductions and a published check value).
3. IHO C-13 citation for the reduction convention.


---

## Part: M-b Hydrographic (sounding position, planning)

### Module M, Stage M-b

Sources for the Stage M-b calculators. Checked on 5 December 2026 by web search (internet was available).
Checkpoint M-b1 covers `sounding-position` and `hydro-planning`. `hydro-fix` (Checkpoint M-b2) is not built yet.

#### sounding-position

| Item | Value or rule | Source | Status |
|---|---|---|---|
| Rotation order from vessel (body) frame to north-east-down | C = Rz(heading) · Ry(pitch) · Rx(roll): yaw about the down axis, then pitch about the new starboard axis, then roll about the new forward axis | Titterton, D. H. and Weston, J. L., *Strapdown Inertial Navigation Technology*, 2nd edition, IET/AIAA, 2004 (Euler-angle direction cosine matrix). The same sequence was seen quoted in the open-access chapter "Fundamentals of GNSS-Aided Inertial Navigation" (InTech, 2012) and in the Wiley excerpt of *Aerospace Navigation Systems* (2016). The exact chapter and equation numbers of Titterton & Weston were not checked. | Sequence verified; chapter number not looked up |
| Sign of heading, roll, pitch | Heading clockwise from north; roll positive starboard down (right-hand rotation about the forward axis); pitch positive bow up (right-hand rotation about the starboard axis) | Standard aerospace body-axes convention in the same references; the project's own sign rules are fixed by the prompt and are tested | Verified |
| Lever arm frame | x starboard, y forward, z down (left-handed as typed); re-labelled to (forward, starboard, down) before rotating | Project convention from the prompt | Project choice |
| Depth below chart datum | depth = measured depth below transducer − transducer height above CD | Plain geometry (no constant) | No constant |

No numeric constants are used in this calculator.

#### hydro-planning

| Item | Value or rule | Source | Status |
|---|---|---|---|
| Swath width on a flat bottom | 2·d·tan(θ/2) | Plain trigonometry | No constant |
| Line spacing for multibeam | Ls = 2·D·tan(θu/2)·(1 − p), p = overlap as a fraction of the useful swath, θu = useful swath angle | *Appl. Sci.* 2023, 13, 10139, "Method of Time Estimation for the Bathymetric Surveys Conducted with a Multi-Beam Echosounder System" (equations 5 to 7). That paper uses overlaps of 10 to 25 %; this tool does NOT fix an overlap, the user types it. | Verified |
| Planning practice (cross lines at right angles, run early as quality control, lines parallel to contours for multibeam, overlap for full ensonification) | Qualitative guidance only | IHO Publication C-13, *Manual on Hydrography*, 1st edition, May 2005 (corrections to Feb 2011), chapter 7 "Hydrographic practice" (the May 2010 chapter PDF was read) | Verified (qualitative) |
| Single-beam ground spacing | ground spacing = map spacing (mm) × scale denominator / 1000, in metres | Unit conversion (1 mm on the map = scale/1000 m on the ground) | No constant |
| Number of lines | 1 if one swath covers the width, else ceil((width − swath) / spacing) + 1 | Defined in the project prompt | Project rule |
| Cross-line spacing ratio | The user types it. The example value 10 is shown on screen as "example, not a standard". | No standard is claimed | Not a standard |
| Usable part of swath (%) | The user types it. The example value 90 is the user's own choice. | No standard is claimed | Not a standard |

#### UNVERIFIED list for Stage M-b1

Nothing in the code is marked UNVERIFIED because no constant, table or standard limit is used.
The following were checked only partly:

- Titterton & Weston chapter and equation numbers (the rotation sequence itself was confirmed in several open sources that cite the book).
- The page numbers inside IHO C-13 chapter 7 (only the chapter was cited).


---

## Part: M-c Hydrographic (dredging)

### Module M, Stage M-c

Hydrographic surveying, Stage M-c (dredging-volume now; river-discharge is added in checkpoint M-c2).

#### dredging-volume

This calculator contains **no physical constants and no standard limits**. It uses geometry and one volume method. Sources:

| Item | Source | Status |
|---|---|---|
| Single-beam cross-section surveys: dredged volumes may be computed with the traditional average-end-area routine (V = (A1 + A2)/2 × L) or from a TIN model | US Army Corps of Engineers, EM 1110-2-1003 *Hydrographic Surveying*, Change 1 (1 Apr 2004), Chapter 11, paragraph f "Volume computations". The text was read through a web search excerpt; the 2013 edition itself was not opened | Verified for the 2004 change text; page number of the 2013 edition UNVERIFIED |
| "Paid allowable overdepth (including side slopes)" is part of the dredging prism; material removed from it is paid, material beyond it is not | USACE / ERDC, ERDC/TN EEDP-04-37, *Overdepth Dredging and Characterization*, June 2007 | Verified (definition only) |
| Average-end-area method in general | Any surveying textbook chapter on earthwork volumes, for example Wolf and Ghilani, *Elementary Surveying* (Pearson). Edition and page were not checked | Page reference UNVERIFIED |
| Exact integration of a piece-wise linear profile against a piece-wise linear template | Basic geometry (area of a trapezoid and of a triangle); no source needed | n/a |

##### UNVERIFIED items for dredging-volume (also shown on screen)

1. **Over-depth template shape.** The calculator moves the whole design template straight down by the allowable over-depth (same bottom width, same side slopes). The ERDC note says only that the allowable overdepth includes the side slopes. Real contracts define the side-slope part differently, so this is a stated convention, marked UNVERIFIED on screen and not taken from one standard.
2. The "ER 1130-2-520" limit of 2 ft of paid allowable overdepth quoted in ERDC/TN EEDP-04-37 is **not used** in the code. Over-depth is a user input.

#### river-discharge

Not built yet (checkpoint M-c2). Items to be sourced then: the "no vertical carries more than 10 % of the total" guide and the minimum number of verticals (ISO 748, or marked UNVERIFIED).


---

## Part: F Hydrographic fixing

### Stage F

(This section is appended to the real `docs/sources.md` at merge.)

#### hydro-fix (checkpoint F-1)

| Item | Where used | Source | Status |
|---|---|---|---|
| Intersection of two circles (a = (r1² − r2² + d²)/(2d), h = √(r1² − a²)) | Range-range | Plane geometry; standard derivation, e.g. any analytic-geometry text. No constant involved. | Verified by hand example (3-4-5) and 300-case round trip |
| Intersection of two lines of position from bearings | Angle intersection | Plane geometry. IHO Manual on Hydrography C-13 (1st ed. 2005, with corrections to Feb 2011), chapter 6, section "Intersection and Resection", describes the same two-bearing intersection. | Verified by hand example and 300-case round trip |
| Tienstra's formula: P = (K_A·A + K_B·B + K_C·C)/(K_A + K_B + K_C), K = 1/(cot(interior angle) − cot(angle at the point)) | Resection | J. M. Tienstra (Delft). Formula text checked against: Porta, J. M. and Thomas, F., "Concise Proof of Tienstra's Formula" (CSIC Digital repository, digital.csic.es/handle/10261/30496), which also shows that oriented (signed) areas make it valid outside the triangle; and the Wikipedia article "Tienstra formula" (which cites Ansermet 1910). The sign convention for anticlockwise triangles used in this code was derived from the oriented-area form and is proved by tests (hand example plus 1500 random trials, both triangle orientations, boat inside and outside). | Verified |
| Angle-of-cut rule of thumb, 30° to 150° | Quality warning, all intersection-type fixes | IHO Manual on Hydrography C-13 (2005), chapter 6: "The simplest rule is that the angle should range between 30° and 150°". I read this passage in a secondary copy of the chapter, not in the official PDF. The tool labels it "rule of thumb, not a standard". | Quoted guidance, not a standard. Please re-check wording in the official PDF at merge. |
| Danger circle (circle through the three stations; a point on it cannot be fixed by resection) | Resection warning | Standard result: a chord subtends equal angles at all points of the same arc (inscribed-angle theorem). Described as the "danger circle" in surveying texts and in Wikipedia "Position resection and intersection". The circle itself is the circumcircle of A, B, C (plane geometry). | Verified (maths) |
| Danger-circle warning distance = 10 % of the circle radius when the user leaves it blank | Resection warning | No published source. Chosen for this tool. | **UNVERIFIED** (design choice, shown on screen as "a rule of thumb") |

#### UNVERIFIED list (Stage F so far)

1. Default danger-circle warning distance of 10 % of the radius (design choice, labelled on screen).
2. The 30°–150° wording was confirmed in a secondary copy of IHO C-13 only (see above).

#### Not yet built (checkpoint F-2)

river-discharge and gnss-atmosphere. Their sources will be added when they are built.


---

## Part: N-a Cadastral and construction

### Stage N-a

Sources for every constant and rule in Stage N-a. Items marked UNVERIFIED are also marked UNVERIFIED in the code and on screen.

Checkpoint N-a1 (deed-closure, beacon-subdivision, tolerance-check).

| Item | Value | Source | Status |
|---|---|---|---|
| International foot | 1 ft = 0.3048 m exactly | International Yard and Pound Agreement (1959); NIST Handbook 44 (2026) Appendix C and NIST SP 811 Appendix B | Verified online 5 Dec 2026 |
| Acre | 1 acre = 43 560 ft² = 4046.8564224 m² (43 560 × 0.3048², exact) | NIST SP 811 Appendix B.9 (square foot 0.09290304 m²) and NIST Handbook 44 Appendix C (1 acre = 43 560 ft², international foot since 1 Jan 2023) | Verified online; the value was also recomputed in a test |
| Hectare | 1 ha = 10 000 m² | SI definition (SI Brochure, non-SI units accepted for use with the SI) | Verified (definition) |
| Compass (Bowditch) rule | correction to each ΔE, ΔN = −(misclosure) × (line length / perimeter) | Ghilani and Wolf, Elementary Surveying: An Introduction to Geomatics (Pearson), chapter "Traverse Computations", "Compass rule (Bowditch)". Also Uren and Price, Surveying for Engineers (Palgrave), traverse adjustment by Bowditch | Formula only; no constant |
| Shoelace (coordinate) area | A = ½ \|Σ (E_i·N_(i+1) − E_(i+1)·N_i)\| | Ghilani and Wolf, Elementary Surveying, "Area by coordinates" | Formula only |
| Quadrilateral area check ½\|AC × BD\| (used only in a test as an independent route) | area of a simple quadrilateral = half the cross product of its diagonals | Standard plane geometry | Formula only |
| Precision ratio | 1 : n = perimeter / closing error | Ghilani and Wolf, Elementary Surveying, "Relative precision / linear misclosure" | Formula only |
| Warning level 1 : 1 000 | worse than 1 : 1 000 gives a warning | Rule of thumb chosen for this tool to catch typing errors. Labelled "not a standard" on screen | NOT A STANDARD (labelled as such) |
| "Exact closure" | closing error under 1 mm | Set by the Stage N-a prompt | Tool convention, not a standard |
| c√n angular rule and c√K levelling rule | limit = c·√n (seconds), limit = c·√K (mm, K in km) | General form used in surveying textbooks (for example Ghilani and Wolf, Elementary Surveying). The constants c are typed by the user | Formula only |
| Example tolerance profile | c = 10″, minimum precision 1 : 5 000, levelling c = 12 mm | Made-up example numbers, chosen to show a pass and a fail | UNVERIFIED. Labelled "EXAMPLE, NOT AN OFFICIAL NIGERIAN LIMIT (UNVERIFIED)" on screen. No official tolerance is built in |

#### UNVERIFIED list (Stage N-a1)

1. The example tolerance profile values (c = 10″, 1 : 5 000, c = 12 mm). They are not an official Nigerian or any other limit.
2. The 1 : 1 000 warning threshold is a rule of thumb, not a standard (it is not a constant taken from a source).

#### Still to come (Stage N-a2)

plumb-check and deformation will add: the instrument-tilt error formula i · tan α · sin β (source to be named) and the chi-square limits at 95 % (3.841, 5.991, 7.815), which will be checked in a test against 1.959964², −2 ln 0.05 and a numeric inverse.


---

## Part: N-b Mining and astronomy

### Stage N-b

Sources and UNVERIFIED list for the Stage N-b calculators. Checkpoint N-b1 covers `weisbach` and `dip-strike`. The astronomy sources are added at checkpoint N-b2.

Research note: sources were looked up on the web on 5 December 2026 (search and page text only). I could not open the printed textbooks, so no textbook page number is claimed. Where only lecture notes were found, that is stated.

#### weisbach

| Item | Value or formula | Source | Status |
|---|---|---|---|
| Sine rule for the Weisbach triangle | sin α = (a / c) sin γ, sin β = (b / c) sin γ | Pure trigonometry (sine rule). Applied to the Weisbach triangle in: MINE 512 Lecture 5/6, "Survey Control Methods in Mining" (lecture notes, Scribd document 749078036); and "Setting Out Underground Works – Underground Surveying Methods" (lecture notes, idoc.pub, document mwl1jpvg9jlj). | Formula verified by the sine rule and by tests. The textbook page is **UNVERIFIED** (no printed textbook was available). |
| Worked check value | γ = 7′34″, distances 2.50 m and 5.77 m, wire separation 3.27 m gives a small angle of 5′47″ | MINE 512 Lecture 5/6 worked example (same notes) | Reproduced in the tests to within 0.5″. |
| Closure of the triangle | α + β + γ = 180° | Plane geometry | Verified. |
| Closure tolerance default 10″ | typed by the user, default 10 | Choice made for this tool | **UNVERIFIED** (not a published standard). Shown on screen as such. |
| Largest γ accepted, 10° | sanity limit | Choice made for this tool | **UNVERIFIED** (a guard against typing the wrong angle, not a published limit). |
| Rule of thumb: γ below 17′ for 7-figure work and below 45′ for 6-figure work | 17′ and 45′ | "Setting Out Underground Works – Underground Surveying Methods" (lecture notes, idoc.pub, mwl1jpvg9jlj) | **UNVERIFIED** against a textbook. Shown on screen as UNVERIFIED. |
| Rule of thumb: the nearer wire should be closer to the instrument than the wire separation c | ratio nearer distance / c at most 1 | Same lecture notes (condition "Sw1 < w1w2") | **UNVERIFIED** against a textbook. Shown on screen as UNVERIFIED. |
| Azimuth transfer relations | Az(A→B) = Az(C→A) + 180° − s·α, with s = +1 if wire B is clockwise of wire A as seen from C | Derived here from plan geometry and checked against coordinates in the tests (every azimuth recovered to 0.001″) | Verified by tests (own derivation, not copied). |

#### dip-strike

| Item | Value or formula | Source | Status |
|---|---|---|---|
| Apparent dip | tan(apparent) = tan(true) · sin(angle between strike and section) | R. W. Allmendinger, N. Cardozo and D. M. Fisher, *Structural Geology Algorithms: Vectors and Tensors*, Cambridge University Press, 2012, ISBN 978-1-107-01200-4, Eq. 1.1 (tan δ sin β = tan α) as shown in the publisher's excerpt. Also S. Dutch, "Find the Apparent Dip of a Plane", University of Wisconsin–Green Bay. | Verified. Dutch's example (36°, 53° gives about 30°) is in the tests. |
| Three-point problem | The plane is fitted as z = a·E + b·N + c. Dip direction is the steepest-descent azimuth, dip = atan(gradient), strike by the right-hand rule | Standard method, as described in the structural geology references above; own implementation using the cross-product normal | Verified by hand calculation and by recovering planes of known strike and dip in the tests. |
| Strike convention | Right-hand rule: dip direction = strike + 90° | Standard geological convention | Verified. |
| Flat-plane tolerance | slope (tan dip) below 1e-9 counts as horizontal (about 0.0002″) | Numerical choice made for this tool | Not a survey constant. Recorded in DECISIONS_N_B.md. |
| Two apparent dips | Solve g · (sin az, cos az) = tan(apparent) for the fall vector g; determinant sin(az₁ − az₂) | Own derivation from the apparent-dip relation above | Verified by round trip in the tests. |

#### astro-azimuth, astro-latitude

Not built yet (checkpoint N-b2).

#### UNVERIFIED list (checkpoint N-b1)

1. Textbook page for the Weisbach sine-rule formulas (the formula itself is the sine rule and is tested).
2. Closure tolerance default of 10″.
3. Largest γ of 10° (a sanity limit).
4. The 17′ and 45′ γ rule of thumb and the "nearer wire closer than c" rule (lecture notes only).


---

## Part: River discharge

### river-discharge

Append this section to the real docs/sources.md.

| Item | Value or rule | Source |
|---|---|---|
| Discharge identity | Q = A x V | ISO 748:2021 (5th ed.), Formula (1) |
| Mid-section method | q_i = v_i d_i (b_i+1 - b_i-1)/2; end verticals use half the adjacent interval | ISO 748:2021, mid-section method; Turnipseed & Sauer (2010), USGS Techniques and Methods 3-A8; the end-vertical rule is as the task brief states |
| Mean-section method | panel area = mean depth x dx, panel velocity = mean of the two verticals | ISO 748:2021, mean-section method (described by Nivus ISO 748 guide); a hydrology text page "Calculating the discharge from current metering data", Fig. 7.18 (author and edition UNVERIFIED) |
| One-point velocity | mean velocity = velocity at 0.6 of the depth | USGS TM 3-A8; Rantz et al. (1982), USGS WSP 2175 vol. 1 |
| Two-point velocity | mean velocity = (v0.2 + v0.8) / 2 | USGS TM 3-A8; Rantz et al. (1982) |
| Segment share | each segment under 5 % of total as far as possible, never over 10 % | ISO 748:2021, clause on number of verticals |
| Minimum verticals | width < 0.5 m: 15; 0.5 to 5 m: 20; over 5 m: 22 | ISO 748:2021 (read in the public sample preview) |
| Edge verticals | depth at the water's edge is additional to the minimum | ISO 748:2021 |

Checked on 5 December 2026 against the public ISO 748:2021 preview text and USGS slide notes.
Clause and section numbers are deliberately not quoted: I could not confirm them.

#### UNVERIFIED

- Exact ISO clause numbers for the rules above (rules verified, numbers not).
- ISO leaves widths of exactly 0.5 m and 5 m open; my boundary choice is a decision, not a source value.
- The 10 % limit is shown on screen as an ISO 748:2021 / USGS guide, not as a legal limit.
- No constants are used beyond the rules above (no coefficients, no tables).


---

## Part: GNSS atmosphere

### gnss-atmosphere

Status: "checked" means the value was compared with at least one published reproduction found online on
5 Dec 2026. "Primary not opened" means the original paper or standard was not read in full.

| Item | Value | Source | Status |
| --- | --- | --- | --- |
| ZHD formula | 0.0022768 · P / (1 − 0.00266 cos 2φ − 0.00028 H_km) | Saastamoinen 1972 (AGU Monogr. 15), coefficient as in Davis et al. 1985, Radio Sci. 20(6); same form in RTKLIB `tropmodel`, OpenGNSSLab tutorial, arXiv 1811.12055 | Checked; primary not opened |
| ZWD formula | 0.002277 · (1255/T_K + 0.05) · e | Saastamoinen 1972; same copies as above | Checked; primary not opened |
| Mapping | 1 / sin(elevation) | Flat-earth simplification, as in RTKLIB (1/cos z) | Checked. Crude below 15° |
| Magnus form | e_s = 6.112 exp(17.62 t/(243.12+t)) hPa | WMO-No. 8 Guide, Annex 4.B (Sonntag 1990); NPL Q&A; R package bigleaf docs | Checked |
| Absolute zero offset | 273.15 K | SI definition of the kelvin scale | Standard |
| Klobuchar algorithm (10 steps) | ψ = 0.0137/(E+0.11) − 0.022; clamp ±0.416; 0.064 cos(λ_I − 1.617); 43200 λ_I; F = 1 + 16 (0.53 − E)³; 5 ns; 50400 s; PER ≥ 72000; 1.57 | IS-GPS-200 section 20.3.3.5.2.5; Klobuchar 1987, IEEE Trans. AES-23(3), 325-331; read via Navipedia "Klobuchar Ionospheric Model" (Sanz Subirana et al. 2011) | Checked; IS-GPS-200 not opened |
| Speed of light | 299 792 458 m/s | SI definition | Standard |
| L1, L2 frequency | 1575.42, 1227.60 MHz (154 and 120 × 10.23) | IS-GPS-200; Navipedia eq. 12 scales delay by (f_L1/f)² | Checked (value from memory plus Navipedia formula) |
| Example Klobuchar α, β | 0.1118E-07 … / 0.1167E+06 … | RTKLIB default `ion_default`, recalled from memory | UNVERIFIED as a real broadcast set. Illustrative only |
| Example weather values | P 957 hPa, 27 °C, 65 % (Abuja) | Plausible values chosen by the author | Illustrative, not measured data |

### UNVERIFIED list

- Example α/β coefficients (see above). They affect only the example, not the model.
- No published numeric Klobuchar test vector was available offline. The tests use three exact hand calculations
  plus an independent re-implementation, not an official vector.
- Primary documents (Saastamoinen 1972, IS-GPS-200) were not opened. This is stated on screen.


---

## Part: Astronomical azimuth

### astro-azimuth

Conventions: azimuth clockwise from true north; hour angle west positive; longitude east positive.

**Constants.** None. The only numbers used are mathematical (π, 360°, 180°) and 3 for the SD flag
(see below). No almanac or ephemeris data is embedded: GHA and declination are typed by the user.

**Sources**
1. U.S. Naval Observatory, Astronomical Applications Dept., "Computing Altitude and Azimuth from
   Greenwich Apparent Sidereal Time", https://aa.usno.navy.mil/faq/alt_az (read 5 Dec 2026).
   Gives `tan A = −sin(LHA) / [tan δ · cos φ − sin φ · cos(LHA)]` with atan2, azimuth from north,
   +360° for negative results, and LHA = GAST − α ± λ (longitude added when east). VERIFIED, this is the
   formula used. `sin a = cos LHA cos δ cos φ + sin δ sin φ` for altitude is from the same page.
2. Meeus, J., *Astronomical Algorithms*, 1991, p. 88–89 (hour angle and azimuth from south). Quoted
   second-hand through the Hour angle article and the Astronomy Answers page; the book itself was not
   opened. Same formula after adding 180° to the azimuth. Cited for context only.
3. Astronomy Answers (van Buitenen), "Phenomena in the Horizontal Coordinate System",
   https://www.aa.quae.nl/en/reken/horizontaal.html. Worked Moon example (52° N, H = −73.5169°,
   δ = 2.9258° gives 78.671° east of south = 101.329° from north) is used as a test (tolerance 0.002°).
   A web page, not a standard: used as a numerical cross-check only.
4. Hour angle definitions (west positive, LHA = GHA + east longitude): same USNO page and the
   Explanatory Supplement to the Astronomical Almanac (1992) p. 724 and 729, seen second-hand only.

**Independent checks in the tests** (no external source needed): hand calculation (φ=30°, δ=30°,
H=60°), body on the meridian (180° / 0°), rising and setting at δ=0 (90° / 270°), δ=+90° gives north,
and a rotation-matrix (vector) route over a grid of 8×8×22 cases agreeing to 1e-8°.

**UNVERIFIED / rule of thumb**
- "Flag a row more than 3 SD from the mean": a rule of thumb, NOT a standard. It is labelled so on screen.
  The 3 is a convention, not sourced from a standard.
- Samuelson's inequality (max deviation ratio (n−1)/√n) is quoted from memory of Samuelson, P. (1968),
  "How Deviant Can You Be?", J. Amer. Statist. Assoc. 63. The citation is UNVERIFIED, but the result is
  tested numerically in the test file (10 rows, ratio 2.846).
- Sources 2 and 4 (printed books) were not opened by the author of this tool; marked second-hand above.


---

## Part: Deformation

### deformation

| Item | Value | Source | Status |
|---|---|---|---|
| Chi-square upper-tail critical value, α = 0.05, 1 df | 3.841 | NIST/SEMATECH e-Handbook of Statistical Methods, section 1.3.6.7.4 "Critical Values of the Chi-Square Distribution", https://www.itl.nist.gov/div898/handbook/eda/section3/eda3674.htm | Verified (fetched 2026) |
| Same, 2 df | 5.991 | same table | Verified |
| Same, 3 df | 7.815 | same table | Verified |
| 1 international foot | 0.3048 m exactly | International yard and pound agreement, 1959 (NIST Handbook 44, Appendix C) | Verified by definition |

Formulas (no constants):
- σd = √(σ1² + σ2²) is the standard law of error propagation for independent quantities.
- Test statistic T = dᵀ Σd⁻¹ d with Σd diagonal. It is compared with χ² (1, 2 or 3 df). This is the usual global congruence / displacement test in deformation analysis. See Caspary, *Concepts of Network and Deformation Analysis* (UNSW, 1987/2000) and Niemeier, *Ausgleichungsrechnung* (de Gruyter, 2nd ed. 2008) for the method.
- The textbooks are cited for the method only. No numbers were taken from them.

Independent check: tests/klmn-deformation.test.ts integrates the chi-square density numerically to confirm each limit is the 95 % point.

UNVERIFIED items: none.


---

## Part: Plumb check

### plumb-check

Sources for every constant and formula used by the plumb-check calculator.

| Item | Value / formula | Source | Status |
|---|---|---|---|
| International foot | 1 ft = 0.3048 m exactly | NIST SP 811, Guide to the SI, Appendix B (conversion factors); NIST "U.S. Survey Foot" page. Defined 1 July 1959 (international yard = 0.9144 m). Retrieved online 5 Dec 2026. | Verified |
| Arc-second | 1″ = π / 648000 rad | Definition (1° = π/180 rad, 1° = 3600″). No source needed. | Verified |
| Resultant, azimuth, tilt, ratio | d = √(dx² + dy²); azimuth = atan2(dx, dy); tilt = atan(d / H); n = H / d | Plane geometry (definitions). | Verified (own derivation, tested by hand example) |
| Along/across to E/N | dE = a·sinA + c·cosA; dN = a·cosA − c·sinA | Plane rotation of axes; "across" defined as 90° clockwise from "along". Own definition. | Verified (round-trip test) |
| Effect of standing-axis tilt | error ≈ i · tan α · sin β (β = sight direction to tilt direction) | W. Schofield and M. Breach, Engineering Surveying, 6th ed. (Butterworth-Heinemann, 2007), chapter 5, section "Effect of non-verticality of the instrument axis": written there as e · cos δ · tan α, with δ the angle between the transit-axis plane and the plane of dislevelment, so δ = 90° − β. | Formula checked against an online excerpt. **Page number UNVERIFIED** (printed book not available). |
| Rigorous tilt error | Vector solution in `tiltErrorExact` | Own derivation (documented in the code). Used only as an independent check of the formula. | Verified (agrees with the formula as i → 0) |
| Example plumb tolerance | 1 : 1000 | NOT from any standard. Placeholder for the worked example only. | **UNVERIFIED** |

#### UNVERIFIED list
1. Example tolerance 1 : 1000. Shown on screen as UNVERIFIED. The user must type the project tolerance.
2. Page number of the tilt formula in Schofield and Breach, 6th ed.

#### Not used on purpose
Published plumb tolerances (for example ACI 117 or BS EN 13670) were NOT built in. The web summaries found
disagree with each other and the standards themselves could not be read, so no standard limit is hard-coded.


---

## Part: Astronomical latitude

### astro-latitude

No almanac data and no ephemeris is embedded. Declination, semi-diameter and refraction are typed by the user.
I had web access only for search results (not the books). Textbook editions and page numbers are therefore UNVERIFIED.

| Item | Value / relation | Source | Status |
|---|---|---|---|
| z = 90° − h | definition of zenith distance | AO Guide, "Coordinate Systems" (aoguide.app/guide/positional-astronomy/coordinate/), eq. 1.2.1 | verified online |
| Upper culmination, body south of zenith | φ = δ + z | same page ("For southern stars: φ = δ + z") and Wikipedia "Culmination" (A = 90° − L + δ) | verified online |
| Upper culmination, body north of zenith | φ = δ − z | same page ("For northern stars: φ = δ − z") | verified online |
| Lower culmination | h = φ + δ − 90°, so φ = h + 90° − δ | AO Guide eq. 1.2.4; Norwegian Astronomy Olympiad notes (IOAA), eq. 11 | verified online |
| General altitude (used in tests) | sin h = sin φ sin δ + cos φ cos δ cos H | AO Guide / Wikipedia (standard spherical astronomy) | verified online |
| Mean refraction | R = 58.3″ · tan z′ (760 mm Hg, 10 °C) | Rounded from 58.294″ in Smart, Text-Book on Spherical Astronomy, as quoted in IJPA vol 3 no 1 (2015) and Rajpub JAM article | UNVERIFIED against the primary textbook edition and page |
| Refraction formula range | good for z′ below about 75° | same secondary papers | UNVERIFIED (secondary source) |
| 1 arc-second | π/648000 rad | definition | exact |
| Refuse limit z′ > 85° for the formula | software guard | own decision | not a physical constant |
| Typed-correction sanity limit 3600″ | software guard | own decision | not a physical constant |

Textbooks to check before publishing (UNVERIFIED, not read by me): W. M. Smart, Text-Book on Spherical Astronomy (Cambridge UP, ch. on refraction and latitude); Mueller, Spherical and Practical Astronomy.

UNVERIFIED shown on screen: the refraction coefficient 58.3″ (shown next to the checkbox, in the table and in the working).
