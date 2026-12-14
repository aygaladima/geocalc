import { useEffect, useMemo, useRef, useState } from "react";
import { buildDataset, datasetToText } from "../lib/dataio/dataset";
import { openBytes } from "../lib/dataio/intake";
import { parseTable } from "../lib/dataio/parse";
import { applyPreset, PresetStore, presetFromLayout, rankPresets } from "../lib/dataio/presets";
import type { ImportPreset, PresetStorage } from "../lib/dataio/presets";
import { roleInfo, suggestAssignments } from "../lib/dataio/roles";
import type {
  ColumnAssignment,
  FormatChoice,
  FormatGuess,
  AngleUnit,
  ImportedDataset,
  ImportLayout,
  LengthUnit,
  Rejection,
  TextEncoding,
} from "../lib/dataio/types";
import { download } from "./storage";
import {
  allTicksDone,
  ANGLE_UNITS,
  applicableTicks,
  columnLabel,
  crsOptions,
  defaultCrs,
  emptyTicks,
  ENCODING_LABELS,
  fileSizeText,
  kindWords,
  LENGTH_UNITS,
  livePreview,
  moreLine,
  nextRule,
  problemLines,
  separatorGuessLine,
  STEP_NAMES,
  stepTitle,
  summarizeChanges,
  decimalGuessLine,
} from "./importWizardLogic";
import type { ImportedFile, Ticks, WizardStep } from "./importWizardLogic";

export interface WizardInitial {
  fileName: string;
  text?: string;
  bytes?: Uint8Array;
}

export interface ImportWizardProps {
  roles: string[];
  onApply: (text: string, dataset?: ImportedDataset, file?: ImportedFile) => void;
  onClose: () => void;
  calcId?: string;
  calcTitle?: string;
  /** Test hook: load this file on mount instead of asking for a real File. */
  initial?: WizardInitial;
  /** Called when the user pastes data, so the caller can show the quick import. */
  onPaste?: (text: string) => void;
}

interface LoadedFile {
  name: string;
  size: number;
  sha256: string;
  /** The original bytes, kept so they can be stored with the data set. */
  bytes: Uint8Array;
  /** Media type reported by the browser; may be empty. */
  mediaType: string;
  text: string;
  encoding: TextEncoding;
  notes: string[];
  guess: FormatGuess;
  importedAt: string;
}

const SEPARATOR_OPTIONS: { value: FormatChoice["separator"]; label: string }[] = [
  { value: "comma", label: "Comma ( , )" },
  { value: "semicolon", label: "Semicolon ( ; )" },
  { value: "tab", label: "Tab" },
  { value: "space", label: "Spaces" },
  { value: "pipe", label: "Pipe ( | )" },
];

const DECIMAL_OPTIONS: { value: FormatChoice["decimal"]; label: string }[] = [
  { value: ".", label: "Point ( 1.5 )" },
  { value: ",", label: "Comma ( 1,5 )" },
];

const THOUSANDS_OPTIONS: { value: FormatChoice["thousands"]; label: string }[] = [
  { value: "none", label: "None" },
  { value: "comma", label: "Comma ( 1,234 )" },
  { value: "dot", label: "Point ( 1.234 )" },
  { value: "space", label: "Space ( 1 234 )" },
];

