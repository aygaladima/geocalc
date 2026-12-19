// The knowledge page for the open calculator: purpose, inputs, assumptions,
// formulae, worked example and references, in one dialog.
import { Modal } from "./Modal";
import { knowledgePage } from "../knowledge/pages";

export function KnowledgeDialog({ calculatorId, onClose }: { calculatorId: string; onClose: () => void }) {
  const page = knowledgePage(calculatorId);
  return (
    <Modal title={page ? `About ${page.title}` : "About this calculator"} onClose={onClose}>
      {!page && <p className="error" role="alert">This calculator has no knowledge page.</p>}
      {page && (
        <article>
          <p>{page.purpose}</p>

          <h3>Inputs</h3>
          <ul className="report-list">
            {page.inputs.map((input) => (
              <li key={input.label}><strong>{input.label}</strong></li>
            ))}
          </ul>

          <h3>Assumptions and cautions</h3>
          {page.assumptions.length === 0 ? (
            <p className="report-empty">This calculator prints no assumptions for its example.</p>
          ) : (
            <ul className="report-list">
              {page.assumptions.map((text, i) => <li key={i}>{text}</li>)}
            </ul>
          )}

          <h3>Formulae and method</h3>
          {page.formulae.length === 0 ? (
            <p className="report-empty">This calculator records no working text. Its method is the one named in its description and in the validation matrix.</p>
          ) : (
            <ul className="report-list">
              {page.formulae.map((text, i) => <li key={i}>{text}</li>)}
            </ul>
          )}

          <h3>Worked example</h3>
          <dl className="kv">
            {page.example.inputs.filter((input) => input.value !== "").map((input) => (
              <div key={input.label}>
                <dt>{input.label}</dt>
                <dd>{input.value}</dd>
              </div>
            ))}
          </dl>
          <p><strong>Result.</strong> {page.example.result}</p>

          <h3>References and status</h3>
          <ul className="report-list">
            {page.references.map((text, i) => <li key={i}>{text}</li>)}
          </ul>
          <p className="hint">
            Implementation: {page.implementation}. Evidence: {page.evidence}. No calculator is expert-reviewed: that
            status requires a named qualified human.
          </p>
          <p className="hint">For education and checking; professional or legal work must be verified by a licensed surveyor.</p>
        </article>
      )}
    </Modal>
  );
}
