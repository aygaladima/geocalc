// @vitest-environment jsdom
// Stage 1 of the redesign: the tokens, the location line, the two-column page
// and the signals that do not rely on colour. What is asserted here is the
// stylesheet and the rendered structure; none of it has been seen on screen.
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import App from "../src/App";
import { Results } from "../src/ui/Results";
import { Plot } from "../src/ui/Plot";

const css = readFileSync("src/index.css", "utf8");
const block = (selector: string) => {
  const start = css.indexOf(selector);
  if (start < 0) return "";
  const open = css.indexOf("{", start);
  return css.slice(open + 1, css.indexOf("}", open));
};

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function open(hash: string) {
  localStorage.clear();
  location.hash = hash;
  window.scrollTo = () => undefined;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(<App />));
  return { host, root };
}

describe("tokens", () => {
  it("has one spacing and radius scale", () => {
    for (const token of ["--space-1: 4px", "--space-2: 8px", "--space-3: 12px", "--space-4: 16px", "--space-5: 24px", "--space-6: 32px"]) {
      expect(css).toContain(token);
    }
    for (const token of ["--radius-sm: 4px", "--radius-md: 8px", "--radius-lg: 12px"]) {
      expect(css).toContain(token);
    }
  });

  it("uses the scale in the shared parts, so buttons, fields and cards match", () => {
    expect(block(".btn {")).toContain("padding: 10px var(--space-4)");
    expect(block(".card {")).toContain("padding: var(--space-4)");
    expect(block(".card {")).toContain("border-radius: var(--radius-md)");
    expect(block(".dialog {")).toContain("padding: var(--space-5)");
    expect(block("table.data th {")).toContain("padding: var(--space-2)");
  });

  it("keeps a dark theme for every colour the new parts use", () => {
    const dark = css.slice(css.indexOf(':root[data-theme="dark"]'));
    for (const token of ["--bg", "--panel", "--ink", "--muted", "--line", "--accent", "--accent-ink", "--error", "--success", "--warn"]) {
      expect(dark.slice(0, 600), token).toContain(`${token}:`);
    }
  });
});

describe("the calculator page", () => {
  it("shows where you are, above the title", async () => {
    const { host, root } = await open("/traverse");
    const crumb = host.querySelector(".crumb")?.textContent ?? "";
    expect(crumb).toContain("Core Surveying");
    expect(crumb).toContain("Traverse computation");
    expect(crumb.indexOf("Core Surveying")).toBeLessThan(crumb.indexOf("Traverse"));
    root.unmount();
  });

  it("puts the answers first and marks the block that holds them", async () => {
    const { host, root } = await open("/area-coordinates");
    const first = host.querySelector(".calc-results .card");
    expect(first?.className).toContain("key-answers");
    // The area is the point of this calculator, so it is in that first block.
    expect(first?.textContent).toContain("Area (m²)");
    root.unmount();
  });

  it("groups related fields under a heading", async () => {
    const { host, root } = await open("/traverse");
    const groups = Array.from(host.querySelectorAll(".field-group")).map((g) => g.textContent);
    expect(groups).toEqual(["Traverse", "Tolerance and method", "Observations"]);
    root.unmount();
  });

  it("says pass and fail with a sign as well as a colour", async () => {
    const { host, root } = await open("/traverse");
    const passes = Array.from(host.querySelectorAll(".check-line .pass"));
    expect(passes.length).toBeGreaterThan(0);
    for (const p of passes) {
      expect(p.textContent).toMatch(/^✓/);
      expect(p.getAttribute("aria-label")).toBe("Passes");
    }
    root.unmount();
  });

  it("has one main button and quieter ones beside it", async () => {
    const { host, root } = await open("/traverse");
    const bar = host.querySelector(".row.no-print")!;
    const buttons = Array.from(bar.querySelectorAll("button"));
    expect(buttons.filter((b) => b.className.includes("ghost")).length).toBeGreaterThan(1);
    expect(buttons.filter((b) => !b.className.includes("ghost")).length).toBe(1);
    root.unmount();
  });
});

describe("layout", () => {
  it("uses two columns only when there is room for both", () => {
    const wide = css.slice(css.indexOf("@media (min-width: 1080px)"));
    expect(wide).toContain("grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)");
    expect(block(".calc-grid {")).toContain("grid-template-columns: minmax(0, 1fr)");
  });

  it("keeps table headings in view while a long table scrolls", () => {
    expect(block("table.data th {")).toContain("position: sticky");
    expect(block("table.data th {")).toContain("top: 0");
    expect(block(".tablewrap {")).toContain("overflow: auto");
  });

  it("folds the top-bar actions away on a phone", () => {
    const narrow = css.slice(css.indexOf("@media (max-width: 760px)"));
    expect(narrow).toContain(".tb-actions { display: none; }");
    expect(narrow).toContain(".tb-more { display: inline-block; }");
  });

  it("gives the folded actions a menu with the same items", async () => {
    const { host, root } = await open("/traverse");
    const more = host.querySelector<HTMLButtonElement>(".tb-more")!;
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await act(async () => more.click());
    const sheet = host.querySelector("nav.tb-sheet")!;
    const labels = Array.from(sheet.querySelectorAll("button")).map((b) => b.textContent);
    // Only what is left in the bar: Settings.
    expect(labels).toEqual(["Settings"]);
    root.unmount();
  });

  it("shows only search, the Project · Contract control and Settings in the bar", async () => {
    const { host, root } = await open("/traverse");
    const bar = host.querySelector(".topbar")!;
    expect(bar.querySelector(".search input")).toBeTruthy();
    expect(bar.querySelector("[aria-label='Project and contract']")).toBeTruthy();
    expect(Array.from(bar.querySelectorAll(".tb-actions button")).map((b) => b.textContent)).toEqual(["Settings"]);
    expect(bar.textContent).not.toContain("Workflows");
    root.unmount();
  });
});

