// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App";
import { CALCULATORS } from "../src/calculators";
import { catalogueById } from "../src/catalogue";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("app shell", () => {
  it("opens every calculator pre-filled with a result and no error", async () => {
    window.scrollTo = () => undefined;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<App />));
    expect(host.textContent).toContain("GeoCalc");
    expect(host.textContent).toContain("Disclaimer");
    const buttons = () => Array.from(host.querySelectorAll<HTMLButtonElement>("nav button.item"));
    expect(buttons().length).toBe(CALCULATORS.length);
    for (const c of CALCULATORS) {
      // The menu shows the short name; the page keeps the full one.
      const menuName = catalogueById(c.id)?.menuTitle ?? c.title;
      const b = buttons().find((x) => x.textContent === menuName)!;
      expect(b, c.title).toBeTruthy();
      await act(async () => b.click());
      expect(host.querySelector("h1.page")?.textContent).toBe(c.title);
      expect(host.querySelector(".error"), `${c.title}: ${host.querySelector(".error")?.textContent}`).toBeNull();
      expect(host.querySelectorAll("section.card").length, c.title).toBeGreaterThan(1);
      // The page layout, in order: title and description, inputs, Compute,
      // results, checks and warnings, working, sources.
      expect(host.querySelector(".titlebar .hint")?.textContent?.length, `${c.title}: description`).toBeGreaterThan(0);
      expect(host.querySelector("form.card > h2")?.textContent, `${c.title}: inputs`).toBe("Inputs");
      expect(Array.from(host.querySelectorAll<HTMLButtonElement>("form.card button")).some((b) => b.textContent === "Compute"), `${c.title}: Compute`).toBe(true);
      expect(host.querySelector(".key-answers"), `${c.title}: key answers`).toBeTruthy();
      // Every check and warning the result holds is shown with its icon and word.
      const result = c.compute(c.example, { dec: 3, angle: "dms", f: (n: number) => String(n), ang: (d: number) => String(d) });
      const checks = result.blocks.flatMap((b) => (b.kind === "checks" ? b.items : []));
      if (checks.length) expect(host.querySelectorAll(".check-line").length, `${c.title}: checks`).toBe(checks.length);
      const warns = result.blocks.filter((b) => b.kind === "note" && b.tone === "warn").length;
      if (warns) expect(host.querySelectorAll(".note.warn .note-icon").length, `${c.title}: warnings`).toBe(warns);
      // A table with a short row would render out of line; a plot with nothing
      // to draw would show an empty frame.
      for (const b of result.blocks) {
        if (b.kind === "table") expect(b.rows.every((r) => r.length === b.columns.length), `${c.title}: table shape`).toBe(true);
        if (b.kind === "plot")
          expect((b.data.polys?.length ?? 0) + (b.data.points?.length ?? 0) + (b.data.circles?.length ?? 0) + (b.data.ellipses?.length ?? 0), `${c.title}: plot data`).toBeGreaterThan(0);
      }
      const plots = result.blocks.filter((b) => b.kind === "plot").length;
      if (plots) expect(host.querySelectorAll("svg.plot").length, `${c.title}: plots`).toBe(plots);
      const working = host.querySelector("section[aria-label='Working']");
      const sources = host.querySelector("section[aria-label='Sources']");
      expect(working, `${c.title}: working`).toBeTruthy();
      expect(sources, `${c.title}: sources`).toBeTruthy();
      // Sources come after the working, and say what the method rests on.
      expect(working!.compareDocumentPosition(sources!) & Node.DOCUMENT_POSITION_FOLLOWING, `${c.title}: sources after working`).toBeTruthy();
      expect(sources!.querySelectorAll("li").length, `${c.title}: a source`).toBeGreaterThan(0);
    }
    // saved inputs survive a re-render
    expect(localStorage.getItem("sc.last")).toBeTruthy();
    root.unmount();
  }, 60_000);
  it("shows a plain-sentence error for bad input", async () => {
    localStorage.clear();
    location.hash = "/cogo-join-polar";
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<App />));
    // The multi-line field is a table: put a bad value in one cell.
    const cell = host.querySelector<HTMLInputElement>('input[data-row="0"][data-col="1"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(cell, "abc");
      cell.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => host.querySelector<HTMLButtonElement>("button[type=submit]")!.click());
    expect(host.querySelector(".error")?.textContent).toMatch(/Line 1: Easting "abc" is not a number/);
    // The bad cell is marked, and the reason is written out.
    expect(cell.getAttribute("aria-invalid")).toBe("true");
    expect(host.querySelector(".ti-problems")?.textContent).toMatch(/Row 1, Easting: “abc” is not a number/);
    root.unmount();
  });
});
