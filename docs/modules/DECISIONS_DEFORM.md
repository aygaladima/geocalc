# Decisions (deformation)

Choices the prompt did not fix:

1. **Internet:** available, so the chi-square limits were checked against the NIST table (see sources_DEFORM.md).
2. **Vitest:** this environment had no Vitest, so `npm install -D vitest` was run (dev only; the real project already has it). No runtime dependency was added.
3. **Reference copies:** the working environment had none of the Appendix B files, so angles, parse, matrix, types, helpers and cogo were created word for word.
4. **Stand-in front end:** `src/App.tsx`, `src/shell/Blocks.tsx` and `src/calculators/index.ts` only let this environment show the calculator. Do not merge them.
5. **Columns:** a row has 4 columns (name, E, N, H) or 7 (adds σE, σN, σH). 5 or 6 columns is an error. An empty σ cell in a 7-column row uses the default σ.
6. **Default σ:** one value in the "Default σ" box is used for E, N and H. It is in the same unit as the coordinates.
7. **σ = 0:** allowed in one epoch. If both epochs have σ = 0 for a component, the point gives an error, because the test would divide by zero.
8. **Test model:** E, N and H are treated as uncorrelated and the epochs as independent. T horizontal = (dE/σdE)² + (dN/σdN)². T 3D = T horizontal + T vertical.
9. **Overall flag:** it comes from the 3D test (one joint test at 5 %). The horizontal and vertical flags are shown next to it. Using "any test fails" would raise the false-alarm rate above 5 %.
10. **Significant means** T is strictly greater than the limit.
11. **Confidence:** fixed at 95 %, as the prompt says. No 99 % option.
12. **Point names:** matched exactly (case-sensitive, trimmed). A duplicate name in one epoch is an error.
13. **Direction:** a bearing clockwise from north, 0–360°. It is shown as "–" when the horizontal displacement is exactly zero.
14. **Plot:** vectors start at the epoch-1 position and are multiplied by the user's scale. A blank scale gives an automatic 1/2/5×10ᵏ scale (longest vector about 12 % of the extent). Solid means the horizontal test is significant, dashed means not significant.
15. **Units:** metres or international feet (×0.3048 exact). Results are always in metres.
16. **Display:** displacements use ctx.f (default 3 decimals = mm). Test statistics use 2 decimals and limits use 3.
