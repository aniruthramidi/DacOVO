import AsyncStorage from "@react-native-async-storage/async-storage";
import type { RoutePoint, Status } from "./parcels";

/** Integrated service endpoint (internal only — no user-facing setting).
 * EXPO_PUBLIC_TRACKLY_BACKEND_URL may override it at build time. */
export const DEFAULT_BACKEND_URL =
  process.env.EXPO_PUBLIC_TRACKLY_BACKEND_URL?.replace(/\/+$/, "") ||
  "https://trackly-beta-three.vercel.app";
const SERVICE_URL = DEFAULT_BACKEND_URL;

export interface TrackingEvent {
  status: string | null; datetime: string | null; location: string | null;
  city: string | null; lat?: number | null; lng?: number | null;
  milestone: string | null;
}
export interface TrackingResult {
  provider?: string;
  trackerId: string | null; trackingNumber?: string;
  status: Status; milestone: string; eta: string | null;
  courier: string | null; currentCity: string | null;
  originCity: string | null; destinationCity: string | null;
  routePoints?: RoutePoint[];
  events: TrackingEvent[]; note?: string;
}
export type TrackingOutcome =
  | { ok: true; result: TrackingResult }
  | { ok: false; notConfigured: boolean; message: string };

async function call(path: string, init?: RequestInit): Promise<TrackingOutcome> {
  try {
    const base = SERVICE_URL;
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
      message: "Could not reach Trackly. Check your connection and try again." };
  }
}

/** Live courier tracking; origin/current/destination cities come
 * from the shipping partner, never from user entry. */
export function trackingTrack(trackingNumber: string, courier: string) {
  return call("/api/tracking/track", { method: "POST",
    body: JSON.stringify({ trackingNumber, courier }) });
}
export function trackingRefresh(trackingNumber: string, courier?: string) {
  const q = courier ? `?courier=${encodeURIComponent(courier)}` : "";
  return call(`/api/tracking/track/${encodeURIComponent(trackingNumber)}${q}`);
}
export const NOT_CONFIGURED_MSG =
  "Live tracking is unavailable for this parcel right now. Its order details are still saved.";
// Back-compat aliases
export type Ship24Result = TrackingResult;
export type Ship24Outcome = TrackingOutcome;
export const ship24Track = trackingTrack;
export const ship24Refresh = trackingRefresh;

// --- Gmail order review (read-only) ---
// The app keeps only a session id and sends it as a header,
// because native apps don't share the browser's cookie jar.
const GMAIL_SESSION_KEY = "trackly.gmailSession.v1";

export interface GmailStatus {
  configured: boolean; missing: string[]; connected: boolean;
  email: string | null; message: string | null;
}
export interface GmailParcel {
  tracking_id: string; courier: string; item: string | null;
  status: Status; source: string;
  origin_city: string | null; destination_city: string | null;
  current_city: string | null;
  store: string | null; order_id: string | null; seller: string | null;
  quantity: number | null; amount: string | null; cod_amount: string | null;
  expected_delivery: string | null; email_subject: string | null;
  email_date: string | null; product_image_url: string | null;
  confidence?: number;
}
export type GmailOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

async function gmailCall<T>(path: string, init?: RequestInit): Promise<GmailOutcome<T>> {
  try {
    const base = SERVICE_URL;
    const sid = await AsyncStorage.getItem(GMAIL_SESSION_KEY);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90000);
    const r = await fetch(`${base}${path}`, { ...init, signal: ctrl.signal,
      headers: { "Content-Type": "application/json",
        ...(sid ? { "X-Trackly-Session": sid } : {}) } });
    clearTimeout(timer);
    const data = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, data: data as T };
    return { ok: false, message: data.detail ?? "Something went wrong. Please try again." };
  } catch {
    return { ok: false,
      message: "Could not reach Trackly. Check your connection and try again." };
  }
}

export async function gmailStart(): Promise<GmailOutcome<{ authUrl: string }>> {
  const r = await gmailCall<{ authUrl: string; sessionId: string }>(
    "/api/gmail/auth/start");
  if (r.ok && r.data.sessionId) {
    await AsyncStorage.setItem(GMAIL_SESSION_KEY, r.data.sessionId);
  }
  return r;
}
export function gmailStatus() {
  return gmailCall<GmailStatus>("/api/gmail/status");
}
export function gmailSync() {
  return gmailCall<{ scanned: number; count: number; skipped?: number;
    skipped_reasons?: Record<string, number>; parcels: GmailParcel[] }>(
    "/api/gmail/sync", { method: "POST" });
}
export async function gmailLogout(): Promise<GmailOutcome<{ ok: boolean }>> {
  const r = await gmailCall<{ ok: boolean }>("/api/gmail/logout",
    { method: "POST" });
  await AsyncStorage.removeItem(GMAIL_SESSION_KEY);
  return r;
}
