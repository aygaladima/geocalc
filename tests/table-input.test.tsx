// @vitest-environment jsdom
// The table input is a view over the text the calculators have always read.
// These tests hold it to that: the same value in, the same value out, for every
// calculator that has a table, and the same result from the table as from the
// text editor.
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import App from "../src/App";
import { CALCULATORS } from "../src/calculators";
import { readTableText, writeTableText } from "../src/ui/TableInput";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ctx = { dec: 4, angle: "dms" as const, f: (n: number, d?: number) => n.toFixed(d ?? 4), ang: (d: number) => String(d) };
const css = readFileSync("src/index.css", "utf8");

/** Every multi-line field that the app shows as a table. */
const tableFields = CALCULATORS.flatMap((calc) =>
  calc.fields
    .filter((f) => f.type === "textarea" && ((f.columns?.length ?? 0) > 0 || (f.importColumns?.length ?? 0) > 0))
    .map((f) => ({ calc, field: f })),
);

describe("the table does not change a value", () => {
  it("is used for a multi-line field, and leaves free text alone", () => {
    expect(tableFields.length).toBeGreaterThan(30);
    // A field with no columns is still a text box, such as the NMEA sentence.
    const nmea = CALCULATORS.find((c) => c.id === "nmea-decoder")!;
    expect(nmea.fields.every((f) => f.type !== "textarea" || (f.importColumns?.length ?? 0) === 0)).toBe(true);
  });

  it("gives back exactly the example it was given, for every calculator", () => {
    for (const { calc, field } of tableFields) {
      const text = String(calc.example[field.key] ?? "");
      const width = (field.columns ?? field.importColumns ?? []).length;
      const parsed = readTableText(text, width);
      if (parsed.comments.length || parsed.extra.length || parsed.mixed) continue; // checked below
      const back = writeTableText(parsed.rows, text);
      expect(back, `${calc.id}.${field.key}`).toBe(text);
    }
  });

  it("refuses, rather than corrupts, a field whose example has a comment line", () => {
    // map-accuracy's example starts with a comment. A table would drop it and
    // shift every line number, so that field must open as text.
    const withComments = tableFields.filter(({ calc, field }) => {
      const text = String(calc.example[field.key] ?? "");
      return readTableText(text, (field.columns ?? field.importColumns ?? []).length).comments.length > 0;
    });
    expect(withComments.map((x) => `${x.calc.id}.${x.field.key}`)).toContain("map-accuracy.pts");
  });

  it("computes the same result from the table as from the text", () => {
    for (const { calc, field } of tableFields) {
      const text = String(calc.example[field.key] ?? "");
      const width = (field.columns ?? field.importColumns ?? []).length;
      const parsed = readTableText(text, width);
      if (parsed.comments.length || parsed.extra.length || parsed.mixed) continue;
      const back = writeTableText(parsed.rows, text)!;
      const a = JSON.stringify(calc.compute({ ...calc.example, [field.key]: text }, ctx));
      const b = JSON.stringify(calc.compute({ ...calc.example, [field.key]: back }, ctx));
      expect(b, `${calc.id}.${field.key}`).toBe(a);
    }
  });

  it("keeps trailing zeros and does not reorder or drop a row", () => {
    const text = "A, 90 00 20, 120.000\nB, 89 59 40, 80.020\nC, 90 00 30, 120.050";
    const back = writeTableText(readTableText(text, 3).rows, text)!;
    expect(back).toBe(text);
    expect(back).toContain("120.000");
    expect(back.indexOf("A")).toBeLessThan(back.indexOf("B"));
  });

  it("keeps a short row short, instead of inventing values for it", () => {
    const { rows } = readTableText("A, 90 00 20, 120.000\nB", 3);
    expect(rows[1]).toEqual(["B"]);
    expect(writeTableText(rows, "A, 90 00 20, 120.000\nB")).toBe("A, 90 00 20, 120.000\nB");
  });
});

describe("when the text cannot be a table", () => {
  it("says why, instead of hiding a comment line", () => {
    const { comments } = readTableText("# set up on 4 March\nA, 1, 2", 3);
    expect(comments).toEqual([{ line: 1, text: "# set up on 4 March" }]);
  });

  it("says why, instead of dropping a value past the last column", () => {
    const { extra } = readTableText("A, 1, 2, 9", 3);
    expect(extra).toEqual([1]);
    // A trailing empty cell is not a value.
    expect(readTableText("A, 1, 2,", 3).extra).toEqual([]);
  });

  it("refuses to write a value that contains a separator, rather than splitting it", () => {
    expect(writeTableText([["A", "1,5", "2"]], "")).toBeNull();
  });

  it("uses the separator the text already has", () => {
    expect(writeTableText([["A", "1", "2"]], "A; 1; 2")).toBe("A; 1; 2");
    expect(writeTableText([["A", "1", "2"]], "A\t1\t2")).toBe("A\t1\t2");
  });
});

