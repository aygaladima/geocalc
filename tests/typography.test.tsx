// @vitest-environment jsdom
// The typography is a design contract, so it is asserted rather than eyeballed:
// the tokens, the sizes that must not drift, and the menu rules that make it
// usable on a phone. Reading the stylesheet is not the same as seeing it — the
// real-browser checks are listed in docs/GEOCALC_2.0_HUMAN_ACTIONS.md.
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import App from "../src/App";
import { CALCULATORS } from "../src/calculators";
import { catalogueById, menuLabel, searchCatalogue } from "../src/catalogue";

const css = readFileSync("src/index.css", "utf8");
const rule = (selector: string) => {
  const start = css.indexOf(selector);
  if (start < 0) return "";
  const open = css.indexOf("{", start);
  return css.slice(open + 1, css.indexOf("}", open));
};

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("type scale", () => {
  it("is defined in rem, at the sizes the design calls for", () => {
    const expected: [string, string][] = [
      ["--fs-page-title", "2.125rem"], // 34px
      ["--lh-page-title", "2.375rem"], // 38px
      ["--fs-section", "1.375rem"], // 22px
      ["--lh-section", "1.75rem"], // 28px
      ["--fs-body", "1rem"], // 16px
      ["--lh-body", "1.5rem"], // 24px
      ["--fs-menu-item", "0.9375rem"], // 15px
      ["--lh-menu-item", "1.25rem"], // 20px
      ["--fs-small", "0.875rem"], // 14px
      ["--lh-small", "1.25rem"], // 20px
      ["--fs-mono", "1rem"], // 16px
      ["--fs-min", "0.8125rem"], // 13px
    ];
    for (const [name, value] of expected) {
      expect(css, name).toContain(`${name}: ${value};`);
    }
  });

  it("loads Barlow in the three weights the design uses, for offline use", () => {
    expect(css).toContain('@import "@fontsource/barlow/latin-400.css";');
    expect(css).toContain('@import "@fontsource/barlow/latin-500.css";');
    expect(css).toContain('@import "@fontsource/barlow/latin-600.css";');
  });

  it("sets body text in Barlow at 16px over 24px, weight 400", () => {
    const body = rule("\nbody {");
    expect(body).toContain("font-family: var(--font-body)");
    expect(body).toContain("font-size: var(--fs-body)");
    expect(body).toContain("line-height: var(--lh-body)");
    expect(body).toContain("font-weight: var(--w-regular)");
    expect(css).toContain('--font-body: "Barlow"');
  });

  it("uses the condensed face only for display, and never lets text fall below 13px", () => {
    expect(rule("h1.page")).toContain("font-family: var(--font-display)");
    expect(rule(".card > h2, .card > h3")).toContain("font-family: var(--font-display)");
    // Every explicit font size is a token, except the wordmark, the print style
    // and text inside a scaled SVG drawing.
    const sizes = css.match(/font-size: [^;]+;/g) ?? [];
    const outliers = sizes.filter((s) => !s.includes("var(--fs-"));
    expect(outliers).toEqual([
      "font-size: 1.5rem;", // .brand
      "font-size: 1.25rem;", // .brand on a narrow screen
      "font-size: 11px;", // inside a 640-unit viewBox, about 14px on screen
      "font-size: 1.4rem;", // the favourite star glyph
      "font-size: 11pt;", // print
      "font-size: 1.1rem;", // .brand at 400px
    ]);
  });
});

