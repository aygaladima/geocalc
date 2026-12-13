import { useMemo, useRef, useState } from "react";
import type { Delimiter } from "../lib/dataImport";
import { delimiterName, parseDelimited, suggestMapping, toImportText, validateMapping } from "../lib/dataImport";
import { Modal } from "./Modal";

interface Props {
  /** Column roles of the calculator field, in order. Empty means the field takes raw text. */
  roles: string[];
  onApply: (text: string) => void;
  onClose: () => void;
  title?: string;
  /** Render without the Modal, inside another dialog. */
  bare?: boolean;
  /** Start with this text, for a caller that already holds it. */
  initialText?: string;
}

const SEPARATORS: { value: "auto" | Delimiter; label: string }[] = [
  { value: "auto", label: "Detect automatically" },
  { value: ",", label: "Comma ( , )" },
  { value: ";", label: "Semicolon ( ; )" },
  { value: "\t", label: "Tab" },
  { value: "|", label: "Pipe ( | )" },
  { value: " ", label: "Spaces" },
];

export function DataImportDialog({ roles, onApply, onClose, title, bare, initialText }: Props) {
  const [text, setText] = useState(initialText ?? "");
  const [fileName, setFileName] = useState("");
  const [separator, setSeparator] = useState<"auto" | Delimiter>("auto");
  const [headerMode, setHeaderMode] = useState<"auto" | "yes" | "no">("auto");
  const [decimalMode, setDecimalMode] = useState<"auto" | "." | ",">("auto");
  const [mapping, setMapping] = useState<number[]>([]);
  const [mapEdited, setMapEdited] = useState(false);
  const [fileError, setFileError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    try {
      return parseDelimited(text, {
        delimiter: separator,
        header: headerMode === "auto" ? "auto" : headerMode === "yes",
        decimal: decimalMode,
      });
    } catch {
      return null;
    }
  }, [text, separator, headerMode, decimalMode]);

  const suggested = useMemo(
    () => (parsed ? suggestMapping(parsed.header, roles, parsed.columns) : []),
    [parsed, roles]
  );

  const effectiveMapping = useMemo(() => {
    if (!parsed) return [];
    const base = mapEdited ? mapping : suggested;
    return base.map((c) => (c >= 0 && c < parsed.columns ? c : -1));
  }, [parsed, mapEdited, mapping, suggested]);

  const checks = useMemo(
    () => (parsed
      ? validateMapping(parsed.rows, effectiveMapping, roles, parsed.columns)
      : { errors: [] as string[], warnings: [] as string[], emptyCells: 0, raggedRows: 0 }),
    [parsed, effectiveMapping, roles]
  );

  const changeText = (value: string) => {
    setText(value);
    setFileName("");
    setFileError("");
    setMapEdited(false);
  };

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setFileError('"' + file.name + '" is larger than 25 MB, which is too large to import safely.');
      return;
    }
    try {
      const value = await file.text();
      setText(value.replace(/^\uFEFF/, ""));
      setFileName(file.name);
      setFileError(value.trim() ? "" : `"${file.name}" is empty.`);
      setMapEdited(false);
    } catch {
      setFileError(`Could not read "${file.name}". Try pasting the data instead.`);
    }
  };

  const changeMapping = (roleIndex: number, column: number) => {
    const next = effectiveMapping.slice();
    next[roleIndex] = column;
    setMapping(next);
    setMapEdited(true);
  };

  const apply = () => {
    if (!parsed) return;
    if (roles.length === 0) {
      onApply(text.replace(/^\uFEFF/, ""));
      onClose();
      return;
    }
    const result = toImportText(parsed.rows, effectiveMapping, { decimal: parsed.decimal });
    onApply(result.text);
    onClose();
  };

  const canApply = !!parsed
    && checks.errors.length === 0
    && (roles.length === 0 || effectiveMapping.some((c) => c >= 0));

  const columnLabel = (index: number) => {
    const name = parsed?.header?.[index];
    return name ? `${index + 1}: ${name}` : `Column ${index + 1}`;
  };

  const content = (
    <>
      <p className="hint">
        Paste data or choose a file. GeoCalc detects the separator, header row and decimal sign.
        Check the preview, then use the rows.
      </p>

      <div className="row" style={{ marginTop: 0 }}>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.tsv,.txt,.dat,.prn,text/csv,text/plain"
          aria-label="Data file"
          hidden
          onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = ""; }}
        />
        <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>Choose a file…</button>
        {fileName && <span className="hint" style={{ margin: 0 }}>{fileName}</span>}
      </div>
      {fileError && <p className="error">{fileError}</p>}

      <textarea
        aria-label="Data to import"
        rows={7}
        value={text}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        placeholder={"Paste data here…\nName, Easting, Northing\nA, 100, 200"}
        onChange={(e) => changeText(e.target.value)}
        style={{ marginTop: 10 }}
      />

      {text.trim() !== "" && !parsed && <p className="error">The text could not be read.</p>}

      {parsed && (
        <>
          <p className="pass" style={{ margin: "8px 0 0" }}>
            Detected: {delimiterName(parsed.delimiter)}-separated, {parsed.columns} column{parsed.columns === 1 ? "" : "s"},
            {" "}{parsed.header ? "first row is a header" : "no header row"}
            {parsed.decimal === "," ? ", decimal comma" : ""}.
          </p>

          <div className="fields" style={{ marginTop: 10 }}>
            <div>
              <label className="lbl" htmlFor="imp-separator">Separator</label>
              <select id="imp-separator" value={separator} onChange={(e) => setSeparator(e.target.value as "auto" | Delimiter)}>
                {SEPARATORS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div>
              <label className="lbl" htmlFor="imp-header">First row</label>
              <select id="imp-header" value={headerMode} onChange={(e) => setHeaderMode(e.target.value as "auto" | "yes" | "no")}>
                <option value="auto">Detect automatically</option>
                <option value="yes">Is a header</option>
                <option value="no">Is data</option>
              </select>
            </div>
            <div>
              <label className="lbl" htmlFor="imp-decimal">Decimal sign</label>
              <select id="imp-decimal" value={decimalMode} onChange={(e) => setDecimalMode(e.target.value as "auto" | "." | ",")}>
                <option value="auto">Detect automatically</option>
                <option value=".">Point ( 1.5 )</option>
                <option value=",">Comma ( 1,5 )</option>
              </select>
            </div>
          </div>

          {roles.length > 0 ? (
            <>
              <h3 style={{ margin: "14px 0 6px", fontSize: "1.1rem" }}>Which column is which?</h3>
              <div className="fields">
                {roles.map((role, j) => (
                  <div key={`${role}-${j}`}>
                    <label className="lbl" htmlFor={`imp-map-${j}`}>{role}</label>
                    <select id={`imp-map-${j}`} value={effectiveMapping[j] ?? -1} onChange={(e) => changeMapping(j, Number(e.target.value))}>
                      <option value={-1}>(not imported)</option>
                      {Array.from({ length: parsed.columns }, (_, i) => (
                        <option key={i} value={i}>{columnLabel(i)}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <h3 style={{ margin: "14px 0 6px", fontSize: "1.1rem" }}>Preview</h3>
              {effectiveMapping.some((c) => c >= 0) ? (
                <div className="tablewrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Line</th>
                        {roles.map((role, j) => effectiveMapping[j] >= 0 ? <th key={`${role}-${j}`}>{role}</th> : null)}
                      </tr>
                    </thead>
                    <tbody>
                      {parsed.rows.slice(0, 10).map((row) => (
                        <tr key={row.line}>
                          <td>{row.line}</td>
                          {effectiveMapping.map((c, j) => c >= 0 ? <td key={`${row.line}-${j}`}>{row.cells[c] ?? ""}</td> : null)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="hint">Choose at least one column to see a preview.</p>
              )}
              {parsed.rows.length > 10 && (
                <p className="hint" style={{ margin: "4px 0 0" }}>Showing the first 10 of {parsed.rows.length} rows.</p>
              )}
              <p className="hint" style={{ margin: "6px 0 0" }}>
                Numbers are checked when you press Compute. Commas, semicolons and tabs inside a name are replaced
                with spaces, because the calculator uses them to separate columns.
              </p>
            </>
          ) : (
            <>
              <h3 style={{ margin: "14px 0 6px", fontSize: "1.1rem" }}>Preview</h3>
              <pre style={{ margin: 0, maxHeight: 220, overflow: "auto", fontFamily: "var(--mono)", fontSize: "0.85rem", whiteSpace: "pre-wrap" }}>
                {text.split(/\r\n|\n|\r/).slice(0, 8).join("\n")}
              </pre>
              <p className="hint" style={{ margin: "6px 0 0" }}>This field takes the text as it is.</p>
            </>
          )}

          {checks.errors.map((e) => <p className="error" key={e}>{e}</p>)}
          {checks.warnings.map((w) => <p className="note warn" key={w}>{w}</p>)}

          <div className="row">
            <button type="button" className="btn" disabled={!canApply} onClick={apply}>
              {roles.length > 0 ? `Use these ${parsed.rows.length} rows` : "Use pasted text"}
            </button>
            {roles.length > 0 && checks.errors.length > 0 && <span className="hint" style={{ margin: 0 }}>Fix the errors above first.</span>}
          </div>
        </>
      )}

      {text.trim() === "" && (
        <p className="hint" style={{ marginBottom: 0 }}>
          Tip: copy a block from Excel and paste it here. Tabs are detected automatically.
        </p>
      )}
    </>
  );
  return bare ? content : <Modal title={title ?? "Import data"} onClose={onClose}>{content}</Modal>;
}
