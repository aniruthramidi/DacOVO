import { useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { getBackendUrl } from "@/lib/backend";
import { ThemeColors, useTheme } from "@/lib/theme";

export default function Gmail() {
  const [msg, setMsg] = useState("");
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  async function connect() {
    try {
      const r = await fetch(`${await getBackendUrl()}/api/gmail/auth/start`);
      const data = await r.json();
      if (r.ok && data.authUrl) { await Linking.openURL(data.authUrl); setMsg("Finish Google sign-in in the browser, then come back."); }
      else setMsg(data.detail ?? "Backend not reachable. Start it first (see README) and set Backend URL in Settings to your Mac's IP.");
    } catch { setMsg("Backend not reachable. Start it first (see README) and set Backend URL in Settings to your Mac's LAN IP."); }
  }
  return (
    <ScrollView style={s.wrap}>
      <Text style={s.h}>Auto-add from Gmail</Text>
      <Text style={s.body}>Connect Gmail (read-only) and Trackly finds shipping emails from
        Amazon, Flipkart, Myntra, Meesho, Delhivery, Blue Dart, DTDC and Ekart, then adds each
        parcel automatically. We never send or delete mail.</Text>
      <View style={s.card}>
        {["1. Tap Connect Gmail", "2. Sign in with Google and allow read-only access",
          "3. New shipping emails become parcels automatically"].map((t) =>
          <Text key={t} style={s.step}>{t}</Text>)}
      </View>
      <Pressable style={s.btn} onPress={connect}><Text style={s.btnT}>Connect Gmail</Text></Pressable>
      {!!msg && <Text style={s.msg}>{msg}</Text>}
      <Text style={s.note}>Setup needed first: create Google Cloud credentials and put them in
        backend/.env — exact steps in the README. No secrets ever go in the app.</Text>
    </ScrollView>
  );
}
function makeStyles(c: ThemeColors) { return StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg, padding: 20 }, h: { color: c.text, fontSize: 26, fontWeight: "800" },
  body: { color: c.textSecondary, lineHeight: 22, marginTop: 12 },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 18, padding: 20, marginTop: 20, gap: 12 },
  step: { color: c.text, fontSize: 15 },
  btn: { backgroundColor: c.accent, borderRadius: 16, padding: 18, alignItems: "center", marginTop: 24 },
  btnT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
  msg: { color: c.accentIcon, marginTop: 16, lineHeight: 21 },
  note: { color: c.textMuted, marginTop: 20, lineHeight: 20 },
}); }
