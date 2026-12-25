import { NativeModules, Platform } from "react-native";
import {
  ImportCandidate, loadOtps, loadStore, parseImportText, saveOtps,
  saveStore, scamCheck, uid,
} from "./features";
import { loadParcels, normalizeTrackingId } from "./parcels";

/** Android SMS/WhatsApp auto-import (opt-in, Android app only).
 *
 * Flow: native NotificationListenerService (off by default) queues
 * only delivery-looking notifications from SMS/WhatsApp packages ->
 * this module drains the queue on launch/foreground -> re-checks with
 * the full parser + scam detector -> parcels wait in a pending list
 * for the user to approve (ask-before-add, no flood) -> delivery OTPs
 * go straight to the encrypted vault. Nothing is uploaded; personal
 * and non-delivery messages are ignored on-device.
 * iOS/PWA: Apple and WhatsApp block reading messages, so paste/share
 * import remains the path there (explained in the UI).
 */

export type AutoImportSource = "whatsapp" | "sms";
export interface AutoImportItem {
  id: string; source: AutoImportSource; packageName: string;
  title: string; text: string; postedAt: number;
}
export interface PendingCandidate extends ImportCandidate {
  pendingId: string; source: AutoImportSource; postedAt: number;
  /** OTP was moved to the vault; the code itself is not kept here. */
  otpSaved?: boolean;
}
export interface AutoImportStatus {
  supported: boolean; enabled: boolean; listenerGranted: boolean;
  pending: number;
}

interface NativeAutoImport {
  isEnabled(): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<boolean>;
  isListenerEnabled(): Promise<boolean>;
  openListenerSettings(): Promise<boolean>;
  drainQueue(): Promise<string>;
  queueCount(): Promise<number>;
}
const nativeModule = (): NativeAutoImport | null =>
  Platform.OS === "android"
    ? ((NativeModules as Record<string, unknown>).DacovoAutoImport as
        NativeAutoImport | undefined) ?? null
    : null;

export const autoImportSupported = (): boolean => !!nativeModule();

export async function autoImportStatus(): Promise<AutoImportStatus> {
  const pending = (await loadPending()).length;
  const mod = nativeModule();
  if (!mod) {
    return { supported: false, enabled: false, listenerGranted: false, pending };
  }
  const [enabled, listenerGranted] = await Promise.all([
    mod.isEnabled().catch(() => false),
    mod.isListenerEnabled().catch(() => false),
  ]);
  return { supported: true, enabled, listenerGranted, pending };
}

export async function setAutoImportEnabled(on: boolean): Promise<boolean> {
  const mod = nativeModule();
  if (!mod) return false;
  // Turning off also clears the native queue (see AutoImportStore).
  return mod.setEnabled(on).catch(() => false);
}

export async function openAutoImportSettings(): Promise<boolean> {
  const mod = nativeModule();
  if (!mod) return false;
  return mod.openListenerSettings().catch(() => false);
}

// ---------- classification (pure; smoke-tested) ----------
const COURIER_OR_STORE =
  /\b(delhivery|blue\s?dart|dtdc|ekart|india\s?post|amazon|flipkart|shiprocket|xpressbees|shadowfax|st\s?courier|professional\s?couriers|franch\s?express|shree\s?maruti|meesho|myntra|ajio|nykaa|snapdeal|jiomart|tatacliq)\b/i;
const STRONG_SIGNAL =
  /\b(out for delivery|awb|waybill|consignment|tracking\s*(id|no|number)?|delivery\s*(otp|code|partner|agent|boy)|cash on delivery|cod\s*(₹|rs\.?|inr|amount|payable)|your (parcel|order|package|shipment) (is|has|will)|parcel (is|has)|shipment (is|has)|arriving (today|tomorrow)|delivered successfully)\b/i;
const DELIVERY_OTP =
  /\b(?:delivery\s*(?:otp|code)|otp|code)\D{0,12}(\d{4,8})\b/i;

export interface ClassifiedAutoImport {
  relevant: boolean;
  candidates: ImportCandidate[];
  /** Delivery OTP with no tracking ID in the same message. */
  otpOnly?: string;
  scamLevel: "safe" | "caution" | "danger";
}

/** Second gate after the native one: personal chats and non-delivery
 * messages are dropped even if a notification slipped through. */
export function classifyAutoImportText(text: string): ClassifiedAutoImport {
  const clean = (text ?? "").slice(0, 2000);
  const scam = scamCheck(clean);
  const relevant = COURIER_OR_STORE.test(clean) || STRONG_SIGNAL.test(clean);
  if (!relevant) {
    return { relevant: false, candidates: [], scamLevel: scam.level };
  }
  const candidates = parseImportText(clean);
  const otp = clean.match(DELIVERY_OTP)?.[1];
  const otpOnly = !candidates.length && otp ? otp : undefined;
  return { relevant: candidates.length > 0 || !!otpOnly,
    candidates, otpOnly, scamLevel: scam.level };
}

