// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactElement } from "react";
import { WorkspaceDialog } from "../src/ui/WorkspaceDialog";
import { createMemoryEngine } from "../src/storage/engine";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(ui: ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(ui));
  return { host, root };
}

async function type(host: HTMLElement, label: string, value: string) {
  const input = Array.from(host.querySelectorAll<HTMLInputElement>("input")).find((i) => i.getAttribute("aria-label") === label);
  expect(input, label).toBeTruthy();
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(host: HTMLElement, text: string) {
  const button = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === text);
  expect(button, text).toBeTruthy();
  await act(async () => button!.click());
}

async function waitFor(host: HTMLElement, text: string) {
  const start = Date.now();
  while (Date.now() - start < 3000) {
    if (host.textContent?.includes(text)) return;
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  }
  throw new Error(`Timed out waiting for "${text}"`);
}

describe("workspace dialog", () => {
  it("creates a workspace, a project and a work package and reports saving honestly", async () => {
    const { host } = await render(<WorkspaceDialog onClose={() => undefined} engineFactory={async () => createMemoryEngine()} />);

    await waitFor(host, "My Workspace");

    await type(host, "New workspace name", "Yola Survey Office");
    await click(host, "Add workspace");
    await waitFor(host, "Yola Survey Office");

    await type(host, "New project name", "Yola Industrial Layout");
    await click(host, "Add project");
    await waitFor(host, "Yola Industrial Layout");

    await type(host, "New work package name", "Levelling");
    await click(host, "Add work package");
    await waitFor(host, "Levelling");

    expect(host.textContent).toContain("Saved locally");
    expect(host.textContent).toContain("not a backup");
  });

  it("warns plainly when storage is not persistent", async () => {
    const { host } = await render(<WorkspaceDialog onClose={() => undefined} engineFactory={async () => createMemoryEngine()} />);
    await waitFor(host, "My Workspace");
    expect(host.textContent).toContain("held in memory for this session only");
  });

  it("imports a backup file and refuses one that is not a package", async () => {
    const { host } = await render(<WorkspaceDialog onClose={() => undefined} engineFactory={async () => createMemoryEngine()} />);
    await waitFor(host, "My Workspace");

    // A file that is not a package.
    await act(async () => {
      const input = host.querySelector<HTMLInputElement>('input[aria-label="Backup file to import"]')!;
      const file = new File(["not a package"], "backup.json", { type: "application/json" });
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitFor(host, "Not imported:");

    // A real package with one workspace in it.
    const pkg = {
      format: "geocalc-package",
      version: 1,
      exportedAt: "2026-12-13T09:00:00.000Z",
      appVersion: "2.0.0",
      workspaces: [{ schemaVersion: 2, kind: "workspace", id: "ws-imported", name: "Restored office", archived: false, createdAt: "2026-12-13T09:00:00.000Z", updatedAt: "2026-12-13T09:00:00.000Z" }],
      projects: [],
      workPackages: [],
      datasets: [],
      calculationRuns: [],
    };
    await act(async () => {
      const input = host.querySelector<HTMLInputElement>('input[aria-label="Backup file to import"]')!;
      const file = new File([JSON.stringify(pkg)], "backup.json", { type: "application/json" });
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitFor(host, "Imported 1 records");
    await waitFor(host, "Restored office");
  });

  it("says there is nothing to import when the same backup is imported again", async () => {
    const { host } = await render(<WorkspaceDialog onClose={() => undefined} engineFactory={async () => createMemoryEngine()} />);
    await waitFor(host, "My Workspace");
    const pkg = {
      format: "geocalc-package",
      version: 1,
      exportedAt: "2026-12-13T09:00:00.000Z",
      appVersion: "2.0.0",
      workspaces: [{ schemaVersion: 2, kind: "workspace", id: "ws-again", name: "Restored office", archived: false, createdAt: "2026-12-13T09:00:00.000Z", updatedAt: "2026-12-13T09:00:00.000Z" }],
      projects: [],
      workPackages: [],
      datasets: [],
      calculationRuns: [],
    };
    const file = () => new File([JSON.stringify(pkg)], "backup.json", { type: "application/json" });
    const choose = async () => {
      await act(async () => {
        const input = host.querySelector<HTMLInputElement>('input[aria-label="Backup file to import"]')!;
        Object.defineProperty(input, "files", { value: [file()], configurable: true });
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
    };
    await choose();
    await waitFor(host, "Imported 1 records");
    await waitFor(host, "Restored office");

    await choose();
    await waitFor(host, "Nothing to import: these records are already here");
    // Still exactly one workspace with that name.
    expect(host.querySelectorAll(".ws-item").length).toBe(2); // the default one and the imported one
  });

  it("offers a backup file for export", async () => {
    const { host } = await render(<WorkspaceDialog onClose={() => undefined} engineFactory={async () => createMemoryEngine()} />);
    await waitFor(host, "My Workspace");
    const createObjectURL = (globalThis.URL as unknown as { createObjectURL?: (b: Blob) => string }).createObjectURL;
    const revokeObjectURL = (globalThis.URL as unknown as { revokeObjectURL?: (u: string) => void }).revokeObjectURL;
    let downloaded = "";
    (globalThis.URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) => {
      downloaded = "blob";
      return "blob:geocalc-test";
    };
    (globalThis.URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => undefined;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      downloaded = this.download;
    };
    try {
      await act(async () => {
        const button = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Export backup file")!;
        button.click();
      });
      await waitFor(host, "Exported 1 records");
      expect(downloaded).toMatch(/^geocalc-backup-\d{4}-\d{2}-\d{2}\.json$/);
    } finally {
      HTMLAnchorElement.prototype.click = click;
      if (createObjectURL) (globalThis.URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = createObjectURL;
      if (revokeObjectURL) (globalThis.URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = revokeObjectURL;
    }
  });

  it("offers one workspace for export on its own", async () => {
    const { host } = await render(<WorkspaceDialog onClose={() => undefined} engineFactory={async () => createMemoryEngine()} />);
    await waitFor(host, "My Workspace");
    await type(host, "New workspace name", "Kano Office");
    await click(host, "Add workspace");
    await waitFor(host, "Kano Office");

    const createObjectURL = (globalThis.URL as unknown as { createObjectURL?: (b: Blob) => string }).createObjectURL;
    const revokeObjectURL = (globalThis.URL as unknown as { revokeObjectURL?: (u: string) => void }).revokeObjectURL;
    let downloaded = "";
    (globalThis.URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = () => "blob:geocalc-test";
    (globalThis.URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => undefined;
    const anchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      downloaded = this.download;
    };
    try {
      const row = Array.from(host.querySelectorAll<HTMLLIElement>(".ws-item")).find((li) => li.textContent?.includes("Kano Office"))!;
      const button = Array.from(row.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Export")!;
      await act(async () => button.click());
      await waitFor(host, "Exported 1 records of this workspace");
      expect(downloaded).toBe("geocalc-workspace-Kano_Office.json");
    } finally {
      HTMLAnchorElement.prototype.click = anchorClick;
      if (createObjectURL) (globalThis.URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = createObjectURL;
      if (revokeObjectURL) (globalThis.URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = revokeObjectURL;
    }
  });

  it("opens a printable report of a project's runs", async () => {
    const { host } = await render(<WorkspaceDialog onClose={() => undefined} engineFactory={async () => createMemoryEngine()} />);
    await waitFor(host, "My Workspace");
    await type(host, "New project name", "Yola Industrial Layout");
    await click(host, "Add project");
    await waitFor(host, "Yola Industrial Layout");

    await click(host, "Report");
    const start = Date.now();
    while (Date.now() - start < 3000 && !document.body.textContent?.includes("project report")) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    const report = document.body.querySelector(".report-root");
    expect(report).toBeTruthy();
    expect(report!.textContent).toContain("Yola Industrial Layout");
    expect(report!.textContent).toContain("No calculations have been saved for this project yet.");
    expect(report!.textContent).toContain("For education and checking");
    expect(document.body.classList.contains("report-open")).toBe(true);

    const close = Array.from(report!.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === "Close")!;
    await act(async () => close.click());
    expect(document.body.classList.contains("report-open")).toBe(false);
    expect(document.body.querySelector(".report-root")).toBeNull();
  });

  it("archives a workspace without deleting it", async () => {
    const { host } = await render(<WorkspaceDialog onClose={() => undefined} engineFactory={async () => createMemoryEngine()} />);
    await waitFor(host, "My Workspace");
    await type(host, "New workspace name", "Second office");
    await click(host, "Add workspace");
    await waitFor(host, "Second office");
    await click(host, "Archive");
    await waitFor(host, "archived");
    expect(host.textContent).toContain("Second office");
  });
});
