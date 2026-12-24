import AsyncStorage from "@react-native-async-storage/async-storage";
import { distanceKm, etaEstimate, findCity } from "./cities";

export type Status = "ordered" | "shipped" | "out_for_delivery" | "delivered" | "exception";
export interface Parcel {
  id: string; trackingId: string; courier: string; item: string;
  status: Status; source: "manual" | "email"; eta: string;
  originCity?: string; destinationCity?: string; currentCity?: string;
  timeline: { label: string; detail: string; done: boolean }[];
  ship24TrackerId?: string; liveEvents?: { status: string; detail: string }[];
  liveUpdatedAt?: string;
}
export const COURIERS = ["Delhivery", "Blue Dart", "DTDC", "Ekart", "India Post",
  "Amazon", "Flipkart", "Shiprocket", "ST Courier", "Professional Couriers",
  "Franch Express", "AKR Express", "Shree Maruti", "Xpressbees", "Shadowfax",
  "Other"];
export const STATUS_LABEL: Record<Status, string> = {
  ordered: "Ordered", shipped: "Shipped", out_for_delivery: "Out for delivery", delivered: "Delivered", exception: "Needs attention" };
// Cyan / white / grey / black only — no rainbow status colors.
export const STATUS_COLOR: Record<Status, string> = {
  ordered: "#9E9E9E", shipped: "#00B8D4", out_for_delivery: "#00E5FF",
  delivered: "#FFFFFF", exception: "#E0E0E0" };
export function statusColor(status: Status, scheme: "light" | "dark"): string {
  if (scheme === "light") {
    if (status === "delivered") return "#000000";
    if (status === "exception") return "#424242";
    if (status === "ordered") return "#757575";
    if (status === "shipped") return "#0097A7";
    return "#00838F";
  }
  return STATUS_COLOR[status];
}
export const STATUS_PROGRESS: Record<Status, number> = {
  ordered: 0.15, shipped: 0.5, out_for_delivery: 0.85, delivered: 1, exception: 0.6 };
// Backend URL is editable in Settings (src/lib/backend.ts); this is the default.
export { DEFAULT_BACKEND_URL as BACKEND_URL } from "./backend";
const KEY = "trackly.parcels.v1";
const BLOCKED_KEY = "trackly.blockedTrackingIds.v1";

/** Tracking IDs the user asked to remove; seeded into the blocked list once. */
export const PURGED_TRACKING_IDS = ["27722210630921", "2828388383838"] as const;

export function normalizeTrackingId(trackingId: string): string {
  return trackingId.trim().toUpperCase();
}

/**
 * Blocked (deleted) tracking IDs, persisted on-device. Gmail sync must never
 * re-import these; manually re-adding a parcel unblocks its ID. On first use
 * the list is seeded with PURGED_TRACKING_IDS so those parcels are removed
 * and stay removed.
 */
export async function loadBlockedTrackingIds(): Promise<Set<string>> {
  const raw = await AsyncStorage.getItem(BLOCKED_KEY);
  if (raw === null) {
    const seeded = new Set<string>(PURGED_TRACKING_IDS);
    await AsyncStorage.setItem(BLOCKED_KEY, JSON.stringify([...seeded]));
    return seeded;
  }
  try {
    const stored = JSON.parse(raw) as unknown;
    if (!Array.isArray(stored)) throw new Error("not an array");
    return new Set(stored.filter((x): x is string => typeof x === "string")
      .map(normalizeTrackingId).filter(Boolean));
  } catch {
    const seeded = new Set<string>(PURGED_TRACKING_IDS);
    await AsyncStorage.setItem(BLOCKED_KEY, JSON.stringify([...seeded]));
    return seeded;
  }
}

export async function blockTrackingIds(trackingIds: Iterable<string>): Promise<void> {
  const blocked = await loadBlockedTrackingIds();
  for (const id of trackingIds) {
    const normalized = normalizeTrackingId(id);
    if (normalized) blocked.add(normalized);
  }
  await AsyncStorage.setItem(BLOCKED_KEY, JSON.stringify([...blocked]));
}

export async function unblockTrackingId(trackingId: string): Promise<void> {
  const blocked = await loadBlockedTrackingIds();
  if (blocked.delete(normalizeTrackingId(trackingId))) {
    await AsyncStorage.setItem(BLOCKED_KEY, JSON.stringify([...blocked]));
  }
}

export interface RouteCities { originCity?: string; destinationCity?: string; currentCity?: string }

