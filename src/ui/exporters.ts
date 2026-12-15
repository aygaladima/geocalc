import type { Block, Result } from "../calculators/types";
import { parseDelimited } from "../lib/dataImport";

const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function resultToCsv(title: string, r: Result): string {
  const lines: string[] = [q(title), ""];
  for (const b of r.blocks) {
    if (b.kind === "kv") {
      if (b.title) lines.push(q(b.title));
      b.rows.forEach(([k, v]) => lines.push(`${q(k)},${q(v)}`));
      lines.push("");
    } else if (b.kind === "table") {
      if (b.title) lines.push(q(b.title));
      lines.push(b.columns.map(q).join(","));
      b.rows.forEach((row) => lines.push(row.map(q).join(",")));
      if (b.totals) lines.push(b.totals.map(q).join(","));
      lines.push("");
    } else if (b.kind === "checks") {
      b.items.forEach((i) => lines.push(`${q(i.label)},${i.pass ? "Passes" : "Fails"},${q(i.detail ?? "")}`));
      lines.push("");
    } else if (b.kind === "note") {
      lines.push(q(b.text), "");
    }
  }
  return lines.join("\r\n");
}

export function resultToText(title: string, r: Result): string {
  const out: string[] = [title, ""];
  const blockText = (b: Block) => {
    if (b.kind === "kv") {
      if (b.title) out.push(b.title);
      b.rows.forEach(([k, v]) => out.push(`${k}: ${v}`));
      out.push("");
    } else if (b.kind === "table") {
      if (b.title) out.push(b.title);
      out.push(b.columns.join("\t"));
      b.rows.forEach((row) => out.push(row.join("\t")));
      if (b.totals) out.push(b.totals.join("\t"));
      out.push("");
    } else if (b.kind === "checks") {
      b.items.forEach((i) => out.push(`${i.label}: ${i.pass ? "Passes" : "Fails"}${i.detail ? ` (${i.detail})` : ""}`));
      out.push("");
    } else if (b.kind === "note") {
      out.push(b.text, "");
    }
  };
  r.blocks.forEach(blockText);
  return out.join("\n");
}

/** Parse CSV text (also TSV or semicolon-separated) into rows of cells. */
export function parseCsv(text: string): string[][] {
  return parseDelimited(text, { delimiter: "auto", header: false }).rows.map((r) => r.cells);
}

/** A result as JSON, with the format named so a reader can tell what it is. */
export function resultToJson(title: string, r: Result): string {
  return JSON.stringify({ format: "geocalc-result", version: 1, calculator: title, blocks: r.blocks, working: r.working ?? [] }, null, 2);
}
