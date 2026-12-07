import type { Block, Result } from "../calculators/types";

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

/** Minimal CSV parser (handles quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", inQ = false;
  const delim = (text.split(/\r?\n/)[0].match(/[;\t]/g) ?? []).length > (text.split(/\r?\n/)[0].match(/,/g) ?? []).length ? (text.includes("\t") ? "\t" : ";") : ",";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') inQ = false;
      else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === delim) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell.trim());
  if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}
