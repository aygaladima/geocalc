// The guided two-step flow opened on the first Save when no contract is open:
// create a Project, then create the first Contract inside it, then return to
// the calculation and save it there.
import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";
import { LABELS } from "./labels";
import { makeProject, makeWorkspace, type AnyRecord, type ProjectRecord, type WorkspaceRecord } from "../domain/models";
import { openStorage, type StorageEngine } from "../storage/engine";

interface Props {
  onClose: () => void;
  /** Called once the Project and its first Contract exist. */
  onCreated: (project: WorkspaceRecord, contract: ProjectRecord) => void | Promise<void>;
  /** Test seam: the real app opens IndexedDB. */
  engineFactory?: () => Promise<StorageEngine>;
}

export function GuidedSaveDialog({ onClose, onCreated, engineFactory = openStorage }: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [projectName, setProjectName] = useState("");
  const [contractName, setContractName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const firstInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    firstInput.current?.focus();
  }, [step]);

  const next = () => {
    if (!projectName.trim()) {
      setError(LABELS.guided.needProject);
      return;
    }
    setError("");
    setStep(2);
  };

  const create = async () => {
    if (!contractName.trim()) {
      setError(LABELS.guided.needContract);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const engine = await engineFactory();
      const project = makeWorkspace(projectName.trim());
      const contract = makeProject(project.id, contractName.trim());
      await engine.putAll<AnyRecord>({ workspaces: [project], projects: [contract] });
      await onCreated(project, contract);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Modal title={LABELS.guided.title} onClose={onClose}>
      <p className="hint">{LABELS.levelsHint}</p>
      <ol className="gs-steps" aria-label="Steps">
        <li className={step === 1 ? "active" : "done"} aria-current={step === 1 ? "step" : undefined}>
          {LABELS.guided.stepProject}
        </li>
        <li className={step === 2 ? "active" : undefined} aria-current={step === 2 ? "step" : undefined}>
          {LABELS.guided.stepContract}
        </li>
      </ol>

      {step === 1 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            next();
          }}
        >
          <label className="lbl" htmlFor="gs-project">
            {LABELS.project.nameLabel}
          </label>
          <input
            id="gs-project"
            ref={firstInput}
            type="text"
            aria-label={LABELS.project.nameLabel}
            placeholder={LABELS.project.namePlaceholder}
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="row">
            <button type="submit" className="btn">
              {LABELS.guided.createProject}
            </button>
            <button type="button" className="btn ghost" onClick={onClose}>
              {LABELS.guided.cancel}
            </button>
          </div>
        </form>
      )}

      {step === 2 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <p className="hint" role="status">
            {LABELS.guided.savingInto(projectName.trim())}
          </p>
          <label className="lbl" htmlFor="gs-contract">
            {LABELS.contract.nameLabel}
          </label>
          <input
            id="gs-contract"
            ref={firstInput}
            type="text"
            aria-label={LABELS.contract.nameLabel}
            placeholder={LABELS.contract.namePlaceholder}
            value={contractName}
            onChange={(e) => setContractName(e.target.value)}
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="row">
            <button type="submit" className="btn" disabled={busy}>
              {busy ? LABELS.saving : LABELS.guided.createContract}
            </button>
            <button type="button" className="btn ghost" onClick={() => { setError(""); setStep(1); }}>
              {LABELS.guided.back}
            </button>
            <button type="button" className="btn ghost" onClick={onClose}>
              {LABELS.guided.cancel}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
