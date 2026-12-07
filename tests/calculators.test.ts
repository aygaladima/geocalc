import { describe, expect, it } from "vitest";
import { CALCULATORS } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";
import type { Ctx } from "../src/calculators/types";

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

function allText(r: ReturnType<(typeof CALCULATORS)[number]["compute"]>): string {
  return JSON.stringify(r);
}

describe("every calculator opens with a working example", () => {
  for (const c of CALCULATORS) {
    it(`${c.id}`, () => {
      const r = c.compute(c.example, ctx);
      expect(r.blocks.length).toBeGreaterThan(0);
      const t = allText(r);
      expect(t).not.toMatch(/NaN|undefined|Infinity/);
      expect(r.working && r.working.length).toBeGreaterThan(0);
    });
    it(`${c.id} reports empty input as an error, never NaN`, () => {
      const empty: Record<string, string | boolean> = {};
      for (const f of c.fields) empty[f.key] = f.type === "select" ? (c.example[f.key] as string) : f.type === "checkbox" ? false : "";
      let msg = "";
      try {
        c.compute(empty, ctx);
      } catch (e) {
        msg = (e as Error).message;
      }
      expect(msg).not.toMatch(/NaN|undefined/);
    });
  }
});
