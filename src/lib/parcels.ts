import AsyncStorage from "@react-native-async-storage/async-storage";

export type Status = "ordered" | "shipped" | "out_for_delivery" | "delivered";
export interface Parcel {
  id: string; trackingId: string; courier: string; item: string;
  status: Status; source: "manual" | "email" | "demo"; eta: string;
  timeline: { label: string; detail: string; done: boolean }[];
}
export const COURIERS = ["Delhivery", "Blue Dart", "DTDC", "Ekart", "India Post",
  "Amazon", "Flipkart", "Xpressbees", "Shadowfax", "Other"];
export const STATUS_LABEL: Record<Status, string> = {
  ordered: "Ordered", shipped: "Shipped", out_for_delivery: "Out for delivery", delivered: "Delivered" };
export const STATUS_COLOR: Record<Status, string> = {
  ordered: "#8B9BB4", shipped: "#4DA3FF", out_for_delivery: "#FFB020", delivered: "#2ECC71" };
// Change to your Mac's LAN IP when testing backend sync, e.g. http://192.168.1.5:8000
export const BACKEND_URL = "http://localhost:8000";
const KEY = "trackly.parcels.v1";

export function makeTimeline(status: Status) {
  const steps: [Status, string][] = [["ordered", "Order placed"], ["shipped", "Shipped"],
    ["out_for_delivery", "Out for delivery"], ["delivered", "Delivered"]];
  const idx = steps.findIndex(([s]) => s === status);
  return steps.map(([, label], i) => ({ label, detail: i <= idx ? "Done" : "Pending", done: i <= idx }));
}
export const DEMO: Parcel[] = [
  { id: "demo1", trackingId: "TBA123456789012", courier: "Amazon", item: "boAt Airdopes 141 (demo)",
    status: "out_for_delivery", source: "demo", eta: "Today", timeline: makeTimeline("out_for_delivery") },
  { id: "demo2", trackingId: "2821234567890", courier: "Delhivery", item: "Puma Running Shoes (demo)",
    status: "shipped", source: "demo", eta: "Tomorrow", timeline: makeTimeline("shipped") },
  { id: "demo3", trackingId: "D12345678", courier: "DTDC", item: "Phone case (demo)",
    status: "delivered", source: "demo", eta: "Delivered", timeline: makeTimeline("delivered") },
];
export async function loadParcels(): Promise<Parcel[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) { await saveParcels(DEMO); return DEMO; }
  try { return JSON.parse(raw) as Parcel[]; } catch { return DEMO; }
}
export async function saveParcels(p: Parcel[]) { await AsyncStorage.setItem(KEY, JSON.stringify(p)); }
