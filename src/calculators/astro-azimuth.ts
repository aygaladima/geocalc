import { DEG, UserError, toQuadrant } from "../lib/angles";
import { splitRows } from "../lib/parse";
import { SIGMA_LIMIT, azimuthTerms, solveAstroAzimuth } from "../lib/astro-azimuth";
import type { AzimRowInput } from "../lib/astro-azimuth";
import { kv, note, parseAng, str } from "./helpers";
import type { Block, Calculator, Ctx } from "./types";

const COLS_TEXT = "id, GHA, declination, horizontal angle (clockwise from the body to the reference object)";

function parseRows(text: string): AzimRowInput[] {
  const rows = splitRows(text);
  if (rows.length === 0) {
    throw new UserError(`Enter at least one observation row, one per line: ${COLS_TEXT}. Example: S1, 47 12 40, -22 24 54, 259 52 30`);
  }
  return rows.map((r) => {
    const lbl = `Line ${r.line}`;
    if (r.cells.length !== 4) {
      throw new UserError(
        `${lbl}: each row needs exactly 4 values separated by commas (id, GHA, declination, horizontal angle) but this row has ${r.cells.length}. Separate the columns with commas so that angles like 47 12 40 can keep their spaces.`
      );
    }
    const [id, g, d, h] = r.cells;
    if (!id) throw new UserError(`${lbl}: the id (first value) is empty. Give each row a short name such as S1.`);
    const gha = parseAng(g, `${lbl}: GHA`);
    const dec = parseAng(d, `${lbl}: declination`);
    const horiz = parseAng(h, `${lbl}: horizontal angle`);
    if (gha < 0 || gha > 360) throw new UserError(`${lbl}: GHA must be between 0° and 360° as printed in the almanac. Fix the GHA.`);
    if (dec < -90 || dec > 90) throw new UserError(`${lbl}: declination must be between −90° and +90°. Fix the declination.`);
    if (horiz < -360 || horiz > 360) throw new UserError(`${lbl}: the horizontal angle must be between −360° and 360°. Fix the horizontal angle.`);
    return { id, line: r.line, gha, dec, horiz };
  });
}

function single(v: Record<string, string | boolean>, key: string, what: string, example: string): number {
  const s = str(v, key);
  if (!s) throw new UserError(`Enter the observer's ${what} (for example ${example}).`);
  return parseAng(s, what.charAt(0).toUpperCase() + what.slice(1));
}

const sec = (deg: number, ctx: Ctx, d = 2) => `${ctx.f(deg * 3600, d)}″`;

