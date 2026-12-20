# Decisions: gnss-atmosphere

Choices the prompt did not fix.

1. **Vitest was missing** from the working environment (it only had a bare Vite starter). I ran `npm install -D vitest`
   (v4.1.12, devDependency only). The real project already has Vitest, so nothing to merge here.
2. **Reference copies** of `angles.ts`, `parse.ts`, `matrix.ts`, `cogo.ts`, `types.ts`, `helpers.ts` were created
   word for word from Appendix B because none existed. See MERGE_ATMO.md.
3. **Stand-in host UI**: `src/App.tsx` and `src/calculators/index.ts` are only here so `npm run build` shows the
   calculator. They are not part of the real project; do not merge them. `index.html` title was changed too.
4. **Internet was available.** Constants were checked against published copies (see sources_ATMO.md). The
   primary documents (Saastamoinen 1972, IS-GPS-200 itself) were not opened, and this is stated on screen.
5. **Water-vapour pressure**: Magnus form `e_s = 6.112 exp(17.62 t / (243.12 + t))` hPa (WMO / Sonntag 1990),
   `e = RH/100 · e_s`. RTKLIB uses a different fit (6.108, 17.15, 4684, 38.45); not used.
6. **ZHD coefficient 0.0022768** (Davis et al. 1985 form of Saastamoinen) is used. Some papers print 0.0022767.
   The difference is 4e-5 relative (about 0.1 mm).
7. **Input limits** (plain-sentence errors outside these): pressure 100–1100 hPa, temperature -90 to 70 °C
   (warning outside -45 to 60 °C, the Magnus range), RH 0–100 %, height -500 to 12000 m, troposphere elevation
   above 0° to 90°, ionosphere elevation 0° to 90°, longitude -180° to 360°, GPS time 0 to under 604800 s.
8. **Elevation below 15°** gives a warning note and a failed check, but still calculates.
9. **GPS time** may be seconds or hh:mm:ss; the model uses it modulo 86400 s. Plots use a "scaled" north axis and
   the block title says what 1 unit is.
10. **Klobuchar coefficients** are shown in scientific notation (ctx.f would show 0.000). Fortran `D` exponents
    from RINEX headers are accepted. Example coefficients are the RTKLIB default set (illustrative only).
11. **L2 delay** is shown as an extra line: L1 delay × (1575.42 / 1227.60)² (Navipedia eq. 12).
12. The tests are not covered by the project `tsconfig.json` (it includes only `src`). I type-checked them once
    with a temporary tsconfig; they were clean.
