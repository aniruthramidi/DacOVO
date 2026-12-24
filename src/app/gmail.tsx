import { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BACKEND_URL } from "@/lib/parcels";

export default function Gmail() {
  const [msg, setMsg] = useState("");
  async function connect() {
    try {
      const r = await fetch(`${BACKEND_URL}/api/gmail/auth/start`);
      const data = await r.json();
      if (r.ok && data.authUrl) { await Linking.openURL(data.authUrl); setMsg("Finish Google sign-in in the browser, then come back."); }
      else setMsg(data.detail ?? "Backend not reachable. Start it first (see README) and set BACKEND_URL to your Mac's IP.");
    } catch { setMsg("Backend not reachable. Start it first (see README) and set BACKEND_URL in src/lib/parcels.ts to your Mac's LAN IP."); }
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
const s = StyleSheet.create({
  wrap: { flex: 1, padding: 20 }, h: { color: "#fff", fontSize: 26, fontWeight: "800" },
  body: { color: "#C7D2E0", lineHeight: 22, marginTop: 12 },
  card: { backgroundColor: "#141B24", borderWidth: 1, borderColor: "#223041", borderRadius: 18, padding: 20, marginTop: 20, gap: 12 },
  step: { color: "#fff", fontSize: 15 },
  btn: { backgroundColor: "#FFB020", borderRadius: 16, padding: 18, alignItems: "center", marginTop: 24 },
  btnT: { color: "#111", fontWeight: "800", fontSize: 16 },
  msg: { color: "#FFB020", marginTop: 16, lineHeight: 21 },
  note: { color: "#8B9BB4", marginTop: 20, lineHeight: 20 },
});
