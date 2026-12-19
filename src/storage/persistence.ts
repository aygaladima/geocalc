// Browser storage persistence and usage. Both calls are optional: a browser
// may refuse persistence or not implement the API, and the app must keep
// working and say so rather than pretend the data is permanent.

interface StorageManager {
  persist?: () => Promise<boolean>;
  estimate?: () => Promise<{ usage?: number; quota?: number }>;
}

function storageManager(): StorageManager | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { storage?: StorageManager }).storage;
}

/** Ask the browser to keep this origin's data. Refusal is normal and not an error. */
export async function requestPersistence(): Promise<boolean> {
  try {
    const manager = storageManager();
    if (!manager?.persist) return false;
    return await manager.persist();
  } catch {
    return false;
  }
}

/** Best-effort usage estimate for display only; never used for decisions. */
export async function estimateUsage(): Promise<{ usage: number; quota: number } | null> {
  try {
    const manager = storageManager();
    if (!manager?.estimate) return null;
    const estimate = await manager.estimate();
    if (typeof estimate.usage !== "number" || typeof estimate.quota !== "number") return null;
    return { usage: estimate.usage, quota: estimate.quota };
  } catch {
    return null;
  }
}
