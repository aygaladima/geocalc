// The project the user is currently working in. A small preference, so it
// lives in LocalStorage; the records themselves live in IndexedDB.
export interface CurrentProject {
  projectId: string;
  projectName: string;
  workPackageId?: string;
  workPackageName?: string;
}

const KEY = "sc.currentProject";

function isCurrentProject(value: unknown): value is CurrentProject {
  if (typeof value !== "object" || value === null) return false;
  const p = value as Record<string, unknown>;
  return typeof p.projectId === "string" && typeof p.projectName === "string";
}

export function getCurrentProject(): CurrentProject | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isCurrentProject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function setCurrentProject(project: CurrentProject | null): void {
  try {
    if (project) localStorage.setItem(KEY, JSON.stringify(project));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: keep working in memory for this session */
  }
}
