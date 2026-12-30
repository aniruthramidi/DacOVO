/**
 * Pure change-detection + notification-text helpers (no native imports,
 * so they can be unit-tested in plain Node).
 */

export interface FingerprintParcel {
  status: string;
  currentCity?: string;
  liveEvents?: { status: string; detail: string }[];
  routePoints?: { city: string; datetime?: string | null;
    status?: string | null }[];
}

/** Local change fingerprint of a parcel as stored/applied: status,
 * current city, ETA text, latest scan. Compared candidate-vs-stored so
 * an unchanged courier response never touches the parcel. */
export function parcelFingerprint(p: FingerprintParcel,
    etaText: string): string {
  const latest = p.liveEvents?.[0];
  const routeLast = p.routePoints?.[p.routePoints.length - 1];
  const parts = [
    p.status, p.currentCity ?? "", etaText,
    latest?.status ?? "", latest?.detail ?? "",
    routeLast?.city ?? "", routeLast?.datetime ?? "",
    routeLast?.status ?? "",
  ].map((x) => (x ?? "").trim().toLowerCase().replace(/\s+/g, " "));
  let hash = 5381;
  const text = parts.join("\x1f");
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

export function isQuietHours(now = new Date()): boolean {
  const hour = now.getHours();
  return hour >= 22 || hour < 7;
}

export interface NotificationParcel extends FingerprintParcel {
  item: string;
  courier: string;
}

/** Notification text. Never includes tracking ID, order amount or
 * address — in either mode. Hide-details (default) is item + status +
 * city only, so the lock screen stays private. */
export function notificationText(p: NotificationParcel,
    hideDetails: boolean, etaText: string, statusLabel: string):
    { title: string; body: string } {
  // Trim every field first: whitespace-only values from courier
  // payloads used to leave dangling " · " separators on the lock
  // screen ("Shoes — Shipped ·    ").
  const clean = (v?: string | null) => (v ?? "").trim();
  const item = clean(p.item), label = clean(statusLabel);
  const city = clean(p.currentCity);
  if (hideDetails) {
    return { title: "Dacovo update",
      body: [item, label].filter(Boolean).join(" — ")
        + (city ? ` · ${city}` : "") };
  }
  const scan = clean(p.liveEvents?.[0]?.status);
  return {
    title: [item, label].filter(Boolean).join(" — "),
    body: [clean(p.courier), city, clean(etaText), scan]
      .filter(Boolean).join(" · "),
  };
}
