# Decisions for plumb-check

Choices the prompt did not fix.

1. **Working environment was empty** (only the Vite template). Appendix B files were created as reference copies.
2. **Stand-in registry**: `src/calculators/index.ts` exports `CALCULATORS = [...PLUMB_CHECK_CALCULATORS]`.
3. **Stand-in viewer**: `src/App.tsx` and `src/compat/Blocks.tsx` draw any Calculator (inputs, Result tab,
   Show working tab, plot, CSV download). They exist only so `npm run build` serves a usable page.
4. **Vitest was not installed**, so `npm install -D vitest` was run (dev tool only; the app has no new
   runtime dependency). `package.json` was changed by npm, not by hand.
5. **One calculator, two tasks** chosen by a select; hidden fields use `showIf`.
6. **Offset input**: east/north (dx, dy), or along/across an axis. "Along" points along the typed axis
   azimuth; "across" points 90° clockwise from it (to the right).
7. **Tolerance**: ratio 1 : n (limit = H / n) or a distance. A value exactly on the limit passes
   (relative slack of 1e-12 against rounding noise).
8. **Units**: metres or international feet for all typed lengths. Output is always metres.
9. **Tilt task**: α is the elevation above the horizon (negative below), |α| must be under 90°.
   β is the angle between the direction of the sight and the direction of the tilt. i must be 0 or more.
10. **Extra output for tilt**: a rigorous (vector) value to test the small-angle formula, a warning when the
    two differ by more than 1 %, an optional sideways shift at a typed distance, and a sensitivity table.
11. **No built-in standard tolerance** (see sources_PLUMB.md). The default 1 : 1000 is UNVERIFIED.
12. Sign of the tilt error follows the formula (positive for tan α · sin β > 0); the size is what matters.
13. Floating-point noise below 1e-12 is shown as 0 so that "-0.00" never appears.
14. Tests are type-checked with a temporary tsconfig because the template tsconfig includes only `src`.
15. Internet was available. Only the foot definition and the tilt formula (partly) could be checked online.
