import type { Block } from "../calculators/types";
import { LevelSketch } from "./LevelSketch";
import { Plot } from "./Plot";

export function Results({ blocks }: { blocks: Block[] }) {
  // The first block that answers the question gets the accent edge, whether it
  // is a list of values or a table.
  const firstAnswer = blocks.findIndex((b) => b.kind === "kv" || b.kind === "table");
  return (
    <div aria-live="polite">
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "kv":
            return (
              <section className={`card${i === firstAnswer ? " key-answers" : ""}`} key={i}>
                {b.title && <h3>{b.title}</h3>}
                <div className="kv">
                  {b.rows.map(([k, v], j) => (
                    <div key={j} style={{ display: "contents" }}>
                      <div>{k}</div>
                      <div>{v}</div>
                    </div>
                  ))}
                </div>
              </section>
            );
          case "table":
            return (
              <section className={`card${i === firstAnswer ? " key-answers" : ""}`} key={i}>
                {b.title && <h3 style={{ marginBottom: 8 }}>{b.title}</h3>}
                <div className="tablewrap" tabIndex={0} role="region" aria-label={b.title ?? "Results table"}>
                  <table className="data">
                    <thead><tr>{b.columns.map((c, j) => <th key={j} scope="col">{c}</th>)}</tr></thead>
                    <tbody>
                      {b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}
                      {b.totals && <tr className="tot">{b.totals.map((c, k) => <td key={k}>{c}</td>)}</tr>}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          case "checks":
            return (
              <section className="card" key={i}>
                <h3>Checks</h3>
                {b.items.map((c, j) => (
                  <div className="check-line" key={j}>
                    <span className={c.pass ? "pass" : "fail"} aria-label={c.pass ? "Passes" : "Fails"}>
                      {c.pass ? "✓ Passes" : "✕ Fails"}
                    </span>
                    <span>{c.label}{c.detail ? <span className="check-detail" style={{ color: "var(--muted)" }}> — {c.detail}</span> : null}</span>
                  </div>
                ))}
              </section>
            );
          case "note":
            return (
              <div
                key={i}
                className={`note ${b.tone === "warn" ? "warn" : b.tone === "error" ? "error" : ""}`}
                role={b.tone === "warn" || b.tone === "error" ? "status" : undefined}
              >
                {b.tone === "warn" && <span className="note-icon" aria-hidden="true">⚠</span>}
                {b.tone === "error" && <span className="note-icon" aria-hidden="true">✕</span>}
                {b.text}
              </div>
            );
          case "plot":
            return (
              <section className="card no-break" key={i}>
                {b.title && <h3 style={{ marginBottom: 8 }}>{b.title}</h3>}
                <Plot data={b.data} title={b.title} />
              </section>
            );
          case "levelsketch":
            return (
              <section className="card no-break" key={i}>
                {b.title && <h3 style={{ marginBottom: 8 }}>{b.title}</h3>}
                <LevelSketch data={b.data} />
              </section>
            );
        }
      })}
    </div>
  );
}
