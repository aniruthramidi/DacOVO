import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeModules, Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { loadAuthToken, loadUser } from "./auth";
import { DEFAULT_BACKEND_URL, GmailParcel } from "./backend";
import { distanceKm, findCity } from "./cities";
import { loadStore, saveStore, uid } from "./features";
import {
  blockTrackingIds, loadBlockedTrackingIds, loadParcels,
  normalizeTrackingId, Parcel, saveParcels, STATUS_LABEL,
} from "./parcels";

/** v1.4.0 feature engine.
 *
 * Local-first wherever possible. Server features are explicit about
 * provider limits: push registration is stored before APNs/FCM/Web
 * Push sending credentials exist, Gmail cron only queues candidates
 * for review, and slot/locker/insurance actions produce drafts rather
 * than pretending a courier accepted them.
 */

const PREFIX = "dacovo.v14.";
export const v14Key = (name: string) => `${PREFIX}${name}.v1`;
const loadV14 = <T,>(name: string, fallback: T) =>
  loadStore<T>(`v14.${name}`, fallback);
const saveV14 = <T,>(name: string, value: T) =>
  saveStore(`v14.${name}`, value);

// --- local record types -----------------------------------------------------
export interface ProofRecord {
  id: string; trackingId: string; photoUri?: string; signer?: string;
  signaturePoints?: { x: number; y: number }[]; note?: string; at: string;
}
export interface VaultEntry {
  id: string; kind: "expense" | "warranty"; title: string;
  trackingId?: string; amount?: number; date: string; expires?: string;
  note?: string;
}
export interface RefundRecord {
  id: string; trackingId?: string; store: string; amount: number;
  status: "requested" | "approved" | "received" | "rejected";
  requestedAt: string; expectedAt?: string; note?: string;
}
export interface SubscriptionRecord {
  id: string; name: string; store?: string; amount?: number;
  cadenceDays: number; nextDate: string; active: boolean; note?: string;
}
export interface DraftRecord {
  id: string; kind: "slot" | "insurance" | "complaint";
  trackingId?: string; title: string; body: string; at: string;
}
export interface LockerPreference {
  name: string; address: string; instruction: string; updatedAt: string;
}
export interface SellerShipment {
  trackingId: string; courier: string; item?: string; status: string;
  amount?: string; codAmount?: string; customerCity?: string;
}

export const loadProofs = () => loadV14<ProofRecord[]>("proofs", []);
export const saveProofs = (v: ProofRecord[]) => saveV14("proofs", v);
export const loadVault = () => loadV14<VaultEntry[]>("vault", []);
export const saveVault = (v: VaultEntry[]) => saveV14("vault", v);
export const loadRefunds = () => loadV14<RefundRecord[]>("refunds", []);
export const saveRefunds = (v: RefundRecord[]) => saveV14("refunds", v);
export const loadSubscriptions = () =>
  loadV14<SubscriptionRecord[]>("subscriptions", []);
export const saveSubscriptions = (v: SubscriptionRecord[]) =>
  saveV14("subscriptions", v);
export const loadDrafts = () => loadV14<DraftRecord[]>("drafts", []);
export const saveDrafts = (v: DraftRecord[]) => saveV14("drafts", v);
export const loadLockerPreference = () =>
  loadV14<LockerPreference | null>("lockerPreference", null);
export const saveLockerPreference = (v: LockerPreference | null) =>
  saveV14("lockerPreference", v);
export const loadSellerShipments = () =>
  loadV14<SellerShipment[]>("sellerShipments", []);
export const saveSellerShipments = (v: SellerShipment[]) =>
  saveV14("sellerShipments", v);

