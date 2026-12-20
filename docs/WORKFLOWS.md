# Workflows attached to disciplines

A workflow is a guided checklist of calculators for one recognisable surveying task. It adds no mathematics of its own:
each stage names calculators that already exist and are tested on their own; the workflow only records which stages are
done. Workflows are checklists of calculators and do not read instrument files or raw formats.

## Where a workflow lives

Each workflow has a `home: { domain, discipline, instrument? }` in `src/workflows/definitions.ts`. The discipline must be
one of the catalogue's own discipline names, listed in `DISCIPLINES` in `src/catalogue.ts`. The workflow is shown on that
discipline's page: click the discipline name in the left menu (the arrow still expands its calculator list), or open the
read-only Workflows index in the top bar and follow an entry. `validateItems` in `src/catalogue.ts` checks the home
discipline, the stage calculator ids, duplicate ids, and that a planned workflow has no stages and vice versa.

## The workflows

| Workflow | Discipline | Stages | Status |
|
| --- | --- | --- | --- |
| `wf-traverse` Traverse: observe, check and adjust | Traverse computation | Capture the observations, Check the closure, Adjust and compute the area | built |
| `wf-levelling` Levelling: book, reduce and check | Levelling and heights | Book the readings, Reduce the book, Check long sights | built |
| `wf-gnss` GNSS control: baseline, geometry and time | GNSS and positioning | Check the baseline, Close the loop, Inspect the geometry, Fix the time | built |
| `wf-total-station` Total station: set up, measure and transform | Total station | Set up on station, Measure the detail, Transform to the site grid | built |
| `wf-setting-out` Setting out: points, curves and checks | Setting out | Compute the setting-out points, Lay out the curve, Check against the design | built |
| `wf-setting-out-total-station` Setting out with a total station | Setting out (total station) | Set up on station, Compute the setting-out points, Stake the points with the total station, Check against the design | built |
| `wf-setting-out-gnss` Setting out with GNSS | Setting out (GNSS) | Calibrate the site to the control, Compute the setting-out points, Stake the points with GNSS, Check against the design | built |
| `wf-setting-out-level` Setting out with a level (heights) | Setting out (level) | Compute the design levels, Transfer the design levels | built |
| `wf-setting-out-ts-resection` Setting out from a free station | Setting out (total station, free station) | none | planned |

Variants share the stage objects in `STAGES` (one definition per stage id), so the wording and the calculator ids are
not copied. Only variants whose stages use calculators that exist are built; a method with no supporting calculator is a
planned workflow: listed, greyed, marked Planned, with no Start button, and `startWorkflow` refuses it.

## Review of the stages against surveying practice

Each stage was read against ordinary practice for that task. Where a stage is only approximate or has a limitation, it is
recorded here rather than hidden.

- **Traverse** (`wf-traverse`): capture uses the traverse calculator's own observations and tolerance signs in the
  accept/reject checks. The adjustment is Bowditch (compass rule) or transit, whichever the calculator offers; this is an
  approximate adjustment, not a least-squares one. For a least-squares adjustment of a 2D network, use `lsq-network2d` from
  the Adjustment domain instead. The area stage reads the coordinates the traverse calculator returns.
- **Levelling** (`wf-levelling`): reduction is by rise and fall or height of collimation, which is exact for the readings
  typed. The allowable misclosure is the `c√K` limit the user types: the workflow carries no official tolerance, and the
  calculator's example profile is labelled as not an official limit. The curvature-and-refraction check is approximate
  for normal sights; it matters on long sights and across steep terrain.
- **GNSS control** (`wf-gnss`): the baseline stage checks a single baseline's length against the precision given. The loop
  closure is a check on the closures typed, not a network adjustment (use `gnss-network` for that). The DOP stage reads
  the satellite geometry typed; it does not read a receiver's observation file. GPS time is converted on the typed
  values, without leap-second tables. No stage processes RINEX or any raw format.
- **Total station** (`wf-total-station`): the set-up stage uses the traverse calculator to turn the station's observed
  directions and distances into coordinates; it is not an instrument-reduction routine. The detail stage radiates with
  the join-and-polar and intersection calculators. The transform stage is a best-fit 2D similarity/affine transform from
  control point pairs, approximate where control is poor or the fit residual is large. No stage imports a total station
  total station export file.
- **Setting out with a total station** (`wf-setting-out-total-station`): the setting-out points come from join-and-polar
  computations on design coordinates, and the odd offset point uses the offset calculator. The workflow assumes the
  station is already set over a known point with known orientation; the resection case is the planned variant. Staking
  is manual from the numbers; no robotic or instrument-file link exists.
- **Setting out with GNSS** (`wf-setting-out-gnss`): the calibration stage fits a site transform from control points and
  is approximate (a similarity/affine fit on the typed points); the intersection stage is used to derive a point from two
  observed pairs. The workflow does not read raw GNSS observations; the numbers are typed.
- **Setting out with a level** (`wf-setting-out-level`): the design levels at the stations come from the vertical-curve
  and level-book calculators; transferring them uses the level book and the curvature-and-refraction allowance, which is
  approximate and matters mainly on long sights. It sets out heights only, not horizontal position.
- **Setting out from a free station** (`wf-setting-out-ts-resection`, planned): no resection calculator exists yet, so
  this variant has no stages and cannot be started.

## What did not change

Workflow definitions are interface data, not a stored record. Saved progress keeps the same key
(`sc.workflow.v1.<project>.<workflow>`) and the same JSON shape; the earlier workflow ids and their stages keep their ids,
so progress saved by an earlier version still loads and resumes. Workflow progress is a preference in local storage, not
part of a backup package, the data model, or a calculation.
