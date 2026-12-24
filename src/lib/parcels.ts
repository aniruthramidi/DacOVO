import AsyncStorage from "@react-native-async-storage/async-storage";
import { distanceKm, etaEstimate, findCity } from "./cities";

export type Status = "ordered" | "shipped" | "out_for_delivery" | "delivered" | "exception";
/** One stop on the route journey, chronological: shipment creation/first
 * scan through every scan city to the current city. */
export interface RoutePoint {
  city: string; lat: number; lng: number;
  status?: string | null; datetime?: string | null;
  location?: string | null; milestone?: string | null;
}
export interface Parcel {
  id: string; trackingId: string; courier: string; item: string;
  status: Status; source: "manual" | "email"; eta: string;
  originCity?: string; destinationCity?: string; currentCity?: string;
  timeline: { label: string; detail: string; done: boolean }[];
  ship24TrackerId?: string; liveEvents?: { status: string; detail: string }[];
  routePoints?: RoutePoint[];
  liveUpdatedAt?: string;
  /** User marked it delivered; courier/Gmail refresh must not revert it. */
  manualDelivered?: boolean;
  statusBeforeManualDelivered?: Status;
  // Order details (auto-filled from email) so the user can
  // recognise what is arriving. All optional / best-effort.
  store?: string; orderId?: string; seller?: string; quantity?: number;
  amount?: string; codAmount?: string; expectedDelivery?: string;
  emailSubject?: string; emailDate?: string; productImageUrl?: string;
}

/** Generic placeholder names that a real product name should replace. */
export function isGenericItem(item: string | undefined, courier?: string): boolean {
  if (!item?.trim()) return true;
  const name = item.trim().toLowerCase();
  return name === "parcel from email" || name === "parcel" || name === "package"
    || name.endsWith(" parcel") || name.endsWith(" order")
    || (!!courier && name === `${courier.toLowerCase()} parcel`);
}

/** Never "Parcel from email": product, else "<Store> order",
 * else "<Courier> parcel". */
export function displayItem(item: string | undefined | null,
    store?: string | null, courier?: string | null): string {
  if (item?.trim() && item.trim().toLowerCase() !== "parcel from email") {
    return item.trim();
  }
  if (store?.trim()) return `${store.trim()} order`;
  return courier?.trim() && courier !== "Other" ? `${courier.trim()} parcel` : "Parcel";
}

/** Stored product images that are clearly not products (signature,
 * logo, banner, social/app badges) are dropped for the fallback icon. */
export function isBadProductImage(url: string | undefined | null): boolean {
  if (!url) return false;
  const low = url.toLowerCase();
  return ["signature", "sign-off", "signoff", "/sign", "logo", "banner",
    "hero", "header", "footer", "social", "facebook", "instagram",
    "twitter", "youtube", "app-store", "appstore", "google-play",
    "play-store", "badge", "download-app", "avatar", "favicon",
    "sprite", "pixel", "beacon", "spacer", "unsubscribe", "qr-code",
    "barcode"].some((bad) => low.includes(bad));
}

/** Active parcels first (out for delivery, then shipped/ordered),
 * delivered last; newest first within each group. */
export function sortParcels(list: Parcel[]): Parcel[] {
  const rank = (p: Parcel) => p.status === "delivered" ? 3
    : p.status === "out_for_delivery" ? 0
    : p.status === "exception" ? 1 : 2;
  const when = (p: Parcel) => {
    const t = new Date(p.liveUpdatedAt ?? p.emailDate ?? "").getTime();
    return Number.isNaN(t) ? 0 : t;
  };
  return [...list].sort((a, b) => rank(a) - rank(b) || when(b) - when(a));
}

