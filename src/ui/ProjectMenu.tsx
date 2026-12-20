// One top-bar control for Projects and Contracts.
//
// It reads "Project · Contract" while a contract is open, and "Projects" when
// nothing is open. Its dropdown lists recent projects (the current one marked);
// clicking a project opens its contract list, and choosing a contract makes it
// current and closes the menu. "Browse projects…" opens the full Projects
// manager, where New project lives. Nothing in storage is changed here.
import { useEffect, useRef, useState } from "react";
import { LABELS } from "./labels";
import type { ProjectRecord, WorkspaceRecord } from "../domain/models";
import type { CurrentProject } from "../storage/currentProject";

export interface ProjectMenuProps {
  projects: WorkspaceRecord[];
  contracts: ProjectRecord[];
  /** Ids of the projects used most recently, newest first. */
  recentProjectIds: string[];
  current: CurrentProject | null;
  /** The project that holds the current contract, when known. */
  currentProjectName: string;
  onChooseContract: (project: WorkspaceRecord, contract: ProjectRecord) => void;
  onBrowse: () => void;
  /** Starts the guided two-step flow: a Project, then its first Contract. */
  onStartGuided: () => void;
}

const RECENT = 5;

/** The label the control shows: "Project · Contract", or "Projects" when nothing is open. */
export function projectControlLabel(current: CurrentProject | null, projectName: string): string {
  if (!current) return LABELS.topbar.noContract;
  if (projectName) return LABELS.topbar.controlLabelWithContract(projectName, current.projectName);
  return LABELS.topbar.controlLabel("", current.projectName);
}

/** The last few projects used, then any others newest first, up to five. */
export function recentProjects(
  projects: WorkspaceRecord[],
  contracts: ProjectRecord[],
  recentProjectIds: string[],
): { project: WorkspaceRecord; contracts: ProjectRecord[] }[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const ordered: WorkspaceRecord[] = [];
  const seen = new Set<string>();
  for (const id of recentProjectIds) {
    const p = byId.get(id);
    if (p && !seen.has(p.id)) {
      ordered.push(p);
      seen.add(p.id);
    }
  }
  for (const p of [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    if (!seen.has(p.id)) {
      ordered.push(p);
      seen.add(p.id);
    }
  }
  return ordered.slice(0, RECENT).map((project) => ({
    project,
    contracts: contracts
      .filter((c) => c.workspaceId === project.id && c.status !== "archived")
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  }));
}

export function ProjectMenu({
  projects,
  contracts,
  recentProjectIds,
  current,
  currentProjectName,
  onChooseContract,
  onBrowse,
  onStartGuided,
}: ProjectMenuProps) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);

  const close = (refocus = false) => {
    setOpen(false);
    setExpanded(null);
    if (refocus) button.current?.focus();
  };

  // Focus the first item when the menu opens.
  useEffect(() => {
    if (!open) return;
    const first = menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    first?.focus();
  }, [open]);

  // Close on a click outside.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) {
        setOpen(false);
        setExpanded(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = i < 0 ? 0 : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items[next].focus();
      return;
    }
    if (e.key === "Home" || e.key === "End") {
      const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
      if (!items.length) return;
      e.preventDefault();
      items[e.key === "Home" ? 0 : items.length - 1].focus();
    }
  };

  const recent = recentProjects(projects, contracts, recentProjectIds);
  const currentProjectId = contracts.find((c) => c.id === current?.projectId)?.workspaceId ?? "";

  return (
    <div className="tb-contract" ref={wrap} onKeyDown={onKey}>
      <button
        ref={button}
        type="button"
        className="btn ghost small tb-contract-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={LABELS.topbar.contractButtonLabel}
        title={LABELS.topbar.switcherTitle}
        onClick={() => {
          if (open) close();
          else {
            setOpen(true);
            setExpanded(currentProjectId || null);
          }
        }}
      >
        <span className="tb-contract-name tb-control-label">{projectControlLabel(current, currentProjectName)}</span>
        <span aria-hidden="true"> ▾</span>
      </button>
      {open && (
        <div
          ref={menu}
          className="menu tb-switcher"
          role="menu"
          aria-label={LABELS.topbar.switcherTitle}
        >
          {recent.length === 0 ? (
            <>
              <p className="menu-note" role="none">{LABELS.topbar.noProjects}</p>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  onStartGuided();
                }}
              >
                {LABELS.topbar.createFirst}
              </button>
            </>
          ) : (
            <>
              <p className="menu-heading" role="none">{LABELS.topbar.recentProjects}</p>
              {recent.map(({ project, contracts: list }) => {
                const isCurrent = currentProjectId === project.id || project.id === projects.find((p) => p.name === currentProjectName)?.id;
                const isOpen = expanded === project.id;
                return (
                  <div key={project.id} className="menu-group" role="group" aria-label={project.name}>
                    <button
                      type="button"
                      role="menuitem"
                      aria-expanded={isOpen}
                      aria-current={isCurrent ? "true" : undefined}
                      onClick={() => setExpanded((cur) => (cur === project.id ? null : project.id))}
                    >
                      <span className="menu-title">{project.name}</span>
                      {isCurrent && <span className="menu-sub">{LABELS.contract.current}</span>}
                    </button>
                    {isOpen && (
                      <div className="menu-subgroup" role="group" aria-label={LABELS.topbar.contractsOf(project.name)}>
                        {list.length === 0 && <p className="menu-note" role="none">{LABELS.topbar.noContractsInProject}</p>}
                        {list.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            role="menuitem"
                            aria-current={c.id === current?.projectId ? "true" : undefined}
                            onClick={() => {
                              onChooseContract(project, c);
                              close();
                            }}
                          >
                            {c.name}
                            {c.id === current?.projectId && <span className="menu-sub">{LABELS.contract.current}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              <hr className="menu-divider" role="separator" aria-label={LABELS.topbar.dividerLabel} />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  onBrowse();
                }}
              >
                {LABELS.topbar.browse}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