function memoryStorage(): PresetStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) ?? null : null),
    setItem: (key, value) => {
      map.set(key, String(value));
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function isLengthKind(kind: string): boolean {
  return kind === "easting" || kind === "northing" || kind === "elevation" || kind === "length";
}

function isAngleKind(kind: string): boolean {
  return kind === "angle" || kind === "latitude" || kind === "longitude";
}

/** The four-step import wizard. Pure engine calls plus browser file and storage APIs. */
export function ImportWizard({ roles, onApply, onClose, calcId, initial, onPaste }: ImportWizardProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [file, setFile] = useState<LoadedFile | null>(null);
  const [rejection, setRejection] = useState<Rejection | null>(null);
  const [checking, setChecking] = useState(false);
  const [format, setFormat] = useState<FormatChoice | null>(null);
  const [assignments, setAssignments] = useState<ColumnAssignment[]>([]);
  const [crs, setCrs] = useState("none");
  const [ticks, setTicks] = useState<Ticks>(emptyTicks);
  const [paste, setPaste] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyMsg, setCopyMsg] = useState("");
  const [presets, setPresets] = useState<ImportPreset[]>([]);
  const [presetChoice, setPresetChoice] = useState("");
  const [presetMsg, setPresetMsg] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const store = useMemo(() => {
    try {
      return new PresetStore(window.localStorage);
    } catch {
      return new PresetStore(memoryStorage());
    }
  }, []);

  const raw = useMemo(() => (file && format ? parseTable(file.text, format) : null), [file, format]);

  const layout = useMemo<ImportLayout | null>(
    () => (format ? { format, assignments, crs, confirmed: ticks } : null),
    [format, assignments, crs, ticks],
  );

  const dataset = useMemo(() => {
    if (!raw || !layout || !file) return null;
    return buildDataset(raw, layout, {
      fileName: file.name,
      size: file.size,
      sha256: file.sha256,
      importedAt: file.importedAt,
    });
  }, [raw, layout, file]);

  const applicable = useMemo(() => applicableTicks(assignments), [assignments]);
  const kinds = useMemo(
    () => assignments.filter((assignment) => assignment.column >= 0).map((assignment) => roleInfo(assignment.role).kind),
    [assignments],
  );
  const crsChoices = useMemo(() => crsOptions(kinds), [kinds]);
  const rule = nextRule(step, Boolean(file), raw?.damage, raw?.lines.length ?? 0, roles, assignments);
  const canUse = allTicksDone(ticks, applicable);
  const preview = useMemo(() => (dataset ? livePreview(dataset) : []), [dataset]);

  const refreshPresets = (header?: string[], columnCount?: number) => {
    const listed = store.list();
    setPresets(rankPresets(listed.presets, calcId, roles, header ?? raw?.header, columnCount ?? raw?.columnCount ?? 0));
    if (listed.skipped > 0) {
      setPresetMsg(`${listed.skipped} saved layout${listed.skipped === 1 ? "" : "s"} could not be read and were ignored.`);
    }
  };

  const loadBytes = (name: string, bytes: Uint8Array, mediaType = "") => {
    setChecking(true);
    try {
      const result = openBytes(name, bytes);
      if ("rejection" in result) {
        setRejection(result.rejection);
        setFile(null);
        setFormat(null);
        setAssignments([]);
        setCrs("none");
        setStep(1);
        return;
      }
      const table = parseTable(result.text, result.guess.choice);
      const suggested = suggestAssignments(roles, table.header, table.columnCount);
      const suggestedKinds = suggested.filter((assignment) => assignment.column >= 0).map((assignment) => roleInfo(assignment.role).kind);
      setFile({
        name,
        size: result.size,
        sha256: result.sha256,
        bytes,
        mediaType,
        text: result.text,
        encoding: result.encoding,
        notes: result.notes,
        guess: result.guess,
        importedAt: new Date().toISOString(),
      });
      setFormat(result.guess.choice);
      setAssignments(suggested);
      setCrs(defaultCrs(suggestedKinds));
      setRejection(null);
      setTicks(emptyTicks());
      setStep(1);
      setPresetChoice("");
      refreshPresets(table.header, table.columnCount);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!initial) return;
    loadBytes(initial.fileName, initial.bytes ?? new TextEncoder().encode(initial.text ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    setCrs((current) => (crsChoices.length === 0 ? "none" : current === "none" ? "local" : current));
  }, [crsChoices]);

  const loadFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    setChecking(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    try {
      const bytes = new Uint8Array(await chosen.arrayBuffer());
      loadBytes(chosen.name, bytes, chosen.type);
    } catch {
      setChecking(false);
      setRejection({
        kind: "unreadable-text",
        message: `Could not read "${chosen.name}".`,
        hint: "Try choosing the file again, or paste the data instead.",
      });
    }
  };

  const changeFormat = (patch: Partial<FormatChoice>) => {
    if (!format) return;
    setFormat({ ...format, ...patch });
    setTicks(emptyTicks());
  };

  const setColumn = (index: number, column: number) => {
    setAssignments((current) =>
      current.map((assignment, i) => (i === index ? { ...assignment, column, confidence: undefined, reason: undefined } : assignment)),
    );
    setTicks(emptyTicks());
  };

  const setUnit = (index: number, value: string) => {
    setAssignments((current) =>
      current.map((assignment, i) => {
        if (i !== index) return assignment;
        const kind = roleInfo(assignment.role).kind;
        return isLengthKind(kind) ? { ...assignment, length: value as LengthUnit } : { ...assignment, angle: value as AngleUnit };
      }),
    );
    setTicks(emptyTicks());
  };

  const next = () => {
    if (rule.blocked) return;
    setStep((current) => (current + 1) as WizardStep);
  };

  const back = () => setStep((current) => (current - 1) as WizardStep);

  const toggle = (key: keyof Ticks) => {
    setTicks((current) => ({ ...current, [key]: !current[key] }));
  };

  const useRows = () => {
    if (!file || !canUse) return;
    if (roles.length === 0) {
      onApply(file.text);
      onClose();
      return;
    }
    if (!dataset) return;
    onApply(datasetToText(dataset), dataset, { mediaType: file.mediaType, bytes: file.bytes });
    onClose();
  };

  const copyChecksum = async () => {
    if (!file) return;
    try {
      await navigator.clipboard.writeText(file.sha256);
      setCopied(true);
      setCopyMsg("");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyMsg("The checksum could not be copied in this browser.");
    }
  };

  const loadPreset = (name: string) => {
    setPresetChoice(name);
    const preset = presets.find((entry) => entry.name === name);
    if (!preset) return;
    const applied = applyPreset(preset, raw?.header, raw?.columnCount ?? 0);
    setAssignments(applied.layout.assignments);
    setCrs(applied.layout.crs);
    if (format) setFormat({ ...applied.layout.format, encoding: file?.encoding ?? "utf-8" });
    setTicks(emptyTicks());
    setPresetMsg(applied.notes.join(" "));
  };

  const savePreset = () => {
    if (!layout) return;
    const suggested = `${calcId ?? "Layout"} ${new Date().toLocaleDateString()}`;
    const name = window.prompt("Name for this layout:", suggested);
    if (name === null) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setPresetMsg("The layout was not saved because the name was empty.");
      return;
    }
    const existing = store.list().presets.some((preset) => preset.name.toLowerCase() === trimmed.toLowerCase());
    if (existing && !window.confirm(`Replace the preset "${trimmed}"?`)) return;
    const preset = presetFromLayout(trimmed, layout, { calculatorId: calcId, header: raw?.header, columnCount: raw?.columnCount ?? 0 });
    const result = store.save(preset, { overwrite: existing });
    setPresetMsg(result.ok ? `Saved "${trimmed}".` : result.error ?? "The layout was not saved.");
    if (result.ok) refreshPresets();
  };

  const deletePreset = () => {
    if (!presetChoice) return;
    if (!window.confirm(`Delete the preset "${presetChoice}"?`)) return;
    const ok = store.remove(presetChoice);
    setPresetMsg(ok ? `Deleted "${presetChoice}".` : "The preset could not be deleted.");
    setPresetChoice("");
    refreshPresets();
  };

  const exportPresets = () => {
    download("geocalc-presets.json", store.exportJson(), "application/json");
    setPresetMsg("Presets exported as geocalc-presets.json.");
  };

  const importPresets = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      const text = await chosen.text();
      const result = store.importJson(text);
      const error = result.error ? ` ${result.error}` : "";
      setPresetMsg(`Added ${result.imported} preset${result.imported === 1 ? "" : "s"}; ${result.skipped} were skipped.${error}`);
      refreshPresets();
    } catch {
      setPresetMsg("That file could not be read.");
    }
  };

  const raggedLines = new Set((raw?.ragged ?? []).map((entry) => entry.line));

  const presetPanel = (
    <div className="note">
      <label className="lbl" htmlFor="iw-preset-load">Load a saved layout</label>
      <select id="iw-preset-load" value={presetChoice} onChange={(event) => loadPreset(event.target.value)}>
        <option value="">Choose a saved layout…</option>
        {presets.map((preset, index) => (
          <option key={preset.name} value={preset.name}>
            {preset.name}{index === 0 ? " (suggested)" : ""}
          </option>
        ))}
      </select>
      <div className="row">
        <button type="button" className="btn ghost small" onClick={savePreset}>Save this layout…</button>
        <button type="button" className="btn ghost small" onClick={deletePreset} disabled={!presetChoice}>Delete</button>
        <button type="button" className="btn ghost small" onClick={exportPresets}>Export presets</button>
        <button type="button" className="btn ghost small" onClick={() => importRef.current?.click()}>Import presets…</button>
      </div>
      <input
        ref={importRef}
        type="file"
        accept=".json,application/json"
        aria-label="Presets file"
        hidden
        onChange={(event) => {
          void importPresets(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      {presetMsg && <p className="hint" role="status">{presetMsg}</p>}
    </div>
  );

  return (
    <div className="iw">
      <ol className="iw-steps" aria-label="Import steps">
        {([1, 2, 3, 4] as WizardStep[]).map((s) => (
          <li key={s} aria-current={step === s ? "step" : undefined} className={step === s ? "active" : step > s ? "done" : ""}>
            {STEP_NAMES[s]}
          </li>
        ))}
      </ol>

      <h3 className="iw-step-title" ref={headingRef} tabIndex={-1}>{stepTitle(step)}</h3>

      {step === 1 && (
        <>
          <p className="hint">Choose a CSV or TXT file or drop it here. The file is read in your browser and is never changed.</p>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,.tsv"
            aria-label="Data file"
            hidden
            onChange={(event) => {
              void loadFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <div
            className={`iw-drop${dragging ? " drag" : ""}`}
            role="button"
            tabIndex={0}
            aria-label="Drop a CSV or TXT file here, or press Enter to choose a file"
            onClick={() => fileRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                fileRef.current?.click();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const chosen = event.dataTransfer.files?.[0];
              if (chosen) void loadFile(chosen);
            }}
          >
            Drop a CSV or TXT file here, or press Enter to choose one
          </div>
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>Choose a file</button>
            {rejection && (
              <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Choose another file</button>
            )}
          </div>
          {checking && <p role="status">Checking the file…</p>}
          {rejection && (
            <div className="error" role="alert">
              <p>{rejection.message}</p>
              <p className="hint">{rejection.hint}</p>
            </div>
          )}
          {file && (
            <div className="iw-fileinfo">
              <p>
                <strong>{file.name}</strong> · {fileSizeText(file.size)} · {file.text.split(/\r\n|\n|\r/).length} lines · {ENCODING_LABELS[file.encoding]}
              </p>
              <p className="hint">
                SHA-256 <span title={file.sha256}>{file.sha256.slice(0, 8)}</span>{" "}
                <button type="button" className="btn ghost small" onClick={() => void copyChecksum()}>
                  {copied ? "Copied ✓" : "Copy full checksum"}
                </button>
              </p>
              {copyMsg && <p className="hint">{copyMsg}</p>}
            </div>
          )}
          <label className="lbl" htmlFor="iw-paste">Or paste the data instead</label>
          <textarea
            id="iw-paste"
            aria-label="Data to import"
            rows={4}
            value={paste}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder={"Point,Easting,Northing\nA,100,200"}
            onChange={(event) => {
              const value = event.target.value;
              setPaste(value);
              // A pasted block (several lines, or a long line) opens the quick import.
              if (onPaste && value.trim() !== "" && (value.includes("\n") || value.length > 25)) onPaste(value);
            }}
          />
          <div className="row">
            <button type="button" className="btn ghost small" disabled={paste.trim() === ""} onClick={() => onPaste?.(paste)}>
              Use pasted data
            </button>
          </div>
          <p className="hint">Pasting uses the quick import. Choosing a file uses the four steps, so you can confirm the format, the columns and the units.</p>
        </>
      )}

      {step === 2 && file && raw && (
        <>
          <p className="pass">{separatorGuessLine(file.guess)}</p>
          <p className="hint">{decimalGuessLine(file.guess)}</p>
          {file.notes.map((note, index) => (
            <p className="note" key={index}>{note}</p>
          ))}
          <div className="fields">
            <div>
              <label className="lbl" htmlFor="iw-separator">Separator</label>
              <select id="iw-separator" value={format?.separator} onChange={(event) => changeFormat({ separator: event.target.value as FormatChoice["separator"] })}>
                {SEPARATOR_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            <div>
              <label className="lbl" htmlFor="iw-decimal">Decimal mark</label>
              <select id="iw-decimal" value={format?.decimal} onChange={(event) => changeFormat({ decimal: event.target.value as FormatChoice["decimal"] })}>
                {DECIMAL_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            <div>
              <label className="lbl" htmlFor="iw-thousands">Thousands</label>
              <select id="iw-thousands" value={format?.thousands} onChange={(event) => changeFormat({ thousands: event.target.value as FormatChoice["thousands"] })}>
                {THOUSANDS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            <div>
              <label className="lbl" htmlFor="iw-encoding">Encoding</label>
              <select id="iw-encoding" value={format?.encoding} onChange={(event) => changeFormat({ encoding: event.target.value as TextEncoding })}>
                {(Object.keys(ENCODING_LABELS) as TextEncoding[]).map((encoding) => (
                  <option key={encoding} value={encoding}>{ENCODING_LABELS[encoding]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="check">
                <input id="iw-header" type="checkbox" checked={format?.hasHeader ?? false} onChange={(event) => changeFormat({ hasHeader: event.target.checked })} />
                First row is a header
              </label>
            </div>
            <div>
              <label className="lbl" htmlFor="iw-skip">Skip the first N lines</label>
              <input
                id="iw-skip"
                type="number"
                min={0}
                max={50}
                value={format?.skipLines ?? 0}
                onChange={(event) => changeFormat({ skipLines: Math.max(0, Number(event.target.value) || 0) })}
              />
            </div>
          </div>

          <h4>Raw text (first 15 records)</h4>
          <div className="tablewrap iw-scroll">
            <table className="data">
              <thead><tr><th>Line</th><th>Raw text</th></tr></thead>
              <tbody>
                {raw.lines.slice(0, 15).map((line) => (
                  <tr key={line.line} className={raggedLines.has(line.line) ? "iw-rag" : ""}>
                    <td>{line.line}</td>
                    <td className="iw-raw">{line.raw}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4>Parsed table (first 15 records)</h4>
          <div className="tablewrap iw-scroll">
            <table className="data">
              <thead>
                <tr>{(raw.header ?? []).map((heading, index) => <th key={index}>{heading}</th>)}</tr>
              </thead>
              <tbody>
                {raw.lines.slice(0, 15).map((line) => (
                  <tr key={line.line} className={raggedLines.has(line.line) ? "iw-rag" : ""}>
                    {line.cells.map((cell, index) => <td key={index}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {raw.ragged.length > 0 && (
            <p className="note warn">{raw.ragged.length} ragged record{raw.ragged.length === 1 ? "" : "s"} highlighted: the number of values differs from the other lines.</p>
          )}
          {raw.damage && (
            <p className="error" role="alert">{raw.damage.message} (line {raw.damage.line})</p>
          )}
        </>
      )}

      {step === 3 && raw && (
        <>
          {presetPanel}

          <div className="tablewrap iw-scroll">
            <table className="data">
              <thead><tr><th>Role</th><th>File column</th><th>Unit</th></tr></thead>
              <tbody>
                {assignments.map((assignment, index) => {
                  const kind = roleInfo(assignment.role).kind;
                  return (
                    <tr key={`${assignment.role}-${index}`}>
                      <td>
                        <strong>{assignment.role}</strong>{" "}
                        <span className="hint">({kindWords(kind)})</span>
                      </td>
                      <td>
                        <select
                          aria-label={`File column for ${assignment.role}`}
                          value={assignment.column}
                          onChange={(event) => setColumn(index, Number(event.target.value))}
                        >
                          <option value={-1}>(leave empty)</option>
                          {Array.from({ length: Math.max(raw.columnCount, raw.header?.length ?? 0) }, (_, column) => (
                            <option key={column} value={column}>{columnLabel(column, raw.header, raw.lines[0]?.cells)}</option>
                          ))}
                        </select>
                        {assignment.reason && (
                          <span className="hint">
                            {assignment.reason}
                            {assignment.confidence ? ` (${assignment.confidence} confidence)` : ""}
                          </span>
                        )}
                      </td>
                      <td>
                        {isLengthKind(kind) && (
                          <select
                            aria-label={`Unit for ${assignment.role}`}
                            value={assignment.length ?? "m"}
                            onChange={(event) => setUnit(index, event.target.value)}
                          >
                            {LENGTH_UNITS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                          </select>
                        )}
                        {isAngleKind(kind) && (
                          <select
                            aria-label={`Unit for ${assignment.role}`}
                            value={assignment.angle ?? "geocalc"}
                            onChange={(event) => setUnit(index, event.target.value)}
                          >
                            {ANGLE_UNITS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                          </select>
                        )}
                        {!isLengthKind(kind) && !isAngleKind(kind) && <span className="hint">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {crsChoices.length > 0 && (
            <div className="fields">
              <div className="full">
                <label className="lbl" htmlFor="iw-crs">Coordinate system</label>
                <select id="iw-crs" value={crs} onChange={(event) => { setCrs(event.target.value); setTicks(emptyTicks()); }}>
                  {crsChoices.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
                </select>
                <p className="hint">{crsChoices.find((option) => option.key === crs)?.area}</p>
              </div>
            </div>
          )}

          <h4>Preview: the first 8 rows as GeoCalc will receive them</h4>
          <div className="tablewrap iw-scroll">
            <table className="data">
              <thead>
                <tr><th>Line</th>{roles.map((role) => <th key={role}>{role}</th>)}</tr>
              </thead>
              <tbody>
                {preview.map((row) => (
                  <tr key={row.line}>
                    <td>{row.line}</td>
                    {row.cells.map((cell, index) => (
                      <td key={index} className={row.changed[index] ? "iw-changed" : ""}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">Changed cells are highlighted. Nothing is applied until you confirm it on the next step.</p>
        </>
      )}

      {step === 4 && file && dataset && (
        <>
          <h4>Summary</h4>
          <ul className="iw-summary">
            <li>File: {file.name} ({fileSizeText(file.size)})</li>
            <li>SHA-256: {file.sha256}</li>
            <li>Rows to import: {dataset.rows.length}</li>
            <li>Ignored lines: {dataset.ignored.length}</li>
            <li>Values converted: {dataset.changes.length}</li>
          </ul>

          <h4>Automatic changes</h4>
          {summarizeChanges(dataset.changes).length === 0 && <p className="hint">No value was changed.</p>}
          {summarizeChanges(dataset.changes).map((group) => (
            <p key={group.kind}>
              <strong>{group.label}</strong>: {group.count}
              {group.examples.map((example) => <span key={example} className="hint"> · {example}</span>)}
            </p>
          ))}

          <h4>Problems</h4>
          {dataset.problems.length === 0 && <p className="pass">No problems found.</p>}
          {problemLines(dataset.problems).lines.map((line) => (
            <p className="error" key={line}>{line}</p>
          ))}
          {problemLines(dataset.problems).hidden > 0 && (
            <p className="hint">{moreLine(problemLines(dataset.problems).hidden)}</p>
          )}
          {dataset.problems.length > 0 && (
            <p className="note warn" role="alert">
              {dataset.problems.length} values could not be read as numbers. The calculation will stop at the first one.
            </p>
          )}

          <div className="iw-ticks">
            {applicable.columns && (
              <label className="check">
                <input type="checkbox" checked={ticks.columns} onChange={() => toggle("columns")} />
                I have checked that each column is what its heading says
              </label>
            )}
            {applicable.units && (
              <label className="check">
                <input type="checkbox" checked={ticks.units} onChange={() => toggle("units")} />
                I have checked that the units are right
              </label>
            )}
            {applicable.crs && (
              <label className="check">
                <input type="checkbox" checked={ticks.crs} onChange={() => toggle("crs")} />
                I have checked that the coordinate system is right
              </label>
            )}
          </div>
          {presetPanel}
        </>
      )}

      <div className="row iw-actions">
        {step > 1 && <button type="button" className="btn ghost" onClick={back}>Back</button>}
        {step < 4 && (
          <button type="button" className="btn" disabled={rule.blocked} onClick={next}>Next</button>
        )}
        {step === 4 && (
          <button type="button" className="btn" disabled={!canUse} onClick={useRows}>
            Use these {dataset?.rows.length ?? 0} rows
          </button>
        )}
        {step < 4 && rule.blocked && <span className="hint">{rule.reason}</span>}
        {step === 4 && !canUse && <span className="hint">Tick every box above to use the rows.</span>}
      </div>
    </div>
  );
}
