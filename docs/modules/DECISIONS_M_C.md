# Decisions for Stage M-c (choices the prompt did not fix)

## Working environment
- The working environment was a bare Vite + React + Tailwind template: no `src/lib`, no calculators, no registry and no Vitest. I created the reference copies of `angles.ts`, `parse.ts`, `matrix.ts`, `cogo.ts`, `types.ts`, `helpers.ts` word for word from Appendix B.
- **Vitest** is required by the stack but was not installed. I ran `npm install -D vitest` (a dev tool, not a run-time dependency). No other package was added. `package.json` and `package-lock.json` therefore changed in this environment only; the real project already has Vitest.
- There was no calculator registry, so I made a **stand-in** `src/calculators/index.ts` (marked as such), plus a small stand-in viewer (`src/standin/Viewer.tsx`) and a replacement `src/App.tsx` so that `npm run build` produces a page you can look at. None of these three are to be merged.
- `tsconfig.json` only type-checks `src` and `vite.config.ts`, so the test file is checked by Vitest only (not by `tsc`). I left tsconfig untouched.
- I had internet, so sources were checked by web search (see `sources_M_C.md`).

## dredging-volume
- The prompt text for this calculator was cut off after "flat bottom at the design depth for". I completed it as follows (all stated on screen and in the working):
  - Template (symmetric): flat bottom of width B at the design depth D; outside the flat bottom the surface rises at 1 V per s H (s is the side slope run per 1 vertical).
  - **Required volume** = material above the design template (bed shallower than template).
  - **Payable volume (maximum)** = material above the over-depth template, which is the design template moved straight down by the allowable over-depth. This convention is marked UNVERIFIED on screen.
  - **Over-depth volume** = payable − required.
  - Volumes between sections by **average end area**, the method named for cross-section surveys in EM 1110-2-1003. End areas are integrated exactly, not sampled.
- Only the surveyed offset range is counted; a check and a warning appear when a section does not reach across the template bottom.
- Slope must be greater than 0 (a vertical wall is not representable by H per V). Design depth must be greater than 0. Over-depth may be 0.
- Rows in any order are grouped by chainage and sorted. Chainage may be written as metres (`1250`) or `1+250`. Two rows with the same chainage and offset are refused. Each row must have exactly three values.
- Negative depths (bed above datum) are allowed and counted as material to remove if above the template.
- The plot shows the section with the largest required area, stretched vertically (up to ×20) so the template can be seen; the stretch factor is printed in the plot title.
- Numbers like `1e999` are refused as "too large" so that Infinity can never reach the screen.
