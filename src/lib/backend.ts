import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Status } from "./parcels";

/** Backend base URL, editable in Settings (persisted).
 * Default is the live Vercel backend; for local dev set your Mac's
 * LAN IP in Settings, e.g. http://192.168.1.5:8000. */
export const DEFAULT_BACKEND_URL = "https://trackly-beta-three.vercel.app";
const OLD_DEFAULT_BACKEND_URL = "http://localhost:8000";
const KEY = "trackly.backendUrl.v1";
let cached: string | null = null;

export async function getBackendUrl(): Promise<string> {
  if (cached) return cached;
  const stored = await AsyncStorage.getItem(KEY);
  if (!stored || stored === OLD_DEFAULT_BACKEND_URL) {
    cached = DEFAULT_BACKEND_URL;
    if (stored) await AsyncStorage.setItem(KEY, cached);
  } else cached = stored;
  return cached;
}
export async function setBackendUrl(url: string): Promise<string> {
  const clean = url.trim().replace(/\/+$/, "") || DEFAULT_BACKEND_URL;
  cached = clean;
  await AsyncStorage.setItem(KEY, clean);
  return clean;
}

export interface TrackingEvent {
  status: string | null; datetime: string | null; location: string | null;
  city: string | null; milestone: string | null;
}
export interface TrackingResult {
  provider?: string;
  trackerId: string | null; trackingNumber?: string;
  status: Status; milestone: string; eta: string | null;
  courier: string | null; currentCity: string | null;
  originCity: string | null; destinationCity: string | null;
  events: TrackingEvent[]; note?: string;
}
export type TrackingOutcome =
  | { ok: true; result: TrackingResult }
  | { ok: false; notConfigured: boolean; message: string };

async function call(path: string, init?: RequestInit): Promise<TrackingOutcome> {
  try {
    const base = await getBackendUrl();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 70000);
    const r = await fetch(`${base}${path}`, { ...init, signal: ctrl.signal,
      headers: { "Content-Type": "application/json" } });
    clearTimeout(timer);
    const data = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, result: data as TrackingResult };
    const message = data.detail ?? `Backend error ${r.status}`;
    return { ok: false, notConfigured: r.status === 503, message };
  } catch {
    return { ok: false, notConfigured: false,
      message: "Backend not reachable. Check your connection, or set Backend URL in Settings." };
  }
}

/** Unified live tracking: ShipTrack (no key) -> Trace -> Ship24 ->
 * LastScanned, first success wins (backend decides). */
export function trackingTrack(trackingNumber: string, courier: string) {
  return call("/api/tracking/track", { method: "POST",
    body: JSON.stringify({ trackingNumber, courier }) });
}
export function trackingRefresh(trackingNumber: string, courier?: string) {
  const q = courier ? `?courier=${encodeURIComponent(courier)}` : "";
  return call(`/api/tracking/track/${encodeURIComponent(trackingNumber)}${q}`);
}
export interface ProviderStatus {
  provider: string; label: string; configured: boolean;
  freeAllowance: string; env: string | null; signupUrl: string;
}
export async function trackingStatus(): Promise<
  { providers: ProviderStatus[]; anyConfigured: boolean } | null> {
  try {
    const base = await getBackendUrl();
    const r = await fetch(`${base}/api/tracking/status`);
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}
export const NOT_CONFIGURED_MSG =
  "Live tracking off: pick a ShipTrack courier (Delhivery, Blue Dart, DTDC, Ekart, India Post, Amazon…), or add TRACE_API_KEY / SHIP24_API_KEY / LASTSCANNED_API_KEY to backend/.env (all free tiers). Never paste keys in the app or chat.";
// Back-compat aliases
export type Ship24Result = TrackingResult;
export type Ship24Outcome = TrackingOutcome;
export const ship24Track = trackingTrack;
export const ship24Refresh = trackingRefresh;
