// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function openCalculator(hash: string) {
  localStorage.clear();
  location.hash = hash;
  window.scrollTo = () => undefined;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(<App />));
  return { host, root };
}

/** The text a table field stands for, rebuilt from its cells. */
const readTable = (host: HTMLElement) =>
  Array.from(host.querySelectorAll<HTMLTableRowElement>("table.ti tbody tr"))
    .map((tr) => Array.from(tr.querySelectorAll<HTMLInputElement>("input")).map((i) => i.value).join(", "))
    .join("\n");

const setValue = async (el: HTMLTextAreaElement | HTMLSelectElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLSelectElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  await act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLTextAreaElement ? "input" : "change", { bubbles: true }));
  });
};

describe("data import dialog", () => {
  it("detects a semicolon file with a header and decimal commas, then fills the calculator", async () => {
    const { host, root } = await openCalculator("/cogo-join-polar");

    const open = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.includes("Import data"));
    expect(open).toBeTruthy();
    await act(async () => open!.click());

    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute("aria-label")).toBe("Import data");

    const paste = dialog!.querySelector<HTMLTextAreaElement>('textarea[aria-label="Data to import"]')!;
    await setValue(paste, "Name;Easting;Northing\nA;1,5;2,5\nB;3,5;4,5");

    expect(dialog!.textContent).toContain("semicolon-separated");
    expect(dialog!.textContent).toContain("first row is a header");
    expect(dialog!.textContent).toContain("decimal comma");

    const selects = dialog!.querySelectorAll<HTMLSelectElement>("select");
    const mapping = Array.from(selects).filter((s) => s.id.startsWith("imp-map-"));
    expect(mapping).toHaveLength(3);
    expect(mapping[0].value).toBe("0");
    expect(mapping[1].value).toBe("1");
    expect(mapping[2].value).toBe("2");

    expect(dialog!.textContent).toContain("A");
    expect(dialog!.textContent).toContain("1,5");

    const use = Array.from(dialog!.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.startsWith("Use these"))!;
    await act(async () => use.click());
    // The field already holds the example, so the import asks before replacing it.
    const ask = Array.from(host.querySelectorAll<HTMLElement>('[role="dialog"]')).find((d) => d.textContent?.includes("already has"))!;
    expect(ask).toBeTruthy();
    const replace = Array.from(ask!.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Replace them")!;
    await act(async () => replace.click());

    expect(readTable(host)).toBe("A, 1.5, 2.5\nB, 3.5, 4.5");
    expect(host.querySelector(".error")).toBeNull();
    root.unmount();
  });

  it("pastes raw text into a field that takes the text as it is", async () => {
    const { host, root } = await openCalculator("/nmea-decoder");
    const open = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.includes("Import data"))!;
    await act(async () => open.click());
    const dialog = host.querySelector('[role="dialog"]')!;
    const paste = dialog.querySelector<HTMLTextAreaElement>('textarea[aria-label="Data to import"]')!;
    const sentence = "$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47";
    await setValue(paste, sentence);
    expect(dialog.textContent).toContain("Use pasted text");
    const use = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Use pasted text")!;
    await act(async () => use.click());
    // The field already holds an example, so the import asks before replacing it.
    const ask = Array.from(host.querySelectorAll<HTMLElement>('[role="dialog"]')).find((d) => d.textContent?.includes("already has"))!;
    const replace = Array.from(ask!.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Replace them")!;
    await act(async () => replace.click());
    // The field is a table now: the whole sentence is the first cell, commas and all.
    expect(host.querySelector<HTMLInputElement>('input[data-row="0"][data-col="0"]')!.value).toBe(sentence);
    root.unmount();
  });

  it("keeps focus in the paste box while typing", async () => {
    const { host, root } = await openCalculator("/cogo-join-polar");
    const open = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.includes("Import data"))!;
    await act(async () => open.click());
    const dialog = host.querySelector('[role="dialog"]')!;
    const paste = dialog.querySelector<HTMLTextAreaElement>('textarea[aria-label="Data to import"]')!;
    paste.focus();
    await setValue(paste, "Name,Easting");
    await setValue(paste, "Name,Easting,Northing");
    expect(document.activeElement).toBe(paste);
    root.unmount();
  });

  it("refuses a column used for two fields", async () => {
    const { host, root } = await openCalculator("/cogo-join-polar");
    const open = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.includes("Import data"))!;
    await act(async () => open.click());
    const dialog = host.querySelector('[role="dialog"]')!;
    const paste = dialog.querySelector<HTMLTextAreaElement>('textarea[aria-label="Data to import"]')!;
    await setValue(paste, "Name,Easting,Northing\nA,100,200");

    const selects = dialog.querySelectorAll<HTMLSelectElement>("select");
    const easting = Array.from(selects).find((s) => s.id === "imp-map-1")!;
    await setValue(easting, "0");

    expect(dialog.textContent).toMatch(/Column 1 is used for Name and Easting/);
    const use = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.startsWith("Use these"))!;
    expect(use.hasAttribute("disabled")).toBe(true);
    root.unmount();
  });
});
