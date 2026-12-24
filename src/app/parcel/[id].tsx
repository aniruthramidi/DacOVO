import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { loadParcels, Parcel, saveParcels, STATUS_COLOR, STATUS_LABEL } from "@/lib/parcels";

export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<Parcel | null>(null);
  const router = useRouter();
  useEffect(() => { loadParcels().then((all) => setP(all.find((x) => x.id === id) ?? null)); }, [id]);
  if (!p) return <View style={s.wrap}><Text style={s.sub}>Parcel not found.</Text></View>;
  async function remove() {
    const all = await loadParcels();
    await saveParcels(all.filter((x) => x.id !== id)); router.back();
  }
  return (
    <ScrollView style={s.wrap}>
      <Text style={s.item}>{p.item}</Text>
      <Text style={s.sub}>{p.courier} · {p.trackingId}{p.source === "demo" ? " · DEMO" : ""}</Text>
      <Text style={[s.status, { color: STATUS_COLOR[p.status] }]}>{STATUS_LABEL[p.status]} · ETA {p.eta}</Text>
      <View style={s.card}>
        {p.timeline.map((t, i) => (
          <View key={t.label} style={s.step}>
            <View style={[s.dot, t.done && s.dotOn]} />
            {i < p.timeline.length - 1 && <View style={[s.line, t.done && s.lineOn]} />}
            <View style={{ flex: 1, paddingBottom: 26 }}>
              <Text style={[s.stepT, !t.done && s.dim]}>{t.label}</Text>
              <Text style={s.sub}>{t.detail}</Text>
            </View>
          </View>))}
      </View>
      <Text style={s.note}>Live courier status updates need the tracking API of each courier — see README limitations.</Text>
      <Pressable style={s.remove} onPress={remove}><Text style={s.removeT}>Remove parcel</Text></Pressable>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  wrap: { flex: 1, padding: 20 }, item: { color: "#fff", fontSize: 26, fontWeight: "800" },
  sub: { color: "#8B9BB4", marginTop: 4 }, status: { fontWeight: "800", fontSize: 16, marginVertical: 16 },
  card: { backgroundColor: "#141B24", borderWidth: 1, borderColor: "#223041", borderRadius: 18, padding: 20 },
  step: { flexDirection: "row", gap: 14 }, dot: { width: 14, height: 14, borderRadius: 7,
    borderWidth: 2, borderColor: "#33465C", marginTop: 2 },
  dotOn: { backgroundColor: "#FFB020", borderColor: "#FFB020" },
  line: { position: "absolute", left: 6, top: 20, bottom: 0, width: 2, backgroundColor: "#26303D" },
  lineOn: { backgroundColor: "#FFB020" }, stepT: { color: "#fff", fontWeight: "700", fontSize: 16 },
  dim: { color: "#5C6B7E" }, note: { color: "#8B9BB4", marginTop: 16, lineHeight: 20 },
  remove: { borderWidth: 1, borderColor: "#5C2B2B", borderRadius: 16, padding: 16, alignItems: "center", marginTop: 20 },
  removeT: { color: "#FF6B6B", fontWeight: "700" },
});
