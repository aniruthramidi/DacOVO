import { useEffect, useState } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { etaFor, loadParcels, Parcel, routeSummary, saveParcels,
  STATUS_COLOR, STATUS_LABEL, STATUS_PROGRESS } from "@/lib/parcels";
import { distanceKm, findCity } from "@/lib/cities";
import ParcelMap from "@/components/ParcelMap";

export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<Parcel | null>(null);
  const router = useRouter();
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => { loadParcels().then((all) => setP(all.find((x) => x.id === id) ?? null)); }, [id]);
  useEffect(() => {
    if (p) Animated.timing(anim, { toValue: STATUS_PROGRESS[p.status],
      duration: 800, useNativeDriver: false }).start();
  }, [anim, p]);
  if (!p) return <View style={s.wrap}><Text style={s.sub}>Parcel not found.</Text></View>;
  async function remove() {
    const all = await loadParcels();
    await saveParcels(all.filter((x) => x.id !== id)); router.back();
  }
  const origin = findCity(p.originCity), dest = findCity(p.destinationCity);
  const km = origin && dest ? distanceKm(origin, dest) : null;
  return (
    <ScrollView style={s.wrap} contentContainerStyle={{ paddingBottom: 48 }}>
      <Text style={s.item}>{p.item}</Text>
      <Text style={s.sub}>{p.courier} · {p.trackingId}{p.source === "demo" ? " · DEMO" : ""}</Text>
      <View style={s.statusRow}>
        <Text style={[s.status, { color: STATUS_COLOR[p.status] }]}>{STATUS_LABEL[p.status]}</Text>
        <Text style={s.eta}><Ionicons name="time-outline" size={14} color="#8B9BB4" /> ETA {etaFor(p)}</Text>
      </View>
      <View style={s.track}>
        <Animated.View style={[s.fill, { backgroundColor: STATUS_COLOR[p.status],
          width: anim.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }]} />
      </View>

      <View style={{ marginTop: 20 }}>
        <ParcelMap parcel={p} height={300} />
      </View>
      {!!routeSummary(p) && (
        <View style={s.routeCard}>
          <Ionicons name="navigate-outline" size={20} color="#FFB020" />
          <View style={{ flex: 1 }}>
            <Text style={s.routeT}>{routeSummary(p)}</Text>
            <Text style={s.sub}>
              {p.currentCity ? `Currently in ${p.currentCity}` : "Route estimate"}
              {km ? ` · ${km} km total` : ""}
            </Text>
          </View>
        </View>
      )}

      <Text style={s.section}>Journey</Text>
      <View style={s.card}>
        {p.timeline.map((t, i) => (
          <View key={t.label} style={s.step}>
            <View style={[s.dot, t.done && s.dotOn]}>
              {t.done && <Ionicons name="checkmark" size={10} color="#111" />}
            </View>
            {i < p.timeline.length - 1 && <View style={[s.line, t.done && s.lineOn]} />}
            <View style={{ flex: 1, paddingBottom: 26 }}>
              <Text style={[s.stepT, !t.done && s.dim]}>{t.label}</Text>
              <Text style={s.sub}>{t.detail}</Text>
            </View>
          </View>))}
      </View>
      <Text style={s.note}>Map shows city-level route. Live courier status updates need the tracking API of each courier — see README limitations.</Text>
      <Pressable style={({ pressed }) => [s.remove, pressed && { opacity: 0.7 }]} onPress={remove}>
        <Text style={s.removeT}>Remove parcel</Text>
      </Pressable>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  wrap: { flex: 1, padding: 20 }, item: { color: "#fff", fontSize: 26, fontWeight: "800" },
  sub: { color: "#8B9BB4", marginTop: 4 },
  statusRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 16 },
  status: { fontWeight: "800", fontSize: 17 }, eta: { color: "#8B9BB4", fontWeight: "600" },
  track: { height: 8, borderRadius: 4, backgroundColor: "#223041", overflow: "hidden", marginTop: 12 },
  fill: { height: "100%", borderRadius: 4 },
  routeCard: { flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: "#141B24",
    borderWidth: 1, borderColor: "#223041", borderRadius: 18, padding: 16, marginTop: 14 },
  routeT: { color: "#fff", fontWeight: "800", fontSize: 16 },
  section: { color: "#fff", fontWeight: "800", fontSize: 18, marginTop: 24, marginBottom: 12 },
  card: { backgroundColor: "#141B24", borderWidth: 1, borderColor: "#223041", borderRadius: 20, padding: 20 },
  step: { flexDirection: "row", gap: 14 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: "#33465C",
    alignItems: "center", justifyContent: "center", marginTop: 1, zIndex: 1, backgroundColor: "#141B24" },
  dotOn: { backgroundColor: "#FFB020", borderColor: "#FFB020" },
  line: { position: "absolute", left: 9, top: 24, bottom: 0, width: 2, backgroundColor: "#26303D" },
  lineOn: { backgroundColor: "#FFB020" }, stepT: { color: "#fff", fontWeight: "700", fontSize: 16 },
  dim: { color: "#5C6B7E" }, note: { color: "#8B9BB4", marginTop: 16, lineHeight: 20 },
  remove: { borderWidth: 1, borderColor: "#5C2B2B", borderRadius: 16, padding: 16, alignItems: "center", marginTop: 20 },
  removeT: { color: "#FF6B6B", fontWeight: "700" },
});
