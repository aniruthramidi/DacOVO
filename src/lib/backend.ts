import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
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
  /** Change-detection fingerprint (status/ETA/city/latest scan). */
  fingerprint?: string;
}
export type TrackingOutcome =
  | { ok: true; result: TrackingResult }
  | { ok: false; notConfigured: boolean; message: string;
      retryAfterSeconds?: number };

/** Client-side backoff: after a 429 (or a failure), identical calls are
 * held locally instead of hammering the service. No automatic retries. */
const cooldownUntil = new Map<string, number>();
const inFlight = new Map<string, Promise<unknown>>();
function cooldownMessage(key: string): string | null {
  const until = cooldownUntil.get(key) ?? 0;
  const wait = Math.ceil((until - Date.now()) / 1000);
  return wait > 0
    ? `Please wait ${wait} second${wait === 1 ? "" : "s"} and try again.`
    : null;
}
function setCooldown(key: string, seconds: number) {
  cooldownUntil.set(key, Date.now() + Math.max(1, seconds) * 1000);
}
function retryAfter(r: Response, data: any): number {
  const header = Number(r.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.min(header, 3600);
  const match = String(data?.detail ?? "").match(/wait (\d+) second/);
  return match ? Number(match[1]) : 30;
}
const CLIENT_HEADERS = { "Content-Type": "application/json",
  "X-Trackly-Client": "app" };

async function call(path: string, init?: RequestInit): Promise<TrackingOutcome> {
  const key = `${init?.method ?? "GET"}:${path}:${init?.body ?? ""}`;
  const waiting = cooldownMessage(key);
  if (waiting) return { ok: false, notConfigured: false, message: waiting };
  const existing = inFlight.get(key) as Promise<TrackingOutcome> | undefined;
  if (existing) return existing; // identical lookups share one request
  const promise = (async (): Promise<TrackingOutcome> => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 45000);
      const r = await fetch(`${SERVICE_URL}${path}`, { ...init,
        signal: ctrl.signal, headers: CLIENT_HEADERS });
      clearTimeout(timer);
      const data = await r.json().catch(() => ({}));
      if (r.ok) return { ok: true, result: data as TrackingResult };
      if (r.status === 429) {
        const wait = retryAfter(r, data);
        setCooldown(key, wait);
        return { ok: false, notConfigured: false, retryAfterSeconds: wait,
          message: `Too many requests. Please wait ${wait} seconds and try again.` };
      }
      if (r.status >= 500) setCooldown(key, 20);
      return { ok: false, notConfigured: r.status === 503,
        message: typeof data.detail === "string" ? data.detail
          : "Live tracking is unavailable right now. Try again later." };
    } catch {
      setCooldown(key, 15);
      return { ok: false, notConfigured: false,
        message: "You appear to be offline. Your parcels are saved on " +
          "this device — reconnect and pull to refresh." };
    } finally {
      inFlight.delete(key);
    }
  })();
  inFlight.set(key, promise);
  return promise;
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

/** Live Shiprocket rates via backend when both places are pincodes and
 * keys are configured; backend itself falls back to a labelled local
 * estimate. Returns null offline/on error so callers use on-device. */
export async function shippingEstimate(input: {
  origin: string; destination: string; weightKg: number;
  lengthCm?: number; widthCm?: number; heightCm?: number;
  parcelType: string; cod: boolean;
}): Promise<import("./shipping").Estimate | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    const r = await fetch(`${SERVICE_URL}/api/shipping/estimate`, {
      method: "POST", signal: ctrl.signal, headers: CLIENT_HEADERS,
      body: JSON.stringify({ origin: input.origin,
        destination: input.destination, weight_kg: input.weightKg,
        length_cm: input.lengthCm, width_cm: input.widthCm,
        height_cm: input.heightCm, parcel_type: input.parcelType,
        cod: input.cod }) });
    clearTimeout(timer);
    if (!r.ok) return null;
    const data = await r.json();
    return Array.isArray(data?.results) && data.results.length ? data : null;
  } catch { return null; }
}

// --- Gmail order review (read-only) ---
// The app keeps only a session id and sends it as a header,
// because native apps don't share the browser's cookie jar.
const GMAIL_SESSION_KEY = "trackly.gmailSession.v1";
const DEVICE_SECRET_KEY = "trackly.deviceSecret.v1";

