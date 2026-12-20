# Project package format

A GeoCalc backup is **one JSON file**. It holds every Project, Contract, data file and saved calculation stored in the browser, so the work can be kept somewhere safe, moved to another device, or restored after the browser's storage is cleared.

The interface uses two words: a **Project** is the whole undertaking, and a **Contract** is a piece of work within it. In the file these are still stored under the historical keys the Project store (Project), the Contract store (Contract) and the hidden default store (a hidden per-contract level). Those stored keys and the file format are unchanged, so old backups load as they are.

Nothing is uploaded. The file is produced by the browser's own download and read by the browser's own file picker.

## Where it is in the application

**Projects → Backup and import → Export backup file** writes the whole store. **Import backup file…** reads any package, whole backup or single Contract.

**Export** in the ⋯ menu of a Contract writes just that Contract with the Project that holds it, its hidden default level, its data files and its saved calculations. The Project travels with it so the file can be imported on its own.

**Export** in the ⋯ menu of a Project writes that Project and everything in it: all of its Contracts, their hidden default level, data files and saved calculations.

The files are named after their stored level: a whole backup is `geocalc-backup-YYYY-MM-DD.json`, one Project is `geocalc-<stored-project-key>-<name>.json`, and one Contract is `geocalc-project-<name>.json` (the stored file-name prefixes are unchanged so old scripts still match).

## What is in the file

```json
{
  "format": "geocalc-package",
  "version": 1,
  "exportedAt": "2026-12-13T09:00:00.000Z",
  "appVersion": "2.0.0-dev",
  "<projects key>": [ … ],
  "<contracts key>": [ … ],
  "<hidden level key>": [ … ],
  "datasets": [ … ],
  "calculationRuns": [ … ]
}
```

The three keys shown in angle brackets are the stored key names kept unchanged from the original file format; only their contents are described here, using the interface words.

| Key | Contents |
| --- | --- |
| `format` | Always `geocalc-package`. Anything else is refused. |
| `version` | `1`. A file with a higher number is refused with a message asking for a newer GeoCalc. |
| `exportedAt` | When the file was written, in UTC. |
| `appVersion` | The GeoCalc version that wrote it. |
| The Projects list (stored key unchanged) | One record per Project: `id`, `name`, `archived`, `createdAt`, `updatedAt`. |
| The Contracts list (stored key unchanged) | One per Contract: `id`, a reference to its Project, `name`, `description`, `status` and `settings` (length unit, angle format, decimals, optional CRS). |
| The hidden per-contract level (stored key unchanged) | Kept in the data and never shown: one record per Contract, created automatically when a calculation is saved, with a reference to its Contract, `name`, `discipline` and `notes`. |
| `datasets` | The raw imported cells exactly as read, with the original file name, its SHA-256 when it could be computed, the header and the rows. **Raw observations are never rewritten.** When the file was read from disk, its bytes are also carried in `sourceBytes` (base64) with `mediaType`, so the package holds the observation file itself and not only its cells. A package whose bytes do not hash to the stored `sha256` is refused as damaged. |
| `calculationRuns` | One per calculation: the calculator, its inputs, the full result, the provenance fields (method, parameters, units, CRS, assumptions, overrides, source data sets and their hashes, evidence) and the application version. |

Every record also carries `schemaVersion`, `kind` and its own `id`, `createdAt` and `updatedAt`.

The internal bookkeeping records (`meta`) are **not** exported: they hold migration markers, not the user's work.

## Limits

Following decision D-009, a file is refused if it is larger than **100 MB** or holds more than **5,000 entries**. The check happens before anything is written, so a refused file leaves the browser's data exactly as it was.

## Import rules

1. **The file is validated first.** The format, the version, every record's fields and types, and the links between records are checked before the first write. A record that points at a parent record not in the file is refused, and the message names it in plain words, naming the Project or Contract it should sit under.
2. **Nothing is executed.** The file is parsed as JSON and read field by field into new records. Input names such as `__proto__`, `constructor` and `prototype` are refused.
3. **Nothing is overwritten.** If a record's id is already in use:
   - with the **same content and the same references**, it is skipped and counted as already present;
   - with **different content**, the imported copy is written under a new id (`imported-…`), and any child record that pointed to the old id is re-pointed to the new one. Both copies survive.
4. **Importing the same file again adds nothing.** The first import of a file whose records differ from what is here makes one copy of each. A later import of that same file recognises those copies — by content, with the id ignored — and writes nothing. The message then reads “Nothing to import: these records are already here.” A copy that has since been edited here is no longer recognised, so the file's copy is written again rather than silently replacing the edited one.
5. **A copy always arrives with the whole of its subtree.** A record counts as "already here" only when its own fields *and* everything it points at are unchanged. If a Contract was renamed here, its imported copy is new, so its hidden default level, data sets and saved calculations are copied too, each under its own new id, and a run's `sourceDatasetIds` and `sourceDatasetHashes` are re-pointed to the copied data sets. Importing a package twice therefore never produces a copy with no children.
6. **The whole import is one transaction.** Every record of every store is written together or not at all, on both storage engines. A failure partway through — a full disk, a blocked transaction — leaves the database exactly as it was.

## What a backup is not

- It is not a sync service, and there is no server copy.
- It does not include the GeoCalc application itself, and it does not include a browser's settings.
- It is not encrypted. Anyone who has the file can read the coordinates and observations in it, so store it accordingly.