describe("menu", () => {
  it("uses one size and one face for every line of the menu", () => {
    // The three lines that set type, and the two that only override weight,
    // colour and indent — the levels must not re-declare a size or a face.
    for (const line of [rule(".rail h3 {"), rule(".rail button.item {"), rule(".rail summary {")]) {
      expect(line, line).toContain("font-size: var(--fs-menu-item)");
      expect(line, line).toContain("line-height: var(--lh-menu-item)");
      expect(line, line).toContain("font-family: var(--font-body)");
    }
    for (const line of [rule(".rail .domain > summary {"), rule(".rail .discipline > summary {")]) {
      expect(line, line).not.toContain("font-size");
      expect(line, line).not.toContain("font-family");
    }
    // No menu rule may use the condensed face.
    for (const r of css.match(/\.rail[^{}]*\{[^}]*\}/g) ?? []) {
      expect(r, r).not.toContain("var(--font-display)");
    }
    // 15px over 20px, which is what the two tokens stand for.
    expect(css).toContain("--fs-menu-item: 0.9375rem;");
    expect(css).toContain("--lh-menu-item: 1.25rem;");
  });

  it("tells the levels apart by weight, colour and indent only", () => {
    const domain = rule(".rail .domain > summary {");
    expect(domain).toContain("font-weight: var(--w-semibold)");
    expect(domain).toContain("color: var(--ink)");
    expect(domain).toContain("padding-left: 12px");

    const discipline = rule(".rail .discipline > summary {");
    expect(discipline).toContain("font-weight: var(--w-semibold)");
    expect(discipline).toContain("color: var(--muted)");
    // 12px further in than the domain, after the same 12px arrow.
    expect(discipline).toContain("padding-left: 24px");

    const item = rule(".rail button.item {");
    expect(item).toContain("font-weight: var(--w-regular)");
    expect(item).toContain("color: var(--ink)");
    // 28px further in than the domain: 12 + 12 arrow + 28.
    expect(item).toContain("padding: 0 12px 0 52px");
  });

  it("gives every level the same height and the same arrow", () => {
    for (const selector of [".rail summary {", ".rail button.item {"]) {
      expect(rule(selector), selector).toContain("min-height: 44px");
    }
    const arrow = rule(".rail summary::before {");
    expect(arrow).toContain('content: "▸"');
    expect(arrow).toContain("width: 12px");
    expect(css).toContain('.rail details[open] > summary::before { content: "▾"; }');
  });

  it("groups the levels with a rule and air, and keeps the selected item solid", () => {
    const between = rule(".rail .domain + .domain {");
    expect(between).toContain("border-top: 1px solid var(--line)");
    expect(rule(".rail .discipline {")).toContain("margin-top: var(--space-2)");
    const selected = rule('.rail button.item[aria-current="page"]');
    expect(selected).toContain("background: var(--accent)");
    expect(selected).toContain("font-weight: var(--w-semibold)");
  });

  it("drops the bracketed suffix from a menu label but keeps it in search", () => {
    expect(menuLabel("Coordinate geometry (COGO)")).toBe("Coordinate geometry");
    expect(menuLabel("Traverse computation")).toBe("Traverse computation");
    // The suffix is still searchable, because search reads the full discipline.
    expect(searchCatalogue("COGO").length).toBeGreaterThan(0);
    expect(searchCatalogue("COGO").every((e) => e.discipline === "Coordinate geometry (COGO)")).toBe(true);
  });

  it("shows a short name in the menu and the full name on the page", async () => {
    window.scrollTo = () => undefined;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<App />));
    const menu = Array.from(host.querySelectorAll<HTMLButtonElement>("nav button.item"));
    expect(menu.length).toBe(CALCULATORS.length);
    for (const c of CALCULATORS) {
      const short = catalogueById(c.id)!.menuTitle;
      // A short name may be longer than a very terse title ("Angles & bearings"),
      // but it must always fit the rail.
      expect(short.length, `${c.id} menu name`).toBeLessThanOrEqual(Math.max(c.title.length, 28));
      expect(menu.some((b) => b.textContent === short), `${c.id} in the menu`).toBe(true);
    }
    // The example the design asked for.
    expect(catalogueById("cogo-join-polar")!.menuTitle).toBe("Join and polar");
    expect(catalogueById("cogo-join-polar")!.title).toBe("Join & polar (coordinate geometry)");
    root.unmount();
  });

  it("keeps the full name in search results", () => {
    const hit = searchCatalogue("Join & polar")[0];
    expect(hit?.title).toBe("Join & polar (coordinate geometry)");
  });

  it("has a layout for 360px, tablet and desktop", () => {
    expect(css).toContain("@media (max-width: 400px)");
    expect(css).toContain("@media (max-width: 880px)");
    expect(css).toContain("@media (max-width: 560px)");
  });
});
