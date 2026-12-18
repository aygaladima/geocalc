import { UserError, backBearing, toQuadrant } from "../lib/angles";
import { areaByCoordinates, simpson, trapezoidal } from "../lib/area";
import { chainageOffset, intersectBearings, intersectDistances, intersectLineCircle, join, pointAtChainage, polar } from "../lib/cogo";
import { num, splitRows } from "../lib/parse";
import { convertArea } from "../lib/units";
import { kv, note, parseAng, parseEN, parsePoints, reqNum, str } from "./helpers";
import type { Calculator } from "./types";

export const joinPolar: Calculator = {
  id: "cogo-join-polar",
  group: "Coordinate geometry",
  title: "Join & polar (coordinate geometry)",
  hint: "Distances, bearings, latitudes and departures from coordinates; or new points from bearing and distance.",
  keywords: "join polar cogo bearing distance azimuth latitude departure delta quadrant radiation sideshot",
  fields: [
    { key: "mode", label: "Mode", type: "select", options: [{ value: "join", label: "Join: coordinates → bearing & distance" }, { value: "polar", label: "Polar: bearing & distance → coordinates" }] },
    { key: "points", label: "Points: name, Easting, Northing (one per line)", type: "textarea", rows: 5, importColumns: ["Name", "Easting", "Northing"], showIf: (v) => v.mode === "join" },
    { key: "closeLoop", label: "Also join the last point back to the first", type: "checkbox", showIf: (v) => v.mode === "join" },
    { key: "start", label: "Start point: Easting, Northing", type: "text", showIf: (v) => v.mode === "polar", half: true },
    { key: "chain", label: "Each line starts from…", type: "select", options: [{ value: "chain", label: "the previous new point (chain)" }, { value: "radiate", label: "the start point (radiation)" }], showIf: (v) => v.mode === "polar", half: true },
    { key: "legs", label: "Lines: bearing, distance (bearings: 45 30 15, 45°30′15″, 45.504 or N 45 30 E)", type: "textarea", rows: 4, importColumns: ["Bearing", "Distance"], showIf: (v) => v.mode === "polar" },
  ],
  example: {
    mode: "join",
    points: "A, 1000.000, 1000.000\nB, 1100.000, 1050.000\nC, 1180.500, 960.250\nD, 1090.000, 900.000",
    closeLoop: true,
    start: "1000.000, 1000.000",
    chain: "chain",
    legs: "45 30 15, 100.000\nN 60 E, 85.500\nS 20 30 W, 60.250",
  },
  compute(v, ctx) {
    const f = ctx.f;
    if (v.mode === "polar") {
      const s = parseEN(str(v, "start"), "Start point");
      const rows = splitRows(str(v, "legs"));
      if (rows.length === 0) throw new UserError("enter at least one line as: bearing, distance");
      let cur = s;
      const out: string[][] = [];
      const pts: { e: number; n: number; label: string }[] = [{ ...s, label: "Start" }];
      const working: string[] = [];
      rows.forEach((r, i) => {
        if (r.cells.length < 2) throw new UserError(`Line ${r.line}: give a bearing and a distance separated by a comma`);
        const az = parseAng(r.cells[0], `Line ${r.line} bearing`);
        const d = num(r.cells[1], "distance", `Line ${r.line}`);
        if (d < 0) throw new UserError(`Line ${r.line}: the distance cannot be negative`);
        const from = v.chain === "radiate" ? s : cur;
        const p = polar(from, az, d);
        out.push([`P${i + 1}`, ctx.ang(((az % 360) + 360) % 360), f(d), f(p.n - from.n), f(p.e - from.e), f(p.n), f(p.e)]);
        working.push(`P${i + 1}: ΔN = ${f(d)} × cos(${ctx.ang(az)}) = ${f(p.n - from.n, 4)};  ΔE = ${f(d)} × sin(${ctx.ang(az)}) = ${f(p.e - from.e, 4)}`);
        pts.push({ ...p, label: `P${i + 1}` });
        cur = p;
      });
      return {
        blocks: [
          { kind: "table", title: "New points", columns: ["Point", "Bearing", "Distance", "Latitude ΔN", "Departure ΔE", "Northing", "Easting"], rows: out, csvName: "polar-points" },
          { kind: "plot", title: "Sketch", data: { polys: [{ pts: pts.map((p) => [p.e, p.n] as [number, number]) }], points: pts } },
        ],
        working: ["ΔN (latitude) = D cos(bearing),  ΔE (departure) = D sin(bearing)", "N₂ = N₁ + ΔN,  E₂ = E₁ + ΔE", ...working],
      };
    }
    const pts = parsePoints(str(v, "points"));
    if (pts.length < 2) throw new UserError("enter at least two points");
    const list = [...pts];
    if (v.closeLoop && pts.length > 2) list.push(pts[0]);
    const rows: string[][] = [];
    const working: string[] = ["ΔE = E₂ − E₁,  ΔN = N₂ − N₁,  D = √(ΔE² + ΔN²),  bearing = atan2(ΔE, ΔN) (whole-circle, from north)"];
    let sumD = 0, sumDN = 0, sumDE = 0;
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i], b = list[i + 1];
      let j;
      try {
        j = join(a, b);
      } catch {
        throw new UserError(`Line ${b.line}: points ${a.name} and ${b.name} have the same coordinates, so there is no bearing`);
      }
      sumD += j.dist; sumDN += j.dN; sumDE += j.dE;
      rows.push([`${a.name} → ${b.name}`, f(j.dE), f(j.dN), j.quadrant, f(j.dist), ctx.ang(j.az), toQuadrant(j.az, 0), ctx.ang(backBearing(j.az))]);
      working.push(`${a.name}→${b.name}: ΔE = ${f(b.e, 3)} − ${f(a.e, 3)} = ${f(j.dE)}, ΔN = ${f(b.n, 3)} − ${f(a.n, 3)} = ${f(j.dN)}, D = ${f(j.dist)}, bearing = atan2(${f(j.dE)}, ${f(j.dN)}) = ${ctx.ang(j.az)} (quadrant ${j.quadrant})`);
    }
    return {
      blocks: [
        { kind: "table", title: "Lines", columns: ["Line", "ΔE (departure)", "ΔN (latitude)", "Quad.", "Distance", "Bearing (WCB)", "Quadrant bearing", "Back bearing"], rows, totals: ["Total", f(sumDE), f(sumDN), "", f(sumD), "", "", ""], csvName: "cogo-lines" },
        { kind: "plot", title: "Sketch", data: { polys: [{ pts: list.map((p) => [p.e, p.n] as [number, number]) }], points: pts.map((p) => ({ e: p.e, n: p.n, label: p.name })) } },
      ],
      working,
    };
  },
};

