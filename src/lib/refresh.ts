import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState, Platform } from "react-native";
import * as BackgroundTask from "expo-background-task";
import * as Network from "expo-network";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import {
  hasGmailSession, trackingRefresh, trackingRefreshBatch,
  type TrackingResult,
} from "./backend";
import {
  applyTracking, etaFor, loadParcels, saveParcels, STATUS_LABEL,
  type Parcel,
} from "./parcels";
import { isQuietHours, notificationText, parcelFingerprint }
  from "./changeDetect";

export { isQuietHours, notificationText, parcelFingerprint };

/**
 * Hourly courier refresh + secure local notifications.
 *
 * Every hour (foreground timer + OS background task) active parcels are
 * checked against the shipping partner. A parcel is only updated — and
 * the user only notified — when something actually changed: status, a
 * new scan, the current city, or the ETA. Unchanged parcels are left
 * completely untouched (no re-save, no timestamp bump, no notification);
 * only the internal last-checked time moves.
 *
 * Notifications are local (no push server, no tokens leave the device),
 * private by default, and never contain the tracking ID, order amount
 * or address. Tapping one opens that parcel; the payload carries only
 * the parcel's local id.
 *
 * Expo Go limits: background tasks and notification permissions are
 * restricted in Expo Go (Android notifications need a development /
 * production build). Everything degrades quietly there; the foreground
 * hourly check still runs while the app is open.
 */

export const BACKGROUND_TASK = "trackly-hourly-refresh";
export const REFRESH_INTERVAL_MS = 60 * 60 * 1000;
const MAX_PER_RUN = 20;
const STAGGER_MS = 1500;
const PREFS_KEY = "trackly.refreshPrefs.v1";
const STATE_KEY = "trackly.refreshState.v1";
const CHANNEL_ID = "parcel-updates";

export interface RefreshPrefs {
  hourlyRefresh: boolean;
  notifications: boolean;
  /** Lock-screen privacy: item + status + city only. Default on. */
  hideDetails: boolean;
  /** No notifications 22:00–07:00 (updates still apply silently). */
  quietHours: boolean;
}
export const DEFAULT_PREFS: RefreshPrefs = {
  hourlyRefresh: true, notifications: false,
  hideDetails: true, quietHours: false,
};

interface ParcelCheckState {
  checkedAt?: string;
  notifiedFingerprint?: string;
}
interface RefreshState {
  lastCheckedAt?: string;
  parcels: Record<string, ParcelCheckState>;
}

export async function loadRefreshPrefs(): Promise<RefreshPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<RefreshPrefs>) };
  } catch { return { ...DEFAULT_PREFS }; }
}
export async function saveRefreshPrefs(prefs: RefreshPrefs): Promise<void> {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  await syncBackgroundTask(prefs);
}
async function loadState(): Promise<RefreshState> {
  try {
    const raw = await AsyncStorage.getItem(STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RefreshState;
      if (parsed && typeof parsed === "object") {
        return { lastCheckedAt: parsed.lastCheckedAt,
          parcels: parsed.parcels ?? {} };
      }
    }
  } catch { /* fall through to empty */ }
  return { parcels: {} };
}
async function saveState(state: RefreshState): Promise<void> {
  // Prune state for parcels that no longer exist.
  const ids = new Set((await loadParcels()).map((p) => p.id));
  for (const id of Object.keys(state.parcels)) {
    if (!ids.has(id)) delete state.parcels[id];
  }
  await AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));
}
export async function lastCheckedAt(): Promise<string | null> {
  return (await loadState()).lastCheckedAt ?? null;
}

// --- notifications -----------------------------------------------------------
export async function ensureNotificationChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    // Numeric enum values: expo-notifications does not re-export
    // AndroidImportance/AndroidNotificationVisibility at runtime.
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Parcel updates",
      importance: 5, // AndroidImportance.DEFAULT
      // Lock screen shows basic info only; details need unlock.
      lockscreenVisibility: 2, // AndroidNotificationVisibility.PRIVATE
      vibrationPattern: [0, 200],
    } as Parameters<typeof Notifications.setNotificationChannelAsync>[1]);
  } catch { /* Expo Go / unsupported: notifications just won't post */ }
}

export async function notificationPermissionGranted(): Promise<boolean> {
  if (Platform.OS === "web") return false; // PWA: no local notifications
  try {
    const settings = await Notifications.getPermissionsAsync();
    // 3 = IosAuthorizationStatus.PROVISIONAL (not runtime-exported).
    return settings.granted || settings.ios?.status === 3;
  } catch { return false; }
}

