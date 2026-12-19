// @vitest-environment jsdom
// The update notice appears when the service worker takes control with a new
// version, and offers a reload that does not touch saved data.
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { UpdateNotice } from "../src/ui/UpdateNotice";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Listener = () => void;

function fakeServiceWorker() {
  const listeners: Record<string, Listener[]> = {};
  return {
    listeners,
    addEventListener: (type: string, fn: Listener) => {
      (listeners[type] ??= []).push(fn);
    },
    removeEventListener: (type: string, fn: Listener) => {
      listeners[type] = (listeners[type] ?? []).filter((f) => f !== fn);
    },
  };
}

describe("update notice", () => {
  it("stays silent until a new worker takes control, then offers a reload", async () => {
    const sw = fakeServiceWorker();
    Object.defineProperty(navigator, "serviceWorker", { value: sw, configurable: true });

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<UpdateNotice />));
    expect(host.textContent).toBe("");

    await act(async () => sw.listeners.controllerchange.forEach((fn) => fn()));
    expect(host.textContent).toContain("GeoCalc was updated");
    expect(host.textContent).toContain("Your saved projects and inputs are not affected");

    expect(host.querySelector<HTMLButtonElement>("button")?.textContent).toBe("Reload");
  });

  it("renders nothing when there is no service worker", async () => {
    Object.defineProperty(navigator, "serviceWorker", { value: undefined, configurable: true });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<UpdateNotice />));
    expect(host.textContent).toBe("");
  });
});
