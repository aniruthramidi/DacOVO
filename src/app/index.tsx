import { useCallback, useEffect, useState } from "react";
import { Animated, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { etaFor, loadParcels, Parcel, routeSummary, STATUS_COLOR, STATUS_LABEL, STATUS_PROGRESS } from "@/lib/parcels";
import ParcelMap from "@/components/ParcelMap";

const FILTERS = ["All", "Shipped", "Out for delivery", "Delivered"] as const;

function ProgressBar({ value, color }: { value: number; color: string }) {
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(anim, { toValue: value, duration: 700, useNativeDriver: false }).start();
  }, [anim, value]);
  return (
    <View style={s.track}>
      <Animated.View style={[s.fill, { backgroundColor: color,
        width: anim.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }]} />
    </View>
  );
}

export default function Home() {
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [refreshing, setRefreshing] = useState(false);
  const router = useRouter();

  const load = useCallback(async () => { setParcels(await loadParcels()); }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const onRefresh = useCallback(async () => {
    setRefreshing(true); await load(); setRefreshing(false);
  }, [load]);

  const shown = parcels.filter((p) => filter === "All" || STATUS_LABEL[p.status] === filter);
  const inTransit = parcels.filter((p) => p.status === "shipped" || p.status === "ordered").length;
  const outToday = parcels.filter((p) => p.status === "out_for_delivery").length;
  const delivered = parcels.filter((p) => p.status === "delivered").length;
  const featured = parcels.find((p) => p.status === "out_for_delivery")
    ?? parcels.find((p) => p.status !== "delivered");

  return (
    <View style={s.wrap}>
      <FlatList
        data={shown}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ padding: 20, paddingBottom: 130, gap: 12 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh}
          tintColor="#FFB020" colors={["#FFB020"]} />}
        ListHeaderComponent={(
          <View>
            <LinearGradient colors={["#2A1E08", "#141B24", "#0B0F14"]} start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }} style={s.hero}>
              <View style={s.heroRow}>
                <View style={s.logo}><Ionicons name="cube" size={22} color="#111" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.h}>Trackly</Text>
                  <Text style={s.sub}>Every parcel, one map.</Text>
                </View>
              </View>
              <View style={s.stats}>
                {([["In transit", inTransit, "airplane-outline"],
                   ["Out today", outToday, "bicycle-outline"],
                   ["Delivered", delivered, "checkmark-done-outline"]] as const).map(([label, n, icon]) => (
                  <View key={label} style={s.stat}>
                    <Ionicons name={icon} size={18} color="#FFB020" />
                    <Text style={s.statN}>{n}</Text>
                    <Text style={s.statL}>{label}</Text>
                  </View>
                ))}
              </View>
            </LinearGradient>

            {!!featured && (
              <Pressable onPress={() => router.push(`/parcel/${featured.id}`)} style={s.mapCard}>
                <ParcelMap parcel={featured} height={190} interactive={false} />
                <View style={s.mapCaption}>
                  <Text style={s.mapTitle} numberOfLines={1}>{featured.item}</Text>
                  <Text style={s.meta}>{routeSummary(featured) ?? STATUS_LABEL[featured.status]} · Tap for live route</Text>
                </View>
              </Pressable>
            )}

            <View style={s.row}>
              {FILTERS.map((f) => (
                <Pressable key={f} onPress={() => setFilter(f)}
                  style={({ pressed }) => [s.chip, filter === f && s.chipOn, pressed && s.pressed]}>
                  <Text style={[s.chipT, filter === f && s.chipTOn]}>{f}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
        ListEmptyComponent={(
          <View style={s.empty}>
            <Ionicons name="cube-outline" size={40} color="#33465C" />
            <Text style={s.emptyT}>No parcels here yet</Text>
            <Text style={s.meta}>Add one below, or connect Gmail to auto-add from email.</Text>
          </View>
        )}
        renderItem={({ item: p }) => (
          <Pressable onPress={() => router.push(`/parcel/${p.id}`)}
            style={({ pressed }) => [s.card, pressed && s.cardPressed]}>
            <View style={s.cardTop}>
              <View style={[s.iconBox, { backgroundColor: `${STATUS_COLOR[p.status]}22` }]}>
                <Ionicons name={p.status === "delivered" ? "checkmark-done" : "cube-outline"}
                  size={20} color={STATUS_COLOR[p.status]} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.item} numberOfLines={1}>{p.item}</Text>
                <Text style={s.meta}>{p.courier} · {p.trackingId}{p.source === "demo" ? " · DEMO" : ""}</Text>
                {!!routeSummary(p) && (
                  <Text style={s.route}><Ionicons name="location-outline" size={12} color="#FFB020" /> {routeSummary(p)}</Text>
                )}
              </View>
              <View>
                <Text style={[s.status, { color: STATUS_COLOR[p.status] }]}>{STATUS_LABEL[p.status]}</Text>
                <Text style={s.eta}>{etaFor(p)}</Text>
              </View>
            </View>
            <ProgressBar value={STATUS_PROGRESS[p.status]} color={STATUS_COLOR[p.status]} />
          </Pressable>
        )}
      />
      <View style={s.actions}>
        <Link href="/gmail" asChild>
          <Pressable style={({ pressed }) => [s.ghost, pressed && s.pressed]}>
            <Ionicons name="mail-outline" size={18} color="#fff" />
            <Text style={s.ghostT}>Connect Gmail</Text>
          </Pressable>
        </Link>
        <Link href="/add" asChild>
          <Pressable style={({ pressed }) => [s.btn, pressed && s.pressed]}>
            <Ionicons name="add" size={20} color="#111" />
            <Text style={s.btnT}>Add parcel</Text>
          </Pressable>
        </Link>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1 },
  hero: { borderRadius: 24, borderWidth: 1, borderColor: "#2A3442", padding: 20, marginBottom: 14 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  logo: { width: 48, height: 48, borderRadius: 16, backgroundColor: "#FFB020",
    alignItems: "center", justifyContent: "center" },
  h: { color: "#fff", fontSize: 30, fontWeight: "800" },
  sub: { color: "#8B9BB4", marginTop: 2 },
  stats: { flexDirection: "row", gap: 10, marginTop: 20 },
  stat: { flex: 1, backgroundColor: "rgba(255,255,255,0.05)", borderRadius: 16, padding: 14, gap: 3 },
  statN: { color: "#fff", fontSize: 24, fontWeight: "800" },
  statL: { color: "#8B9BB4", fontSize: 12, fontWeight: "600" },
  mapCard: { marginBottom: 16 },
  mapCaption: { paddingTop: 10, paddingHorizontal: 2 },
  mapTitle: { color: "#fff", fontWeight: "700", fontSize: 15 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 4 },
  chip: { borderWidth: 1, borderColor: "#26303D", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  chipOn: { backgroundColor: "#FFB020", borderColor: "#FFB020" },
  chipT: { color: "#C7D2E0", fontWeight: "600" }, chipTOn: { color: "#111" },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  card: { backgroundColor: "#141B24", borderWidth: 1, borderColor: "#223041",
    borderRadius: 20, padding: 16, gap: 14 },
  cardPressed: { backgroundColor: "#18222E", transform: [{ scale: 0.99 }] },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  item: { color: "#fff", fontSize: 16, fontWeight: "700" },
  meta: { color: "#8B9BB4", marginTop: 3, fontSize: 13 },
  route: { color: "#C7D2E0", marginTop: 4, fontSize: 13, fontWeight: "600" },
  status: { fontWeight: "700", textAlign: "right", fontSize: 13 },
  eta: { color: "#8B9BB4", textAlign: "right", marginTop: 3, fontSize: 13 },
  track: { height: 6, borderRadius: 3, backgroundColor: "#223041", overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
  empty: { alignItems: "center", gap: 8, paddingVertical: 48, paddingHorizontal: 24 },
  emptyT: { color: "#fff", fontWeight: "700", fontSize: 17 },
  actions: { position: "absolute", left: 20, right: 20, bottom: 28, flexDirection: "row", gap: 12 },
  btn: { flex: 1, flexDirection: "row", gap: 6, backgroundColor: "#FFB020", borderRadius: 16,
    padding: 16, alignItems: "center", justifyContent: "center" },
  btnT: { color: "#111", fontWeight: "800", fontSize: 16 },
  ghost: { flex: 1, flexDirection: "row", gap: 6, borderWidth: 1, borderColor: "#33465C",
    borderRadius: 16, padding: 16, alignItems: "center", justifyContent: "center",
    backgroundColor: "#0B0F14" },
  ghostT: { color: "#fff", fontWeight: "700", fontSize: 16 },
});