export const intersections: Calculator = {
  id: "cogo-intersection",
  group: "Coordinate geometry",
  title: "Intersections",
  hint: "Bearing–bearing, distance–distance and line–circle intersections.",
  keywords: "intersection bearing distance circle line cogo",
  fields: [
    { key: "mode", label: "Type", type: "select", options: [{ value: "bb", label: "Bearing – bearing" }, { value: "dd", label: "Distance – distance" }, { value: "bd", label: "Bearing – distance (line and circle)" }] },
    { key: "a", label: "Point A: Easting, Northing", type: "text", half: true },
    { key: "b", label: "Point B: Easting, Northing", type: "text", half: true, showIf: (v) => v.mode !== "bd" },
    { key: "azA", label: "Bearing from A", type: "text", half: true, showIf: (v) => v.mode !== "dd" },
    { key: "azB", label: "Bearing from B", type: "text", half: true, showIf: (v) => v.mode === "bb" },
    { key: "dA", label: "Distance from A", type: "text", half: true, showIf: (v) => v.mode === "dd" },
    { key: "dB", label: "Distance from B", type: "text", half: true, showIf: (v) => v.mode === "dd" },
    { key: "c", label: "Circle centre C: Easting, Northing", type: "text", half: true, showIf: (v) => v.mode === "bd" },
    { key: "r", label: "Circle radius", type: "text", half: true, showIf: (v) => v.mode === "bd" },
  ],
  example: { mode: "bb", a: "1000, 1000", b: "1100, 1000", azA: "45", azB: "315", dA: "70.711", dB: "70.711", c: "1050, 1050", r: "30" },
  compute(v, ctx) {
    const f = ctx.f;
    const A = parseEN(str(v, "a"), "Point A");
    if (v.mode === "bb") {
      const B = parseEN(str(v, "b"), "Point B");
      const r = intersectBearings(A, parseAng(str(v, "azA"), "Bearing from A"), B, parseAng(str(v, "azB"), "Bearing from B"));
      return {
        blocks: [
          kv([["Intersection Easting", f(r.p.e)], ["Intersection Northing", f(r.p.n)], ["Distance A to P", f(r.t)], ["Distance B to P", f(r.u)]]),
          ...(r.t < 0 || r.u < 0 ? [note("A negative distance means the intersection lies behind that point, along the back bearing.", "warn")] : []),
          { kind: "plot", data: { polys: [{ pts: [[A.e, A.n], [r.p.e, r.p.n]] }, { pts: [[B.e, B.n], [r.p.e, r.p.n]] }], points: [{ ...A, label: "A", fixed: true }, { ...B, label: "B", fixed: true }, { ...r.p, label: "P" }] } },
        ],
        working: ["Rays A + t·(sin α, cos α) and B + u·(sin β, cos β) solved with 2×2 cross products.", `t = ${f(r.t, 4)}, u = ${f(r.u, 4)}`],
      };
    }
    if (v.mode === "dd") {
      const B = parseEN(str(v, "b"), "Point B");
      const r = intersectDistances(A, reqNum(v, "dA", "Distance from A"), B, reqNum(v, "dB", "Distance from B"));
      return {
        blocks: [
          kv([["Solution 1 (right of A→B): Easting", f(r.right.e)], ["Solution 1 Northing", f(r.right.n)], ["Solution 2 (left of A→B): Easting", f(r.left.e)], ["Solution 2 Northing", f(r.left.n)]]),
          ...(r.tangent ? [note("The circles touch at one point, so both solutions are the same.", "warn")] : []),
          { kind: "plot", data: { circles: [{ ...A, r: reqNum(v, "dA", "d") }, { ...B, r: reqNum(v, "dB", "d") }], points: [{ ...A, label: "A", fixed: true }, { ...B, label: "B", fixed: true }, { ...r.right, label: "P1" }, { ...r.left, label: "P2" }] } },
        ],
        working: ["x = (dA² − dB² + AB²) / (2·AB),  h = √(dA² − x²)", "P = A + x·û ± h·n̂  (û along A→B, n̂ perpendicular)"],
      };
    }
    const C = parseEN(str(v, "c"), "Circle centre");
    const rad = reqNum(v, "r", "Radius");
    const hits = intersectLineCircle(A, parseAng(str(v, "azA"), "Bearing from A"), C, rad);
    if (hits.length === 0) throw new UserError("the line misses the circle, so there is no intersection");
    return {
      blocks: [
        kv(hits.flatMap((h, i) => [[`Point ${i + 1}: Easting`, f(h.p.e)], [`Point ${i + 1}: Northing`, f(h.p.n)], [`Point ${i + 1}: distance from A`, f(h.t)]] as [string, string][])),
        { kind: "plot", data: { circles: [{ ...C, r: rad }], polys: [{ pts: [[A.e, A.n], ...hits.map((h) => [h.p.e, h.p.n] as [number, number])] }], points: [{ ...A, label: "A", fixed: true }, ...hits.map((h, i) => ({ ...h.p, label: `P${i + 1}` }))] } },
      ],
      working: ["Solve |A + t·d − C|² = r² for t: t² + 2t(d·(A−C)) + |A−C|² − r² = 0"],
    };
  },
};