export function makeTimeline(status: Status, route: RouteCities = {}) {
  const steps: [Status, string, string | undefined][] = [
    ["ordered", "Order placed", route.originCity],
    ["shipped", "Shipped", route.originCity],
    ["out_for_delivery", "Out for delivery", route.currentCity ?? route.destinationCity],
    ["delivered", "Delivered", route.destinationCity],
  ];
  const idx = status === "exception" ? 1 : steps.findIndex(([s]) => s === status);
  return steps.map(([, label, city], i) => ({
    label,
    detail: city ? `${city} · ${i <= idx ? "Done" : "Pending"}` : i <= idx ? "Done" : "Pending",
    done: i <= idx,
  }));
}

export function routeSummary(p: Parcel): string | null {
  const o = findCity(p.originCity), d = findCity(p.destinationCity);
  if (o && d) return `${o.name} → ${d.name} · ${distanceKm(o, d)} km`;
  if (p.currentCity) return `Now in ${p.currentCity}`;
  if (d) return `To ${d.name}`;
  return null;
}

export function etaFor(p: Parcel): string {
  if (p.status === "delivered") return "Delivered";
  if (p.status === "out_for_delivery") return "Today";
  return etaEstimate(findCity(p.currentCity ?? p.originCity), findCity(p.destinationCity)) ?? p.eta;
}

// IDs used by the removed sample parcels. Stored copies are purged on load;
// user-added (manual/email) parcels are always kept.
const LEGACY_DEMO_IDS = new Set(["demo1", "demo2", "demo3"]);

function isLegacyDemoParcel(p: { id?: unknown; source?: unknown }): boolean {
  return p.source === "demo" || (typeof p.id === "string" && LEGACY_DEMO_IDS.has(p.id));
}

export async function loadParcels(): Promise<Parcel[]> {
  // Seed/load the blocked list even with no parcels, so purged IDs stay blocked.
  const blocked = await loadBlockedTrackingIds();
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  try {
    const stored = JSON.parse(raw) as Parcel[];
    if (!Array.isArray(stored)) return [];
    const parcels = stored.filter((parcel) => !isLegacyDemoParcel(parcel)
      && !blocked.has(normalizeTrackingId(parcel.trackingId ?? "")));
    // Persist the purge so removed/sample parcels never come back on later loads.
    if (parcels.length !== stored.length) await saveParcels(parcels);
    return parcels;
  } catch { return []; }
}
export async function saveParcels(p: Parcel[]) {
  const blocked = await loadBlockedTrackingIds();
  await AsyncStorage.setItem(KEY, JSON.stringify(p.filter((parcel) =>
    !isLegacyDemoParcel(parcel)
    && !blocked.has(normalizeTrackingId(parcel.trackingId ?? "")))));
}

/**
 * Remove every parcel and block their tracking IDs so Gmail sync does not
 * re-import them. Manually re-adding a parcel unblocks its ID.
 * Returns how many parcels were cleared.
 */
export async function clearAllParcels(): Promise<number> {
  const current = await loadParcels();
  await blockTrackingIds(current.map((parcel) => parcel.trackingId));
  await AsyncStorage.setItem(KEY, JSON.stringify([]));
  return current.length;
}

/** Merge a Ship24 result (from src/lib/backend.ts) into a parcel. */
export function applyShip24(p: Parcel, r: {
  status: Status; eta: string | null; trackerId: string | null;
  currentCity: string | null; originCity: string | null; destinationCity: string | null;
  events: { status: string | null; datetime: string | null; location: string | null }[];
}): Parcel {
  const route = {
    originCity: r.originCity ?? p.originCity,
    destinationCity: r.destinationCity ?? p.destinationCity,
    currentCity: r.currentCity ?? p.currentCity,
  };
  const eta = r.status === "delivered" ? "Delivered"
    : r.eta ? new Date(r.eta).toLocaleDateString("en-IN",
        { day: "numeric", month: "short" }) : p.eta;
  const merged: Parcel = { ...p, ...route, status: r.status, eta,
    ship24TrackerId: r.trackerId ?? p.ship24TrackerId,
    liveUpdatedAt: new Date().toISOString(),
    liveEvents: r.events.filter((e) => e.status).map((e) => ({
      status: e.status as string,
      detail: [e.location, e.datetime
        ? new Date(e.datetime).toLocaleString("en-IN",
            { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
        : null].filter(Boolean).join(" · "),
    })),
    timeline: makeTimeline(r.status, route) };
  return merged;
}

export const applyTracking = applyShip24;
