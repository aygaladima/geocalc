# Decisions for Stage N-b (things the prompt did not fix)

## Working environment
- The working environment had only the empty Vite template. I created the reference copies of `angles.ts`, `parse.ts`, `matrix.ts`, `cogo.ts`, `types.ts` and `helpers.ts` from Appendix B, word for word.
- Vitest was not installed. The stack requires it, so I ran `npm install -D vitest`. That is the only package added, and it is a test tool only. Nothing is added to the app itself.
- `src/App.tsx` and `src/calculators/index.ts` are stand-ins so you can see the calculators in a browser. They are not for merging.
- `tsconfig.json` only includes `src`, so `npx tsc --noEmit` does not type-check `tests/`. I left that file alone. The tests are run by Vitest, which does not check types.

## weisbach
- Triangle names: wires A and B, c = AB, instrument C near the line AB extended, a = CB, b = CA, γ at C, α at A and β at B. The sine rule gives sin α = (a/c) sin γ and sin β = (b/c) sin γ.
- The sine only gives an acute angle. Because C is almost on the line, the angle opposite the shorter of a and b is taken as acute and the angle opposite the longer one as 180° minus the asin value. If a = b, I refuse the input (the instrument would be beside the wires).
- The "closure" α + β + γ = 180° is a real check of the data. The four measured values a, b, c and γ over-determine a triangle, and the closure shows their inconsistency.
- γ is typed signed: positive if wire B is clockwise (to the right) of wire A as seen from the instrument. This fixes the direction the triangle is turned without a second angle to the wires.
- The reference object is a surface mark with a known azimuth from the surface instrument, and an underground mark whose azimuth is wanted. The reference angle is measured clockwise from the reference object to wire A, at both set-ups.
- The azimuth of the underground line is the azimuth from the underground instrument to the underground reference object.
- Closure tolerance: an input with a default of 10″, a choice made for this tool (UNVERIFIED). With millimetre distances over a 3 m wire separation and γ of about 7′, the closure error is under 1″ (hand estimate: γ·(c + b − a)/c).
- Sanity limit: |γ| of 10° or less. Above that the user probably typed the wrong angle, so the tool refuses. UNVERIFIED (not a published limit).
- Sensitivity rule of thumb: γ below 45′ and nearer wire distance at most c, with 17′ shown for 7-figure work. These come from lecture notes only and are marked UNVERIFIED on screen.
- The plot shows the true-scale plan in local coordinates with wire A at the origin. The triangles are very slender, so the lines look almost straight.

## dip-strike
- Strike is an azimuth from 0° to 360° by the right-hand rule. The quadrant bearing is shown as well. A quadrant strike typed by the user is read as an azimuth, and dip direction = strike + 90°.
- The three-point mode needs exactly 3 points. Points that coincide in plan, or three points collinear in plan (which give a vertical or undefined plane), are refused with a plain sentence.
- Horizontal planes (slope under 1e-9) give dip 0 and a "not defined" strike and dip direction, with a note.
- Apparent dip: the formula uses atan2 so that a 90° dip works. The apparent dip direction is shown as the direction in which the bed descends along the section. A section along the strike gives 0 and no direction.
- Two apparent dips: each is taken as the dip measured toward the typed azimuth. A negative value means the bed rises that way. Dips of 90° or more are refused. Sections that are parallel or opposite (determinant below 1e-6) are refused.
- No `importColumns` on the textareas: they only hold 2 or 3 lines, and I do not know the real project's column role names.
- The smoke test only sees the example mode, so I also test the other two modes of dip-strike with example inputs and with empty input.