export function nextSubscriptionDate(nextDate: string, cadenceDays: number,
    from = new Date()): string {
  const date = new Date(`${nextDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return nextDate;
  const step = Math.max(1, Math.min(366, Math.round(cadenceDays || 30)));
  while (date.getTime() < from.getTime()) date.setDate(date.getDate() + step);
  return date.toISOString().slice(0, 10);
}

export function warrantyDaysLeft(entry: VaultEntry,
    now = new Date()): number | null {
  if (!entry.expires) return null;
  const end = new Date(`${entry.expires}T23:59:59`).getTime();
  return Number.isNaN(end) ? null
    : Math.ceil((end - now.getTime()) / 86400000);
}

// --- agent contact ------------------------------------------------------------
export function normalizePhone(raw: string): string {
  const digits = (raw || "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}
export const validPhone = (raw: string) =>
  normalizePhone(raw).length >= 11 && normalizePhone(raw).length <= 15;
export function agentMessage(p: Parcel): string {
  return `Hi, I am checking on my ${p.courier} parcel ${p.trackingId}`
    + `${p.item ? ` (${p.item})` : ""}. Current status: `
    + `${STATUS_LABEL[p.status]}. Please let me know the delivery time.`;
}
export const agentCallUrl = (phone: string) =>
  `tel:+${normalizePhone(phone)}`;
export const agentWhatsAppUrl = (p: Parcel, phone: string) =>
  `https://wa.me/${normalizePhone(phone)}?text=`
  + encodeURIComponent(agentMessage(p));

// --- CSV import/export ----------------------------------------------------------
const CSV_COLUMNS = ["trackingId", "courier", "item", "status", "store",
  "orderId", "amount", "codAmount", "expectedDelivery", "originCity",
  "destinationCity", "currentCity"] as const;
const csvCell = (value: unknown) => {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
export function parcelsToCsv(parcels: Parcel[]): string {
  return [CSV_COLUMNS.join(","),
    ...parcels.map((p) => CSV_COLUMNS.map((c) => csvCell(
      p.hidePrice && (c === "amount" || c === "codAmount")
        ? "" : p[c])).join(","))].join("\n");
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return body.slice(0, 500).map((r) => Object.fromEntries(
    keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

export function csvToParcels(text: string): Parcel[] {
  const statuses = new Set(["ordered", "shipped", "out_for_delivery",
    "delivered", "exception"]);
  const seen = new Set<string>();
  return parseCsv(text).flatMap((r) => {
    const trackingId = normalizeTrackingId(
      r.trackingId || r.tracking_id || r.awb || "");
    if (trackingId.length < 5 || seen.has(trackingId)) return [];
    seen.add(trackingId);
    const status = statuses.has(r.status) ? r.status as Parcel["status"]
      : "shipped";
    return [{
      id: `csv-${trackingId}`, trackingId,
      courier: r.courier || "Other", item: r.item || "Parcel",
      status, source: "manual" as const, eta: "",
      store: r.store || undefined, orderId: r.orderId || r.order_id || undefined,
      amount: r.amount || undefined, codAmount: r.codAmount || undefined,
      expectedDelivery: r.expectedDelivery || undefined,
      originCity: r.originCity || undefined,
      destinationCity: r.destinationCity || undefined,
      currentCity: r.currentCity || undefined,
      timeline: [], updatedAt: new Date().toISOString(),
    }];
  });
}

// --- customs + carbon estimates ----------------------------------------------
export const CUSTOMS_CATEGORIES = [
  { id: "electronics", label: "Electronics", dutyPct: 20 },
  { id: "clothing", label: "Clothing", dutyPct: 20 },
  { id: "cosmetics", label: "Cosmetics", dutyPct: 20 },
  { id: "toys", label: "Toys / games", dutyPct: 20 },
  { id: "books", label: "Books", dutyPct: 0 },
  { id: "other", label: "Other goods", dutyPct: 10 },
] as const;
export function customsEstimate(input: {
  valueInr: number; shippingInr?: number; insuranceInr?: number;
  dutyPct: number; igstPct?: number; cessPct?: number;
}) {
  const cif = Math.max(0, input.valueInr)
    + Math.max(0, input.shippingInr ?? 0)
    + Math.max(0, input.insuranceInr ?? 0);
  const duty = cif * Math.max(0, input.dutyPct) / 100;
  const cess = duty * Math.max(0, input.cessPct ?? 10) / 100;
  const igst = (cif + duty + cess)
    * Math.max(0, input.igstPct ?? 18) / 100;
  const taxes = duty + cess + igst;
  return { cif, duty, cess, igst, taxes, landed: cif + taxes };
}

export const CARBON_FACTORS = {
  road: 0.096, rail: 0.028, air: 0.602, sea: 0.016,
} as const;
export type CarbonMode = keyof typeof CARBON_FACTORS;
export function carbonEstimate(input: {
  weightKg: number; distanceKm: number; mode: CarbonMode;
}) {
  const kg = Math.max(0, input.weightKg) / 1000
    * Math.max(0, input.distanceKm) * CARBON_FACTORS[input.mode];
  return { kgCo2e: kg, grams: kg * 1000,
    // Very rough communication aid only, labelled as such in UI.
    treeDays: kg / 0.06 };
}
export function parcelDistanceKm(p: Parcel): number | null {
  const from = findCity(p.originCity);
  const to = findCity(p.destinationCity);
  return from && to ? Math.round(distanceKm(from, to)) : null;
}

// --- on-device delay explanation + drafts --------------------------------------
export function delayExplanation(p: Parcel, now = new Date()): string {
  const last = p.liveUpdatedAt ? new Date(p.liveUpdatedAt) : null;
  const staleDays = last && !Number.isNaN(last.getTime())
    ? Math.floor((now.getTime() - last.getTime()) / 86400000) : null;
  if (p.status === "delivered") return "Delivered — no delay to explain.";
  if (p.status === "exception") {
    return "The courier flagged an exception. Check the latest scan, "
      + "confirm the address/phone, and contact the courier with the "
      + "tracking ID if it does not move today.";
  }
  if (p.status === "out_for_delivery") {
    return "It is with the delivery agent today. Keep your phone reachable"
      + `${p.codAmount && !p.hidePrice ? ` and ${p.codAmount} ready for COD` : ""}.`;
  }
  if (staleDays !== null && staleDays >= 3) {
    return `No fresh courier scan for ${staleDays} days. That usually `
      + "means a hub backlog, a missed scan, or a route transfer. "
      + "Refresh once; if the city still does not change, raise a "
      + "complaint with the last scan city and date.";
  }
  if (p.currentCity && p.destinationCity
      && p.currentCity !== p.destinationCity) {
    return `It is moving through ${p.currentCity} towards `
      + `${p.destinationCity}. Hub-to-hub movement can look quiet `
      + "between scans; the next scan should be nearer your city.";
  }
  return "It is in transit and scans can be quiet between hubs. "
    + "Dacovo will flag it if the status, city or ETA changes.";
}

export function complaintDraft(p: Parcel): string {
  return `Subject: Delivery delay — ${p.courier} ${p.trackingId}\n\n`
    + `Hello ${p.courier} support,\n\nMy parcel ${p.trackingId}`
    + `${p.item ? ` (${p.item})` : ""} is currently `
    + `${STATUS_LABEL[p.status].toLowerCase()}`
    + `${p.currentCity ? ` at ${p.currentCity}` : ""}. `
    + `${delayExplanation(p)}\n\nPlease share the reason for the delay, `
    + "the revised delivery date, and a ticket/reference number.\n\n"
    + "Thank you.";
}

export function slotDraft(p: Parcel, slot: string, note = ""): string {
  return `Hello ${p.courier}, please reschedule delivery of parcel `
    + `${p.trackingId} to ${slot}.`
    + `${note ? ` Note: ${note}` : ""} Please confirm if this slot is `
    + "accepted. (Draft from Dacovo — not sent automatically.)";
}

export function insuranceDraft(p: Parcel, issue: string,
    valueInr: number): string {
  return `Insurance claim draft\nCourier: ${p.courier}\n`
    + `Tracking ID: ${p.trackingId}\nItem: ${p.item}\n`
    + `Status: ${STATUS_LABEL[p.status]}\nDeclared value: ₹${valueInr}\n`
    + `Issue: ${issue}\n\nPlease advise the claim form, documents `
    + "required, and claim reference number. Attach invoice, photos "
    + "of damage/packaging, and proof of delivery if available. "
    + "(Draft only — Dacovo has not filed a claim.)";
}

export function labelPayload(input: {
  name: string; phone?: string; address: string; city: string;
  pincode: string; trackingId?: string; courier?: string;
}): string {
  return ["DACOVO LABEL", `To: ${input.name}`,
    input.phone ? `Phone: ${input.phone}` : "",
    input.address, `${input.city} ${input.pincode}`,
    input.courier ? `Courier: ${input.courier}` : "",
    input.trackingId ? `Tracking: ${input.trackingId}` : ""]
    .filter(Boolean).join("\n");
}

// --- drop points / lockers (OpenStreetMap search, no invented places) ---------
export interface PlaceResult {
  name: string; address: string; lat: number; lng: number;
  distanceKm?: number; osmUrl: string;
}
export async function searchPlaces(query: string,
    nearCity?: string): Promise<PlaceResult[]> {
  const q = [query, nearCity, "India"].filter(Boolean).join(", ");
  const url = "https://nominatim.openstreetmap.org/search?format=jsonv2"
    + `&limit=12&addressdetails=1&q=${encodeURIComponent(q)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctrl.signal,
      headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error("place search unavailable");
    const data = await r.json() as any[];
    const centre = findCity(nearCity);
    return data.flatMap((x) => {
      const lat = Number(x.lat), lng = Number(x.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
      return [{
        name: String(x.name || x.display_name || "Place").slice(0, 120),
        address: String(x.display_name || "").slice(0, 300),
        lat, lng,
        distanceKm: centre ? Math.round(distanceKm(centre,
          { name: "", state: "", lat, lng })) : undefined,
        osmUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}`
          + `#map=16/${lat}/${lng}`,
      }];
    }).sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
  } finally { clearTimeout(timer); }
}
export const dropPointQuery = (courier: string) =>
  courier && courier !== "Other" ? `${courier} courier office drop point`
    : "courier drop point parcel office";
export const lockerQuery = () => "parcel locker amazon locker pickup point";

// --- API client + offline queue -------------------------------------------------
export interface QueuedAction {
  id: string; path: string; method: "POST" | "DELETE";
  body?: unknown; label: string; at: string; attempts: number;
}
export const loadOfflineQueue = () =>
  loadV14<QueuedAction[]>("offlineQueue", []);
export const saveOfflineQueue = (v: QueuedAction[]) =>
  saveV14("offlineQueue", v.slice(0, 100));

export async function deviceId(): Promise<string> {
  const key = v14Key("deviceId");
  let id = await AsyncStorage.getItem(key);
  if (!id) {
    id = `device-${uid()}-${uid()}`;
    await AsyncStorage.setItem(key, id);
  }
  return id;
}

async function api(path: string, init: RequestInit = {}): Promise<any> {
  const [token, gmailSid, id] = await Promise.all([
    loadAuthToken(),
    AsyncStorage.getItem("trackly.gmailSession.v1"),
    deviceId(),
  ]);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(`${DEFAULT_BACKEND_URL}${path}`, {
      ...init, signal: ctrl.signal,
      headers: { "Content-Type": "application/json",
        "X-Trackly-Client": "app", "X-Trackly-Device-Id": id,
        ...(token ? { "X-Dacovo-Auth": token } : {}),
        ...(gmailSid ? { "X-Trackly-Session": gmailSid } : {}),
        ...(init.headers as Record<string, string> | undefined) },
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const error = new Error(typeof data.detail === "string"
        ? data.detail : "Something went wrong. Please try again.");
      (error as any).status = r.status;
      throw error;
    }
    return data;
  } finally { clearTimeout(timer); }
}

async function queueable(path: string, body: unknown, label: string,
    method: "POST" | "DELETE" = "POST"): Promise<any> {
  try {
    return await api(path, { method,
      body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    const status = (e as any)?.status as number | undefined;
    // Only network/5xx failures queue; auth/validation must surface.
    if (status && status < 500) throw e;
    const queue = await loadOfflineQueue();
    queue.push({ id: uid(), path, method, body, label,
      at: new Date().toISOString(), attempts: 0 });
    await saveOfflineQueue(queue);
    return { queued: true, label };
  }
}

export async function flushOfflineQueue(): Promise<{
  sent: number; remaining: number;
}> {
  const queue = await loadOfflineQueue();
  const remaining: QueuedAction[] = [];
  let sent = 0;
  for (const action of queue) {
    try {
      await api(action.path, { method: action.method,
        body: action.body === undefined
          ? undefined : JSON.stringify(action.body) });
      sent++;
    } catch (e) {
      const status = (e as any)?.status as number | undefined;
      // Drop permanently-invalid actions instead of retrying forever.
      if (!status || status >= 500) {
        remaining.push({ ...action, attempts: action.attempts + 1 });
      }
    }
  }
  await saveOfflineQueue(remaining);
  return { sent, remaining: remaining.length };
}

// Gmail periodic auto-import + review queue
export const gmailAutoStatus = () => api("/api/gmail/auto-import");
export const setGmailAutoImport = (enabled: boolean) =>
  api("/api/gmail/auto-import", { method: "POST",
    body: JSON.stringify({ enabled }) });
export const gmailReviewQueue = async (): Promise<GmailParcel[]> => {
  const data = await api("/api/gmail/review-queue");
  return Array.isArray(data.parcels) ? data.parcels : [];
};
export const decideGmailCandidate = (trackingId: string,
    decision: "approved" | "dismissed") =>
  queueable(`/api/gmail/review-queue/${encodeURIComponent(trackingId)}/decision`,
    { decision }, `Gmail review ${decision}`);

// Cloud sync
export interface CloudRecord<T = any> {
  key: string; payload: T; updatedAt: number; deleted: boolean;
}
export async function syncCloudParcels(): Promise<{
  sent: number; received: number; removed: number; queued?: boolean;
}> {
  const user = await loadUser();
  if (!user) throw new Error("Sign in first — cloud sync needs an account.");
  const [parcels, blocked] = await Promise.all([
    loadParcels(), loadBlockedTrackingIds()]);
  const records = [
    ...parcels.map((p) => ({
      key: normalizeTrackingId(p.trackingId), payload: p,
      updatedAt: Date.parse(p.updatedAt ?? p.liveUpdatedAt ?? "") / 1000
        || Date.now() / 1000, deleted: false,
    })),
    ...[...blocked].map((trackingId) => ({
      key: trackingId, payload: { trackingId },
      updatedAt: Date.now() / 1000, deleted: true,
    })),
  ];
  const result = await queueable("/api/cloud/sync/parcel",
    { records, since: 0 }, "Cloud parcel sync");
  if (result.queued) return { sent: 0, received: 0, removed: 0, queued: true };
  const remote = (result.records ?? []) as CloudRecord<Parcel>[];
  const byTracking = new Map(parcels.map((p) =>
    [normalizeTrackingId(p.trackingId), p]));
  let received = 0, removed = 0;
  const deletedIds: string[] = [];
  for (const record of remote) {
    const key = normalizeTrackingId(record.key);
    if (record.deleted) {
      if (byTracking.delete(key)) removed++;
      deletedIds.push(key);
      continue;
    }
    const incoming = record.payload;
    if (!incoming?.trackingId) continue;
    const local = byTracking.get(key);
    const localAt = Date.parse(local?.updatedAt ?? "") / 1000 || 0;
    if (!local || record.updatedAt >= localAt) {
      byTracking.set(key, { ...incoming,
        updatedAt: new Date(record.updatedAt * 1000).toISOString() });
      received++;
    }
  }
  if (deletedIds.length) await blockTrackingIds(deletedIds);
  await saveParcels([...byTracking.values()]);
  return { sent: result.accepted ?? records.length, received, removed };
}

export const syncCloudRecords = <T,>(kind: string, records: CloudRecord<T>[]) =>
  queueable(`/api/cloud/sync/${kind}`, { records, since: 0 },
    `Cloud ${kind} sync`);

// Push registration
export const pushConfig = () => api("/api/push/config");
function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - base64.length % 4) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}
export async function registerPush(): Promise<any> {
  const id = await deviceId();
  if (Platform.OS === "web") {
    const config = await pushConfig();
    if (!config.webPushConfigured || !config.vapidPublicKey) {
      throw new Error("Web Push is not configured on the server yet "
        + "(VAPID keys missing). Registration will work once they are set.");
    }
    if (typeof navigator === "undefined" || typeof window === "undefined"
        || typeof Notification === "undefined"
        || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      throw new Error("This browser does not support Web Push.");
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      throw new Error("Notification permission was not granted.");
    }
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey) as BufferSource,
    });
    return queueable("/api/push/register", {
      device_id: id, platform: "web",
      subscription: subscription.toJSON(),
    }, "Web push registration");
  }
  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) {
    throw new Error("Notification permission was not granted.");
  }
  const projectId = Constants.expoConfig?.extra?.eas?.projectId
    ?? Constants.easConfig?.projectId;
  const token = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId } : undefined);
  return queueable("/api/push/register", {
    device_id: id, platform: Platform.OS,
    subscription: { expoPushToken: token.data, platform: Platform.OS },
  }, "Native push registration");
}
export async function unregisterPush(): Promise<any> {
  return queueable("/api/push/unregister",
    { device_id: await deviceId(), platform: Platform.OS },
    "Push unregister");
}