/** "Amazon · Order #403-… · Arriving 26 Dec" style recognition line. */
export function orderSummary(p: Parcel): string | null {
  const parts = [
    p.store,
    p.orderId ? `Order #${p.orderId}` : undefined,
    p.expectedDelivery ? `Arriving ${p.expectedDelivery}` : undefined,
    p.codAmount ? `COD ${p.codAmount}` : undefined,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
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
export const COPYRIGHT = "© 2026 Aniruth Reddy. All rights reserved.";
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
  const current = findCity(p.currentCity)?.name ?? p.currentCity;
  if (o && d && o.name !== d.name) return `${o.name} → ${d.name} · ${distanceKm(o, d)} km`;
  if (o && current && o.name !== current) return `${o.name} → ${current}`;
  // Single scan so far (origin = current), destination not shared yet.
  if (o) return `${o.name} → …`;
  if (current) return `Now in ${current}`;
  if (d) return `To ${d.name}`;
  return null;
}

export function etaFor(p: Parcel): string {
  if (p.status === "delivered") return "Delivered";
  if (p.status === "out_for_delivery") return "Today";
  if (p.expectedDelivery) return p.expectedDelivery;
  const estimate = etaEstimate(
    findCity(p.currentCity ?? p.originCity), findCity(p.destinationCity));
  if (estimate) return estimate;
  // No courier ETA yet (incl. legacy "Checking…" placeholders).
  return p.eta && !/checking/i.test(p.eta) ? p.eta : "ETA updating";
}

/** Mark delivered by hand. Sticky: refresh/Gmail keep it delivered. */
export function markDelivered(p: Parcel): Parcel {
  if (p.manualDelivered) return p;
  const route = { originCity: p.originCity, destinationCity: p.destinationCity,
    currentCity: p.currentCity };
  return { ...p, status: "delivered", eta: "Delivered", manualDelivered: true,
    statusBeforeManualDelivered: p.status === "delivered" ? undefined : p.status,
    timeline: makeTimeline("delivered", route) };
}

/** Undo a manual delivered mark, back to the previous status. */
export function undoManualDelivered(p: Parcel): Parcel {
  if (!p.manualDelivered) return p;
  const status = p.statusBeforeManualDelivered ?? "shipped";
  const route = { originCity: p.originCity, destinationCity: p.destinationCity,
    currentCity: p.currentCity };
  const restored: Parcel = { ...p, status, manualDelivered: false,
    statusBeforeManualDelivered: undefined, eta: "",
    timeline: makeTimeline(status, route) };
  restored.eta = etaFor(restored);
  return restored;
}

/** Order details arriving from Gmail sync (snake_case backend payload). */
export interface GmailOrderDetails {
  tracking_id: string; courier: string; item: string | null;
  status: Status;
  origin_city: string | null; destination_city: string | null;
  current_city: string | null;
  store?: string | null; order_id?: string | null; seller?: string | null;
  quantity?: number | null; amount?: string | null;
  cod_amount?: string | null; expected_delivery?: string | null;
  email_subject?: string | null; email_date?: string | null;
  product_image_url?: string | null;
}

/**
 * Merge a Gmail-synced parcel into an existing one (same tracking ID):
 * refresh status/route, fill/update order details, keep a custom manual
 * item name, replace generic placeholders with the real product name.
 */
export function mergeGmailParcel(existing: Parcel, g: GmailOrderDetails): Parcel {
  const route = {
    originCity: g.origin_city ?? existing.originCity,
    destinationCity: g.destination_city ?? existing.destinationCity,
    currentCity: g.current_city ?? existing.currentCity,
  };
  const merged: Parcel = {
    ...existing, ...route,
    courier: g.courier || existing.courier,
    item: displayItem(
      g.item && (isGenericItem(existing.item, existing.courier)
        || existing.source === "email") ? g.item : existing.item,
      g.store ?? existing.store, g.courier || existing.courier),
    status: existing.manualDelivered ? "delivered" : g.status,
    store: g.store ?? existing.store,
    orderId: g.order_id ?? existing.orderId,
    seller: g.seller ?? existing.seller,
    quantity: g.quantity ?? existing.quantity,
    amount: g.amount ?? existing.amount,
    codAmount: g.cod_amount ?? existing.codAmount,
    expectedDelivery: g.expected_delivery ?? existing.expectedDelivery,
    emailSubject: g.email_subject ?? existing.emailSubject,
    emailDate: g.email_date ?? existing.emailDate,
    productImageUrl: !isBadProductImage(g.product_image_url)
      ? g.product_image_url ?? (isBadProductImage(existing.productImageUrl)
        ? undefined : existing.productImageUrl)
      : isBadProductImage(existing.productImageUrl)
        ? undefined : existing.productImageUrl,
    timeline: makeTimeline(existing.manualDelivered ? "delivered" : g.status, route),
  };
  merged.eta = etaFor(merged);
  return merged;
}

/** Build a new Parcel from a Gmail-synced order. */
export function parcelFromGmail(g: GmailOrderDetails): Parcel {
  const route = {
    originCity: g.origin_city ?? undefined,
    destinationCity: g.destination_city ?? undefined,
    currentCity: g.current_city ?? undefined,
  };
  const parcel: Parcel = {
    id: `email-${normalizeTrackingId(g.tracking_id)}`,
    trackingId: g.tracking_id,
    courier: g.courier || "Other",
    item: displayItem(g.item, g.store, g.courier),
    status: g.status, source: "email", eta: "", ...route,
    store: g.store ?? undefined, orderId: g.order_id ?? undefined,
    seller: g.seller ?? undefined, quantity: g.quantity ?? undefined,
    amount: g.amount ?? undefined, codAmount: g.cod_amount ?? undefined,
    expectedDelivery: g.expected_delivery ?? undefined,
    emailSubject: g.email_subject ?? undefined,
    emailDate: g.email_date ?? undefined,
    productImageUrl: isBadProductImage(g.product_image_url)
      ? undefined : g.product_image_url ?? undefined,
    timeline: makeTimeline(g.status, route),
  };
  parcel.eta = etaFor(parcel);
  return parcel;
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
    const now = Date.now();
    const kept: Parcel[] = [];
    const removeAndBlock: string[] = [];
    let changed = false;
    for (const parcel of stored) {
      if (isLegacyDemoParcel(parcel)
          || blocked.has(normalizeTrackingId(parcel.trackingId ?? ""))) {
        changed = true;
        continue;
      }
      // Cleanup random Gmail imports: old delivered email parcels, and
      // delivered ones we cannot even recognise (generic name, no
      // store/order). Manual parcels and active parcels always stay.
      if (parcel.source === "email" && parcel.status === "delivered"
          && !parcel.manualDelivered) {
        const emailTime = parcel.emailDate
          ? new Date(parcel.emailDate).getTime() : NaN;
        const oldDelivered = !Number.isNaN(emailTime)
          && now - emailTime > 14 * 24 * 60 * 60 * 1000;
        const unrecognisable = isGenericItem(parcel.item, parcel.courier)
          && !parcel.store && !parcel.orderId;
        if (oldDelivered || unrecognisable) {
          removeAndBlock.push(parcel.trackingId);
          changed = true;
          continue;
        }
      }
      const cleaned: Parcel = { ...parcel,
        item: displayItem(parcel.item, parcel.store, parcel.courier),
        productImageUrl: isBadProductImage(parcel.productImageUrl)
          ? undefined : parcel.productImageUrl };
      if (cleaned.item !== parcel.item
          || cleaned.productImageUrl !== parcel.productImageUrl) changed = true;
      kept.push(cleaned);
    }
    if (removeAndBlock.length) await blockTrackingIds(removeAndBlock);
    const parcels = sortParcels(kept);
    // Persist cleanup/renames so removed parcels never come back.
    if (changed) await saveParcels(parcels);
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

/** Chronological journey from courier scan events (fallback when the
 * service response has no routePoints yet). Consecutive same-city
 * scans are deduped; provider origin starts the journey. */
export function routePointsFromEvents(
  events: { status: string | null; datetime: string | null;
    location: string | null; city?: string | null;
    lat?: number | null; lng?: number | null; milestone?: string | null }[],
  originCity?: string | null,
): RoutePoint[] {
  const withCity = events.flatMap((e) => {
    // e.city may be missing for facility strings the backend could not
    // parse ("Mumbai_Nerul_C (Maharashtra)") — parse the raw location too.
    const city = findCity(e.city ?? undefined) ?? findCity(e.location ?? undefined)
      ?? (e.lat != null && e.lng != null && e.city
        ? { name: e.city, state: "", lat: e.lat, lng: e.lng } : undefined);
    return city ? [{ e, city }] : [];
  });
  const chronological = withCity.some(({ e }) => e.datetime)
    ? [...withCity].sort((a, b) => (a.e.datetime ?? "").localeCompare(b.e.datetime ?? ""))
    : [...withCity].reverse();
  const points: RoutePoint[] = [];
  for (const { e, city } of chronological) {
    if (points[points.length - 1]?.city === city.name) continue;
    points.push({ city: city.name, lat: e.lat ?? city.lat, lng: e.lng ?? city.lng,
      status: e.status, datetime: e.datetime, location: e.location,
      milestone: e.milestone });
  }
  const last = chronological[chronological.length - 1];
  if (points.length && last && points[points.length - 1].city === last.city.name) {
    Object.assign(points[points.length - 1], { status: last.e.status,
      datetime: last.e.datetime, location: last.e.location,
      milestone: last.e.milestone });
  }
  const origin = findCity(originCity ?? undefined);
  if (origin && points[0]?.city !== origin.name) {
    points.unshift({ city: origin.name, lat: origin.lat, lng: origin.lng,
      status: "Shipment created", datetime: null, location: origin.name,
      milestone: "info_received" });
  }
  return points;
}

/** Merge live courier tracking into a parcel. Courier cities override
 * any email-derived fallback cities. */
export function applyShip24(p: Parcel, r: {
  status: Status; eta: string | null; trackerId: string | null;
  currentCity: string | null; originCity: string | null; destinationCity: string | null;
  routePoints?: RoutePoint[] | null;
  events: { status: string | null; datetime: string | null; location: string | null;
    city?: string | null; lat?: number | null; lng?: number | null;
    milestone?: string | null }[];
}): Parcel {
  const journey = r.routePoints?.length ? r.routePoints
    : routePointsFromEvents(r.events, r.originCity);
  // Single scan: origin = current = that scan city, even if the service
  // response left the city fields empty.
  const route = {
    originCity: findCity(r.originCity)?.name ?? journey[0]?.city ?? p.originCity,
    destinationCity: findCity(r.destinationCity)?.name
      ?? r.destinationCity ?? p.destinationCity,
    currentCity: findCity(r.currentCity)?.name
      ?? journey[journey.length - 1]?.city ?? p.currentCity,
  };
  const status: Status = p.manualDelivered ? "delivered" : r.status;
  const eta = status === "delivered" ? "Delivered"
    : r.eta ? new Date(r.eta).toLocaleDateString("en-IN",
        { day: "numeric", month: "short" })
    : p.eta && !/checking/i.test(p.eta) ? p.eta : "ETA updating";
  const merged: Parcel = { ...p, ...route, status, eta,
    routePoints: journey.length ? journey : p.routePoints,
    ship24TrackerId: r.trackerId ?? p.ship24TrackerId,
    liveUpdatedAt: new Date().toISOString(),
    liveEvents: r.events.filter((e) => e.status).map((e) => ({
      status: e.status as string,
      detail: [e.location, e.datetime
        ? new Date(e.datetime).toLocaleString("en-IN",
            { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
        : null].filter(Boolean).join(" · "),
    })),
    timeline: makeTimeline(status, route) };
  return merged;
}

export const applyTracking = applyShip24;