/** Ask for permission (called when the user turns notifications on).
 * Explicit prompt rather than iOS provisional, so the user chooses. */
export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === "web") return false; // PWA: foreground refresh only
  try {
    await ensureNotificationChannel();
    const settings = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: false, allowSound: true },
    });
    // 3 = IosAuthorizationStatus.PROVISIONAL (not runtime-exported).
    return settings.granted || settings.ios?.status === 3;
  } catch { return false; }
}

async function notifyParcelUpdate(p: Parcel, prefs: RefreshPrefs,
    fingerprint: string): Promise<void> {
  if (!prefs.notifications) return;
  if (prefs.quietHours && isQuietHours()) return;
  if (!(await notificationPermissionGranted())) return;
  const { title, body } = notificationText(p, prefs.hideDetails,
    etaFor(p), STATUS_LABEL[p.status]);
  try {
    await ensureNotificationChannel();
    await Notifications.scheduleNotificationAsync({
      // Same parcel + same change = same identifier: never duplicates.
      identifier: `trackly-${p.id}-${fingerprint}`,
      content: {
        title, body,
        // Only the local parcel id — nothing sensitive in the payload.
        data: { parcelId: p.id },
        ...(Platform.OS === "android" ? { channelId: CHANNEL_ID } : {}),
      },
      trigger: null, // deliver now
    });
  } catch { /* permission revoked / Expo Go: update still applied */ }
}

/** Foreground presentation + tap-to-open-parcel wiring. */
export function initNotifications(
    openParcel: (parcelId: string) => void): () => void {
  if (Platform.OS === "web") return () => {};
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true, shouldShowList: true,
        shouldPlaySound: false, shouldSetBadge: false,
      }),
    });
  } catch { /* unsupported environment */ }
  const open = (response: Notifications.NotificationResponse | null) => {
    const parcelId = response?.notification.request.content.data?.parcelId;
    if (typeof parcelId === "string" && parcelId) openParcel(parcelId);
  };
  let sub: { remove: () => void } | undefined;
  try {
    sub = Notifications.addNotificationResponseReceivedListener(open);
    // Cold start from a notification tap.
    open(Notifications.getLastNotificationResponse());
  } catch { /* unsupported environment */ }
  return () => sub?.remove();
}