// Seller / referral / teams
export const sellerDashboard = () => api("/api/seller/dashboard");
export const listApiKeys = () => api("/api/seller/api-keys");
export const createApiKey = (name: string) =>
  api("/api/seller/api-keys", { method: "POST",
    body: JSON.stringify({ name }) });
export const revokeApiKey = (id: string) =>
  api(`/api/seller/api-keys/${encodeURIComponent(id)}`,
    { method: "DELETE" });
export const referralInfo = () => api("/api/referral");
export const claimReferral = (code: string) =>
  api("/api/referral/claim", { method: "POST",
    body: JSON.stringify({ code }) });
export const listTeams = () => api("/api/teams");
export const createTeam = (name: string) =>
  api("/api/teams", { method: "POST", body: JSON.stringify({ name }) });
export const inviteTeamMember = (teamId: string, email: string,
    role: string) => api(`/api/teams/${encodeURIComponent(teamId)}/invite`,
  { method: "POST", body: JSON.stringify({ email, role }) });
export const acceptTeamInvite = (teamId: string) =>
  api(`/api/teams/${encodeURIComponent(teamId)}/accept`,
    { method: "POST", body: JSON.stringify({}) });
export const teamParcels = (teamId: string) =>
  api(`/api/teams/${encodeURIComponent(teamId)}/parcels`);
