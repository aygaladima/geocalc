// Storage engine: one narrow interface, two implementations.
//  - IndexedDB in the browser (the primary database).
//  - An in-memory engine for tests and for environments without IndexedDB.
// The repositories depend only on the interface, so the data layer can be
// tested without a browser and swapped without touching business logic.
import { SCHEMA_VERSION } from "../domain/models";

export const STORE_NAMES = [
  "workspaces",
  "projects",
  "workPackages",
  "datasets",
  "calculationRuns",
  "meta",
] as const;

export type StoreName = (typeof STORE_NAMES)[number];

export interface Keyed {
  id: string;
}

export interface StorageEngine {
  readonly kind: "indexeddb" | "memory";
  get<T extends Keyed>(store: StoreName, id: string): Promise<T | undefined>;
  getAll<T extends Keyed>(store: StoreName): Promise<T[]>;
  put<T extends Keyed>(store: StoreName, value: T): Promise<void>;
  /** Writes every value in one transaction, or none of them. */
  putMany<T extends Keyed>(store: StoreName, values: T[]): Promise<void>;
  /**
   * Writes every record of every store in one transaction, or none of them.
   * Used by the package import, which must not leave half a project behind.
   */
  putAll<T extends Keyed>(writes: Partial<Record<StoreName, T[]>>): Promise<void>;
  remove(store: StoreName, id: string): Promise<void>;
  clear(store: StoreName): Promise<void>;
  /** Release the database connection. Safe to call more than once. */
  close(): void;
}

/** Raised when a write fails (quota, blocked storage, corrupt data). */
export class StorageError extends Error {
  readonly operation: string;
  readonly causeValue: unknown;
  constructor(operation: string, cause: unknown) {
    super(`Storage ${operation} failed: ${cause instanceof Error ? cause.message : String(cause)}`);
    this.name = "StorageError";
    this.operation = operation;
    this.causeValue = cause;
  }
}

function clone<T>(value: T): T {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

/** In-memory engine. Same contract as IndexedDB, including putMany atomicity. */
export function createMemoryEngine(): StorageEngine {
  const data = new Map<StoreName, Map<string, unknown>>(
    STORE_NAMES.map((name) => [name, new Map<string, unknown>()] as const),
  );
  return {
    kind: "memory",
    async get<T extends Keyed>(store: StoreName, id: string): Promise<T | undefined> {
      const value = data.get(store)!.get(id);
      return value === undefined ? undefined : clone(value as T);
    },
    async getAll<T extends Keyed>(store: StoreName): Promise<T[]> {
      return Array.from(data.get(store)!.values()).map((v) => clone(v as T));
    },
    async put<T extends Keyed>(store: StoreName, value: T): Promise<void> {
      data.get(store)!.set(value.id, clone(value));
    },
    async putMany<T extends Keyed>(store: StoreName, values: T[]): Promise<void> {
      // Atomic: stage first, then commit.
      const staged = values.map((v) => clone(v));
      const target = data.get(store)!;
      for (const value of staged) target.set(value.id, value);
    },
    async putAll<T extends Keyed>(writes: Partial<Record<StoreName, T[]>>): Promise<void> {
      // Atomic across stores: clone every value first, so a value that cannot
      // be stored throws before any store is touched.
      const staged = new Map<StoreName, T[]>();
      for (const store of STORE_NAMES) {
        const values = writes[store];
        if (values) staged.set(store, values.map((v) => clone(v)));
      }
      for (const [store, values] of staged) {
        const target = data.get(store)!;
        for (const value of values) target.set(value.id, value);
      }
    },
    async remove(store: StoreName, id: string): Promise<void> {
      data.get(store)!.delete(id);
    },
    async clear(store: StoreName): Promise<void> {
      data.get(store)!.clear();
    },
    close() { /* nothing to release */ },
  };
}

export const DB_NAME = "geocalc";
export const DB_VERSION = SCHEMA_VERSION;

/** Object-store indexes, declared once and used by every opener. */
const INDEXES: Partial<Record<StoreName, string[]>> = {
  projects: ["workspaceId"],
  workPackages: ["projectId"],
  datasets: ["projectId", "workPackageId"],
  calculationRuns: ["projectId", "workPackageId"],
};

/**
 * Schema migrations. Version 1 creates the stores; later versions append a
 * step. A step must never delete user data: it transforms records and leaves
 * anything it does not understand untouched.
 */
export interface Migration {
  to: number;
  apply: (db: IDBDatabase, tx: IDBTransaction) => void;
}

export const MIGRATIONS: Migration[] = [
  {
    to: 1,
    apply: (db) => {
      for (const name of STORE_NAMES) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, { keyPath: "id" });
        for (const index of INDEXES[name] ?? []) store.createIndex(index, index, { unique: false });
      }
    },
  },
  {
    // Version 2 added the full result snapshot and the provenance fields.
    // Existing records are kept and stamped; no value is discarded.
    to: 2,
    apply: (_db, tx) => {
      const store = tx.objectStore("calculationRuns");
      const request = store.getAll();
      request.onsuccess = () => {
        for (const record of request.result as Record<string, unknown>[]) {
          store.put({ ...record, schemaVersion: 2 });
        }
      };
    },
  },
];

