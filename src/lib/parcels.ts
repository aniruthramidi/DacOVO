import AsyncStorage from "@react-native-async-storage/async-storage";
import { distanceKm, etaEstimate, findCity } from "./cities";

export type Status = "ordered" | "shipped" | "out_for_delivery" | "delivered" | "exception";
export interface Parcel {
  id: string; trackingId: string; courier: string; item: string;
  status: Status; source: "manual" | "email" | "demo"; eta: string;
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
export const STATUS_COLOR: Record<Status, string> = {
  ordered: "#8B9BB4", shipped: "#4DA3FF", out_for_delivery: "#FFB020", delivered: "#2ECC71", exception: "#FF5A5A" };
export const STATUS_PROGRESS: Record<Status, number> = {
  ordered: 0.15, shipped: 0.5, out_for_delivery: 0.85, delivered: 1, exception: 0.6 };
// Backend URL is editable in Settings (src/lib/backend.ts); this is the default.
export { DEFAULT_BACKEND_URL as BACKEND_URL } from "./backend";
const KEY = "trackly.parcels.v1";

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

function demo(id: string, trackingId: string, courier: string, item: string,
  status: Status, route: Required<RouteCities>): Parcel {
  const p: Parcel = { id, trackingId, courier, item, status, source: "demo",
    eta: "", ...route, timeline: makeTimeline(status, route) };
  p.eta = etaFor(p);
  return p;
}

export const DEMO: Parcel[] = [
  demo("demo1", "TBA123456789012", "Amazon", "boAt Airdopes 141 (demo)", "out_for_delivery",
    { originCity: "Bengaluru", destinationCity: "Chennai", currentCity: "Chennai" }),
  demo("demo2", "2821234567890", "Delhivery", "Puma Running Shoes (demo)", "shipped",
    { originCity: "Mumbai", destinationCity: "Delhi", currentCity: "Indore" }),
  demo("demo3", "D12345678", "DTDC", "Phone case (demo)", "delivered",
    { originCity: "Hyderabad", destinationCity: "Bengaluru", currentCity: "Bengaluru" }),
];

const DEMO_ROUTES: Record<string, Required<RouteCities>> = Object.fromEntries(
  DEMO.map((d) => [d.id, { originCity: d.originCity!, destinationCity: d.destinationCity!,
    currentCity: d.currentCity! }]));

/** Fill in route cities for parcels saved before the map update. */
function migrate(parcels: Parcel[]): Parcel[] {
  return parcels.map((p) => {
    const route = DEMO_ROUTES[p.id];
    if (route && !p.originCity) {
      const merged = { ...p, ...route };
      return { ...merged, timeline: makeTimeline(p.status, route), eta: etaFor(merged) };
    }
    return p;
  });
}

export async function loadParcels(): Promise<Parcel[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) { await saveParcels(DEMO); return DEMO; }
  try { return migrate(JSON.parse(raw) as Parcel[]); } catch { return DEMO; }
}
export async function saveParcels(p: Parcel[]) { await AsyncStorage.setItem(KEY, JSON.stringify(p)); }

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
