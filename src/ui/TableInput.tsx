// One table for every multi-line data field. The value stays the same text the
// calculators have always read, so an old project, an example and a pasted file
// all load unchanged. The table is a view over that text, not a second format.
//
// Three rules shape it:
//  1. Nothing is dropped, reordered, rounded or reformatted. A cell holds the
//     exact characters the user typed, so "120.000" stays "120.000".
//  2. A problem is marked on the cell that caused it, with the reason.
//  3. If the text cannot be shown as this table — a comment line, extra values,
//     or two kinds of separator — the field says so and offers the text editor
//     instead of quietly showing something different from what is stored.
import { useMemo, useRef, useState } from "react";
import type { TableColumn } from "../calculators/types";
import { splitCells } from "../lib/parse";
import { parseAngle } from "../lib/angles";

const SEPARATORS = [",", ";", "\t"];

interface Parsed {
  rows: string[][];
  /** Comment lines the calculators skip, which a table cannot show. */
  comments: { line: number; text: string }[];
  /** 1-based lines holding more values than the table has columns. */
  extra: number[];
  /** True when the text mixes two kinds of separator, so it cannot be split back. */
  mixed: boolean;
}

export function readTableText(text: string, width: number, raw = false): Parsed {
  const rows: string[][] = [];
  const comments: Parsed["comments"] = [];
  const extra: number[] = [];
  String(text ?? "")
    .split(/\r?\n/)
    .forEach((line, i) => {
      const t = line.trim();
      if (!t) return;
      if (t.startsWith("#") || t.startsWith("//")) {
        comments.push({ line: i + 1, text: line });
        return;
      }
      const cells = raw ? [t] : splitCells(t);
      if (cells.slice(width).some((c) => c.trim() !== "")) extra.push(i + 1);
      rows.push(cells);
    });
  const kinds = new Set(String(text ?? "").match(/[,;\t]/g) ?? []);
  return { rows, comments, extra, mixed: kinds.size > 1 };
}

/** Join rows into the text format, using the one separator the text already uses. */
export function writeTableText(rows: string[][], current: string, raw = false): string | null {
  // A raw table has one value per line, so a separator inside a value is data.
  if (raw) return rows.map((r) => r[0] ?? "").join("\n");
  const kinds = new Set(current.match(/[,;\t]/g) ?? []);
  const sep = kinds.size === 1 ? [...kinds][0] : ",";
  if (rows.flat().some((cell) => SEPARATORS.some((s) => cell.includes(s)))) return null;
  const joiner = sep === "\t" ? "\t" : `${sep} `;
  return rows.map((r) => r.join(joiner)).join("\n");
}

/** The reason a cell is wrong, using the same parser the calculator uses. */
function problem(cell: string, column: TableColumn): string | null {
  if (cell.trim() === "") return null;
  if (column.kind === "number") {
    const t = cell.trim().replace(/,/g, "");
    if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return `“${cell}” is not a number.`;
  }
  if (column.kind === "angle") {
    try {
      parseAngle(cell);
    } catch (e) {
      return e instanceof Error ? e.message : `“${cell}” is not an angle.`;
    }
  }
  return null;
}

