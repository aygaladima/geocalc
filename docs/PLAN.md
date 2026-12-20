# Plan

## Plan of work

```
index.html            entry page
src/lib/              pure maths: angles, parse, units, matrix, lsq, cogo, area, traverse, levelling,
                      curves, triangle, misc, network, transform2d, geodesy, crs
src/calculators/      one data object per calculator + registry (index.ts)
src/ui/               layout pieces: results, plot, dialogs, storage, exporters
tests/                core, geo, calculators (example smoke tests), ui (jsdom)
scripts/bundle.mjs    offline-copy check and copy
docs/                 PLAN, DECISIONS, PROGRESS, sources
.github/workflows/    tests.yml, pages.yml, release.yml
public/               manifest, icon, service worker
```

## Test plan

* Pure functions: hand solutions, published values, round trips (< 1 mm), noise-free least-squares recovery, edge cases.
* Every calculator: opens with its example, no NaN, plain-sentence errors for empty input.
* UI: all calculators open in a simulated browser with a result and no error; bad input shows a row-numbered sentence.

## Constants to verify

See `docs/sources.md`. Outstanding: Clarke 1866, Bessel 1841, Airy 1830, International 1924 values, EPSG:1754 parameters and the published accuracy of EPSG:1168.

## Completeness audit of section 6 (✔ built, ◐ partly, ✖ not yet)

| Module | Status | Notes |
| --- | --- | --- |
| Priority 1 Coordinate geometry | ✔ | join, polar, chain/radiation, intersections, offsets |
| Priority 2 Traverse | ◐ | Bowditch, Transit, ±c√n, 1:n, data import with column mapping; Crandall, omitted measurements, side shots table not built |
| Priority 3 Levelling | ✔ | both methods, checks, ±c√K, distribution; data import |
| Priority 4 Area | ✔ | shoelace with working, warnings, units |
| Priority 5 Transformation | ◐ | TM/UTM/belts, geocentric + Molodensky + 7-param definitions, 2D conformal/affine; estimating Helmert parameters from common points not built |
| Priority 6 Least squares | ◐ | one engine; levelling and 2D (distance + azimuth) networks with chi-square, redundancy, standardised residuals, ellipses; angles/directions, GNSS baselines, 3D, relative ellipses, MDB not built |
| A Basics and units | ◐ | angles, units, scale, precision; accuracy classes not built |
| B COGO | ◐ | joins, intersections, offsets, area by coordinates/trapezoid/Simpson; DMD area, subdivision, parallel lines not built |
| C Traverses | ◐ | see priority 2 |
| D Levelling | ◐ | reduction, curvature/refraction; reciprocal levelling, two-peg, trig heights, cross-sections not built |
| E Triangulation etc. | ◐ | triangle solutions, spherical excess, tape corrections; figure adjustment, resection, intersection from angles not built |
| F Error theory | ◐ | weighted mean, matrix library (Cholesky, QR, inverse), engine; RMSE/CEP, fitting not built |
| G Curves | ◐ | simple curve with setting out, vertical curve; compound, transition, alignment not built |
| H Earthworks | ◐ | end-area and prismoidal volumes; others not built |
| I Total station / tacheometry | ◐ | stadia tacheometry; others not built |
| J Geodesy | ◐ | ellipsoids, TM/UTM, Nigeria belts, Vincenty, Molodensky, Helmert, ECEF; Lambert/Mercator/stereographic, geoid, batch CSV not built |
| K GNSS | ✖ | |
| L Photogrammetry / UAV | ✖ | |
| M Hydrographic | ✖ | |
| N Cadastral, mining, astronomy | ✖ | |

## Extra calculations proposed

Two-peg collimation test, reciprocal levelling, Tienstra resection, DMD area, Crandall adjustment, Helmert parameter estimation from common points, RMSE/CEP, ASPRS accuracy classes.