describe("the table in the app", () => {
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

  const setValue = async (el: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const cell = (host: HTMLElement, r: number, c: number) => host.querySelector<HTMLInputElement>(`input[data-row="${r}"][data-col="${c}"]`)!;
  const rowsOf = (host: HTMLElement) => host.querySelectorAll("table.ti tbody tr").length;

  it("marks the exact bad cell and says what is wrong with it", async () => {
    const { host, root } = await open("/traverse");
    await setValue(cell(host, 0, 2), "abc");
    expect(cell(host, 0, 2).getAttribute("aria-invalid")).toBe("true");
    expect(host.querySelector(".ti-problems")?.textContent).toMatch(/Row 1, Distance: “abc” is not a number/);
    expect(cell(host, 0, 1).getAttribute("aria-invalid")).toBeNull();
    root.unmount();
  });

  it("adds and deletes a row", async () => {
    const { host, root } = await open("/area-coordinates");
    const before = rowsOf(host);
    const add = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "+ Add row")!;
    await act(async () => add.click());
    expect(rowsOf(host)).toBe(before + 1);
    const del = host.querySelector<HTMLButtonElement>('button[aria-label="Delete row 1"]')!;
    await act(async () => del.click());
    expect(rowsOf(host)).toBe(before);
    root.unmount();
  });

  it("pastes a block from Excel, fills the rectangle, and can be undone", async () => {
    const { host, root } = await open("/traverse");
    const target = cell(host, 3, 1);
    const before = cell(host, 3, 0).value;
    // jsdom has no DataTransfer, so the event carries the clipboard itself.
    const ev = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: { getData: (t: string) => string } };
    ev.clipboardData = { getData: () => "45 00 00\t125.500\n46 00 00\t126.500\n" };
    await act(async () => {
      target.dispatchEvent(ev);
    });
    expect(rowsOf(host)).toBe(5);
    expect(cell(host, 3, 1).value).toBe("45 00 00");
    expect(cell(host, 3, 2).value).toBe("125.500");
    expect(cell(host, 4, 1).value).toBe("46 00 00");
    expect(cell(host, 4, 2).value).toBe("126.500");
    // The first column was not touched by a paste that started in column 2.
    expect(cell(host, 3, 0).value).toBe(before);
    const undo = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.startsWith("Undo"))!;
    expect(undo).toBeTruthy();
    await act(async () => undo.click());
    expect(rowsOf(host)).toBe(4);
    expect(cell(host, 3, 2).value).toBe("79.985");
    root.unmount();
  });

  it("keeps the first column still while the rest scrolls, on a phone", () => {
    const media = css.slice(css.indexOf("@media (max-width: 880px)"));
    expect(media).toContain("table.ti td:first-child { position: sticky; left: 0");
  });

  it("offers the text editor, which keeps every character", async () => {
    const { host, root } = await open("/traverse");
    const edit = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Edit as text")!;
    await act(async () => edit.click());
    const ta = host.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(ta.value).toBe("A, 90 00 20, 120.000\nB, 89 59 40, 80.020\nC, 90 00 30, 120.050\nD, 90 00 00, 79.985");
    const back = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Edit as table")!;
    await act(async () => back.click());
    expect(rowsOf(host)).toBe(4);
    root.unmount();
  });
});

describe("importing into a field that already has rows", () => {
  it("asks before replacing them, and can add the new rows after", async () => {
    localStorage.clear();
    location.hash = "/area-coordinates";
    window.scrollTo = () => undefined;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<App />));
    const open = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.includes("Import data"))!;
    await act(async () => open.click());
    const dialog = host.querySelector('[role="dialog"]')!;
    const paste = dialog.querySelector<HTMLTextAreaElement>('textarea[aria-label="Data to import"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(paste, "X, 10, 20\nY, 30, 40");
      paste.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const use = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.startsWith("Use these"))!;
    await act(async () => use.click());

    const ask = Array.from(host.querySelectorAll<HTMLElement>('[role="dialog"]')).find((d) => d.textContent?.includes("already has"))!;
    expect(ask).toBeTruthy();
    expect(ask.textContent).toContain("already has 5 rows");

    const add = Array.from(ask.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Add after them")!;
    await act(async () => add.click());
    expect(host.querySelectorAll("table.ti tbody tr").length).toBe(7);
    expect(host.querySelector<HTMLInputElement>('input[data-row="5"][data-col="0"]')!.value).toBe("X");
    root.unmount();
  });

  it("replaces the rows when that is what was asked for", async () => {
    localStorage.clear();
    location.hash = "/area-coordinates";
    window.scrollTo = () => undefined;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<App />));
    const open = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.includes("Import data"))!;
    await act(async () => open.click());
    const dialog = host.querySelector('[role="dialog"]')!;
    const paste = dialog.querySelector<HTMLTextAreaElement>('textarea[aria-label="Data to import"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(paste, "X, 10, 20\nY, 30, 40");
      paste.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const use = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.startsWith("Use these"))!;
    await act(async () => use.click());
    const ask = Array.from(host.querySelectorAll<HTMLElement>('[role="dialog"]')).find((d) => d.textContent?.includes("already has"))!;
    const replace = Array.from(ask!.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === "Replace them")!;
    await act(async () => replace.click());
    expect(host.querySelectorAll("table.ti tbody tr").length).toBe(2);
    expect(host.querySelector<HTMLInputElement>('input[data-row="0"][data-col="0"]')!.value).toBe("X");
    root.unmount();
  });
});