export const addTeamParcel = (teamId: string, parcel: Parcel) =>
  queueable(`/api/teams/${encodeURIComponent(teamId)}/parcels`,
    { parcel: { trackingId: parcel.trackingId, courier: parcel.courier,
      item: parcel.item, status: parcel.status,
      currentCity: parcel.currentCity,
      destinationCity: parcel.destinationCity } },
    "Team parcel share");

// Live Activity + watch snapshot (native bridge when built into app)
export function liveActivityPayload(p: Parcel) {
  return { trackingId: p.trackingId, item: p.item, courier: p.courier,
    status: STATUS_LABEL[p.status], eta: p.eta,
    city: p.currentCity ?? p.destinationCity ?? "",
    updatedAt: new Date().toISOString() };
}
export async function updateLiveActivity(p: Parcel): Promise<{
  native: boolean; message: string;
}> {
  const payload = liveActivityPayload(p);
  await saveV14("liveActivity", payload);
  const bridge = (NativeModules as any).DacovoLiveActivity;
  if (bridge?.startOrUpdate) {
    await bridge.startOrUpdate(payload);
    return { native: true, message: "Live Activity updated." };
  }
  if (Platform.OS === "android") {
    await Notifications.scheduleNotificationAsync({
      identifier: `dacovo-live-${p.id}`,
      content: { title: `${p.item} · ${STATUS_LABEL[p.status]}`,
        body: `${p.eta}${payload.city ? ` · ${payload.city}` : ""}`,
        data: { parcelId: p.id } },
      trigger: null,
    });
    return { native: false,
      message: "Android ongoing update posted. iOS Live Activity "
        + "needs the ActivityKit target in the native build." };
  }
  return { native: false,
    message: "Saved for Live Activity. The native ActivityKit target "
      + "must be included in the iOS build to show it on Lock Screen." };
}
export async function endLiveActivity(p: Parcel): Promise<void> {
  await saveV14("liveActivity", null);
  const bridge = (NativeModules as any).DacovoLiveActivity;
  if (bridge?.end) await bridge.end(p.trackingId);
  if (Platform.OS === "android") {
    await Notifications.dismissNotificationAsync(`dacovo-live-${p.id}`)
      .catch(() => {});
  }
}
export function watchSnapshot(parcels: Parcel[]) {
  const active = parcels.filter((p) => p.status !== "delivered");
  const next = active[0];
  return {
    active: active.length,
    outToday: parcels.filter((p) => p.status === "out_for_delivery").length,
    codDue: parcels.filter((p) => p.codAmount && !p.hidePrice
      && p.status !== "delivered").length,
    headline: next ? `${next.item} · ${STATUS_LABEL[next.status]}`
      : "No active parcels",
    subline: next ? next.eta : "Every parcel, tracked.",
    updatedAt: new Date().toISOString(),
  };
}
export const saveWatchSnapshot = async (parcels: Parcel[]) =>
  saveV14("watchSnapshot", watchSnapshot(parcels));
