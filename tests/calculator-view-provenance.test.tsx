// @vitest-environment jsdom
// An imported file must be stored with the run that used it, and the run must
// point back to that stored file and its checksum.
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { CalculatorView } from "../src/ui/CalculatorView";
import { byId } from "../src/calculators";
import { formatAngle } from "../src/lib/angles";
import type { CalculationRunRecord, DatasetRecord } from "../src/domain/models";
import { base64ToBytes } from "../src/lib/dataio/base64";
import { sha256Hex } from "../src/lib/dataio/sha256";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ctx = {
  dec: 3,
  angle: "dms" as const,
  f: (n: number, d?: number) => (Number.isFinite(n) ? n.toFixed(d ?? 3) : "–"),
  ang: (deg: number) => formatAngle(deg, "dms", 3),
};

describe("CalculatorView provenance", () => {
  it("stores an imported data set and links the run to it", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const calc = byId("traverse")!;
    const datasets: DatasetRecord[] = [];
    const runs: CalculationRunRecord[] = [];
    await act(async () =>
      root.render(
        <CalculatorView
          calc={calc}
          values={{ ...calc.example }}
          setValues={() => undefined}
          ctx={ctx}
          fav={false}
          toggleFav={() => undefined}
          project={{ projectId: "p1", projectName: "Yola Industrial Layout" }}
          onRunSaved={async (record) => { runs.push(record); }}
          onDatasetSaved={async (dataset) => { datasets.push(dataset); }}
        />,
      ),
    );

    const click = async (text: string) => {
      const button = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === text);
      expect(button, text).toBeTruthy();
      await act(async () => button!.click());
    };

    await click("Import data…");
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Data file"]')!;
    const file = new File(["Station,Angle,Distance\nA,90,100\nB,90,100\nC,90,100\n"], "loop.csv", { type: "text/csv" });
    await act(async () => {
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await click("Next");
    await click("Next");
    await click("Next");
    for (const box of host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
      await act(async () => box.click());
    }
    await click("Use these 3 rows");
    await click("Compute");
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    expect(datasets).toHaveLength(1);
    expect(datasets[0].projectId).toBe("p1");
    expect(datasets[0].fileName).toBe("loop.csv");
    expect(datasets[0].rows).toEqual([["A", "90", "100"], ["B", "90", "100"], ["C", "90", "100"]]);
    expect(datasets[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    // The original file is carried with the data set, and it still hashes to
    // that checksum.
    expect(datasets[0].mediaType).toBe("text/csv");
    expect(new TextDecoder().decode(base64ToBytes(datasets[0].sourceBytes!))).toBe("Station,Angle,Distance\nA,90,100\nB,90,100\nC,90,100\n");
    expect(sha256Hex(base64ToBytes(datasets[0].sourceBytes!))).toBe(datasets[0].sha256);

    expect(runs).toHaveLength(1);
    expect(runs[0].sourceDatasetIds).toEqual([datasets[0].id]);
    expect(runs[0].sourceDatasetHashes).toEqual({ [datasets[0].id]: datasets[0].sha256 });
  });

  it("shows a data-quality warning and the provenance of the saved run", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const calc = byId("traverse")!;
    await act(async () =>
      root.render(
        <CalculatorView
          calc={calc}
          values={{ ...calc.example }}
          setValues={() => undefined}
          ctx={ctx}
          fav={false}
          toggleFav={() => undefined}
          project={{ projectId: "p1", projectName: "Yola Industrial Layout" }}
          onRunSaved={async () => undefined}
          onDatasetSaved={async () => undefined}
        />,
      ),
    );
    const click = async (text: string) => {
      const button = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === text);
      expect(button, text).toBeTruthy();
      await act(async () => button!.click());
    };
    await click("Import data…");
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Data file"]')!;
    // The same station name twice: the quality rules must say so.
    const file = new File(["Station,Angle,Distance\nA,90,100\nA,90,100\nB,90,100\n"], "loop.csv", { type: "text/csv" });
    await act(async () => {
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await click("Next");
    await click("Next");
    await click("Next");
    for (const box of host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
      await act(async () => box.click());
    }
    await click("Use these 3 rows");
    expect(host.textContent).toContain("appears more than once");
    expect(host.textContent).toContain("Give every row a unique name");

    await click("Compute");
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(host.textContent).toContain("Method:");
    expect(host.textContent).toContain("Evidence:");
    expect(host.textContent).toContain("Source data: loop.csv");
  });

  it("stores the imported file once, however many times the same data is computed", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const calc = byId("traverse")!;
    const datasets: DatasetRecord[] = [];
    const runs: CalculationRunRecord[] = [];
    await act(async () =>
      root.render(
        <CalculatorView
          calc={calc}
          values={{ ...calc.example }}
          setValues={() => undefined}
          ctx={ctx}
          fav={false}
          toggleFav={() => undefined}
          project={{ projectId: "p1", projectName: "Yola Industrial Layout" }}
          onRunSaved={async (record) => { runs.push(record); }}
          onDatasetSaved={async (dataset) => { datasets.push(dataset); }}
        />,
      ),
    );
    const click = async (text: string) => {
      const button = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent?.trim() === text);
      expect(button, text).toBeTruthy();
      await act(async () => button!.click());
    };
    await click("Import data…");
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Data file"]')!;
    const file = new File(["Station,Angle,Distance\nA,90,100\nB,90,100\nC,90,100\n"], "loop.csv", { type: "text/csv" });
    await act(async () => {
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await click("Next");
    await click("Next");
    await click("Next");
    for (const box of host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
      await act(async () => box.click());
    }
    await click("Use these 3 rows");
    await click("Compute");
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await click("Compute");
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });

    expect(runs).toHaveLength(2);
    expect(datasets).toHaveLength(1);
    expect(runs[1].sourceDatasetIds).toEqual([datasets[0].id]);
  });
});
