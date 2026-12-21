# Workflows attached to disciplines

A workflow is a guided checklist of calculators for one recognisable surveying task. It adds no mathematics of its own:
each stage names calculators that already exist and are tested on their own; the workflow only records which stages are
done. Workflows are checklists of calculators and do not read instrument files or raw formats.

## Where a workflow lives

Each workflow has a `home: { domain, discipline, instrument? }` in `src/workflows/definitions.ts`. The discipline must be
one of the catalogue's own discipline names, listed in `DISCIPLINES` in `src/catalogue.ts`. The workflow is shown on that
discipline's page: click the discipline name in the left menu (the arrow still expands its calculator list), or search for
the workflow — a search result shows its discipline and opens that page. `validateItems` in `src/catalogue.ts` checks the
home discipline, the stage calculator ids, duplicate ids, and that a planned workflow has no stages and vice versa.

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
| `wf-setting-out-ts-resection` Setting out from a free station | Setting out (total station; a free-station resection) | none | planned |

A planned variant carries its method in `home.instrument` ("total station" for the free-station resection). On a
calculator page's Workflows tab a planned workflow is shown, greyed and with no Start button, on the calculators of the
built variant for the same discipline and method, because those are the calculators the method would use once built.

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

## The Workflows tab on a calculator page

Every calculator page has three tabs: **Calculator**, **Show working** and **Workflows**, the last with a count badge of the
workflows the page shows. The tabs carry `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls` and a roving
`tabindex`; Left and Right move between them, Home and End jump to the first and last, the focused tab gets the visible
focus outline, and at 360px the tab strip scrolls sideways instead of wrapping.

### What appears, and why

The list is derived from the catalogue and the workflow definitions, never copied into a table:

- a built workflow is shown when its `home.discipline` is the calculator's discipline, **or** any stage of it uses the
  calculator id (`uses`). So the setting-out variants appear on the calculators they stake with: with a total station on
  `cogo-join-polar`, `cogo-offset` and `transform-2d`; with GNSS on `gnss-calibration`; with a level on `level-book` and
  `curve-vertical`;
- a planned variant has no stages, so it is matched by method instead: it is shown on the calculators of the built
  variant with the same discipline and `home.instrument` (the planned free-station resection shares the total station
  method). It is greyed, marked Planned, says no calculator exists for the method yet, and has no Start button.

The helpers are `workflowsForCalculator(calculatorId, discipline)`, `calculatorWorkflowCount` and
`stagesUsingCalculator` in `src/workflows/definitions.ts`.

### Cards and the banner

In-progress workflows come first (a saved record exists, at least one stage is done, and the workflow is not complete),
then the rest. Each card shows the title, description, stage count, percentage done when started, and Start, Resume or
Review. When this calculator is a stage of the workflow the card says which one, for example
"Stage 2 of 3: Check the closure", and offers **Mark stage done** while that stage is the workflow's current one. A
calculator that appears in more than one stage of the same workflow shows the current stage when it uses the calculator,
otherwise the first undone stage that uses it.

After a calculation, when a workflow is in progress and this calculator is its current stage, one line appears above the
result with the workflow name, the stage and a **Mark stage done** button. Nothing is marked automatically: computing
again changes no record; only the button press does. A workflow that has never been started has no record, so it shows no
banner even on its first stage's calculator.

### One record everywhere

The discipline page Workflows section, the calculator Workflows tab, the workflow panel they open and the banner all
read and write the same key, `sc.workflow.v1.<project>.<workflow>`, through `src/workflows/storage.ts`. Stage ids are only
unique within a workflow (several workflows share `setup`), so a stage marked from a calculator page is found by the
calculator it uses (`completeStageForCalculator`), never by a bare id that might belong to another workflow. Progress
written by an earlier version still loads: the workflow ids, stage ids and JSON shape are unchanged.
