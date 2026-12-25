import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Safe storage wrapper around AsyncStorage.
 *
 * On iOS (seen in Expo Go) the underlying SQLite store can fail with
 * `SQLiteGetResultsError: unable to open database file` / `disk I/O
 * error`. Every direct AsyncStorage call then rejects, which used to
 * break rendering and saving for the whole session.
 *
 * Behaviour:
 * - Healthy storage is always the source of truth: reads/writes go to
 *   AsyncStorage first, so nothing changes (and no data is lost) when
 *   the database works.
 * - A failed operation is retried once after a short pause (transient
 *   I/O hiccups recover here).
 * - If it still fails, storage is marked degraded for a cooldown and
 *   an in-memory mirror serves the session: reads return the last
 *   known value, writes/removals are kept in memory so the app keeps
 *   working instead of crashing or hanging.
 * - After the cooldown the next operation probes AsyncStorage again;
 *   on success, writes made while degraded are flushed back to disk
 *   before the operation runs, so session data is not lost.
 */

const RETRY_DELAY_MS = 150;
const DEGRADED_COOLDOWN_MS = 30_000;
const PROBE_KEY = "__dacovo.storage.probe__";

/** Last known value per key (mirror of disk + session writes). */
const memory = new Map<string, string>();
/** Writes/removals made while degraded, awaiting flush. null = remove. */
const pending = new Map<string, string | null>();

let degraded = false;
let degradedUntil = 0;
let recovering: Promise<boolean> | null = null;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const isStorageDegraded = () => degraded;

function markDegraded() {
  degraded = true;
  degradedUntil = Date.now() + DEGRADED_COOLDOWN_MS;
}

/** Run an AsyncStorage op, retrying once after a short pause. */
async function withRetry<T>(op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch {
    await sleep(RETRY_DELAY_MS);
    return op();
  }
}

/**
 * True when AsyncStorage is usable right now. While degraded and the
 * cooldown has not elapsed this returns false without touching disk
 * (no error-log spam, no stalls). Once the cooldown elapses, probe
 * once and flush any session writes back to disk.
 */
async function storageUsable(): Promise<boolean> {
  if (!degraded) return true;
  if (Date.now() < degradedUntil) return false;
  if (recovering) return recovering;
  recovering = (async () => {
    try {
      await withRetry(() => AsyncStorage.getItem(PROBE_KEY));
      for (const [key, value] of [...pending]) {
        if (value === null) await withRetry(() => AsyncStorage.removeItem(key));
        else await withRetry(() => AsyncStorage.setItem(key, value));
        pending.delete(key);
      }
      degraded = false;
      degradedUntil = 0;
      return true;
    } catch {
      markDegraded();
      return false;
    } finally {
      recovering = null;
    }
  })();
  return recovering;
}

async function getItem(key: string): Promise<string | null> {
  if (await storageUsable()) {
    try {
      const value = await withRetry(() => AsyncStorage.getItem(key));
      if (value === null) memory.delete(key);
      else memory.set(key, value);
      return value;
    } catch {
      markDegraded();
    }
  }
  // Degraded: pending write wins, else last known value, else absent.
  if (pending.has(key)) return pending.get(key) ?? null;
  return memory.get(key) ?? null;
}

async function setItem(key: string, value: string): Promise<void> {
  memory.set(key, value);
  if (await storageUsable()) {
    try {
      await withRetry(() => AsyncStorage.setItem(key, value));
      pending.delete(key);
      return;
    } catch {
      markDegraded();
    }
  }
  pending.set(key, value);
}

async function removeItem(key: string): Promise<void> {
  memory.delete(key);
  if (await storageUsable()) {
    try {
      await withRetry(() => AsyncStorage.removeItem(key));
      pending.delete(key);
      return;
    } catch {
      markDegraded();
    }
  }
  pending.set(key, null);
}

async function getAllKeys(): Promise<string[]> {
  if (await storageUsable()) {
    try {
      return [...(await withRetry(() => AsyncStorage.getAllKeys()))];
    } catch {
      markDegraded();
    }
  }
  const keys = new Set(memory.keys());
  for (const [key, value] of pending) {
    if (value === null) keys.delete(key);
    else keys.add(key);
  }
  return [...keys];
}

async function multiRemove(keys: string[]): Promise<void> {
  for (const key of keys) await removeItem(key);
}

async function multiGet(
  keys: string[],
): Promise<[string, string | null][]> {
  const out: [string, string | null][] = [];
  for (const key of keys) out.push([key, await getItem(key)]);
  return out;
}

async function multiSet(pairs: [string, string][]): Promise<void> {
  for (const [key, value] of pairs) await setItem(key, value);
}

const SafeStorage = {
  getItem,
  setItem,
  removeItem,
  getAllKeys,
  multiRemove,
  multiGet,
  multiSet,
};

export default SafeStorage;
