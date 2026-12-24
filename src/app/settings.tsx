import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { ThemeColors, ThemePreference, useTheme } from "@/lib/theme";
import { getBackendUrl, NOT_CONFIGURED_MSG, setBackendUrl, ship24Status } from "@/lib/backend";

type IconName = React.ComponentProps<typeof Ionicons>["name"];
const OPTIONS: { value: ThemePreference; label: string; sub: string; icon: IconName }[] = [
  { value: "light", label: "Light", sub: "Bright background, dark text", icon: "sunny-outline" },
  { value: "dark", label: "Dark", sub: "Trackly's original look", icon: "moon-outline" },
  { value: "system", label: "System", sub: "Match your phone's appearance", icon: "phone-portrait-outline" },
];

export default function Settings() {
  const { colors, preference, setPreference } = useTheme();
  const router = useRouter();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const version = Constants.expoConfig?.version ?? "1.0.0";
  const [backendUrl, setBackendUrlInput] = useState("");
  const [ship24, setShip24] = useState<string>("Checking…");
  useEffect(() => { getBackendUrl().then(setBackendUrlInput); }, []);
  async function checkShip24() {
    const st = await ship24Status();
    setShip24(st === null ? "Backend not reachable — start it and check the URL below."
      : st.configured ? "Connected — live tracking on ✅" : NOT_CONFIGURED_MSG);
  }
  useEffect(() => {
    let alive = true;
    ship24Status().then((st) => { if (alive) setShip24(
      st === null ? "Backend not reachable — start it and check the URL below."
        : st.configured ? "Connected — live tracking on ✅" : NOT_CONFIGURED_MSG); });
    return () => { alive = false; };
  }, []);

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

      <Text style={s.section}>Live tracking (Ship24)</Text>
      <View style={s.card}>
        <View style={s.row}>
          <View style={s.iconBox}>
            <Ionicons name="navigate-outline" size={20} color={colors.textSecondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowLabel}>Ship24</Text>
            <Text style={s.rowSub}>{ship24}</Text>
          </View>
          <Pressable onPress={checkShip24} hitSlop={10}>
            <Ionicons name="refresh" size={20} color={colors.accentIcon} />
          </Pressable>
        </View>
        <View style={[s.row, s.rowBorder]}>
          <View style={{ flex: 1 }}>
            <Text style={s.rowLabel}>Backend URL</Text>
            <Text style={s.rowSub}>On your phone use your Mac LAN IP, e.g. http://192.168.1.5:8000</Text>
            <TextInput style={s.input} value={backendUrl} onChangeText={setBackendUrlInput}
              autoCapitalize="none" autoCorrect={false} keyboardType="url"
              placeholder="http://192.168.1.5:8000" placeholderTextColor={colors.placeholder} />
            <Pressable style={s.saveBtn} onPress={async () => {
              setBackendUrlInput(await setBackendUrl(backendUrl)); checkShip24();
            }}><Text style={s.saveBtnT}>Save backend URL</Text></Pressable>
          </View>
        </View>
      </View>
      <Text style={s.note}>The Ship24 API key lives only in backend/.env on your Mac — never in the app.</Text>

      <Text style={s.section}>About</Text>
      <View style={s.card}>
        <View style={s.row}>
          <View style={[s.iconBox, s.iconBoxOn]}>
            <Ionicons name="cube" size={20} color={colors.onAccent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowLabel}>Trackly</Text>
            <Text style={s.rowSub}>Version {version}</Text>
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
    input: { backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border,
      borderRadius: 12, color: c.text, padding: 12, marginTop: 10 },
    saveBtn: { backgroundColor: c.accent, borderRadius: 12, padding: 12,
      alignItems: "center", marginTop: 10 },
    saveBtnT: { color: c.onAccent, fontWeight: "800" },
  });
}
