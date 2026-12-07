# Contributing to GeoCalc

Thank you for helping. This project is a gift to the surveying community and stays free (MIT).

## Adding a calculator

1. **Maths first.** Put the formulas in a pure function in `src/lib/` (no DOM, double precision, radians inside, never round in intermediate steps). Throw `UserError` with a plain sentence that says what to fix.
2. **Tests.** Add tests in `tests/`. Cite the book, edition and example number when you test against a textbook; otherwise say it is a hand solution. Add edge cases (zero distances, collinear points, bearings at 0°, 90°, 180°, 360°, negative angles).
3. **Calculator module.** Add a file or an entry in `src/calculators/` that exports a `Calculator`: `id`, `group`, `title`, `hint`, `fields`, a working `example`, and `compute(values, ctx)` returning result blocks (`kv`, `table`, `checks`, `note`, `plot`) and a `working` list with the user's numbers substituted. Register it in `src/calculators/index.ts`.
4. `npx vitest run` must pass (it automatically opens your calculator with its example).

## Constants

Never invent a constant. Ellipsoids, datum shifts and projection parameters need a source (EPSG registry, PROJ, NGA or a named textbook) listed in `docs/sources.md`. If you cannot verify a value, mark it `UNVERIFIED` in the code and the docs.

## Style

Plain English in messages, metres and degrees-minutes-seconds by default, no network calls at run time, no tracking.