describe("the menu on a phone", () => {
  const setValue = async (el: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const stubPhone = (phone: boolean) => {
    (window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({ matches: phone, media: q });
  };
  const unstub = () => {
    delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  };

  it("gives the drawer a heading and a Close button", async () => {
    const { host, root } = await open("/traverse");
    const nav = host.querySelector<HTMLElement>("nav.rail")!;
    await act(async () => host.querySelector<HTMLButtonElement>(".menu-btn")!.click());
    expect(nav.classList.contains("open")).toBe(true);
    expect(nav.querySelector(".rail-head")?.textContent).toContain("Calculators");
    await act(async () => nav.querySelector<HTMLButtonElement>(".rail-head button")!.click());
    expect(nav.classList.contains("open")).toBe(false);
    // Escape closes it too.
    await act(async () => host.querySelector<HTMLButtonElement>(".menu-btn")!.click());
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    expect(nav.classList.contains("open")).toBe(false);
    root.unmount();
  });

  it("opens the drawer when a search is typed on a phone", async () => {
    stubPhone(true);
    const { host, root } = await open("/traverse");
    await setValue(host.querySelector<HTMLInputElement>(".search input")!, "UTM");
    expect(host.querySelector("nav.rail")!.classList.contains("open")).toBe(true);
    root.unmount();
    unstub();
  });

  it("leaves the menu alone for the same search on a desktop", async () => {
    stubPhone(false);
    const { host, root } = await open("/traverse");
    await setValue(host.querySelector<HTMLInputElement>(".search input")!, "UTM");
    expect(host.querySelector("nav.rail")!.classList.contains("open")).toBe(false);
    root.unmount();
    unstub();
  });
});

describe("results, checks and charts", () => {
  it("keeps numbers right-aligned at every width", () => {
    expect(block(".kv > div:nth-child(even)")).toContain("text-align: right");
    // A phone must not switch the values to the left.
    const narrow = css.slice(css.indexOf("@media (max-width: 600px)"));
    expect(narrow).not.toContain(".kv { grid-template-columns: 1fr; }");
    expect(narrow).not.toContain("text-align: left; padding-left: 0;");
    expect(block("table.data td {")).toContain("text-align: right");
    // The first column holds names, so it stays left.
    expect(block("table.data th:first-child, table.data td:first-child {")).toContain("text-align: left");
  });

  it("writes a warning with an icon as well as its colour", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <Results
          blocks={[
            { kind: "note", tone: "warn", text: "The angular misclosure is near the limit." },
            { kind: "checks", items: [{ label: "Angular closure", pass: false, detail: "12″ over 10″" }] },
          ]}
        />,
      ),
    );
    const icon = host.querySelector(".note.warn .note-icon")!;
    expect(icon.textContent).toBe("⚠");
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(host.querySelector(".note.warn")?.textContent).toContain("The angular misclosure");
    const fail = host.querySelector(".check-line .fail")!;
    expect(fail.textContent).toBe("✕ Fails");
    expect(fail.getAttribute("aria-label")).toBe("Fails");
    root.unmount();
  });

  it("keeps a chart label on the drawing at the right edge", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(<Plot data={{ points: [{ e: 0, n: 0, label: "A" }, { e: 100, n: 0, label: "B" }] }} title="Two points" />),
    );
    const b = Array.from(host.querySelectorAll<SVGTextElement>("text")).find((t) => t.textContent === "B")!;
    const a = Array.from(host.querySelectorAll<SVGTextElement>("text")).find((t) => t.textContent === "A")!;
    expect(b.getAttribute("text-anchor")).toBe("end");
    // The label ends 8 units before its point, which is at the right edge.
    expect(Number(b.getAttribute("x"))).toBeLessThanOrEqual(604);
    expect(Number(b.getAttribute("x"))).toBeGreaterThan(Number(a.getAttribute("x"))!);
    expect(a.getAttribute("text-anchor")).toBe("start");
    root.unmount();
  });
});

describe("widths and themes", () => {
  it("has a rule at each width the design is checked at", () => {
    for (const width of ["@media (max-width: 400px)", "@media (max-width: 560px)", "@media (max-width: 600px)", "@media (max-width: 760px)", "@media (max-width: 880px)", "@media (min-width: 1080px)"]) {
      expect(css, width).toContain(width);
    }
  });

  it("gives light and dark the same set of colour tokens", () => {
    const light = block(":root {");
    const dark = block(':root[data-theme="dark"] {');
    for (const token of ["--bg", "--panel", "--ink", "--muted", "--line", "--accent", "--accent-ink", "--error", "--success", "--warn"]) {
      expect(light, token).toContain(`${token}:`);
      expect(dark, token).toContain(`${token}:`);
    }
    // A badge must not hard-code a colour that only suits one theme.
    expect(css).not.toContain("color: #2f5a3a");
    expect(block(".badge.impl-stable {")).toContain("var(--success)");
  });
});