export const offsets: Calculator = {
  id: "cogo-offset",
  group: "Coordinate geometry",
  title: "Offset from a line & point at chainage",
  hint: "Chainage and offset of points from a base line, or coordinates of a point at a chainage and offset.",
  keywords: "offset chainage line perpendicular setting out stake",
  fields: [
    { key: "a", label: "Line start A: Easting, Northing", type: "text", half: true },
    { key: "b", label: "Line end B: Easting, Northing", type: "text", half: true },
    { key: "mode", label: "Mode", type: "select", options: [{ value: "to", label: "Points → chainage & offset" }, { value: "from", label: "Chainage & offset → coordinates" }] },
    { key: "rows", label: "Points: name, Easting, Northing  |  or: name, chainage, offset (right of A→B is +)", importColumns: ["Point", "Easting / chainage", "Northing / offset"], type: "textarea", rows: 5 },
  ],
  example: { a: "1000, 1000", b: "1200, 1100", mode: "to", rows: "P1, 1050, 1060\nP2, 1120, 1020\nP3, 1180, 1120" },
  compute(v, ctx) {
    const f = ctx.f;
    const A = parseEN(str(v, "a"), "Line start");
    const B = parseEN(str(v, "b"), "Line end");
    const rows = splitRows(str(v, "rows"));
    if (rows.length === 0) throw new UserError("enter at least one point");
    const out: string[][] = [];
    for (const r of rows) {
      if (r.cells.length < 3) throw new UserError(`Line ${r.line}: give three values separated by commas`);
      const x = num(r.cells[1], "value 1", `Line ${r.line}`), y = num(r.cells[2], "value 2", `Line ${r.line}`);
      if (v.mode === "to") {
        const c = chainageOffset(A, B, { e: x, n: y });
        out.push([r.cells[0], f(x), f(y), f(c.chainage), f(Math.abs(c.offset)), c.offset >= 0 ? "right" : "left"]);
      } else {
        const p = pointAtChainage(A, B, x, y);
        out.push([r.cells[0], f(x), f(y), f(p.e), f(p.n)]);
      }
    }
    const L = Math.hypot(B.e - A.e, B.n - A.n);
    return {
      blocks: [
        kv([["Line length A–B", f(L)]]),
        v.mode === "to"
          ? { kind: "table", columns: ["Point", "Easting", "Northing", "Chainage", "Offset", "Side"], rows: out, csvName: "offsets" }
          : { kind: "table", columns: ["Point", "Chainage", "Offset", "Easting", "Northing"], rows: out, csvName: "setting-out" },
      ],
      working: ["û = (B − A)/|AB|,  n̂ = right-hand normal = (uₙ, −uₑ)", "chainage = (P − A)·û,  offset = (P − A)·n̂ (right positive)"],
    };
  },
};

