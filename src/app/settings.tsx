import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "@/lib/alert";
import { Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { ACCENT_OPTIONS, ThemeColors, ThemePreference, useTheme } from "@/lib/theme";
import { buildLocalExport, clearAllLocalData, clearAllParcels, COPYRIGHT,
  loadParcels } from "@/lib/parcels";
import { hasGmailSession, privacyDelete, privacyExport } from "@/lib/backend";
import { SUPPORT_EMAIL_PLACEHOLDER } from "@/lib/legal";
import { DeleteAccountSection } from "@/components/DeleteAccount";
import { AutoImportCard } from "@/components/AutoImportCard";
import { lastCheckedAt, loadRefreshPrefs, RefreshPrefs,
  requestNotificationPermission, runHourlyRefresh,
  saveRefreshPrefs } from "@/lib/refresh";

type IconName = React.ComponentProps<typeof Ionicons>["name"];
const THEME_OPTIONS:
    { value: ThemePreference; label: string; sub: string; icon: IconName }[] = [
  { value: "light", label: "Light", sub: "Light background", icon: "sunny-outline" },
  { value: "dark", label: "Dark", sub: "Dark background", icon: "moon-outline" },
  { value: "amoled", label: "AMOLED Black", sub: "Pure black, saves battery", icon: "contrast-outline" },
  { value: "system", label: "System", sub: "Match your phone's appearance", icon: "phone-portrait-outline" },
];

export default function Settings() {
  const { colors, preference, setPreference, accent, setAccent,
    liquidGlass, setLiquidGlass } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const version = Constants.expoConfig?.version ?? "1.3.0";
  const [parcelCount, setParcelCount] = useState<number | null>(null);
  const [clearMsg, setClearMsg] = useState("");
  const [privacyMsg, setPrivacyMsg] = useState("");
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [prefs, setPrefs] = useState<RefreshPrefs | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [updatesMsg, setUpdatesMsg] = useState("");
  const [updatesBusy, setUpdatesBusy] = useState(false);
  useFocusEffect(useCallback(() => {
    loadParcels().then((p) => setParcelCount(p.length));
  }, []));
  useEffect(() => {
    loadRefreshPrefs().then(setPrefs);
    lastCheckedAt().then(setCheckedAt);
  }, []);
  async function updatePrefs(next: RefreshPrefs) {
    setPrefs(next);
    await saveRefreshPrefs(next);
  }
  async function toggleNotifications(on: boolean) {
    if (!prefs) return;
    if (!on) { updatePrefs({ ...prefs, notifications: false }); return; }
    const granted = await requestNotificationPermission();
    if (!granted) {
      setUpdatesMsg("Notifications are off for Dacovo in your phone " +
        "settings. Allow them there, then turn this on again. " +
        (Platform.OS === "web"
          ? "(The web/PWA version refreshes while open; notifications need the Android app.)"
          : "(In Expo Go, notifications need a development build.)"));
      return;
    }
    setUpdatesMsg("");
    updatePrefs({ ...prefs, notifications: true });
  }
  async function checkNow() {
    if (updatesBusy) return;
    setUpdatesBusy(true); setUpdatesMsg("");
    const summary = await runHourlyRefresh({ force: true });
    setCheckedAt(await lastCheckedAt());
    setUpdatesBusy(false);
    setUpdatesMsg(summary.skipped === "offline"
      ? "You appear to be offline. Parcels were not checked."
      : summary.checked === 0
        ? "No active parcels to check."
        : summary.changed === 0
          ? `Checked ${summary.checked} parcel${summary.checked === 1 ? "" : "s"} — no courier updates.`
          : `Checked ${summary.checked} parcels — ${summary.changed} updated.`);
  }
  function confirmClearAll() {
    Alert.alert(
      "Clear all parcels?",
      "This removes every parcel from Dacovo. Cleared tracking IDs will not " +
        "be re-imported from Gmail. You can still add a parcel manually later.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Clear all", style: "destructive", onPress: async () => {
          const cleared = await clearAllParcels();
          setParcelCount(0);
          setClearMsg(cleared
            ? `Cleared ${cleared} parcel${cleared === 1 ? "" : "s"}. Gmail sync will not re-add them.`
            : "No parcels to clear.");
        } },
      ],
    );
  }

  async function exportData() {
    if (privacyBusy) return;
    setPrivacyBusy(true); setPrivacyMsg("");
    try {
      const local = await buildLocalExport();
      let server: unknown = null;
      if (await hasGmailSession()) {
        const r = await privacyExport();
        server = r.ok ? r.data : { error: r.message };
      }
      const payload = JSON.stringify({ ...local, server }, null, 2);
      if (Platform.OS === "web" && typeof document !== "undefined") {
        const url = URL.createObjectURL(new Blob([payload],
          { type: "application/json" }));
        const a = document.createElement("a");
        a.href = url; a.download = "dacovo-data-export.json"; a.click();
        URL.revokeObjectURL(url);
        setPrivacyMsg("Export downloaded as dacovo-data-export.json.");
      } else {
        await Share.share({ title: "Dacovo data export", message: payload });
      }
    } catch {
      setPrivacyMsg("Export failed. Please try again.");
    } finally { setPrivacyBusy(false); }
  }
  function confirmDeleteData() {
    Alert.alert(
      "Delete my data?",
      "This disconnects Gmail, revokes Google access, deletes your " +
        "server-side session and parcels, and clears every parcel on " +
        "this device. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete my data", style: "destructive", onPress: async () => {
          setPrivacyBusy(true); setPrivacyMsg("");
          let note = "";
          if (await hasGmailSession()) {
            const r = await privacyDelete();
            if (!r.ok) note = ` Server delete: ${r.message}`;
          }
          await clearAllLocalData();
          setParcelCount(0);
          setPrivacyBusy(false);
          setPrivacyMsg("Your data was deleted from this device." + note);
        } },
      ],
    );
  }
  function support() {
    Alert.alert("Support",
      SUPPORT_EMAIL_PLACEHOLDER.startsWith("REPLACE")
        ? "Support email will be added before public launch. " +
          "For now, check Privacy & terms below."
        : `Email ${SUPPORT_EMAIL_PLACEHOLDER}`);
  }

  return (
    <ScrollView style={s.wrap} contentContainerStyle={{ padding: 20, paddingBottom: 128 + insets.bottom, width: "100%", maxWidth: 820, alignSelf: "center" }}>
      <Text style={s.section}>Appearance</Text>
      <View style={s.card}>
        {THEME_OPTIONS.map((opt, i) => {
          const selected = preference === opt.value;
          return (
            <Pressable key={opt.value} onPress={() => setPreference(opt.value)}
              style={({ pressed }) => [s.row, i > 0 && s.rowBorder, pressed && s.rowPressed]}
              accessibilityRole="radio" accessibilityState={{ selected }}>
              <View style={[s.iconBox, selected && s.iconBoxOn]}>
                <Ionicons name={opt.icon} size={20}
                  color={selected ? colors.onAccent : colors.textSecondary} />
              </View>
              <View style={s.rowText}>
                <Text style={s.rowLabel}>{opt.label}</Text>
                <Text style={s.rowSub}>{opt.sub}</Text>
              </View>
              {selected
                ? <Ionicons name="checkmark-circle" size={24} color={colors.accentIcon} />
                : <Ionicons name="ellipse-outline" size={24} color={colors.placeholder} />}
            </Pressable>
          );
        })}
      </View>
      <View style={s.card}>
        <Pressable style={({ pressed }) => [s.row, pressed && s.rowPressed]}
          onPress={() => setLiquidGlass(!liquidGlass)}
          accessibilityRole="switch"
          accessibilityState={{ checked: liquidGlass }}
          accessibilityLabel="Liquid Glass">
          <View style={s.iconBox}>
            <Ionicons name="sparkles-outline" size={20}
              color={colors.textSecondary} />
          </View>
          <View style={s.rowText}>
            <Text style={s.rowLabel}>Liquid Glass</Text>
            <Text style={s.rowSub}>
              Translucent blur cards, drawer and capsules
            </Text>
          </View>
          <Switch value={liquidGlass} onValueChange={setLiquidGlass}
            accessibilityLabel="Liquid Glass" style={s.switch}
            trackColor={{ true: colors.accent }}
            thumbColor={liquidGlass ? colors.onAccent : undefined} />
        </Pressable>
      </View>
      <Text style={s.note}>Your choice is saved on this device and applied
        everywhere in Dacovo. Liquid Glass stays off in AMOLED Black
        (battery) and when Reduce Transparency is on; Android uses
        translucency without live blur to keep scrolling smooth.</Text>

      <Text style={s.section}>Accent colour</Text>
      <View style={s.card}>
        <View style={s.swatchRow}>
          {ACCENT_OPTIONS.map((opt) => {
            const selected = accent === opt.value;
            return (
              <Pressable key={opt.value} onPress={() => setAccent(opt.value)}
                style={s.swatchWrap} accessibilityRole="radio"
                accessibilityState={{ selected }} accessibilityLabel={opt.label}>
                <View style={[s.swatch, { backgroundColor: opt.accent },
                  // White swatch needs a visible edge on light surfaces.
                  opt.value === "white" && { borderColor: colors.border },
                  selected && { borderColor: colors.text }]}>
                  {selected && <Ionicons name="checkmark" size={22} color={opt.onAccent} />}
                </View>
                <Text style={[s.swatchLabel, selected && { color: colors.text,
                  fontWeight: "800" }]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Text style={s.note}>Buttons, highlights and status colours use this colour in every theme.</Text>

      <Text style={s.section}>Updates &amp; notifications</Text>
      <View style={s.card}>
        {prefs && ([
          ["time-outline", "Hourly refresh",
            "Check couriers every hour for active parcels",
            prefs.hourlyRefresh,
            (on: boolean) => updatePrefs({ ...prefs, hourlyRefresh: on })],
          ["notifications-outline", "Notifications",
            "Tell me when a parcel is scanned, moves or changes status",
            prefs.notifications, toggleNotifications],
          ["eye-off-outline", "Hide details in notifications",
            "Lock screen shows item, status and city only — never tracking ID",
            prefs.hideDetails,
            (on: boolean) => updatePrefs({ ...prefs, hideDetails: on })],
          ["moon-outline", "Quiet hours",
            "No notifications 10 PM – 7 AM (updates still apply)",
            prefs.quietHours,
            (on: boolean) => updatePrefs({ ...prefs, quietHours: on })],
        ] as const).map(([icon, label, sub, value, onChange], i) => (
          <Pressable key={label} onPress={() => onChange(!value)}
            accessibilityRole="switch" accessibilityState={{ checked: value }}
            accessibilityLabel={label}
            style={({ pressed }) => [s.row, i > 0 && s.rowBorder,
              privacyBusy && { opacity: 0.5 },
              pressed && s.rowPressed]}>
            <View style={s.iconBox}>
              <Ionicons name={icon} size={20} color={colors.textSecondary} />
            </View>
            <View style={s.rowText}>
              <Text style={s.rowLabel}>{label}</Text>
              <Text style={s.rowSub}>{sub}</Text>
            </View>
            <Switch value={value} onValueChange={onChange}
              accessibilityLabel={label} style={s.switch}
              trackColor={{ true: colors.accent }}
              thumbColor={value ? colors.onAccent : undefined} />
          </Pressable>
        ))}
        <Pressable onPress={checkNow} disabled={updatesBusy}
          style={({ pressed }) => [s.row, s.rowBorder, pressed && s.rowPressed]}
          accessibilityRole="button" accessibilityLabel="Check for courier updates now">
          <View style={s.iconBox}>
            <Ionicons name="refresh-outline" size={20}
              color={colors.textSecondary} />
          </View>
          <View style={s.rowText}>
            <Text style={s.rowLabel}>
              {updatesBusy ? "Checking couriers…" : "Check now"}</Text>
            <Text style={s.rowSub}>
              {checkedAt
                ? `Last checked ${new Date(checkedAt).toLocaleString("en-IN",
                    { day: "numeric", month: "short", hour: "numeric",
                      minute: "2-digit" })}`
                : "Not checked yet"}
            </Text>
          </View>
          <Ionicons name={updatesBusy ? "hourglass-outline" : "refresh-outline"}
            size={18} color={colors.placeholder} />
        </Pressable>
      </View>
      {!!updatesMsg && <Text style={s.clearMsg} accessibilityLiveRegion="polite">{updatesMsg}</Text>}
      <Text style={s.note}>Only real changes update a parcel or notify
        you — if the courier has nothing new, nothing changes. Background
        checks run about hourly; your phone decides exact timing, and
        Expo Go limits background work (a development/production build
        gets full hourly refresh).</Text>

      <Text style={s.section}>Account linking</Text>
      <View style={s.card}>
        <Pressable onPress={() => router.push("/gmail")}
          accessibilityRole="button" accessibilityLabel="Connect Gmail"
          style={({ pressed }) => [s.row, pressed && s.rowPressed]}>
          <View style={s.iconBox}>
            <Ionicons name="mail-outline" size={20} color={colors.textSecondary} />
          </View>
          <View style={s.rowText}>
            <Text style={s.rowLabel}>Connect Gmail</Text>
            <Text style={s.rowSub}>Review shipping emails before adding parcels</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.placeholder} />
        </Pressable>
      </View>


      <Text style={s.section}>Auto-import</Text>
      <AutoImportCard showReview />
      <View style={{ height: 8 }} />

      <Text style={s.section}>Parcels</Text>
      <View style={s.card}>
        <Pressable onPress={confirmClearAll} disabled={parcelCount === 0}
          accessibilityRole="button" accessibilityLabel="Clear all parcels"
          accessibilityState={{ disabled: parcelCount === 0 }}
          style={({ pressed }) => [s.row, parcelCount === 0 && { opacity: 0.45 },
            pressed && s.rowPressed]}>
          <View style={s.iconBox}>
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </View>
          <View style={s.rowText}>
            <Text style={[s.rowLabel, { color: colors.danger }]}>Clear all parcels</Text>
            <Text style={s.rowSub}>
              {parcelCount === null ? "Remove every parcel from this device"
                : parcelCount === 0 ? "No parcels on this device"
                : `Remove all ${parcelCount} parcel${parcelCount === 1 ? "" : "s"} from this device`}
              {" · Gmail sync will not re-add them"}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.placeholder} />
        </Pressable>
      </View>
      {!!clearMsg && <Text style={s.clearMsg} accessibilityLiveRegion="polite">{clearMsg}</Text>}

      <Text style={s.section}>Privacy &amp; data</Text>
      <View style={s.card}>
        {([
          ["shield-checkmark-outline", "Privacy Policy",
            "What Dacovo uses and why", () =>
              router.push({ pathname: "/legal", params: { doc: "privacy" } })],
          ["document-text-outline", "Terms of Use",
            "Rules for using Dacovo", () =>
              router.push({ pathname: "/legal", params: { doc: "terms" } })],
          ["download-outline", "Export my data",
            "Share a JSON copy of your parcels and account data", exportData],
        ] as const).map(([icon, label, sub, onPress], i) => (
          <Pressable key={label} onPress={onPress} disabled={privacyBusy}
            style={({ pressed }) => [s.row, i > 0 && s.rowBorder,
              pressed && s.rowPressed]}
            accessibilityRole="button" accessibilityLabel={label}>
            <View style={s.iconBox}>
              <Ionicons name={icon} size={20} color={colors.textSecondary} />
            </View>
            <View style={s.rowText}>
              <Text style={s.rowLabel}>{label}</Text>
              <Text style={s.rowSub}>{sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18}
              color={colors.placeholder} />
          </Pressable>
        ))}
        <Pressable onPress={confirmDeleteData} disabled={privacyBusy}
          style={({ pressed }) => [s.row, s.rowBorder, pressed && s.rowPressed]}
          accessibilityRole="button" accessibilityLabel="Delete my data">
          <View style={s.iconBox}>
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </View>
          <View style={s.rowText}>
            <Text style={[s.rowLabel, { color: colors.danger }]}>
              Delete device + Gmail data</Text>
            <Text style={s.rowSub}>
              Disconnect Gmail, revoke access, delete server + device data.
              Your Dacovo account itself stays — delete it below.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18}
            color={colors.placeholder} />
        </Pressable>
      </View>
      {!!privacyMsg && <Text style={s.clearMsg} accessibilityLiveRegion="polite">{privacyMsg}</Text>}
      <Text style={s.note}>Gmail is read-only, you approve every order
        added, and tokens stay encrypted on the server — never in the app.</Text>

      <Text style={s.section}>Account</Text>
      <DeleteAccountSection />
      <View style={{ height: 8 }} />

      <Text style={s.section}>Support</Text>
      <View style={s.card}>
        <Pressable onPress={() =>
            Linking.openURL("https://discord.gg/AHTXnRV5Xb").catch(() =>
              Alert.alert("Could not open Discord",
                "Check your connection and try again."))}
          style={({ pressed }) => [s.row, pressed && s.rowPressed]}
          accessibilityRole="link" accessibilityLabel="Discord support">
          <View style={s.iconBox}>
            <Ionicons name="logo-discord" size={20}
              color={colors.textSecondary} />
          </View>
          <View style={s.rowText}>
            <Text style={s.rowLabel}>Discord</Text>
            <Text style={s.rowSub}>Community support &amp; updates</Text>
          </View>
          <Ionicons name="open-outline" size={18} color={colors.placeholder} />
        </Pressable>
        <Pressable onPress={support}
          style={({ pressed }) => [s.row, s.rowBorder, pressed && s.rowPressed]}
          accessibilityRole="button" accessibilityLabel="Support email">
          <View style={s.iconBox}>
            <Ionicons name="help-circle-outline" size={20}
              color={colors.textSecondary} />
          </View>
          <View style={s.rowText}>
            <Text style={s.rowLabel}>Support email</Text>
            <Text style={s.rowSub}>Get help with Dacovo</Text>
          </View>
          <Ionicons name="chevron-forward" size={18}
            color={colors.placeholder} />
        </Pressable>
      </View>

      <Text style={s.section}>Help</Text>
      <View style={s.card}>
        <Pressable onPress={() => router.push("/onboarding")}
          style={({ pressed }) => [s.row, pressed && s.rowPressed]}
          accessibilityRole="button" accessibilityLabel="Replay onboarding">
          <View style={s.iconBox}>
            <Ionicons name="play-circle-outline" size={20}
              color={colors.textSecondary} />
          </View>
          <View style={s.rowText}>
            <Text style={s.rowLabel}>Replay onboarding</Text>
            <Text style={s.rowSub}>
              Welcome tour, Gmail, theme and message auto-import setup
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18}
            color={colors.placeholder} />
        </Pressable>
      </View>

      <Text style={s.section}>About</Text>
      <View style={s.card}>
        <View style={s.row}>
          <View style={[s.iconBox, s.iconBoxOn]}>
            <Ionicons name="cube" size={20} color={colors.onAccent} />
          </View>
          <View style={s.rowText}>
            <Text style={s.rowLabel}>Dacovo</Text>
            <Text style={s.rowSub}>Version {version}</Text>
            <Text style={s.rowSub}>{COPYRIGHT}</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    wrap: { flex: 1, backgroundColor: c.bg },
    section: { color: c.text, fontWeight: "800", fontSize: 17, marginTop: 20, marginBottom: 12 },
    card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
      borderRadius: 18, paddingHorizontal: 16, marginBottom: 8 },
    row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, minHeight: 64 },
    rowText: { flex: 1, minWidth: 0, flexShrink: 1 },
    switch: { flexShrink: 0, marginLeft: 4 },
    rowBorder: { borderTopWidth: 1, borderTopColor: c.border },
    rowPressed: { opacity: 0.7 },
    iconBox: { width: 42, height: 42, borderRadius: 13, backgroundColor: c.surfaceAlt,
      alignItems: "center", justifyContent: "center" },
    iconBoxOn: { backgroundColor: c.accent },
    rowLabel: { color: c.text, fontSize: 16, fontWeight: "700" },
    rowSub: { color: c.textMuted, fontSize: 13, lineHeight: 18, marginTop: 2, flexShrink: 1 },
    note: { color: c.textMuted, lineHeight: 20, marginBottom: 24, paddingHorizontal: 2 },
    // Exactly 5 per row: 10 accents = 2 equal rows at any width.
    swatchRow: { flexDirection: "row", flexWrap: "wrap", rowGap: 16,
      paddingVertical: 16 },
    swatchWrap: { alignItems: "center", gap: 6, width: "20%" },
    swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 3,
      borderColor: "transparent", alignItems: "center", justifyContent: "center" },
    swatchLabel: { color: c.textMuted, fontSize: 12 },
    clearMsg: { color: c.accentIcon, lineHeight: 20, marginBottom: 16, paddingHorizontal: 2 },
  });
}
