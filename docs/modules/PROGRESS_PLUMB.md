# Progress: plumb-check

## Works
- Calculator `plumb-check` ("Plumb check (verticality)"), group `Cadastral, construction & mining`.
- Task 1, structure plumb check: height, offset of the top as dx/dy or along/across an axis,
  resultant √(dx²+dy²), azimuth of lean, tilt angle atan(d/H), ratio 1 : n, tolerance as ratio or distance,
  Passes/Fails, plan-view plot with the tolerance circle, working with the user's numbers.
- Task 2, instrument tilt: error ≈ i·tanα·sinβ, largest case (β = 90°), rigorous vector value,
  warning when the small-angle formula drifts over 1 %, optional sideways shift, sensitivity table (CSV).
- Metres or international feet (0.3048 m exact) for typed lengths.
- Plain-sentence errors for every bad or empty input.
- Registered in the stand-in registry; a stand-in page draws the calculator (see MERGE_PLUMB.md).

## Checks at the last run
- `npx tsc --noEmit`: passes. `npx vitest run`: 34 tests pass. `npm run build`: passes.
- Tests also type-check with a temporary tsconfig that includes `tests`.

## UNVERIFIED
- Example tolerance 1 : 1000 (placeholder, not from a standard). Shown on screen.
- Page number of the tilt formula in Schofield and Breach, Engineering Surveying, 6th ed. Shown on screen.

## Remains / limits
- No standard plumb tolerance table is built in on purpose (sources could not be verified).
- The tilt task treats one sight at a time, not the angle between two targets.
- The real project's GROUPS list does not contain this group name; see MERGE_PLUMB.md.
- Real-project test run not possible here: only the stand-in registry exists in this environment.
