// @vitest-environment jsdom
// The home page shows only what is stored: recent calculators, favourites and
// the open project. When a list is empty it says what to do, instead of
// showing sample entries that look like data.
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App";
import { CALCULATORS } from "../src/calculators";
import { catalogueById, DOMAINS } from "../src/catalogue";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function open() {
  window.scrollTo = () => undefined;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(<App />));
  return { host, root };
}

afterEach(() => {
  localStorage.clear();
  location.hash = "";
  document.body.innerHTML = "";
});

describe("home page", () => {
  it("is the landing page when the URL names no calculator", async () => {
    localStorage.clear();
    location.hash = "";
    const { host } = await open();
    expect(host.querySelector("h1.page")?.textContent).toContain("Surveying");
    expect(host.querySelector(".home")).toBeTruthy();
    // No calculator is open, so no calculator page is rendered.
    expect(host.querySelector("form.card")).toBeNull();
    // The menu is still the way into every calculator.
    expect(host.querySelectorAll("nav button.item").length).toBe(CALCULATORS.length);
  });

  it("names each empty list and says how to fill it", async () => {
    localStorage.clear();
    location.hash = "";
    const { host } = await open();
    const text = host.querySelector(".home")!.textContent ?? "";
    expect(text).not.toMatch(/workspace|work package|folder|\bjob\b/i);
    expect(text).toContain("No calculators used yet");
    expect(text).toContain("No favourites yet");
    expect(text).toContain("No contract open");
    // The four domains are real, not placeholders.
    for (const d of DOMAINS) expect(text).toContain(d.name);
    expect(host.querySelectorAll(".domain-card").length).toBe(4);
  });

  it("shows the favourites, recent calculators and project that are stored", async () => {
    localStorage.setItem("sc.favs", JSON.stringify(["traverse", "area-coordinates"]));
    localStorage.setItem("sc.recent", JSON.stringify(["level-book", "traverse"]));
    localStorage.setItem("sc.currentProject", JSON.stringify({ projectId: "p1", projectName: "Kano East", workPackageId: "w1", workPackageName: "Boundary" }));
    location.hash = "";
    const { host } = await open();
    const home = host.querySelector(".home")!;
    expect(home.textContent).toContain(catalogueById("traverse")!.title);
    expect(home.textContent).toContain(catalogueById("level-book")!.title);
    expect(home.textContent).toContain("Kano East");
    expect(home.textContent).not.toContain("Work package");
    expect(home.textContent).not.toContain("No favourites yet");
    expect(home.textContent).not.toContain("No contract open");
  });

  it("searches the catalogue and opens a result", async () => {
    localStorage.clear();
    location.hash = "";
    const { host, root } = await open();
    const input = host.querySelector<HTMLInputElement>(".home-search input")!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input, "UTM");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const results = Array.from(host.querySelectorAll<HTMLButtonElement>(".home-results .home-item"));
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((b) => (b.textContent ?? "").length > 0)).toBe(true);
    await act(async () => results[0].click());
    const opened = catalogueById(location.hash.replace(/^#\//, ""));
    expect(opened).toBeTruthy();
    expect(host.querySelector("h1.page")?.textContent).toBe(opened!.title);
    expect(host.querySelector("form.card")).toBeTruthy();
    root.unmount();
  });

  it("says so when a search matches nothing", async () => {
    localStorage.clear();
    location.hash = "";
    const { host } = await open();
    const input = host.querySelector<HTMLInputElement>(".home-search input")!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input, "zzzz-no-such-tool");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.querySelector(".home-results")?.textContent).toContain("No calculator matches");
  });

  it("opens the menu on a chosen domain", async () => {
    localStorage.clear();
    location.hash = "";
    const { host } = await open();
    const card = Array.from(host.querySelectorAll<HTMLButtonElement>(".domain-card")).find((b) => b.textContent?.includes("Geodesy"))!;
    await act(async () => card.click());
    const openDomain = host.querySelector<HTMLDetailsElement>("details.domain[open]");
    expect(openDomain?.querySelector(":scope > summary")?.textContent).toContain("Geodesy");
    expect(host.querySelector("nav.rail")?.classList.contains("open")).toBe(true);
  });

  it("returns home from a calculator through the brand", async () => {
    localStorage.clear();
    location.hash = "/traverse";
    const { host } = await open();
    expect(host.querySelector("h1.page")?.textContent).toBe(catalogueById("traverse")!.title);
    const brand = host.querySelector<HTMLButtonElement>("button.brand")!;
    await act(async () => brand.click());
    expect(host.querySelector(".home")).toBeTruthy();
  });
});
