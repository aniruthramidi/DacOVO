import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { ThemeColors, ThemePreference, useTheme } from "@/lib/theme";
import { clearAllParcels, COPYRIGHT, loadParcels } from "@/lib/parcels";

type IconName = React.ComponentProps<typeof Ionicons>["name"];
const OPTIONS: { value: ThemePreference; label: string; sub: string; icon: IconName }[] = [
  { value: "light", label: "Light", sub: "White + cyan", icon: "sunny-outline" },
  { value: "dark", label: "Dark", sub: "Black + cyan", icon: "moon-outline" },
  { value: "amoled", label: "AMOLED Black", sub: "Pure black + cyan, saves battery", icon: "contrast-outline" },
  { value: "system", label: "System", sub: "Match your phone's appearance", icon: "phone-portrait-outline" },
];

export default function Settings() {
  const { colors, preference, setPreference } = useTheme();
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
    <ScrollView style={s.wrap} contentContainerStyle={{ paddingBottom: 48 }}>
      <Text style={s.section}>Appearance</Text>
      <View style={s.card}>
        {OPTIONS.map((opt, i) => {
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

      <Text style={s.section}>Account linking</Text>
      <View style={s.card}>
        <Pressable onPress={() => router.push("/gmail")}
          style={({ pressed }) => [s.row, pressed && s.rowPressed]}>
          <View style={s.iconBox}>
            <Ionicons name="mail-outline" size={20} color={colors.textSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowLabel}>Connect Gmail</Text>
            <Text style={s.rowSub}>Auto-add parcels from shipping emails</Text>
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
    wrap: { flex: 1, backgroundColor: c.bg, padding: 20 },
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
    clearMsg: { color: c.accentIcon, lineHeight: 20, marginBottom: 16, paddingHorizontal: 2 },
  });
}
