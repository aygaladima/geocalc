// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { CalculatorView } from "../src/ui/CalculatorView";
import { byId } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";
import type { Ctx, Values } from "../src/calculators/types";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ctx: Ctx = {
  dec: 3,
  angle: "dms",
  f: (n, d) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg) => formatAngle(deg, "dms", 3),
};

describe("saving a calculation into a project", () => {
  it("stores a provenance record when Compute is pressed with a project open", async () => {
    const calc = byId("angles")!;
    const values: Values = { ...calc.example };
    const saved: { calculatorId: string; inputs: Record<string, string | boolean>; appVersion: string }[] = [];
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <CalculatorView
          calc={calc}
          values={values}
          setValues={() => undefined}
          ctx={ctx}
          fav={false}
          toggleFav={() => undefined}
          project={{ projectId: "p1", projectName: "Yola Industrial Layout" }}
          onRunSaved={async (run) => { saved.push(run); }}
        />,
      ),
    );
    const compute = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Compute");
    expect(compute).toBeTruthy();
    await act(async () => compute!.click());
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    expect(saved).toHaveLength(1);
    expect(saved[0].calculatorId).toBe("angles");
    expect(saved[0].appVersion).toBe("2.0.0-dev");
    expect(host.textContent).toContain("Saved to contract");
    expect(host.textContent).toContain("Yola Industrial Layout");
  });

  it("does not save anything when no project is open", async () => {
    const calc = byId("angles")!;
    const saved: unknown[] = [];
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <CalculatorView
          calc={calc}
          values={{ ...calc.example }}
          setValues={() => undefined}
          ctx={ctx}
          fav={false}
          toggleFav={() => undefined}
          project={null}
          onRunSaved={async (run) => { saved.push(run); }}
        />,
      ),
    );
    const compute = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Compute");
    await act(async () => compute!.click());
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(saved).toHaveLength(0);
    expect(host.textContent).not.toContain("Saved to contract");
    // Without a contract, the calculator shows it is not saved and offers Save.
    expect(host.textContent).toContain("Not saved to a contract");
    expect(Array.from(host.querySelectorAll("button")).some((b) => b.textContent?.trim() === "Save")).toBe(true);
  });
});
