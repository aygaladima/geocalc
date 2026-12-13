// @vitest-environment jsdom
// Security regression tests: one failing test per confirmed finding (see SECURITY_REPORT.md).
import { afterEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactElement } from "react";
import App from "../src/App";
import { ProjectsDialog } from "../src/ui/Dialogs";
import { DataImportDialog } from "../src/ui/DataImportDialog";
import type { Project } from "../src/ui/storage";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(ui: ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(ui));
  return { host, root };
}

async function chooseFile(host: HTMLElement, file: File) {
  const input = host.querySelector<HTMLInputElement>('input[type="file"]');
  expect(input, "file input").toBeTruthy();
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => input!.dispatchEvent(new Event("change", { bubbles: true })));
}

afterEach(() => {
  localStorage.clear();
  location.hash = "";
  document.body.innerHTML = "";
});

describe("SEC-001 malformed URL hash must not crash the app", () => {
  it("renders the calculator list when the hash has broken percent-encoding", async () => {
    location.hash = "#/%E0%A4%A";
    const { host } = await render(<App />);
    expect(host.textContent).toContain("GeoCalc");
  });
});

describe("SEC-002 a project file must be validated before it is stored", () => {
  it("rejects JSON whose values field is null instead of an object", async () => {
    const stored: Project[][] = [];
    const { host } = await render(
      <ProjectsDialog
        projects={[]}
        setProjects={(p) => stored.push(p)}
        onSave={() => undefined}
        onLoad={() => undefined}
        onClose={() => undefined}
      />,
    );
    const file = new File(['{"name":"bad","saved":"2024-01-01T00:00:00.000Z","values":null,"current":"cogo"}'], "bad.geocalc.json", {
      type: "application/json",
    });
    await chooseFile(host, file);
    expect(host.textContent).toContain("not a GeoCalc project");
    expect(stored).toHaveLength(0);
  });

  it("keeps rendering when stored calculator values are corrupted", async () => {
    localStorage.setItem("sc.values", "null");
    const { host } = await render(<App />);
    expect(host.textContent).toContain("GeoCalc");
  });
});

describe("SEC-003 the quick import must refuse files over the size limit", () => {
  it("shows the size message and does not load an oversized file", async () => {
    const { host } = await render(<DataImportDialog roles={["easting", "northing"]} onApply={() => undefined} onClose={() => undefined} />);
    const file = new File(["Easting,Northing\n1,2\n"], "big.csv", { type: "text/csv" });
    // Report a size over the 25 MB limit without allocating 25 MB in the test.
    Object.defineProperty(file, "size", { value: 26_214_401 });
    await chooseFile(host, file);
    expect(host.textContent).toContain("larger than 25 MB");
    const area = host.querySelector<HTMLTextAreaElement>("textarea");
    expect(area?.value ?? "").toBe("");
  });
});
