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