export const areaCoords: Calculator = {
  id: "area-coordinates",
  group: "Areas & volumes",
  title: "Area by coordinates",
  hint: "Shoelace method with cross-product working, perimeter, and m², hectares and acres.",
  keywords: "area parcel shoelace coordinates perimeter hectare acre plot",
  fields: [{
    key: "points",
    label: "Boundary points in order (clockwise or anticlockwise)",
    type: "textarea",
    rows: 7,
    importColumns: ["Name", "Easting", "Northing"],
    columns: [
      { name: "Point", kind: "text" },
      { name: "Easting", unit: "m", kind: "number" },
      { name: "Northing", unit: "m", kind: "number" },
    ],
  }],
  example: { points: "A, 1000.00, 1000.00\nB, 1120.50, 1015.20\nC, 1150.75, 1090.40\nD, 1060.20, 1135.60\nE, 985.30, 1080.10" },
  compute(v, ctx) {
    const f = ctx.f;
    const pts = parsePoints(str(v, "points"));
    const r = areaByCoordinates(pts);
    const blocks: import("./types").Block[] = [];
    if (r.selfIntersecting) {
      blocks.push(note(`Warning: the boundary crosses itself (sides ${r.crossings.map(([i, j]) => `${pts[i].name}–${pts[(i + 1) % pts.length].name} and ${pts[j].name}–${pts[(j + 1) % pts.length].name}`).join("; ")}). The area below is the net signed area and is probably not the parcel area. Check the point order.`, "warn"));
    }
    blocks.push(
      kv([
        ["Area (m²)", f(r.area)],
        ["Area (hectares)", f(convertArea(r.area, "m2", "ha"), Math.max(ctx.dec, 4))],
        ["Area (acres)", f(convertArea(r.area, "m2", "acre"), Math.max(ctx.dec, 4))],
        ["Perimeter (m)", f(r.perimeter)],
        ["Point order", r.clockwise ? "clockwise" : "anticlockwise"],
      ]),
      {
        kind: "table",
        title: "Cross-product working",
        columns: ["Point", "Easting", "Northing", "Eᵢ·Nᵢ₊₁", "Eᵢ₊₁·Nᵢ", "Difference"],
        rows: r.rows.map((x) => [pts[x.i].name, f(x.e), f(x.n), f(x.a, 2), f(x.b, 2), f(x.cross, 2)]),
        totals: ["Σ", "", "", "", "", f(r.sumA - r.sumB, 2)],
        csvName: "area-working",
      },
      { kind: "plot", title: "Parcel", data: { polys: [{ pts: pts.map((p) => [p.e, p.n] as [number, number]), closed: true }], points: pts.map((p) => ({ e: p.e, n: p.n, label: p.name })) } },
    );
    return {
      blocks,
      working: [
        "Area = ½ |Σ (Eᵢ·Nᵢ₊₁ − Eᵢ₊₁·Nᵢ)|, the last point joined back to the first.",
        `Σ(Eᵢ·Nᵢ₊₁ − Eᵢ₊₁·Nᵢ) = ${f(r.sumA - r.sumB, 4)} (computed relative to the first point to avoid rounding loss with large coordinates)`,
        `Area = ½ × ${f(Math.abs(r.sumA - r.sumB), 4)} = ${f(r.area, 4)} m²`,
        `1 ha = 10 000 m²;  1 acre = 4 046.8564224 m²`,
      ],
    };
  },
};

