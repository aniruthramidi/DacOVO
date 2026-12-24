import { useCallback, useEffect, useMemo, useState } from "react";
import { Animated, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { etaFor, loadParcels, Parcel, routeSummary, statusColor, STATUS_LABEL, STATUS_PROGRESS } from "@/lib/parcels";
import ParcelMap from "@/components/ParcelMap";
import { ThemeColors, useTheme } from "@/lib/theme";

const FILTERS = ["All", "Shipped", "Out for delivery", "Delivered"] as const;

function ProgressBar({ value, color }: { value: number; color: string }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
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
  const { colors, scheme } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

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
          tintColor={colors.accentIcon} colors={[colors.accent]} />}
        ListHeaderComponent={(
          <View>
            <LinearGradient colors={colors.heroGradient} start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }} style={s.hero}>
              <View style={s.heroRow}>
                <View style={s.logo}><Ionicons name="cube" size={22} color={colors.onAccent} /></View>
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
                    <Ionicons name={icon} size={18} color={colors.accentIcon} />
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
            <Ionicons name="cube-outline" size={40} color={colors.borderStrong} />
            <Text style={s.emptyT}>{parcels.length === 0 ? "No parcels yet" : "Nothing in this filter"}</Text>
            <Text style={[s.meta, s.emptyMeta]}>{parcels.length === 0
              ? "Add one below, or open the menu (top-left) to connect Gmail and auto-add from email."
              : "Try another filter above."}</Text>
          </View>
        )}
        renderItem={({ item: p }) => (
          <Pressable onPress={() => router.push(`/parcel/${p.id}`)}
            style={({ pressed }) => [s.card, pressed && s.cardPressed]}>
            <View style={s.cardTop}>
              <View style={[s.iconBox, { backgroundColor: `${statusColor(p.status, scheme)}22` }]}>
                <Ionicons name={p.status === "delivered" ? "checkmark-done" : "cube-outline"}
                  size={20} color={statusColor(p.status, scheme)} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.item} numberOfLines={1}>{p.item}</Text>
                <Text style={s.meta}>{p.courier} · {p.trackingId}</Text>
                {!!routeSummary(p) && (
                  <Text style={s.route}><Ionicons name="location-outline" size={12} color={colors.accentIcon} /> {routeSummary(p)}</Text>
                )}
              </View>
              <View>
                <Text style={[s.status, { color: statusColor(p.status, scheme) }]}>{STATUS_LABEL[p.status]}</Text>
                <Text style={s.eta}>{etaFor(p)}</Text>
              </View>
            </View>
            <ProgressBar value={STATUS_PROGRESS[p.status]} color={statusColor(p.status, scheme)} />
          </Pressable>
        )}
      />
      <View style={s.actions}>
        <Link href="/add" asChild>
          <Pressable style={({ pressed }) => [s.btn, pressed && s.pressed]}>
            <Ionicons name="add" size={20} color={colors.onAccent} />
            <Text style={s.btnT}>Add parcel</Text>
          </Pressable>
        </Link>
      </View>
    </View>
  );
}

function makeStyles(c: ThemeColors) { return StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg },
  hero: { borderRadius: 24, borderWidth: 1, borderColor: c.border, padding: 20, marginBottom: 14 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  logo: { width: 48, height: 48, borderRadius: 16, backgroundColor: c.accent,
    alignItems: "center", justifyContent: "center" },
  h: { color: c.text, fontSize: 30, fontWeight: "800" },
  sub: { color: c.textMuted, marginTop: 2 },
  stats: { flexDirection: "row", gap: 10, marginTop: 20 },
  stat: { flex: 1, backgroundColor: c.statBg, borderRadius: 16, padding: 14, gap: 3 },
  statN: { color: c.text, fontSize: 24, fontWeight: "800" },
  statL: { color: c.textMuted, fontSize: 12, fontWeight: "600" },
  mapCard: { marginBottom: 16 },
  mapCaption: { paddingTop: 10, paddingHorizontal: 2 },
  mapTitle: { color: c.text, fontWeight: "700", fontSize: 15 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 4 },
  chip: { borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  chipOn: { backgroundColor: c.accent, borderColor: c.accent },
  chipT: { color: c.textSecondary, fontWeight: "600" }, chipTOn: { color: c.onAccent },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 20, padding: 16, gap: 14 },
  cardPressed: { backgroundColor: c.pressedCard, transform: [{ scale: 0.99 }] },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  item: { color: c.text, fontSize: 16, fontWeight: "700" },
  meta: { color: c.textMuted, marginTop: 3, fontSize: 13 },
  route: { color: c.textSecondary, marginTop: 4, fontSize: 13, fontWeight: "600" },
  status: { fontWeight: "700", textAlign: "right", fontSize: 13 },
  eta: { color: c.textMuted, textAlign: "right", marginTop: 3, fontSize: 13 },
  track: { height: 6, borderRadius: 3, backgroundColor: c.track, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
  empty: { alignItems: "center", gap: 8, paddingVertical: 48, paddingHorizontal: 24 },
  emptyT: { color: c.text, fontWeight: "700", fontSize: 17 },
  emptyMeta: { textAlign: "center", lineHeight: 19 },
  actions: { position: "absolute", left: 20, right: 20, bottom: 28, flexDirection: "row", gap: 12 },
  btn: { flex: 1, flexDirection: "row", gap: 6, backgroundColor: c.accent, borderRadius: 16,
    padding: 16, alignItems: "center", justifyContent: "center" },
  btnT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
}); }
