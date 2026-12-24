import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Status } from "./parcels";

/** Backend base URL, editable in Settings (persisted).
 * Default localhost works in simulator/web; on a real phone use your
 * Mac's LAN IP, e.g. http://192.168.1.5:8000 (ipconfig getifaddr en0). */
export const DEFAULT_BACKEND_URL = "http://localhost:8000";
const KEY = "trackly.backendUrl.v1";
let cached: string | null = null;

export async function getBackendUrl(): Promise<string> {
  if (cached) return cached;
  cached = (await AsyncStorage.getItem(KEY)) || DEFAULT_BACKEND_URL;
  return cached;
}
export async function setBackendUrl(url: string): Promise<string> {
  const clean = url.trim().replace(/\/+$/, "") || DEFAULT_BACKEND_URL;
  cached = clean;
  await AsyncStorage.setItem(KEY, clean);
  return clean;
}

export interface Ship24Event {
  status: string | null; datetime: string | null; location: string | null;
  city: string | null; milestone: string | null;
}
export interface Ship24Result {
  trackerId: string | null; trackingNumber?: string;
  status: Status; milestone: string; eta: string | null;
  courier: string | null; currentCity: string | null;
  originCity: string | null; destinationCity: string | null;
  events: Ship24Event[]; note?: string;
}
export type Ship24Outcome =
  | { ok: true; result: Ship24Result }
  | { ok: false; notConfigured: boolean; message: string };

async function call(path: string, init?: RequestInit): Promise<Ship24Outcome> {
  try {
    const base = await getBackendUrl();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    const r = await fetch(`${base}${path}`, { ...init, signal: ctrl.signal,
      headers: { "Content-Type": "application/json" } });
    clearTimeout(timer);
    const data = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, result: data as Ship24Result };
    const message = data.detail ?? `Backend error ${r.status}`;
    return { ok: false, notConfigured: r.status === 503, message };
  } catch {
    return { ok: false, notConfigured: false,
      message: "Backend not reachable. Start it on your Mac and set the Backend URL in Settings to your Mac's LAN IP." };
  }
}

export function ship24Track(trackingNumber: string, courier: string) {
  return call("/api/ship24/track", { method: "POST",
    body: JSON.stringify({ trackingNumber, courier }) });
}
export function ship24Refresh(trackingNumber: string) {
  return call(`/api/ship24/track/${encodeURIComponent(trackingNumber)}`);
}
export async function ship24Status(): Promise<{ configured: boolean; reason: string | null } | null> {
  try {
    const base = await getBackendUrl();
    const r = await fetch(`${base}/api/ship24/status`);
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}
export const NOT_CONFIGURED_MSG =
  "Live tracking off: add SHIP24_API_KEY to backend/.env (free plan at ship24.com), restart backend. Never paste the key in the app or chat.";
