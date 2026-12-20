# Decisions for astro-latitude (choices the prompt did not fix)

- Working environment was empty: no angles/parse/matrix/helpers/types/cogo, no registry, no vitest. I created the Appendix B files and
  installed `vitest` as a dev dependency (`npm install -D vitest`). This is the only package added; the real project already has it.
- A stand-in `src/calculators/index.ts` and a small demo UI in `src/App.tsx` exist only so the tool can be seen. Do not merge them.
- Units: observed altitude and declination are angles (parseAngle). Index error, semi-diameter and refraction are typed in plain
  arc-seconds (for example 16′ 05″ = 965).
- Index error means reading minus true value, so it is subtracted. Refraction is subtracted (it raises the apparent altitude).
- Sun: lower limb adds the semi-diameter, upper limb subtracts it. A star ignores the semi-diameter field (hidden on screen).
- Refraction: typed value by default. A checkbox switches to R = 58.3″·tan z′, using the apparent zenith distance after the index
  correction. Shown as UNVERIFIED (secondary sources only). Warns above z′ = 75°, refuses above z′ = 85°.
- Sun parallax is not applied (note shown on screen). Include it in the typed refraction if needed.
- Lower culmination uses φ = h + 90° − δ as the prompt states; it is for a northern observer (note shown).
- Errors: altitude above 90°, corrected altitude below 0° or above 90°, declination beyond ±90°, latitude beyond ±90°, Sun semi-diameter
  of 0 or blank, typed corrections beyond 3600″ (software sanity guards).
- Azimuth convention: body bearing is shown clockwise from north (180° south, 0° north). The strike/dip text in section 6 of the
  prompt does not apply to this calculator.
- Group name "Astronomy (optional)" is not in GROUPS in types.ts; I did not edit GROUPS (Calculator.group is a string).
- Test grid skips points within 1° of the zenith because asin() loses digits there in the test's independent route.
