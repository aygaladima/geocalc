# Progress: Module L (Photogrammetry, UAV & remote sensing)

## Stage L-a: DONE

Calculators in `PHOTO_CALCULATORS` (all with worked example, tests, working tab, plain errors):

| id | title |
|---|---|
| uav-flight-plan | UAV flight plan |
| photo-scale-relief | Photo scale, relief displacement & parallax |
| band-indices | Spectral indices (NDVI, NDWI, EVI, SAVI) |
| dn-reflectance | DN to radiance and TOA reflectance |
| class-accuracy | Classification accuracy (confusion matrix) |

Checks run at the end of the stage: `npx tsc --noEmit`, `npx vitest run` and `npm run build` all pass.

## UNVERIFIED / caveats (also in docs/sources_L.md)

- No sensor tables are built in. The dn-reflectance example uses illustrative gain, offset and ESUN values.
- The Earth–Sun distance formula was confirmed in secondary sources only; the screen says so.
- Equation numbers in Wolf et al. (2014) and Congalton & Green (2009) were not checked (section and chapter titles were).

## Stage L-b: NOT STARTED

To do, in this order: world-file, georef-fit, map-accuracy, lidar-density, collinearity.
Resume point: add the maths to `src/lib/photo.ts` (map accuracy, LiDAR, collinearity) and `src/lib/remote.ts` (polynomial georeferencing, world file); add each calculator to `PHOTO_CALCULATORS` in `src/calculators/photo.ts` only once its tests pass. Constants to confirm online first: NSSDA 1.7308 and 1.9600 (FGDC-STD-007.3-1998), ASPRS Positional Accuracy Standards for Digital Geospatial Data (2014 or the 2023 edition 2), and the Esri world-file format.