export const areaOffsets: Calculator = {
  id: "area-offsets",
  group: "Areas & volumes",
  title: "Area from offsets (trapezoidal & Simpson)",
  hint: "Irregular boundary against a base line using equally spaced offsets.",
  keywords: "area offsets trapezoidal simpson irregular boundary",
  fields: [
    { key: "h", label: "Interval between offsets", type: "text", half: true },
    {
      key: "offs", label: "Offsets (commas or spaces)", type: "textarea", rows: 3,
      // The count varies with the data, so the table takes its width from the text.
      dynamicColumns: (width) => Array.from({ length: width }, (_, i) => ({ name: `Offset ${i + 1}`, unit: "m", kind: "number" })),
    },
  ],
  example: { h: "10", offs: "0, 4.2, 5.8, 6.1, 5.0, 3.3, 0" },
  compute(v, ctx) {
    const h = reqNum(v, "h", "Interval");
    if (!(h > 0)) throw new UserError("the interval must be greater than zero");
    const vals = str(v, "offs").split(/[\s,;]+/).filter(Boolean).map((s) => num(s, "offset"));
    const trap = trapezoidal(vals, h);
    const blocks: import("./types").Block[] = [kv([["Number of offsets", String(vals.length)], ["Trapezoidal rule (m²)", ctx.f(trap)]])];
    let simp: number | undefined;
    if ((vals.length - 1) % 2 === 0) {
      simp = simpson(vals, h);
      (blocks[0] as { rows: [string, string][] }).rows.push(["Simpson's rule (m²)", ctx.f(simp)], ["Difference", ctx.f(simp - trap)]);
    } else blocks.push(note("Simpson's rule needs an odd number of offsets (an even number of intervals), so it is not shown.", "info"));
    return { blocks, working: ["Trapezoidal: A = h [ (o₀ + oₙ)/2 + Σ middle offsets ]", "Simpson: A = (h/3) [ o₀ + oₙ + 4 Σ odd + 2 Σ even ]"] };
  },
};
