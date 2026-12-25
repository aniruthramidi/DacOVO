import AsyncStorage from "@react-native-async-storage/async-storage";

/** First-launch onboarding state, persisted on-device. Replay any
 * time from Settings → Replay onboarding (route /onboarding). */
export const ONBOARDING_KEY = "dacovo.onboarding.v1";
export const ONBOARDING_STEPS = [
  "welcome", "gmail", "theme", "messages",
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export interface OnboardingState { done: boolean; at?: string; skipped?: boolean }

export async function loadOnboarding(): Promise<OnboardingState> {
  try {
    const raw = await AsyncStorage.getItem(ONBOARDING_KEY);
    if (!raw) return { done: false };
    const parsed = JSON.parse(raw) as OnboardingState;
    return { done: parsed.done === true, at: parsed.at,
      skipped: parsed.skipped === true };
  } catch { return { done: false }; }
}

export async function saveOnboardingDone(skipped = false): Promise<void> {
  await AsyncStorage.setItem(ONBOARDING_KEY, JSON.stringify({
    done: true, skipped, at: new Date().toISOString(),
  })).catch(() => {});
}

export async function resetOnboarding(): Promise<void> {
  await AsyncStorage.removeItem(ONBOARDING_KEY).catch(() => {});
}

/** iPhone Shortcut guide (Apple/WhatsApp block reading messages, so
 * this is the honest iOS path): one tap from a delivery message into
 * Dacovo Import, which extracts + asks before adding. */
export const IPHONE_SHORTCUT_STEPS = [
  "Open Shortcuts → + → Add Action → search “Open URLs”.",
  "Set the URL to trackly://import (opens Dacovo Import), name it “Track in Dacovo”, and add it to the Home Screen / Share Sheet.",
  "In WhatsApp or Messages, long-press a delivery message → Copy, then run “Track in Dacovo” and paste — Dacovo finds the tracking ID, COD and OTP and asks before adding.",
  "Optional automation: Shortcuts → Automation → Message → Contains “delivery” or “AWB” → Run “Track in Dacovo” (iOS asks before running; apps cannot read messages silently).",
];