export function TableInput({
  value,
  onChange,
  columns,
  label,
  minRows = 1,
  raw = false,
}: {
  value: string;
  onChange: (text: string) => void;
  /** Fixed columns, or a function that builds them once the widest row is known. */
  columns: TableColumn[] | ((width: number) => TableColumn[]);
  label: string;
  minRows?: number;
  /** Each line is one value, even when it contains a separator. */
  raw?: boolean;
}) {
  const fixed = typeof columns === "function" ? null : columns;
  // A table whose width varies is measured before it is given headings.
  const measured = useMemo(
    () => readTableText(value, fixed ? fixed.length : Number.POSITIVE_INFINITY, raw),
    [value, fixed, raw],
  );
  const width = fixed ? fixed.length : Math.max(1, ...measured.rows.map((r) => r.length));
  const cols = fixed ?? (columns as (w: number) => TableColumn[])(width);
  const parsed = useMemo(() => readTableText(value, width, raw), [value, width, raw]);
  const [asText, setAsText] = useState(false);
  const [undo, setUndo] = useState<{ value: string; label: string } | null>(null);
  /** Cells the user has typed but which cannot be stored yet. */
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const cells = useRef(new Map<string, HTMLInputElement>());
  const tableRef = useRef<HTMLDivElement>(null);

  const blocked =
    parsed.comments.length > 0 || parsed.extra.length > 0 || parsed.mixed;

  const rows = parsed.rows.length
    ? parsed.rows
    : Array.from({ length: minRows }, () => cols.map(() => ""));

  const key = (r: number, c: number) => `${r}:${c}`;

  const problems = rows.flatMap((row, r) =>
    cols.flatMap((col, c) => {
      const raw = draft[key(r, c)] ?? row[c] ?? "";
      const why = draft[key(r, c)] !== undefined
        ? `“${raw}” cannot be stored: a comma, semicolon or tab separates columns.`
        : problem(raw, col);
      return why ? [{ r, c, why }] : [];
    }),
  );

  const commit = (next: string[][], message?: string) => {
    const text = writeTableText(next, value, raw);
    if (text === null) {
      setNotice("A comma, semicolon or tab separates columns, so one cannot appear inside a value. Use a dot for decimals.");
      return false;
    }
    onChange(text);
    setNotice(message ?? null);
    return true;
  };

  const edit = (r: number, c: number, text: string) => {
    if (!raw && SEPARATORS.some((s) => text.includes(s))) {
      // Keep what was typed so the user can see it, but do not store it: the
      // text format has no way to write a separator inside a value.
      setDraft((d) => ({ ...d, [key(r, c)]: text }));
      setNotice(`“${text}” cannot be stored: a comma, semicolon or tab separates columns. Use a dot for decimals.`);
      return;
    }
    setDraft((d) => {
      const next = { ...d };
      delete next[key(r, c)];
      return next;
    });
    setNotice(null);
    const next = rows.map((row) => [...row]);
    while (next.length <= r) next.push(cols.map(() => ""));
    const row = next[r];
    while (row.length < width) row.push("");
    row[c] = text;
    commit(next);
  };

  const snapshot = (message: string) => setUndo({ value, label: message });

  const addRow = () => {
    snapshot("Add row");
    commit([...rows, cols.map(() => "")]);
  };

  const deleteRow = (r: number) => {
    snapshot("Delete row");
    commit(rows.filter((_, i) => i !== r));
  };

  /** Paste a block of cells, starting at the focused cell. */
  const paste = (text: string, r0: number, c0: number) => {
    const lines = text.replace(/\r/g, "").split("\n");
    if (lines[lines.length - 1] === "") lines.pop();
    const block = lines.map((l) => (raw ? [l] : splitCells(l)));
    const next = rows.map((row) => [...row]);
    let outside = 0;
    block.forEach((cellsInLine, dr) => {
      const r = r0 + dr;
      while (next.length <= r) next.push(cols.map(() => ""));
      const row = next[r];
      while (row.length < width) row.push("");
      cellsInLine.forEach((cell, dc) => {
        if (c0 + dc < width) row[c0 + dc] = cell;
        else outside += 1;
      });
    });
    snapshot(`Paste ${block.length} row${block.length === 1 ? "" : "s"}`);
    const ok = commit(next);
    if (ok) {
      setNotice(
        outside > 0
          ? `Pasted ${block.length} row${block.length === 1 ? "" : "s"}. ${outside} value${outside === 1 ? "" : "s"} fell outside the last column and were not used.`
          : null,
      );
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, r: number, c: number) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n;,]/.test(text)) return; // one plain value: let the input insert it
    e.preventDefault();
    paste(text, r, c);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    const move = (nr: number, nc: number) => {
      const target = cells.current.get(key(nr, nc));
      if (target) {
        e.preventDefault();
        target.focus();
        target.select();
      }
    };
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && undo) {
      e.preventDefault();
      onChange(undo.value);
      setUndo(null);
      setNotice(null);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (r + 1 < rows.length) move(r + 1, c);
      else {
        addRow();
        requestAnimationFrame(() => cells.current.get(key(r + 1, c))?.focus());
      }
    } else if (e.key === "ArrowUp") {
      if (r > 0) move(r - 1, c);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (r + 1 < rows.length) move(r + 1, c);
      else {
        addRow();
        requestAnimationFrame(() => cells.current.get(key(r + 1, c))?.focus());
      }
    }
  };

  if (asText || blocked) {
    const why =
      parsed.comments.length > 0
        ? `Line ${parsed.comments[0].line} is a comment, which the table cannot show.`
        : parsed.extra.length > 0
          ? `Line ${parsed.extra[0]} has more values than the ${width} columns of this table.`
          : parsed.mixed
            ? "This text uses two kinds of separator, so it cannot be split into cells."
            : "";
    return (
      <div className="tableinput">
        {why && (
          <p className="note warn" role="status">
            <strong>Showing text.</strong> {why} The text editor keeps every character exactly as it is.
          </p>
        )}
        <textarea
          className="ti-text"
          rows={Math.max(4, rows.length + 1)}
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label={label}
          onChange={(e) => onChange(e.target.value)}
        />
        {!blocked && (
          <button type="button" className="btn ghost small" onClick={() => setAsText(false)}>
            Edit as table
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="tableinput" ref={tableRef}>
      <div className="ti-tools">
        <button type="button" className="btn ghost small" onClick={addRow}>
          + Add row
        </button>
        {undo && (
          <button type="button" className="btn ghost small" onClick={() => { onChange(undo.value); setUndo(null); setNotice(null); }}>
            Undo {undo.label.toLowerCase()}
          </button>
        )}
        <button type="button" className="btn ghost small" onClick={() => setAsText(true)}>
          Edit as text
        </button>
        <span className="ti-count">{rows.length} row{rows.length === 1 ? "" : "s"}</span>
      </div>

      <div className="ti-scroll">
        <table className="ti">
          <thead>
            <tr>
              {cols.map((col) => (
                <th key={col.name} scope="col">
                  {col.name}
                  {col.unit && <span className="ti-unit"> {col.unit}</span>}
                </th>
              ))}
              <th scope="col" className="ti-rowhead"><span className="sr-only">Row</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {cols.map((col, c) => {
                  const raw = draft[key(r, c)] ?? row[c] ?? "";
                  const why = draft[key(r, c)] !== undefined ? "separator" : problem(raw, col);
                  const id = `${label}-${r}-${c}`;
                  return (
                    <td key={col.name} className={why ? "bad" : undefined}>
                      <input
                        ref={(el) => { if (el) cells.current.set(key(r, c), el); else cells.current.delete(key(r, c)); }}
                        id={id}
                        data-row={r}
                        data-col={c}
                        type="text"
                        inputMode={col.kind === "number" ? "decimal" : col.kind === "angle" ? "text" : undefined}
                        value={raw}
                        placeholder={col.optional ? "—" : undefined}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        aria-invalid={why ? true : undefined}
                        aria-label={`${col.name}${col.unit ? ` (${col.unit})` : ""}, row ${r + 1}`}
                        title={why ?? undefined}
                        onChange={(e) => edit(r, c, e.target.value)}
                        onKeyDown={(e) => onKeyDown(e, r, c)}
                        onPaste={(e) => onPaste(e, r, c)}
                      />
                    </td>
                  );
                })}
                <td className="ti-rowhead">
                  <button
                    type="button"
                    className="ti-del"
                    aria-label={`Delete row ${r + 1}`}
                    title="Delete this row"
                    onClick={() => deleteRow(r)}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {problems.length > 0 && (
        <ul className="ti-problems" role="alert">
          {problems.slice(0, 6).map((p) => (
            <li key={`${p.r}-${p.c}`}>
              Row {p.r + 1}, {cols[p.c].name}: {p.why}
            </li>
          ))}
          {problems.length > 6 && <li>And {problems.length - 6} more.</li>}
        </ul>
      )}
      {notice && (
        <p className="note warn" role="status">
          {notice}
        </p>
      )}
      <p className="hint ti-hint">
        Paste from Excel, CSV or plain text into any cell. Arrow keys move between rows; Enter adds a row at the end.
      </p>
    </div>
  );
}
