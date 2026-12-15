// Phase 6 edge cases and error paths. Every case here must either produce a
// finite answer or fail with a plain sentence; none may return NaN, Infinity or
// a stack trace. Expected values are not taken from GeoCalc.
import { describe, expect, it } from "vitest";
import { byId } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";
import type { Ctx, Result } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 9,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 9) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 9),
};

function compute(id: string, values: Record<string, string | boolean>): Result {
  return byId(id)!.compute({ ...byId(id)!.example, ...values }, ctx);
}

function plainError(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  throw new Error("expected an error");
}

function allFinite(result: Result): void {
  const text = JSON.stringify(result.blocks);
  expect(text).not.toMatch(/NaN|Infinity/);
}

describe("triangle solver error paths", () => {
  it("says plainly when no triangle exists", () => {
    const message = plainError(() => compute("triangle-solver", { a: "5", A: "30", b: "12" }));
    expect(message).toMatch(/no triangle exists/i);
  });

  it("shows both triangles in the ambiguous SSA case", () => {
    // a = 5, A = 30°, b = 8 has two solutions: B = 53.130102° or 126.869898°.
    const result = compute("triangle-solver", { a: "5", A: "30", b: "8" });
    const text = JSON.stringify(result.blocks);
    expect(text).toContain("Ambiguous case");
    expect(text).toContain("Solution 1");
    expect(text).toContain("Solution 2");
    allFinite(result);
  });
});

describe("network error paths", () => {
  it("refuses a collinear network with a datum defect message", () => {
    const message = plainError(() =>
      compute("lsq-network2d", {
        fixed: "A, 0, 0\nB, 100, 0",
        approx: "C, 50, 0",
        obs: "A, C, D, 50, 5\nB, C, D, 50, 5",
      }),
    );
    expect(message).toMatch(/datum defect|singular/i);
  });

  it("refuses too few observations", () => {
    const message = plainError(() =>
      compute("lsq-network2d", { fixed: "A, 0, 0", approx: "B, 100, 0", obs: "A, B, D, 100, 5" }),
    );
    expect(message).toMatch(/not enough|degrees of freedom|unknown/i);
  });
});

describe("bearings at the cardinal points", () => {
  it.each(["0 00 00", "90 00 00", "180 00 00", "359 59 59.9"])("computes a loop whose first bearing is %s", (bearing) => {
    const result = compute("traverse", {
      mode: "bearings",
      start: "0, 0",
      end: "",
      firstBearing: "",
      direction: "cw",
      rows: `A, ${bearing}, 10\nB, ${bearing}, 10\nC, ${bearing}, 10`,
    });
    allFinite(result);
  });
});

describe("other error paths", () => {
  it("refuses a level book with a single row", () => {
    expect(plainError(() => compute("level-book", { rows: "A, 1.0" }))).toMatch(/at least 2 rows/i);
  });

  it("refuses a zero curve radius", () => {
    expect(plainError(() => compute("curve-simple", { R: "0" }))).toMatch(/radius must be greater than zero/i);
  });

  it("refuses a zero-length traverse leg", () => {
    expect(
      plainError(() =>
        compute("traverse", {
          mode: "bearings",
          start: "0, 0",
          end: "",
          firstBearing: "",
          rows: "A, 45 00 00, 0\nB, 45 00 00, 10\nC, 45 00 00, 10",
        }),
      ),
    ).toMatch(/distance must be greater than zero/i);
  });
});

describe("geodesic lines on the equator and a meridian", () => {
  it("inverse over an equatorial line", () => {
    const result = compute("geodesic-vincenty", {
      lat1: "0 00 00",
      lon1: "0 00 00",
      lat2: "0 00 00",
      lon2: "1 00 00",
      mode: "inverse",
    });
    allFinite(result);
    // One degree of longitude on the equator: about 111 319.49 m on WGS 84.
    const text = JSON.stringify(result.blocks);
    expect(text).toMatch(/111\s?319/);
  });

  it("inverse over a meridional line", () => {
    const result = compute("geodesic-vincenty", {
      lat1: "0 00 00",
      lon1: "0 00 00",
      lat2: "1 00 00",
      lon2: "0 00 00",
      mode: "inverse",
    });
    allFinite(result);
    // One degree of latitude: about 110 574.39 m on WGS 84.
    const text = JSON.stringify(result.blocks);
    expect(text).toMatch(/110\s?574/);
  });
});
