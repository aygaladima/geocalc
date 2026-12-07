# Progress, Stage M-a

## Status: complete (both checkpoints done in one run)

## What works (all with tests)
- `sounding-reduction`: reduction to chart datum, missing-tide and drying warnings, CSV table, plot.
- `tide-datum`: two-gauge tide interpolation (fraction or distances, optional lag, extrapolation switch) and datum conversion; plot of the tide curve.
- `sound-velocity`: profile mean and travel times, Mackenzie (1981), bar check, depth correction.
- `iho-s44`: TVU/THU limits (exported pure functions `s44Tvu`, `s44Thu`), pass/fail, tables for all orders and for a depth list.
- `cross-line`: differences, bias, SD (n−1), RMS, max |d|, % within the S-44 limit (optional √2 rule), failing crossings, plot with limit curves.

## UNVERIFIED (also shown on screen where used)
1. S-44 Table 1 values: agree with three published reproductions; primary IHO PDF could not be read here.
2. Mackenzie coefficients: agree with four reproductions and the published check value 1550.744 m/s; paper itself not opened.
3. IHO C-13 citation for the sounding-reduction convention.

## What remains
Nothing in Stage M-a. Stages M-b and M-c are separate prompts.

## Resume point
None. If a later message says "continue", only re-run the three checks.