// --- hourly refresh ----------------------------------------------------------
let running = false;
export interface RefreshSummary {
  checked: number; changed: number; notified: number;
  skipped?: "offline" | "disabled" | "already-running" | "no-active";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function activeParcels(parcels: Parcel[], state: RefreshState): Parcel[] {
  return parcels
    .filter((p) => p.status !== "delivered" && !p.manualDelivered)
    // Least-recently-checked first, so the per-run cap rotates fairly.
    .sort((a, b) => (state.parcels[a.id]?.checkedAt ?? "")
      .localeCompare(state.parcels[b.id]?.checkedAt ?? ""))
    .slice(0, MAX_PER_RUN);
}

/**
 * One refresh pass. `force` ignores the hourly due check (Check now /
 * pull-to-refresh); the background task and foreground timer respect it.
 */
export async function runHourlyRefresh(
    opts: { force?: boolean } = {}): Promise<RefreshSummary> {
  if (running) return { checked: 0, changed: 0, notified: 0,
    skipped: "already-running" };
  const prefs = await loadRefreshPrefs();
  if (!prefs.hourlyRefresh && !opts.force) {
    return { checked: 0, changed: 0, notified: 0, skipped: "disabled" };
  }
  const state = await loadState();
  if (!opts.force && state.lastCheckedAt
      && Date.now() - new Date(state.lastCheckedAt).getTime()
        < REFRESH_INTERVAL_MS - 5 * 60 * 1000) {
    return { checked: 0, changed: 0, notified: 0 };
  }
  try {
    const net = await Network.getNetworkStateAsync();
    if (net.isConnected === false) {
      return { checked: 0, changed: 0, notified: 0, skipped: "offline" };
    }
  } catch { /* unknown: try anyway, fetch errors are handled */ }

  const parcels = await loadParcels();
  const active = activeParcels(parcels, state);
  if (!active.length) {
    state.lastCheckedAt = new Date().toISOString();
    await saveState(state);
    return { checked: 0, changed: 0, notified: 0, skipped: "no-active" };
  }

  running = true;
  let changed = 0, notified = 0, checked = 0;
  try {
    const byId = new Map(parcels.map((p) => [p.id, p]));
    const applyResult = async (p: Parcel, result: TrackingResult) => {
      checked++;
      const candidate = applyTracking(p, result);
      const before = parcelFingerprint(p, etaFor(p));
      const after = parcelFingerprint(candidate, etaFor(candidate));
      const fp = result.fingerprint ?? after;
      const entry = state.parcels[p.id] ?? {};
      entry.checkedAt = new Date().toISOString();
      state.parcels[p.id] = entry;
      if (before === after
          && p.trackingFingerprint
          && result.fingerprint === p.trackingFingerprint) {
        return; // unchanged: parcel/UI/timestamp untouched, no notify
      }
      if (before === after && p.liveUpdatedAt) {
        // Same visible state; just remember the fingerprint silently
        // without bumping the parcel's updated time.
        if (result.fingerprint
            && result.fingerprint !== p.trackingFingerprint) {
          byId.set(p.id, { ...p,
            trackingFingerprint: result.fingerprint });
        }
        return;
      }
      const isBaseline = !p.liveUpdatedAt && !p.liveEvents?.length;
      byId.set(p.id, candidate);
      changed++;
      if (!isBaseline && entry.notifiedFingerprint !== fp) {
        entry.notifiedFingerprint = fp;
        await notifyParcelUpdate(candidate, prefs, fp);
        if (prefs.notifications) notified++;
      }
    };

    if (await hasGmailSession()) {
      // One session-scoped, rate-limited batch call; server returns
      // only parcels whose fingerprint changed.
      const batch = await trackingRefreshBatch(active.map((p) => ({
        trackingNumber: p.trackingId, courier: p.courier,
        fingerprint: p.trackingFingerprint,
      })));
      if (batch.ok) {
        const changedByTid = new Map(batch.data.changed.map(
          (c) => [c.trackingNumber, c.result]));
        for (const p of active) {
          const result = changedByTid.get(p.trackingId);
          if (result) await applyResult(p, result);
          else {
            checked++;
            const entry = state.parcels[p.id] ?? {};
            entry.checkedAt = new Date().toISOString();
            state.parcels[p.id] = entry;
          }
        }
      } else {
        // Batch unavailable (e.g. session expired): fall back below.
        await refreshIndividually(active, applyResult);
      }
    } else {
      await refreshIndividually(active, applyResult);
    }

    if (changed > 0 || [...byId.values()].some(
        (p, i) => p !== parcels[i])) {
      await saveParcels([...byId.values()]);
    }
    state.lastCheckedAt = new Date().toISOString();
    await saveState(state);
    return { checked, changed, notified };
  } finally {
    running = false;
  }
}

async function refreshIndividually(active: Parcel[],
    applyResult: (p: Parcel, r: TrackingResult) => Promise<void>) {
  for (const [i, p] of active.entries()) {
    if (i > 0) await sleep(STAGGER_MS); // stagger provider calls
    const live = await trackingRefresh(p.trackingId, p.courier);
    if (live.ok) await applyResult(p, live.result);
    else if (live.retryAfterSeconds) break; // respect rate limit
  }
}

// --- background task + foreground timer --------------------------------------
try {
  if (Platform.OS !== "web") TaskManager.defineTask(BACKGROUND_TASK, async () => {
    try {
      const summary = await runHourlyRefresh();
      return summary.skipped === "offline"
        ? BackgroundTask.BackgroundTaskResult.Failed
        : BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
} catch { /* Expo Go / web: foreground timer still covers open app */ }

export async function syncBackgroundTask(prefs?: RefreshPrefs): Promise<void> {
  if (Platform.OS === "web") return; // no OS background task in a PWA
  const effective = prefs ?? await loadRefreshPrefs();
  try {
    if (effective.hourlyRefresh) {
      const status = await BackgroundTask.getStatusAsync();
      if (status === BackgroundTask.BackgroundTaskStatus.Available) {
        await BackgroundTask.registerTaskAsync(BACKGROUND_TASK, {
          minimumInterval: 60, // minutes; OS decides exact timing
        });
      }
    } else {
      await BackgroundTask.unregisterTaskAsync(BACKGROUND_TASK);
    }
  } catch { /* restricted (Expo Go): foreground timer remains */ }
}

/** Foreground scheduler: check on launch/foreground when due, then
 * tick every 15 minutes so an open app refreshes hourly. */
export function startForegroundScheduler(
    onRefreshed?: (s: RefreshSummary) => void): () => void {
  const tick = () => {
    runHourlyRefresh()
      .then((s) => { if (s.checked > 0) onRefreshed?.(s); })
      .catch(() => {});
  };
  tick();
  const timer = setInterval(tick, 15 * 60 * 1000);
  const sub = AppState.addEventListener("change", (next) => {
    if (next === "active") tick();
  });
  syncBackgroundTask().catch(() => {});
  return () => { clearInterval(timer); sub.remove(); };
}
