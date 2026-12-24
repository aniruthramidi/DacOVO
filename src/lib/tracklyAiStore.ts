import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Parcel } from "./parcels";
import {
  deliveredDurationDays, learnFromDelivered, type AiAggregates,
} from "./tracklyAi";

/**
 * On-device learning store for Trackly AI. Stores only aggregates
 * (per-courier count + total transit days) and hashed ids of parcels
 * already learned from — never item names, tracking ids, or addresses,
 * and nothing is sent to any server.
 */
const KEY = "trackly.aiAggregates.v1";

interface AiStore {
  aggregates: AiAggregates;
  seen: string[];
}

function hashId(id: string): string {
  let hash = 5381;
  for (let i = 0; i < id.length; i++) {
    hash = ((hash << 5) + hash + id.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

async function load(): Promise<AiStore> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AiStore;
      if (parsed && typeof parsed === "object") {
        return { aggregates: parsed.aggregates ?? {},
          seen: Array.isArray(parsed.seen) ? parsed.seen : [] };
      }
    }
  } catch { /* start fresh */ }
  return { aggregates: {}, seen: [] };
}

/** Learn from any newly delivered parcels; returns current aggregates. */
export async function learnAndLoadAggregates(
    parcels: Parcel[]): Promise<AiAggregates> {
  const store = await load();
  const seen = new Set(store.seen);
  let changed = false;
  for (const p of parcels) {
    const days = deliveredDurationDays(p);
    if (days === null) continue;
    const key = hashId(p.id);
    if (seen.has(key)) continue;
    seen.add(key);
    store.aggregates = learnFromDelivered(store.aggregates, p.courier, days);
    changed = true;
  }
  if (changed) {
    store.seen = [...seen].slice(-500);
    await AsyncStorage.setItem(KEY, JSON.stringify(store));
  }
  return store.aggregates;
}

export async function clearAiAggregates(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
