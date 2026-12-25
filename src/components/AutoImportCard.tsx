import { useCallback, useState } from "react";
import { Platform, Pressable, Switch, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  AUTO_IMPORT_PRIVACY, autoImportStatus, AutoImportStatus,
  openAutoImportSettings, processAutoImportQueue, setAutoImportEnabled,
} from "@/lib/autoImport";
import { useTheme } from "@/lib/theme";
import { Btn, Section } from "@/components/ui";

/** Opt-in Android SMS/WhatsApp auto-import: toggle, permission status
 * + deep link, privacy disclosure. Used in Import and Settings. */
export function AutoImportCard({ showReview = false }: {
  showReview?: boolean;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const [status, setStatus] = useState<AutoImportStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const refresh = useCallback(async () => {
    await processAutoImportQueue().catch(() => {});
    setStatus(await autoImportStatus());
  }, []);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  async function toggle(on: boolean) {
    if (busy) return;
    setBusy(true); setNote("");
    await setAutoImportEnabled(on);
    const next = await autoImportStatus();
    setStatus(next);
    setBusy(false);
    if (on && !next.listenerGranted) {
      setNote("One more step: allow Dacovo in Android Notification "
        + "access, then come back — status updates automatically.");
    } else if (!on) {
      setNote("Auto-import off. The waiting queue was cleared.");
    }
  }

  const body = { color: colors.textMuted, lineHeight: 20 } as const;
  const statusLine = !status ? "Checking…"
    : !status.supported
      ? Platform.OS === "android"
        ? "Needs the installed Android app (not Expo Go) — rebuild/reinstall Dacovo to enable."
        : "Android app only. On iPhone/PWA, Apple and WhatsApp block apps from reading SMS/WhatsApp, so paste or share the message below instead."
      : status.enabled && status.listenerGranted
        ? "Active — delivery SMS/WhatsApp notifications are checked on this phone."
        : status.enabled
          ? "On in Dacovo, but Android Notification access is not granted yet."
          : "Off — nothing is read.";

  return (
    <Section title="Auto-import (Android)" icon="flash-outline"
      sub="SMS + WhatsApp delivery messages, ask before adding">
      <Text style={body} accessibilityLiveRegion="polite">{statusLine}</Text>
      {!!status?.supported && (
        <Pressable onPress={() => toggle(!status.enabled)} disabled={busy}
          accessibilityRole="switch"
          accessibilityState={{ checked: status.enabled, disabled: busy }}
          accessibilityLabel="Auto-import delivery SMS and WhatsApp"
          style={({ pressed }) => ({
            flexDirection: "row", alignItems: "center", gap: 12,
            minHeight: 56, opacity: pressed || busy ? 0.65 : 1,
          })}>
          <Ionicons name={status.enabled
              ? "notifications" : "notifications-off-outline"}
            size={22} color={colors.accentIcon} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: "700", fontSize: 16 }}>
              Auto-import delivery messages</Text>
            <Text style={body}>
              {status.pending
                ? `${status.pending} parcel(s) waiting for your review`
                : "Parcels wait for your approval — never added silently"}</Text>
          </View>
          <Switch value={status.enabled} onValueChange={toggle}
            disabled={busy}
            accessibilityLabel="Auto-import delivery SMS and WhatsApp"
            trackColor={{ true: colors.accent }}
            thumbColor={status.enabled ? colors.onAccent : undefined} />
        </Pressable>
      )}
      {!!status?.supported && status.enabled && !status.listenerGranted && (
        <Btn label="Open Notification access settings"
          icon="settings-outline"
          onPress={async () => {
            const ok = await openAutoImportSettings();
            if (!ok) setNote("Open Android Settings → Notifications → "
              + "Notification access (or Device & app notifications) "
              + "and allow Dacovo.");
          }} />
      )}
      {showReview && !!status?.pending && (
        <Btn label={`Review ${status.pending} waiting parcel(s)`}
          icon="list-outline" onPress={() => router.navigate("/import")} />
      )}
      {!!note && <Text style={body} accessibilityLiveRegion="polite">{note}</Text>}
      <Text style={body}>{AUTO_IMPORT_PRIVACY}</Text>
    </Section>
  );
}
