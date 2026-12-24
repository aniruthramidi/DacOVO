import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { ACCENT_OPTIONS, accentOption, ThemeColors, ThemePreference, useTheme } from "@/lib/theme";
import { clearAllParcels, COPYRIGHT, loadParcels } from "@/lib/parcels";

type IconName = React.ComponentProps<typeof Ionicons>["name"];
function themeOptions(accentLabel: string):
    { value: ThemePreference; label: string; sub: string; icon: IconName }[] {
  const a = accentLabel.toLowerCase();
  return [
    { value: "light", label: "Light", sub: `White + ${a}`, icon: "sunny-outline" },
    { value: "dark", label: "Dark", sub: `Black + ${a}`, icon: "moon-outline" },
    { value: "amoled", label: "AMOLED Black", sub: `Pure black + ${a}, saves battery`, icon: "contrast-outline" },
    { value: "system", label: "System", sub: "Match your phone's appearance", icon: "phone-portrait-outline" },
  ];
}

export default function Settings() {
  const { colors, preference, setPreference, accent, setAccent } = useTheme();
  const router = useRouter();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const version = Constants.expoConfig?.version ?? "1.0.0";
  const [parcelCount, setParcelCount] = useState<number | null>(null);
  const [clearMsg, setClearMsg] = useState("");
  useEffect(() => { loadParcels().then((p) => setParcelCount(p.length)); }, []);
  function confirmClearAll() {
    Alert.alert(
      "Clear all parcels?",
      "This removes every parcel from Trackly. Cleared tracking IDs will not " +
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

  return (
    <ScrollView style={s.wrap} contentContainerStyle={{ padding: 20, paddingBottom: 64, width: "100%", maxWidth: 820, alignSelf: "center" }}>
      <Text style={s.section}>Appearance</Text>
      <View style={s.card}>
        {themeOptions(accentOption(accent).label).map((opt, i) => {
          const selected = preference === opt.value;
          return (
            <Pressable key={opt.value} onPress={() => setPreference(opt.value)}
              style={({ pressed }) => [s.row, i > 0 && s.rowBorder, pressed && s.rowPressed]}
              accessibilityRole="radio" accessibilityState={{ selected }}>
              <View style={[s.iconBox, selected && s.iconBoxOn]}>
                <Ionicons name={opt.icon} size={20}
                  color={selected ? colors.onAccent : colors.textSecondary} />
              </View>
              <View style={{ flex: 1 }}>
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
      <Text style={s.note}>Your choice is saved on this device and applied everywhere in Trackly.</Text>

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

      <Text style={s.section}>Account linking</Text>
      <View style={s.card}>
        <Pressable onPress={() => router.push("/gmail")}
          style={({ pressed }) => [s.row, pressed && s.rowPressed]}>
          <View style={s.iconBox}>
            <Ionicons name="mail-outline" size={20} color={colors.textSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowLabel}>Connect Gmail</Text>
            <Text style={s.rowSub}>Review shipping emails before adding parcels</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.placeholder} />
        </Pressable>
      </View>


      <Text style={s.section}>Parcels</Text>
      <View style={s.card}>
        <Pressable onPress={confirmClearAll}
          style={({ pressed }) => [s.row, pressed && s.rowPressed]}>
          <View style={s.iconBox}>
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </View>
          <View style={{ flex: 1 }}>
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
      {!!clearMsg && <Text style={s.clearMsg}>{clearMsg}</Text>}

      <Text style={s.section}>About</Text>
      <View style={s.card}>
        <View style={s.row}>
          <View style={[s.iconBox, s.iconBoxOn]}>
            <Ionicons name="cube" size={20} color={colors.onAccent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowLabel}>Trackly</Text>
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
    section: { color: c.text, fontWeight: "800", fontSize: 17, marginTop: 8, marginBottom: 12 },
    card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
      borderRadius: 18, paddingHorizontal: 16, marginBottom: 8 },
    row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 16 },
    rowBorder: { borderTopWidth: 1, borderTopColor: c.border },
    rowPressed: { opacity: 0.7 },
    iconBox: { width: 42, height: 42, borderRadius: 13, backgroundColor: c.surfaceAlt,
      alignItems: "center", justifyContent: "center" },
    iconBoxOn: { backgroundColor: c.accent },
    rowLabel: { color: c.text, fontSize: 16, fontWeight: "700" },
    rowSub: { color: c.textMuted, fontSize: 13, marginTop: 2 },
    note: { color: c.textMuted, lineHeight: 20, marginBottom: 24, paddingHorizontal: 2 },
    swatchRow: { flexDirection: "row", flexWrap: "wrap", gap: 8,
      paddingVertical: 16, justifyContent: "space-between" },
    swatchWrap: { alignItems: "center", gap: 6, minWidth: 48 },
    swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 3,
      borderColor: "transparent", alignItems: "center", justifyContent: "center" },
    swatchLabel: { color: c.textMuted, fontSize: 12 },
    clearMsg: { color: c.accentIcon, lineHeight: 20, marginBottom: 16, paddingHorizontal: 2 },
  });
}