// ---------- pending queue (ask-before-add) ----------
const PENDING_KEY = "autoImportPending";
const DISMISSED_KEY = "autoImportDismissed";
const MAX_PENDING = 20;
const MAX_DISMISSED = 200;

export const loadPending = () =>
  loadStore<PendingCandidate[]>(PENDING_KEY, []);
export const savePending = (v: PendingCandidate[]) =>
  saveStore(PENDING_KEY, v.slice(0, MAX_PENDING));
const loadDismissed = () => loadStore<string[]>(DISMISSED_KEY, []);

export async function dismissPending(pendingId: string): Promise<void> {
  const pending = await loadPending();
  const gone = pending.find((p) => p.pendingId === pendingId);
  await savePending(pending.filter((p) => p.pendingId !== pendingId));
  if (gone) {
    const dismissed = await loadDismissed();
    await saveStore(DISMISSED_KEY,
      [normalizeTrackingId(gone.trackingId), ...dismissed]
        .slice(0, MAX_DISMISSED));
  }
}

export interface DrainResult {
  queued: number; otpSaved: number; ignored: number;
}

let draining: Promise<DrainResult> | null = null;
/** Drain the native queue into pending candidates + OTP vault.
 * Safe to call on launch, foreground and Import focus. */
export function processAutoImportQueue(): Promise<DrainResult> {
  if (draining) return draining;
  draining = drainOnce().finally(() => { draining = null; });
  return draining;
}

async function drainOnce(): Promise<DrainResult> {
  const result: DrainResult = { queued: 0, otpSaved: 0, ignored: 0 };
  const mod = nativeModule();
  if (!mod) return result;
  let items: AutoImportItem[] = [];
  try {
    items = JSON.parse(await mod.drainQueue()) as AutoImportItem[];
  } catch { return result; }
  if (!Array.isArray(items) || !items.length) return result;

  const [parcels, pending, dismissed, vault] = await Promise.all([
    loadParcels(), loadPending(), loadDismissed(), loadOtps(),
  ]);
  const tracked = new Set(parcels.map((p) =>
    normalizeTrackingId(p.trackingId)));
  const pendingIds = new Set(pending.map((p) =>
    normalizeTrackingId(p.trackingId)));
  const dismissedIds = new Set(dismissed);
  const nextPending = [...pending];
  const nextVault = [...vault];

  const vaultOtp = (code: string, label: string, trackingId?: string) => {
    // Dedupe: same code for the same parcel is saved once.
    if (nextVault.some((o) => o.code === code
        && (o.trackingId ?? "") === (trackingId ?? ""))) return false;
    nextVault.unshift({ id: uid(), label, trackingId, code,
      at: new Date().toISOString() });
    return true;
  };

  for (const item of items) {
    const { relevant, candidates, otpOnly, scamLevel } =
      classifyAutoImportText(item.text ?? "");
    if (!relevant) { result.ignored += 1; continue; }
    // Scam-danger messages never contribute an OTP to the vault.
    if (otpOnly) {
      if (scamLevel !== "danger"
          && vaultOtp(otpOnly, "Delivery OTP (auto-import)")) {
        result.otpSaved += 1;
      } else result.ignored += 1;
      continue;
    }
    for (const c of candidates) {
      const key = normalizeTrackingId(c.trackingId);
      let otpSaved = false;
      if (c.otp && c.scam.level !== "danger") {
        otpSaved = vaultOtp(c.otp, `${c.courier} delivery OTP`, c.trackingId);
        if (otpSaved) result.otpSaved += 1;
      }
      if (tracked.has(key) || pendingIds.has(key)
          || dismissedIds.has(key) || nextPending.length >= MAX_PENDING) {
        result.ignored += 1;
        continue;
      }
      pendingIds.add(key);
      // Never keep the OTP code in the (unencrypted) pending store.
      const { otp: _otp, ...rest } = c;
      nextPending.unshift({ ...rest, otpSaved,
        pendingId: uid(), source: item.source ?? "sms",
        postedAt: item.postedAt ?? Date.now() });
      result.queued += 1;
    }
  }

  await savePending(nextPending);
  if (nextVault.length !== vault.length) {
    try { await saveOtps(nextVault); }
    catch { result.otpSaved = 0; /* vault unavailable; never plaintext */ }
  }
  return result;
}

export const AUTO_IMPORT_PRIVACY =
  "Off by default. When on, Android lets Dacovo see notifications from " +
  "SMS apps and WhatsApp only. Dacovo checks each one on this phone for " +
  "delivery signals (courier, AWB/tracking ID, COD, delivery OTP) and " +
  "ignores personal and non-delivery messages — they are never stored " +
  "or uploaded. Matching parcels wait in Import for your approval; " +
  "nothing is added automatically. Delivery OTPs go to the encrypted " +
  "vault. Turn it off any time here or in Android Notification access; " +
  "turning it off clears the waiting queue.";
