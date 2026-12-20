// The words the interface, help and docs use for the two levels, in one place.
//
// Stored names are unchanged: a Project is held in the stored big-level record
// and a Contract is held in the stored smaller-level record. The stored hidden
// work-package level stays in the data (a default hidden one is created
// automatically when a calculation is saved) and is never shown to the user.
export const LABELS = {
  /** The big level. */
  project: {
    one: "Project",
    many: "Projects",
    newButton: "New project",
    nameLabel: "Project name",
    namePlaceholder: "Project name, e.g. Yola Complete",
    createHeading: "New project",
    renameHeading: "Rename project",
    deleteHeading: "Delete project",
    empty: "No projects yet.",
    archived: "Archived",
  },
  /** The smaller level. */
  contract: {
    one: "Contract",
    many: "Contracts",
    newButton: "New contract",
    nameLabel: "Contract name",
    namePlaceholder: "Contract name, e.g. FMC building",
    createHeading: "New contract",
    renameHeading: "Rename contract",
    deleteHeading: "Delete contract",
    empty: "No contracts in this project yet.",
    current: "Current contract",
    savedTo: "Saved to contract",
    savedCalculations: "saved calculations",
    lastActivity: "Last activity",
    archived: "Archived",
  },
  /** One line that explains the two levels wherever a list is empty. */
  levelsHint:
    "A Project is the whole undertaking, and a Contract is a piece of work within it, such as a contract, assignment or engagement.",
  notSaved: "Not saved to a contract",
  save: "Save",
  saving: "Saving…",
  switchProject: "Switch project",
  switchContract: "Switch contract",
  noContractOpen: "No contract open",
  topbar: {
    projectsButton: "Projects",
    projectTitle: "Projects and their contracts",
    contractButtonLabel: "Project and contract",
    /** What the one top-bar control reads: "Project · Contract", or "Projects". */
    controlLabel: (projectName: string, contractName: string) =>
      projectName && contractName ? `${projectName} · ${contractName}` : contractName || projectName || "Projects",
    controlLabelWithContract: (projectName: string, contractName: string) =>
      `${projectName} · ${contractName}`,
    noContract: "Projects",
    switcherTitle: "Project and contract",
    recentProjects: "Recent projects",
    noProjects: "No projects yet",
    createFirst: "Create your first project",
    browse: "Browse projects…",
    dividerLabel: "More",
    contractsOf: (name: string) => `Contracts in ${name}`,
    noContractsInProject: "No contracts in this project yet.",
  },
  tabs: {
    projects: "Projects",
    savedInputs: "Saved inputs",
    backup: "Backup and import",
  },
  savedInputs: {
    heading: "Saved inputs",
  },
  calculatorTab: {
    tabsLabel: "Calculator sections",
    calculator: "Calculator",
    working: "Show working",
    workflows: "Workflows",
    /** Badge on the Workflows tab: the number of relevant workflows. */
    count: (n: number) => `${n} workflow${n === 1 ? "" : "s"}`,
    countShort: (n: number) => `${n}`,
    workflowsPanel: "Workflows for this calculator",
    workflowsHeading: "Workflows that use this calculator",
    workflowsIntro:
      "Guided checklists of calculators. A workflow is shown here when it belongs to this calculator's discipline or has a stage that uses this calculator.",
    workflowsEmpty: "No workflow uses this calculator yet.",
    workflowsNote: "Workflows are checklists of calculators only: they do not read instrument files or raw formats.",
    start: "Start",
    resume: "Resume",
    review: "Review",
    planned: "Planned",
    plannedMeta: "Planned: no stages yet",
    plannedNote: (method: string) => `No calculator exists for this method yet (${method}).`,
    plannedMethod: "method not built",
    stageOf: (n: number, total: number, title: string) => `Stage ${n} of ${total}: ${title}`,
    markStageDone: "Mark stage done",
    stageDone: "Stage done",
    stageNotYet: "This calculator is not the current stage of this workflow yet.",
    bannerPrefix: (title: string, n: number, total: number) => `${title} · Stage ${n} of ${total}:`,
    bannerAria: "Workflow in progress",
    bannerDone: "Stage marked done",
  },
  discipline: {
    openPage: (name: string) => `Open the ${name} page`,
    workflows: "Workflows",
    calculators: "Calculators",
    planned: "Planned",
  },
  reopen: {
    action: "Reopen in calculator",
    bannerTitle: "Opened from a saved calculation",
    bannerDetail: (when: string, contractName?: string) =>
      `Inputs loaded from the saved calculation of ${when}${contractName ? ` in ${contractName}` : ""}. The saved calculation itself is not changed; press Compute and Save to store a new one.`,
    dismissed: "Dismiss",
    failed: "The saved inputs could not be loaded",
    failedNoCalculator: "The calculator this was saved from is no longer available.",
    failedBadInputs: "This saved calculation does not hold any inputs that can be loaded.",
    failedRead: "The saved calculation could not be read from this browser.",
  },
  backup: {
    heading: "Backup and import",
    intro:
      "A backup is one file with every project, contract, data file and saved calculation in this browser. Importing it never overwrites what is already here: a record whose id is taken is added under a new id.",
    exportButton: "Export backup file",
    importButton: "Import backup file…",
    importInput: "Backup file to import",
    lastExport: "Last export",
    neverExported: "Never exported",
    exported: (total: number, name: string) =>
      `Exported ${total} records to ${name}. Keep that file somewhere safe: this browser is not a backup.`,
  },
  storage: {
    intro:
      "Projects and contracts are stored in this browser only. Nothing is uploaded. Browser storage can be cleared by the browser; export a backup file to keep a copy.",
    memoryWarning:
      "This browser or file could not open browser storage. Your work is held in memory for this session only and will be lost when the page closes. Export it before you leave.",
    statusIdle: "Changes are saved in this browser.",
    statusSaving: (label: string) => `Saving ${label}…`,
    statusSaved: (at?: string) => `Saved locally${at ? " at " + new Date(at).toLocaleTimeString() : ""}. This is not a backup.`,
    statusFailed: "Save failed. Your latest change may not be stored; export what you can.",
    failed: "Save failed",
    saved: "Saved locally",
    loading: "Opening local storage…",
    usage: (kind: string, usage: number, quota: number) =>
      `Storage: ${kind}${quota ? ` · ${(usage / 1024).toFixed(0)} kB of ${(quota / 1024 / 1024).toFixed(0)} MB used` : ""}`,
    persistentYes: " · persistent storage granted",
    persistentNo: " · persistent storage not granted; the browser may clear this data",
    kindIndexedDb: "IndexedDB in this browser",
    kindMemory: "memory only (not persistent)",
  },
  menu: {
    more: "More actions",
    moreFor: (name: string) => `More actions for ${name}`,
    rename: "Rename",
    duplicate: "Duplicate",
    archive: "Archive",
    restore: "Restore",
    export: "Export",
    delete: "Delete",
    cancel: "Cancel",
    save: "Save",
  },
  contractScreen: {
    calculations: "Saved calculations",
    dataFiles: "Data files",
    reports: "Reports",
    allMethods: "All",
    noRuns: "No calculations saved in this contract yet.",
    noFiles: "No data files saved in this contract yet.",
    openReport: "Open report",
    reportNote: "A printable report of every saved calculation and data file in this contract.",
    noRunsForMethod: "No saved calculations use this method.",
    warnings: (n: number) => `${n} warning${n === 1 ? "" : "s"}`,
    rows: (n: number) => `${n} row${n === 1 ? "" : "s"}`,
  },
  projectScreen: {
    pick: "Open a contract to see its saved calculations and data files.",
    archivedNote: "Archived items stay stored and can be restored from the More actions menu.",
  },
  deleteConfirm: {
    cancel: "Cancel",
    deleteProject: "Delete project",
    deleteContract: "Delete contract",
    projectBody: (name: string) =>
      `Delete “${name}” and every contract, saved calculation and data file inside it? This cannot be undone.`,
    contractBody: (name: string) =>
      `Delete “${name}” and every saved calculation and data file inside it? This cannot be undone.`,
    willDelete: "This will delete:",
    exportFirst: "Export a backup first",
    exportFirstNote: "The backup file is saved to your device. Nothing is deleted until you choose Delete.",
    exportedFirst: (name: string) => `Backup saved to ${name}.`,
  },
  breadcrumbLabel: "Breadcrumb",
  filterByMethod: "Filter by method",
  stepsLabel: "Steps",
  count: {
    contracts: (n: number) => `${n} ${n === 1 ? "contract" : "contracts"}`,
    savedCalculations: (n: number) => `${n} ${n === 1 ? "saved calculation" : "saved calculations"}`,
    dataFiles: (n: number) => `${n} ${n === 1 ? "data file" : "data files"}`,
  },
  guided: {
    title: "Save to a contract",
    stepProject: "Step 1 of 2: create a Project",
    stepContract: "Step 2 of 2: create the first Contract inside it",
    back: "Back",
    next: "Next",
    createProject: "Create project",
    createContract: "Create contract and save",
    cancel: "Cancel",
    savingInto: (project: string) => `The contract will be created inside ${project}.`,
    needProject: "Enter a Project name to continue.",
    needContract: "Enter a Contract name to save.",
  },
  home: {
    currentCard: "Current contract",
    change: "Change contract",
    open: "Open projects",
    empty: "No contract open. A Project holds its Contracts, and each Contract keeps saved calculations and data files. Open one to save calculations there, or use a calculator without one for a quick check.",
    projectSub: (name: string) => `Project: ${name}`,
  },
  report: {
    project: "Project",
    contract: "Contract",
    status: "Status",
    generated: "Generated",
    application: "Application",
    reportKicker: (version: string, contract: string) => `GeoCalc ${version} — contract report: ${contract}`,
    noRuns: "No calculations have been saved for this contract yet.",
    noFiles: "No observation files are stored with this contract.",
    file: "File",
    rows: "Rows",
    date: "Date",
    method: "Method",
    evidence: "Evidence",
    crs: "CRS",
    sourceData: "Source data",
    warningsHeading: "Warnings in this report",
    warningsSummary: (n: number, total: number) =>
      `${n} of ${total} runs carry a warning. Each warning is printed with its run above.`,
    observationFiles: (n: number) => `Observation files (${n})`,
    runsHeading: (n: number) => `Saved calculations (${n})`,
    ariaLabel: (name: string) => `Report of ${name}`,
  },
} as const;

/** Every human-facing phrase in the label map, for tests that scan for retired words. */
export function allLabelText(): string[] {
  const out: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === "string") out.push(value);
    else if (typeof value === "function") out.push(String(value));
    else if (value && typeof value === "object") Object.values(value as Record<string, unknown>).forEach(walk);
  };
  walk(LABELS);
  return out;
}
