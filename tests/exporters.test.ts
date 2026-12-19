import { describe, expect, it } from "vitest";
import type { Result } from "../src/calculators/types";
import { resultToJson } from "../src/ui/exporters";

const result: Result = {
  blocks: [
    { kind: "kv", title: "Result", rows: [["Distance", "123.456 m"]] },
    { kind: "note", text: "Check the control points." },
  ],
  working: ["d = √(ΔE² + ΔN²)"],
};

describe("result JSON export", () => {
  it("writes a named format with the blocks and the working text", () => {
    const parsed = JSON.parse(resultToJson("Traverse", result)) as Record<string, unknown>;
    expect(parsed.format).toBe("geocalc-result");
    expect(parsed.version).toBe(1);
    expect(parsed.calculator).toBe("Traverse");
    expect(parsed.blocks).toEqual(result.blocks);
    expect(parsed.working).toEqual(["d = √(ΔE² + ΔN²)"]);
  });
});
