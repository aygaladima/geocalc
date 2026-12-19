# Project package format

A GeoCalc backup is **one JSON file**. It holds every workspace, project, work package, data set and calculation run stored in the browser, so the work can be kept somewhere safe, moved to another device, or restored after the browser's storage is cleared.

Nothing is uploaded. The file is produced by the browser's own download and read by the browser's own file picker.

## Where it is in the application

**Workspaces → Backup → Export backup file** writes the whole store. **Import backup file…** reads any package, whole-store or single-project.

**Export** next to a project's name in the same dialog writes just that project: its workspace, its work packages, its data sets and its calculation runs. The workspace travels with it so the file can be imported on its own.

**Export** next to a workspace's name writes that workspace and everything in it: all of its projects, their work packages, data sets and calculation runs.

The files are named `geocalc-backup-YYYY-MM-DD.json` (everything), `geocalc-workspace-<name>.json` (one workspace) and `geocalc-project-<name>.json` (one project).

## What is in the file

```json
{
  "format": "geocalc-package",
  "version": 1,
  "exportedAt": "2026-12-13T09:00:00.000Z",
  "appVersion": "2.0.0-dev",
  "workspaces": [ … ],
  "projects": [ … ],
  "workPackages": [ … ],
  "datasets": [ … ],
  "calculationRuns": [ … ]
}
```

| Key | Contents |
| --- | --- |
| `format` | Always `geocalc-package`. Anything else is refused. |
| `version` | `1`. A file with a higher number is refused with a message asking for a newer GeoCalc. |
| `exportedAt` | When the file was written, in UTC. |
| `appVersion` | The GeoCalc version that wrote it. |
| `workspaces` | One record per workspace: `id`, `name`, `archived`, `createdAt`, `updatedAt`. |
| `projects` | One per project: its `workspaceId`, `name`, `description`, `status` and `settings` (length unit, angle format, decimals, optional CRS). |
| `workPackages` | One per work package: its `projectId`, `name`, `discipline` and `notes`. |
| `datasets` | The raw imported cells exactly as read, with the original file name, its SHA-256 when it could be computed, the header and the rows. **Raw observations are never rewritten.** When the file was read from disk, its bytes are also carried in `sourceBytes` (base64) with `mediaType`, so the package holds the observation file itself and not only its cells. A package whose bytes do not hash to the stored `sha256` is refused as damaged. |
| `calculationRuns` | One per calculation: the calculator, its inputs, the full result, the provenance fields (method, parameters, units, CRS, assumptions, overrides, source data sets and their hashes, evidence) and the application version. |

Every record also carries `schemaVersion`, `kind` and its own `id`, `createdAt` and `updatedAt`.

The internal bookkeeping records (`meta`) are **not** exported: they hold migration markers, not the user's work.

## Limits

Following decision D-009, a file is refused if it is larger than **100 MB** or holds more than **5,000 entries**. The check happens before anything is written, so a refused file leaves the browser's data exactly as it was.

## Import rules

1. **The file is validated first.** The format, the version, every record's fields and types, and the links between records are checked before the first write. A record that refers to a workspace, project or work package that is not in the file is refused, and the message names it.
2. **Nothing is executed.** The file is parsed as JSON and read field by field into new records. Input names such as `__proto__`, `constructor` and `prototype` are refused.
3. **Nothing is overwritten.** If a record's id is already in use:
   - with the **same content and the same references**, it is skipped and counted as already present;
   - with **different content**, the imported copy is written under a new id (`imported-…`), and any work package, data set or run that pointed to the old id is re-pointed to the new one. Both copies survive.
4. **Importing the same file again adds nothing.** The first import of a file whose records differ from what is here makes one copy of each. A later import of that same file recognises those copies — by content, with the id ignored — and writes nothing. The message then reads “Nothing to import: these records are already here.” A copy that has since been edited here is no longer recognised, so the file's copy is written again rather than silently replacing the edited one.
5. **A copy always arrives with the whole of its subtree.** A record counts as "already here" only when its own fields *and* everything it points at are unchanged. If a project was renamed here, its imported copy is new, so its work packages, data sets and runs are copied too, each under its own new id, and a run's `sourceDatasetIds` and `sourceDatasetHashes` are re-pointed to the copied data sets. Importing a package twice therefore never produces a copy with no children.
6. **The whole import is one transaction.** Every record of every store is written together or not at all, on both storage engines. A failure partway through — a full disk, a blocked transaction — leaves the database exactly as it was.

## What a backup is not

- It is not a sync service, and there is no server copy.
- It does not include the GeoCalc application itself, and it does not include a browser's settings.
- It is not encrypted. Anyone who has the file can read the coordinates and observations in it, so store it accordingly.
