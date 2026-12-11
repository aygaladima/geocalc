// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactElement } from "react";
import { ImportDialog } from "../src/ui/Dialogs";
import { ImportWizard } from "../src/ui/ImportWizard";
import type { ImportedDataset } from "../src/lib/dataio/types";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(ui: ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(ui));
  return { host, root };
}

async function click(host: HTMLElement, text: string, startsWith = false) {
  const button = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => {
    const label = b.textContent?.trim() ?? "";
    return startsWith ? label.startsWith(text) : label === text;
  });
  expect(button, text).toBeTruthy();
  await act(async () => button!.click());
}

const goodFile = { fileName: "points.csv", text: "Name,Easting,Northing\nA,1,2\nB,3,4\n" };

/** The same text as tests/fixtures/dataio/european.csv, kept inline so the test needs no file access. */
const europeanFixture =
  "Point;Easting;Northing;Height\n" +
  "A;1000,5;2000,25;10,5\n" +
  "B;3,5;4,5;20,25\n" +
  "C;1234,567;9876,543;30\n" +
  "D;0,25;0,5;1,75\n" +
  "E;12,5;34,5;56,5\n" +
  "F;789,1;123,4;567,8\n";

describe("import wizard", () => {
  it("walks a good comma file through every step and applies the rows", async () => {
    const applied: { text: string; dataset?: ImportedDataset }[] = [];
    let closed = 0;
    const { host, root } = await render(
      <ImportWizard
        roles={["Name", "Easting", "Northing"]}
        initial={goodFile}
        onApply={(text, dataset) => applied.push({ text, dataset })}
        onClose={() => { closed += 1; }}
      />,
    );

    expect(host.textContent).toContain("points.csv");
    expect(host.textContent).toContain("SHA-256");
    await click(host, "Next");
    expect(host.textContent).toContain("Step 2 of 4: Format");
    expect(host.textContent).toContain("Fields are separated by commas: high confidence");
    await click(host, "Next");
    expect(host.textContent).toContain("Step 3 of 4: Columns");
    expect(host.textContent).toContain("Easting (grid coordinate)");
    expect(host.textContent).toContain("Coordinate system");
    await click(host, "Next");
    expect(host.textContent).toContain("Step 4 of 4: Confirm");

    const use = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.startsWith("Use these"))!;
    expect(use.disabled).toBe(true);

    const boxes = Array.from(host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    expect(boxes).toHaveLength(3);
    for (const box of boxes) await act(async () => box.click());

    await click(host, "Use these", true);
    expect(applied).toHaveLength(1);
    expect(applied[0].text).toBe("A, 1, 2\nB, 3, 4");
    expect(applied[0].dataset?.rows).toHaveLength(2);
    expect(closed).toBe(1);
    root.unmount();
  });

  it("shows a European semicolon file with dots in the live preview", async () => {
    const { host, root } = await render(
      <ImportWizard
        roles={["Name", "Easting", "Northing", "Height"]}
        initial={{ fileName: "european.csv", text: europeanFixture }}
        onApply={() => undefined}
        onClose={() => undefined}
      />,
    );
    await click(host, "Next");
    expect(host.textContent).toContain("Fields are separated by semicolons");
    await click(host, "Next");
    expect(host.textContent).toContain("1000.5");
    expect(host.textContent).toContain("2000.25");
    await click(host, "Next");
    expect(host.textContent).toContain("decimal commas changed to decimal points");
    root.unmount();
  });

  it("lists a name that contains a comma as a problem", async () => {
    const { host, root } = await render(
      <ImportWizard
        roles={["Name", "Easting"]}
        initial={{ fileName: "names.csv", text: "Point;Easting\nA,B;10\n" }}
        onApply={() => undefined}
        onClose={() => undefined}
      />,
    );
    await click(host, "Next");
    await click(host, "Next");
    await click(host, "Next");
    expect(host.textContent).toContain("The name contains a comma, semicolon or tab");
    expect(host.textContent).toContain("line 2");
    expect(host.textContent).toContain("A,B");
    root.unmount();
  });

  it("shows the exact rejection message and keeps Next disabled for a PDF", async () => {
    const { host, root } = await render(
      <ImportWizard
        roles={["Name", "Easting"]}
        initial={{ fileName: "scan.pdf", bytes: new TextEncoder().encode("%PDF-1.4\nnot a data file") }}
        onApply={() => undefined}
        onClose={() => undefined}
      />,
    );
    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("This is a PDF document, not a data file.");
    expect(alert?.textContent).toContain("Export the table from the program that made it as CSV or TXT.");
    const next = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Next")!;
    expect(next.disabled).toBe(true);
    expect(host.textContent).toContain("Choose another file");
    root.unmount();
  });

  it("still renders ImportDialog with the old props", async () => {
    const { host, root } = await render(
      <ImportDialog roles={["Name", "Easting"]} onApply={() => undefined} onClose={() => undefined} />,
    );
    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute("aria-label")).toBe("Import data");
    expect(host.textContent).toContain("Choose a file");
    expect(host.textContent).toContain("Step 1 of 4: File");
    root.unmount();
  });
});
