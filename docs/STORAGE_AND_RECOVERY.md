# Storage and Recovery

How GeoCalc 2.0 stores work, what can go wrong, and what the user is told.

## Where data lives

| Data | Store | Why |
| --- | --- | --- |
| Projects, Contracts and the hidden default level | IndexedDB the Project store, the Contract store, the hidden default store | Structured, related, potentially large |
| Datasets (raw imported cells) | IndexedDB `datasets` | Can exceed LocalStorage limits |
| Calculation runs and provenance | IndexedDB `calculationRuns` | Grows with use; must be queryable per project |
| Schema version and migration markers | IndexedDB `meta` | Needed before any other store is read |
| Theme, decimals, angle format, favourites, recents | LocalStorage | Small, non-critical UI preferences |

Nothing is sent to a server. There is no account and no cloud copy.

## Save states

The UI reports exactly one of:

| State | Meaning |
| --- | --- |
| `Saving…` | A write is in progress. |
| `Saved locally` | The write committed to IndexedDB. **Not a backup.** |
| `Save failed` | The write failed; the latest change may not be stored. |
| `Needs attention` | Storage is unavailable, non-persistent, or nearly full. |

A failed write never discards the user's in-memory changes. The app keeps working and repeats the warning.

## Quota and failure handling

- Every write is wrapped; a quota error or blocked database becomes a `StorageError` shown in plain words.
- `putMany` writes a group of records in one transaction: either all are stored or none.
- Deleting from the Projects or Contracts screen removes the item and everything inside it, only after a confirmation. The repository guards still refuse to delete a non-empty record. Nothing is removed silently.
- If IndexedDB cannot be opened (some `file://` contexts, private modes), the app falls back to an in-memory engine and says clearly that data will be lost when the page closes.

## Persistence

On first use the app asks the browser for persistent storage (`navigator.storage.persist()`). A refusal is normal and is reported as “persistent storage not granted”. Browser storage is specific to this device, this browser and this profile, and the user or the browser can clear it. GeoCalc never guarantees permanent storage.

## Backups

Local saving is not a backup. The user is reminded to export a backup, and the **Backup and import** tab shows the last export date. Export and import run entirely in the browser and work offline.

## Migrations

- The database has a schema version. `MIGRATIONS` lists the steps that create or transform stores.
- A migration only moves forward. A downgrade attempt is refused rather than risking data loss.
- Migrations must never delete user data: they transform records and leave anything they do not recognise untouched.
- GeoCalc 1.x projects stored in LocalStorage (`sc.projects`) are copied into the stored Project model on first run. The copy is idempotent (a signature prevents duplicates) and the original key is left in place.

## Recovery

- Interrupted writes either commit or leave the previous record intact, because each write is a single transaction.
- There is no undo log yet; a record deleted by the user is gone unless it was exported. This is a known limitation for a later release.