/** App-generated secret binding Gmail sign-in to this device. The
 * server stores only its hash; on login the session id rotates and
 * this secret claims the new id (session-fixation defence). */
export async function deviceSecret(): Promise<string> {
  let secret = await AsyncStorage.getItem(DEVICE_SECRET_KEY);
  if (!secret) {
    const bytes = await Crypto.getRandomBytesAsync(32);
    secret = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    await AsyncStorage.setItem(DEVICE_SECRET_KEY, secret);
  }
  return secret;
}

export interface GmailStatus {
  configured: boolean; connected: boolean;
  email: string | null; message: string | null;
  /** Present once after login rotation: the new session id to store. */
  sessionId?: string;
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
  const key = `gmail:${init?.method ?? "GET"}:${path}`;
  const waiting = cooldownMessage(key);
  if (waiting) return { ok: false, message: waiting };
  const existing = inFlight.get(key) as Promise<GmailOutcome<T>> | undefined;
  if (existing && path === "/api/gmail/sync") return existing;
  const promise = (async (): Promise<GmailOutcome<T>> => {
    try {
      const sid = await AsyncStorage.getItem(GMAIL_SESSION_KEY);
      const secret = await deviceSecret();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 90000);
      const r = await fetch(`${SERVICE_URL}${path}`, { ...init,
        signal: ctrl.signal,
        headers: { ...CLIENT_HEADERS,
          "X-Trackly-Device-Secret": secret,
          ...(sid ? { "X-Trackly-Session": sid } : {}) } });
      clearTimeout(timer);
      const data = await r.json().catch(() => ({}));
      if (r.ok) return { ok: true, data: data as T };
      if (r.status === 429) {
        const wait = retryAfter(r, data);
        setCooldown(key, wait);
        return { ok: false,
          message: `Too many requests. Please wait ${wait} seconds and try again.` };
      }
      if (r.status >= 500) setCooldown(key, 20);
      return { ok: false, message: typeof data.detail === "string"
        ? data.detail : "Something went wrong. Please try again." };
    } catch {
      setCooldown(key, 15);
      return { ok: false,
        message: "You appear to be offline. Check your connection and try again." };
    } finally {
      inFlight.delete(key);
    }
  })();
  if (path === "/api/gmail/sync") inFlight.set(key, promise);
  return promise;
}

export async function gmailStart(): Promise<GmailOutcome<{ authUrl: string }>> {
  const r = await gmailCall<{ authUrl: string; sessionId: string }>(
    "/api/gmail/auth/start");
  if (r.ok && r.data.sessionId) {
    await AsyncStorage.setItem(GMAIL_SESSION_KEY, r.data.sessionId);
  }
  return r;
}
export async function gmailStatus() {
  const r = await gmailCall<GmailStatus>("/api/gmail/status");
  // Login rotated the session id: store the claimed replacement.
  if (r.ok && r.data.sessionId) {
    await AsyncStorage.setItem(GMAIL_SESSION_KEY, r.data.sessionId);
  }
  return r;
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

// --- Privacy: export / delete my data ---
export function privacyExport() {
  return gmailCall<Record<string, unknown>>("/api/privacy/export");
}
export async function privacyDelete(): Promise<GmailOutcome<{ ok: boolean }>> {
  const r = await gmailCall<{ ok: boolean }>("/api/privacy/delete",
    { method: "POST" });
  if (r.ok) await AsyncStorage.removeItem(GMAIL_SESSION_KEY);
  return r;
}
export async function hasGmailSession(): Promise<boolean> {
  return !!(await AsyncStorage.getItem(GMAIL_SESSION_KEY));
}

// --- Hourly refresh batch (session-scoped, server rate-limited) ---
export interface RefreshBatchResult {
  checkedAt: number;
  changed: { trackingNumber: string; fingerprint: string;
    result: TrackingResult }[];
  unchanged: string[];
  errors: { trackingNumber: string; message: string }[];
}
export function trackingRefreshBatch(items: {
  trackingNumber: string; courier?: string; fingerprint?: string;
}[]) {
  return gmailCall<RefreshBatchResult>("/api/tracking/refresh-batch", {
    method: "POST", body: JSON.stringify({ items: items.slice(0, 20) }),
  });
}
