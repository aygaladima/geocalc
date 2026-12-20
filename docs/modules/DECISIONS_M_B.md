# Decisions for Module M, Stage M-b

Every choice the prompt did not fix. Internet was available, so sources were looked up (see `sources_M_B.md`).

## Working environment

1. The working environment was an empty Vite + React + Tailwind template. None of the reference files existed. I created `src/lib/angles.ts`, `parse.ts`, `matrix.ts`, `cogo.ts`, `src/calculators/types.ts` and `helpers.ts` word for word from Appendix B.
2. Vitest was not installed. The prompt names Vitest as the test tool, so I ran `npm install -D vitest` (a dev tool only, no run-time dependency). This is the only change to `package.json`, and npm made it.
3. `tsconfig.json` only includes `src`, so `npx tsc --noEmit` does not check `tests/`. I did not edit it. I checked the tests with a temporary config (extends the project config, includes `src` and `tests`) and it was clean; I then deleted that config.
4. There is no registry in the working environment, so I created a stand-in `src/calculators/index.ts` (marked as a stand-in) that holds `HYDRO_B_CALCULATORS`. I also replaced the template `src/App.tsx` with a small stand-in page (`src/app/Blocks.tsx` draws the result cards, tables with CSV export, checks and plots) so the built site is usable. None of these three files is to be merged into the real project. The CSV import button for `importColumns` is not part of the stand-in page.

## sounding-position

5. **Rotation order.** Yaw about the down axis, then pitch about the new starboard axis, then roll about the new forward axis, written C = Rz(heading) · Ry(pitch) · Rx(roll). This is the standard aerospace 3-2-1 sequence (Titterton & Weston, 2nd ed., 2004). The prompt suggested "yaw about z, then pitch about x, then roll about y" for the vessel frame as typed. That is the same physical sequence once the axis names are mapped.
6. **Left-handed frame.** The frame x starboard, y forward, z down is left-handed. Rotation matrices need a right-handed frame, so the lever arm is re-labelled to (forward, starboard, down) = (y, x, z) before rotating. The inputs are still typed in the order the prompt asked for.
7. **Signs, checked by tests.** Heading 90° maps forward to east. Starboard-down roll φ moves a point z below the antenna sideways by z·sin φ to PORT, so at heading north its east shift is −z·sin φ. The prompt asked me to check the sign, and this is the result. Pitch up (bow up) moves a point below the antenna forward by z·sin θ.
8. **Heave.** A GNSS antenna height can already contain the heave (RTK). Adding the heave again would double count it. I added a checkbox "The antenna height already contains the heave". The example leaves it unticked, so the heave is added to the antenna height. Heave is positive up.
9. **Depth correction.** I defined it as the vertical drop of the transducer below the antenna (the down component of the rotated lever arm). Add it to the depth below the transducer to get the depth below the antenna level. An optional "measured depth below the transducer" gives the depth below chart datum = measured depth − transducer height.
10. **Not included.** The beam tilt from roll and pitch is not applied, because the tool positions the transducer, not the sounding footprint. A note on screen says so.
11. **Attitude limits.** Roll and pitch must be between −90° and +90°; anything else is refused with a plain sentence. Heading is not limited.
12. **Epoch input.** The optional textarea has 8 columns: time, antenna E, antenna N, antenna height, heading, roll, pitch, heave. The output table has the columns the prompt listed (time, heading, roll, pitch, heave, E, N, height). They are the transducer E, N and height.

## hydro-planning

13. **Effective swath.** The prompt lists "swath width" and "effective swath" but does not say how they differ. I added one input, "Usable part of the swath (%)". Effective swath = swath × usable %. Setting it to 100 makes them equal. The example uses 90 and says it is the user's own choice, not a standard.
14. **Overlap** is a percent of the effective swath, as in the 2023 *Applied Sciences* paper.
15. **Line count** follows the prompt: 1 if width ≤ effective swath, else ceil((width − swath)/spacing) + 1. A tolerance of 1e-9 stops floating-point noise from adding a line when the fit is exact.
16. **Line direction.** Lines run along the area length. They are spaced across the width. Line length is the area length with no run-in or run-out. Each line gets one straight pass. There is one turn between neighbouring lines.
17. **Plot and line list.** Lines are drawn evenly spread so that the first and last swath edges touch the area edges (even spacing ≤ nominal spacing). The counts, lengths and times use the nominal spacing, as the prompt asked. The plot draws at most about 150 lines (every k-th line, stated in the plot title). The CSV line list is omitted above 3000 lines.
18. **Single beam.** Treated like a swath of zero width: lines = ceil(width / spacing) + 1, so a line sits on each edge. Main lines run along the length; cross lines run along the width at ratio × main spacing. One extra turn time is counted for the change from main lines to cross lines. The example ratio (10) is labelled "example, not a standard".
19. **Time format.** Times are shown as h:mm:ss. The hours are given as a number as well.

## General

20. No constant, table or standard limit is used in this stage, so nothing is marked UNVERIFIED in code. See `sources_M_B.md` for what was only partly checked.
21. Everything in `src/lib/hydro-b.ts` works in radians and metres, and is about 340 lines, so no split file was needed.
22. Checkpoint M-b2 (`hydro-fix`) is not started.