export const astroAzimuth: Calculator = {
  id: "astro-azimuth",
  group: "Astronomy (optional)",
  title: "Astronomical azimuth (hour-angle method)",
  hint: "Finds the true azimuth of a mark from sun or star observations, using GHA and declination that you type from the almanac.",
  keywords:
    "astronomical azimuth hour angle GHA LHA declination sun star polaris true north bearing orientation gyro almanac observation mean azimuth",
  fields: [
    { key: "lat", label: "Observer latitude φ (north positive, south negative)", type: "text", placeholder: "12 00 08", half: true },
    { key: "lon", label: "Observer longitude λ (east positive, west negative)", type: "text", placeholder: "8 35 31", half: true },
    {
      key: "rows",
      label: `Observations: ${COLS_TEXT} (one per line)`,
      type: "textarea",
      rows: 7,
      placeholder: "S1, 47 12 40, -22 24 54, 259 52 30",
      hint: "GHA and declination come from the almanac for the exact UTC time of each pointing. Separate the four columns with commas. Lines starting with # are ignored.",
      importColumns: ["id", "GHA", "declination", "horizontal angle"],
    },
  ],
  example: {
    lat: "12 00 08",
    lon: "8 35 31",
    rows: [
      "# Sun observations near Kano, afternoon of 5 December. Illustrative values, NOT from a real almanac.",
      "# id, GHA, declination, horizontal angle (body to reference object, clockwise)",
      "S1, 47 12 40, -22 24 54, 259 52 30",
      "S2, 47 57 40, -22 24 55, 259 32 25",
      "S3, 48 42 40, -22 24 56, 259 12 27",
      "S4, 49 27 40, -22 24 57, 258 53 10",
      "S5, 50 12 40, -22 24 58, 258 33 54",
    ].join("\n"),
  },
  compute(v, ctx) {
    const lat = single(v, "lat", "latitude", "12 00 08");
    const lon = single(v, "lon", "longitude", "8 35 31");
    const input = parseRows(str(v, "rows"));
    const sol = solveAstroAzimuth(lat, lon, input);
    const { rows, n, mean, sd, sdMean, range } = sol;
    const flagged = rows.filter((r) => r.flagged);

    const blocks: Block[] = [];

    blocks.push(
      kv(
        [
          ["Observer latitude φ", ctx.ang(lat)],
          ["Observer longitude λ (east +)", ctx.ang(lon)],
          ["Rows used", String(n)],
          ["Mean azimuth of the mark (clockwise from north)", ctx.ang(mean)],
          ["Mean azimuth as quadrant bearing", toQuadrant(mean, 0)],
          ["Standard deviation of one row (n−1)", sd === null ? "– (needs at least 2 rows)" : sec(sd, ctx)],
          ["Standard deviation of the mean (SD/√n)", sdMean === null ? "– (needs at least 2 rows)" : sec(sdMean, ctx)],
          ["Range (largest − smallest)", sec(range, ctx)],
          [`Rows flagged (more than ${SIGMA_LIMIT} SD from the mean; rule of thumb, not a standard)`, sd === null ? "– (needs at least 2 rows)" : String(flagged.length)],
        ],
        "Result"
      )
    );

    blocks.push({
      kind: "table",
      title: "Each observation",
      columns: ["Row", "GHA", "Declination", "LHA (H)", "Body azimuth", "Body altitude", "Horizontal angle", "Azimuth of mark", "Residual (″)"],
      rows: rows.map((r) => [
        r.id,
        ctx.ang(r.gha),
        ctx.ang(r.dec),
        ctx.ang(r.lha),
        ctx.ang(r.bodyAz),
        ctx.ang(r.altitude),
        ctx.ang(((r.horiz % 360) + 360) % 360),
        ctx.ang(r.refAz),
        ctx.f(r.residual * 3600, 2),
      ]),
      csvName: "astro-azimuth",
    });

    if (sd !== null) {
      blocks.push({
        kind: "checks",
        items: rows.map((r) => ({
          label: `Row ${r.id} is within ${SIGMA_LIMIT} SD of the mean`,
          pass: !r.flagged,
          detail: `residual ${ctx.f(r.residual * 3600, 2)}″, limit ±${ctx.f(SIGMA_LIMIT * sd * 3600, 2)}″`,
        })),
      });
    }

    if (n === 1) {
      blocks.push(note("Only one row was given, so no standard deviation can be computed. Observe the body several times to get a check on the result.", "warn"));
    } else if (n <= 10) {
      blocks.push(
        note(
          `The ${SIGMA_LIMIT}-SD flag is only a rule of thumb. With ${n} rows no row can ever exceed ${SIGMA_LIMIT} SD from the mean (the largest possible ratio is (n−1)/√n = ${ctx.f((n - 1) / Math.sqrt(n), 2)}), so look at the residuals yourself. The flag needs 11 or more rows to work.`,
          "info"
        )
      );
    }
    if (flagged.length > 0) {
      blocks.push(
        note(`Check these rows (they are more than ${SIGMA_LIMIT} SD from the mean): ${flagged.map((r) => `${r.id} (line ${r.line})`).join(", ")}. Look for a wrong time, a mistyped GHA or declination, or a misread horizontal angle.`, "warn")
      );
    }
    const below = rows.filter((r) => r.altitude < 0);
    if (below.length > 0) {
      blocks.push(
        note(`The body is below the horizon in row(s) ${below.map((r) => r.id).join(", ")}. It cannot have been observed there, so check the GHA, the declination, the latitude and the sign of the longitude (east is positive).`, "warn")
      );
    }

    // Diagram: unit-length rays from the station. x = east, y = north (not a map).
    const polys: { pts: [number, number][]; dashed?: boolean }[] = [{ pts: [[0, 0], [0, 0.35]] }];
    for (const r of rows) {
      polys.push({ pts: [[0, 0], [0.6 * Math.sin(r.bodyAz * DEG), 0.6 * Math.cos(r.bodyAz * DEG)]], dashed: true });
      polys.push({ pts: [[0, 0], [Math.sin(r.refAz * DEG), Math.cos(r.refAz * DEG)]] });
    }
    const meanTip: [number, number] = [1.15 * Math.sin(mean * DEG), 1.15 * Math.cos(mean * DEG)];
    polys.push({ pts: [[0, 0], meanTip] });
    blocks.push({
      kind: "plot",
      title: "Directions from the station (x = east, y = north; not to scale). Dashed = body, solid = mark, longest = mean",
      data: {
        polys,
        points: [
          { e: 0, n: 0, label: "Station", fixed: true },
          { e: 0, n: 0.35, label: "N" },
          { e: meanTip[0], n: meanTip[1], label: "Mean" },
        ],
      },
    });

    // Working
    const f6 = (x: number) => ctx.f(x, 6);
    const working: string[] = [
      "Astronomical azimuth by the hour-angle method.",
      "Conventions: azimuths are clockwise from true north; hour angles are measured west; longitude is east positive.",
      "GHA and declination are typed from the almanac. This tool computes no ephemeris.",
      `Station: φ = ${ctx.ang(lat)} (${f6(lat)}°), λ = ${ctx.ang(lon)} (${f6(lon)}° east)`,
      "Local hour angle:  H = GHA + λ  (reduced to 0°…360°)",
      "Body azimuth:  A = atan2( −sin H · cos δ , sin δ · cos φ − cos δ · sin φ · cos H )",
      "  (the same as tan A = −sin H / (tan δ · cos φ − sin φ · cos H), US Naval Observatory; multiplied by cos δ so that δ = ±90° also works)",
      "Body altitude:  sin a = sin φ · sin δ + cos φ · cos δ · cos H   (only used as a sanity check)",
      "Azimuth of mark:  A_mark = A_body + horizontal angle  (reduced to 0°…360°)",
      "",
    ];
    for (const r of rows) {
      const t = azimuthTerms(lat, r.lha, r.dec);
      working.push(
        `Row ${r.id} (line ${r.line}):`,
        `  H = ${ctx.ang(r.gha)} + ${ctx.ang(lon)} = ${ctx.ang(r.lha)}`,
        `  y = −sin H · cos δ = ${f6(t.y)}`,
        `  x = sin δ · cos φ − cos δ · sin φ · cos H = ${f6(t.x)}`,
        `  A_body = atan2(y, x) = ${ctx.ang(r.bodyAz)}      altitude a = ${ctx.ang(r.altitude)}`,
        `  A_mark = ${ctx.ang(r.bodyAz)} + ${ctx.ang(r.horiz)} = ${ctx.ang(r.refAz)}`
      );
    }
    working.push("", `Mean azimuth of the mark (average taken around the circle, so 359° and 1° average to 0°) = ${ctx.ang(mean)}`);
    working.push(`Residuals v = A_mark − mean (seconds): ${rows.map((r) => `${r.id}: ${ctx.f(r.residual * 3600, 2)}`).join(", ")}`);
    if (sd !== null && sdMean !== null) {
      const sumSq = rows.reduce((a, r) => a + (r.residual * 3600) ** 2, 0);
      working.push(
        `Σv² = ${ctx.f(sumSq, 3)} ″²`,
        `SD of one row = √(Σv² / (n−1)) = √(${ctx.f(sumSq, 3)} / ${n - 1}) = ${sec(sd, ctx)}`,
        `SD of the mean = SD / √n = ${sec(sd, ctx)} / √${n} = ${sec(sdMean, ctx)}`,
        `Range = ${sec(range, ctx)}`,
        `Rule of thumb: flag a row when |v| > ${SIGMA_LIMIT} × SD = ${ctx.f(SIGMA_LIMIT * sd * 3600, 2)}″. This is not a standard. Rows flagged: ${flagged.length === 0 ? "none" : flagged.map((r) => r.id).join(", ")}.`
      );
    } else {
      working.push("Only one row: standard deviation, standard deviation of the mean and the flag are not defined.");
    }
    working.push(`Mean azimuth as quadrant bearing: ${toQuadrant(mean, 0)}`);

    return { blocks, working };
  },
};

export const ASTRO_AZIMUTH_CALCULATORS: Calculator[] = [astroAzimuth];