/** The ordered steps needed to move from one schema version to another. */
export function migrationPlan(from: number, to: number): Migration[] {
  if (to < from) throw new Error(`Refusing to downgrade the database from ${from} to ${to}`);
  return MIGRATIONS.filter((m) => m.to > from && m.to <= to);
}

/** Open the real database, creating or upgrading the schema as needed. */
export function openIndexedDb(factory: IDBFactory = globalThis.indexedDB): Promise<StorageEngine> {
  return new Promise((resolve, reject) => {
    if (!factory) {
      reject(new StorageError("open", "IndexedDB is not available in this environment"));
      return;
    }
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      const tx = request.transaction!;
      const from = event.oldVersion;
      for (const migration of migrationPlan(from, DB_VERSION)) migration.apply(db, tx);
    };
    request.onerror = () => reject(new StorageError("open", request.error ?? "unknown error"));
    request.onblocked = () => reject(new StorageError("open", "another tab is holding an older version of the database"));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(indexedDbEngine(db));
    };
  });
}

function indexedDbEngine(db: IDBDatabase): StorageEngine {
  async function run<T>(
    store: StoreName,
    mode: IDBTransactionMode,
    body: (objectStore: IDBObjectStore) => IDBRequest<T> | void,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const fail = (error: unknown) => reject(new StorageError(mode === "readonly" ? "read" : "write", error));
      try {
        const tx = db.transaction(store, mode);
        const objectStore = tx.objectStore(store);
        let result: T | undefined;
        const request = body(objectStore);
        if (request) request.onsuccess = () => { result = request.result; };
        tx.oncomplete = () => resolve(result as T);
        tx.onerror = () => fail(tx.error ?? "transaction failed");
        tx.onabort = () => fail(tx.error ?? "transaction aborted");
      } catch (error) {
        fail(error);
      }
    });
  }

  return {
    kind: "indexeddb",
    get: <T extends Keyed>(store: StoreName, id: string) =>
      run<T | undefined>(store, "readonly", (s) => s.get(id) as IDBRequest<T | undefined>),
    getAll: <T extends Keyed>(store: StoreName) =>
      run<T[]>(store, "readonly", (s) => s.getAll() as IDBRequest<T[]>),
    put: <T extends Keyed>(store: StoreName, value: T) => run<void>(store, "readwrite", (s) => { s.put(value); }),
    putMany: <T extends Keyed>(store: StoreName, values: T[]) =>
      run<void>(store, "readwrite", (s) => { for (const value of values) s.put(value); }),
    putAll: <T extends Keyed>(writes: Partial<Record<StoreName, T[]>>) => {
      // One transaction over every store: either all records are written or
      // none of them is, whatever fails on the way.
      return new Promise<void>((resolve, reject) => {
        let tx: IDBTransaction | undefined;
        const fail = (error: unknown) => {
          // Abort explicitly: a request that threw may already have queued an
          // earlier write, and only aborting the transaction discards it.
          try { tx?.abort(); } catch { /* the transaction already finished */ }
          reject(new StorageError("write", error));
        };
        try {
          const stores = STORE_NAMES.filter((name) => writes[name]);
          tx = db.transaction(stores, "readwrite");
          for (const store of stores) {
            const objectStore = tx.objectStore(store);
            for (const value of writes[store]!) objectStore.put(value);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => fail(tx?.error ?? "transaction failed");
          tx.onabort = () => fail(tx?.error ?? "transaction aborted");
        } catch (error) {
          fail(error);
        }
      });
    },
    remove: (store: StoreName, id: string) => run<void>(store, "readwrite", (s) => { s.delete(id); }),
    clear: (store: StoreName) => run<void>(store, "readwrite", (s) => { s.clear(); }),
    close: () => { try { db.close(); } catch { /* already closed */ } },
  };
}

/**
 * Choose an engine: IndexedDB when the browser has it, memory otherwise.
 * The memory fallback keeps the app usable (for example from file:// in some
 * browsers) but is not persistent, which the UI must say plainly.
 */
export async function openStorage(): Promise<StorageEngine> {
  try {
    return await openIndexedDb();
  } catch {
    return createMemoryEngine();
  }
}
