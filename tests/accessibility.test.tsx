// @vitest-environment jsdom
// Keyboard and screen-reader checks that can be done without a browser:
// every interactive control has an accessible name, and the stylesheet keeps a
// visible focus ring. Real screen-reader and keyboard-only use remain
// outstanding and are listed in the QA report.
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { CalculatorView } from "../src/ui/CalculatorView";
import { byId } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ctx = {
  dec: 3,
  angle: "dms" as const,
  f: (n: number, d?: number) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg: number) => formatAngle(deg, "dms", 3),
};

function accessibleName(el: Element): string {
  const aria = el.getAttribute("aria-label") ?? el.getAttribute("aria-labelledby");
  if (aria) return aria;
  const id = el.id;
  if (id) {
    const label = document.querySelector(`label[for="${id.replace(/"/g, '\\"')}"]`);
    if (label?.textContent?.trim()) return label.textContent.trim();
  }
  const parentLabel = el.closest("label");
  if (parentLabel?.textContent?.trim()) return parentLabel.textContent.trim();
  return el.textContent?.trim() ?? "";
}

describe("accessible names", () => {
  it("gives every interactive control in a calculator a name", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const calc = byId("traverse")!;
    await act(async () =>
      root.render(
        <CalculatorView
          calc={calc}
          values={{ ...calc.example }}
          setValues={() => undefined}
          ctx={ctx}
          fav={false}
          toggleFav={() => undefined}
        />,
      ),
    );

    const controls = Array.from(host.querySelectorAll("button, input, select, textarea, a"));
    expect(controls.length).toBeGreaterThan(5);
    const unnamed = controls.filter((el) => accessibleName(el) === "").map((el) => el.outerHTML.slice(0, 120));
    expect(unnamed).toEqual([]);
  });

  it("keeps a visible focus ring for keyboard users", () => {
    const css = readFileSync("src/index.css", "utf8");
    expect(css).toContain(":focus-visible");
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline/);
  });

  it("has a narrow-screen layout rule", () => {
    const css = readFileSync("src/index.css", "utf8");
    expect(css).toMatch(/@media \(max-width: 400px\)/);
  });
});
