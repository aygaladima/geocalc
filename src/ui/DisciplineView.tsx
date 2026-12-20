// A discipline page: the name of the discipline, one line about it, its
// workflows as cards, and its calculators. Everything comes from the catalogue;
// nothing here computes. A workflow is a guided checklist of calculators: its
// card starts (or resumes) the existing workflow panel, and a planned variant
// is greyed with no Start button.
import { useState } from "react";
import { DOMAINS, disciplineByName, disciplineGroup } from "../catalogue";
import { isPlannedWorkflow } from "../workflows/definitions";
import { isComplete, progress } from "../workflows/state";
import { browserStorage, loadWorkflowState } from "../workflows/storage";
import { WorkflowDialog } from "./WorkflowDialog";
import { LABELS } from "./labels";
import type { CurrentProject } from "../storage/currentProject";

interface Props {
  discipline: string;
  project: CurrentProject | null;
  onOpenCalculator: (id: string) => void;
  onOpenDomain: (domainId: string) => void;
}

export function DisciplineView({ discipline, project, onOpenCalculator, onOpenDomain }: Props) {
  const info = disciplineByName(discipline);
  const group = disciplineGroup(discipline);
  const domain = DOMAINS.find((d) => d.id === info?.domain);
  const [openWorkflow, setOpenWorkflow] = useState<string | null>(null);
  const storage = browserStorage();
  const projectId = project?.projectId ?? "";

  if (!info || !group) {
    return (
      <article>
        <h1 className="page">Discipline not found</h1>
        <p className="hint">That discipline is not in this version of GeoCalc.</p>
      </article>
    );
  }

  const workflows = group.workflows;
  const calculators = group.items;

  return (
    <article>
      <div className="titlebar">
        <div>
          <nav className="crumb" aria-label={LABELS.breadcrumbLabel}>
            {domain && (
              <>
                <button type="button" className="crumb-link" onClick={() => onOpenDomain(domain.id)}>
                  {domain.name}
                </button>
                {" / "}
              </>
            )}
            <span aria-current="page">{discipline}</span>
          </nav>
          <h1 className="page">{discipline}</h1>
          <p className="hint">{info.description}</p>
        </div>
      </div>

      <section className="card" aria-labelledby="discipline-workflows-heading">
        <h2 id="discipline-workflows-heading">{LABELS.discipline.workflows}</h2>
        <p className="sub">Guided checklists of calculators for a whole task. They do not read instrument files or raw formats.</p>
        {workflows.length === 0 ? (
          <p className="hint">No workflow is defined for this discipline yet.</p>
        ) : (
          <ul className="wf-cards" data-testid="workflow-cards">
            {workflows.map((w) => {
              const planned = isPlannedWorkflow(w);
              const saved = planned ? null : loadWorkflowState(storage, projectId, w.id);
              const percent = saved ? Math.round(progress(saved) * 100) : 0;
              const finished = saved ? isComplete(saved) : false;
              const action = saved && !finished ? "Resume" : saved ? "Review" : "Start";
              return (
                <li key={w.id} className={`wf-card${planned ? " planned" : ""}`} data-workflow={w.id}>
                  <div className="wf-card-main">
                    <h3>{w.title}</h3>
                    <p className="hint">{w.description}</p>
                    <p className="wf-meta">
                      {planned
                        ? "Planned: no stages yet"
                        : `${w.stages.length} ${w.stages.length === 1 ? "stage" : "stages"}${
                            saved ? ` · ${percent} % done${finished ? " · complete" : ""}` : ""
                          }`}
                    </p>
                    {saved && !planned && (
                      <progress className="wf-progress" max={100} value={percent} aria-label={`${w.title}: ${percent} % done`} />
                    )}
                  </div>
                  {planned ? (
                    <span className="badge planned" aria-label={LABELS.discipline.planned}>{LABELS.discipline.planned}</span>
                  ) : (
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => {
                        if (w.stages.length > 0) setOpenWorkflow(w.id);
                      }}
                    >
                      {action}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="discipline-calculators-heading">
        <h2 id="discipline-calculators-heading">{LABELS.discipline.calculators}</h2>
        {calculators.length === 0 ? (
          <p className="hint">No calculator sits in this discipline yet. The workflows above use calculators from other disciplines.</p>
        ) : (
          <ul className="item-list">
            {calculators.map((c) => (
              <li key={c.id}>
                <button type="button" className="item-main" onClick={() => onOpenCalculator(c.id)}>
                  <span className="item-name">{c.title}</span>
                  <span className="item-sub">{c.description}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {openWorkflow && (
        <WorkflowDialog
          project={project}
          initialWorkflowId={openWorkflow}
          onClose={() => setOpenWorkflow(null)}
          onOpenCalculator={(id) => {
            setOpenWorkflow(null);
            onOpenCalculator(id);
          }}
        />
      )}
    </article>
  );
}
