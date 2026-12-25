import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/lib/alert";
import { Animated, FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLayout } from "@/lib/responsive";
import { Ionicons } from "@expo/vector-icons";
import { blockTrackingIds, etaFor, loadParcels, markDelivered,
  orderSummary, Parcel, routeSummary, saveParcels, sortParcels, statusColor, STATUS_LABEL,
  STATUS_PROGRESS, undoManualDelivered } from "@/lib/parcels";
import { runHourlyRefresh } from "@/lib/refresh";
import { predictDelivery, type AiAggregates } from "@/lib/tracklyAi";
import { learnAndLoadAggregates } from "@/lib/tracklyAiStore";
import { distanceKm, findCity } from "@/lib/cities";
import { ThemeColors, useTheme } from "@/lib/theme";
import { codParcels, codTotal, saveWidgetSnapshot } from "@/lib/features";

const FILTERS = ["All", "Shipped", "Out for delivery", "Delivered"] as const;

function ProgressBar({ value, color }: { value: number; color: string }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(anim, { toValue: value, duration: 500, useNativeDriver: true }).start();
  }, [anim, value]);
  return (
    <View style={s.track}>
      <Animated.View style={[s.fill, { backgroundColor: color,
        transform: [{ scaleX: anim }] }]} />
    </View>
  );
}

export default function Home() {
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState("");
  const [aiAgg, setAiAgg] = useState<AiAggregates>({});
  const router = useRouter();
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const filterScroll = useRef<any>(null);
  const chipX = useRef<Record<string, number>>({});
  const pickFilter = useCallback((f: (typeof FILTERS)[number]) => {
    setFilter(f);
    const x = chipX.current[f];
    if (x !== undefined) {
      filterScroll.current?.scrollTo({ x: Math.max(0, x - 16), animated: true });
    }
  }, []);

  // Courier cities/status come from the shipping partner. Hourly
  // refresh (foreground timer + background task) checks active
  // parcels and only updates/notifies when something changed;
  // pull-to-refresh forces a check now.
  const refreshLive = useCallback(async (force = false) => {
    const summary = await runHourlyRefresh({ force });
    if (summary.checked > 0) setParcels(await loadParcels());
    if (summary.skipped === "offline") {
      setRefreshMsg("You appear to be offline. Showing saved parcels.");
    } else if (force && summary.checked > 0 && summary.changed === 0) {
      setRefreshMsg("No courier updates — everything is as it was.");
    } else if (summary.changed > 0) {
      setRefreshMsg("");
    }
  }, []);
  const load = useCallback(async () => {
    const list = await loadParcels();
    setParcels(list);
    saveWidgetSnapshot(list).catch(() => {});
    learnAndLoadAggregates(list).then(setAiAgg).catch(() => {});
    refreshLive();
  }, [refreshLive]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setParcels(await loadParcels());
    await refreshLive(true);
    setRefreshing(false);
  }, [refreshLive]);

  const persistParcel = useCallback(async (updated: Parcel) => {
    const all = await loadParcels();
    const next = all.map((x) => (x.id === updated.id ? updated : x));
    await saveParcels(next); setParcels(next);
  }, []);
  const confirmDelete = useCallback((p: Parcel) => {
    Alert.alert("Delete this order?",
      `${p.item} (${p.trackingId}) will be removed and will not be re-added from Gmail.`,
      [{ text: "Cancel", style: "cancel" },
       { text: "Delete order", style: "destructive", onPress: async () => {
          const all = await loadParcels();
          await blockTrackingIds([p.trackingId]);
          const next = all.filter((x) => x.id !== p.id);
          await saveParcels(next); setParcels(next);
        } }]);
  }, []);
  const parcelMenu = useCallback((p: Parcel) => {
    const buttons = [];
    if (p.manualDelivered) {
      buttons.push({ text: "Undo delivered",
        onPress: () => persistParcel(undoManualDelivered(p)) });
    } else if (p.status !== "delivered") {
      buttons.push({ text: "Mark as delivered",
        onPress: () => persistParcel(markDelivered(p)) });
    }
    buttons.push({ text: "Delete order", style: "destructive" as const,
      onPress: () => confirmDelete(p) });
    buttons.push({ text: "Cancel", style: "cancel" as const });
    Alert.alert(p.item, `${p.courier} · ${p.trackingId}`, buttons);
  }, [confirmDelete, persistParcel]);
  const openParcel = useCallback((p: Parcel) => router.push(`/parcel/${p.id}`), [router]);

  const shown = sortParcels(parcels).filter((p) => filter === "All" || STATUS_LABEL[p.status] === filter);
  const inTransit = parcels.filter((p) => p.status === "shipped" || p.status === "ordered").length;
  const outToday = parcels.filter((p) => p.status === "out_for_delivery").length;
  const delivered = parcels.filter((p) => p.status === "delivered").length;

  return (
    <View style={s.wrap}>
      <FlatList
        data={shown}
        key={`cols-${layout.columns}`}
        numColumns={layout.columns}
        columnWrapperStyle={layout.columns > 1 ? { gap: 12 } : undefined}
        keyExtractor={(p) => p.id}
        initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7}
        updateCellsBatchingPeriod={50} removeClippedSubviews
        contentContainerStyle={{ padding: layout.pagePadding,
          paddingBottom: 130 + insets.bottom, gap: 12, width: "100%",
          maxWidth: layout.contentMaxWidth, alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh}
          tintColor={colors.accentIcon} colors={[colors.accent]} />}
        ListHeaderComponent={(
          <View>
            <View style={s.stats}>
              {([["In transit", inTransit, "airplane-outline"],
                 ["Out today", outToday, "bicycle-outline"],
                 ["Delivered", delivered, "checkmark-done-outline"]] as const).map(([label, n, icon]) => (
                <View key={label} style={s.stat}>
                  <View style={s.statTop}>
                    <Ionicons name={icon} size={16} color={colors.accentIcon} />
                    <Text style={s.statN}>{n}</Text>
                  </View>
                  <Text style={s.statL} numberOfLines={1}>{label}</Text>
                </View>
              ))}
            </View>

            {codParcels(parcels).length > 0 && (
              <Link href="/tools" asChild>
                <Pressable accessibilityRole="button" accessibilityLabel="COD reminder"
                  style={({ pressed }) => [s.codBanner, pressed && s.pressed]}>
                  <Ionicons name="cash-outline" size={20} color={colors.onAccent} />
                  <Text style={s.codT}>Keep ₹{codTotal(parcels).toLocaleString("en-IN")} ready · {codParcels(parcels).length} COD parcel(s)</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.onAccent} />
                </Pressable>
              </Link>)}
            {!!refreshMsg && (
              <Text style={s.refreshMsg} accessibilityLiveRegion="polite">
                {refreshMsg}</Text>)}
            <ScrollView ref={filterScroll} horizontal
              showsHorizontalScrollIndicator={false}
              style={s.filterScroll}
              contentContainerStyle={s.row}>
              {FILTERS.map((f) => (
                <Pressable key={f} onPress={() => pickFilter(f)}
                  onLayout={(e) => { chipX.current[f] = e.nativeEvent.layout.x; }}
                  accessibilityRole="button" accessibilityState={{ selected: filter === f }}
                  style={({ pressed }) => [s.chip, filter === f && s.chipOn, pressed && s.pressed]}>
                  <Text numberOfLines={1} style={[s.chipT, filter === f && s.chipTOn]}>{f}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
        ListEmptyComponent={(
          <View style={s.empty}>
            <Ionicons name="cube-outline" size={40} color={colors.borderStrong} />
            <Text style={s.emptyT}>{parcels.length === 0 ? "No parcels yet" : "Nothing in this filter"}</Text>
            <Text style={[s.meta, s.emptyMeta]}>{parcels.length === 0
              ? "Add one below, or open the menu (top-left) to connect Gmail and review orders from email."
              : "Try another filter above."}</Text>
          </View>
        )}
        renderItem={({ item: p }) => (
          <ParcelCard p={p} s={s} colors={colors} scheme={scheme}
            aiAgg={aiAgg} onPress={openParcel} onMenu={parcelMenu} />
        )}
      />
      <View style={[s.actions, { bottom: insets.bottom + 16, left: layout.pagePadding, right: layout.pagePadding }]}>
        <Link href="/add" asChild>
          <Pressable style={({ pressed }) => [s.btn, pressed && s.pressed]}
            accessibilityRole="button" accessibilityLabel="Add parcel">
            <Ionicons name="add" size={20} color={colors.onAccent} />
            <Text style={s.btnT}>Add parcel</Text>
          </Pressable>
        </Link>
      </View>
    </View>
  );
}


type Styles = ReturnType<typeof makeStyles>;
const ParcelCard = memo(function ParcelCard({ p, s, colors, scheme, aiAgg, onPress, onMenu }: {
  p: Parcel; s: Styles; colors: ThemeColors; scheme: "light" | "dark";
  aiAgg: AiAggregates;
  onPress: (p: Parcel) => void; onMenu: (p: Parcel) => void;
}) {
  const origin = findCity(p.originCity), dest = findCity(p.destinationCity);
  const ai = predictDelivery(p, aiAgg,
    origin && dest ? distanceKm(origin, dest) : null);
  const sc = statusColor(p.status, scheme, colors.accent, colors.accentIcon);
  return (
    <Pressable onPress={() => onPress(p)} onLongPress={() => onMenu(p)}
      accessibilityRole="button" accessibilityLabel={`${p.item}, ${STATUS_LABEL[p.status]}, ${etaFor(p)}`}
      style={({ pressed }) => [s.card, pressed && s.cardPressed]}>
      <View style={s.cardTop}>
        {p.productImageUrl ? (
          <Image source={{ uri: p.productImageUrl, cache: "force-cache" }}
            style={s.thumb} resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
        ) : (
          <View style={[s.iconBox, { backgroundColor: `${sc}22` }]}>
            <Ionicons name={p.status === "delivered" ? "checkmark-done" : "cube-outline"}
              size={20} color={sc} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={s.item} numberOfLines={2}>{p.item}</Text>
          {!!(p.familyMember || p.isReturn) && <Text style={s.order}>{p.isReturn ? "Return" : `For ${p.familyMember}`}</Text>}
          {!!orderSummary(p) && <Text style={s.order} numberOfLines={1}>{orderSummary(p)}</Text>}
          <Text style={s.meta} numberOfLines={1}>{p.courier} · {p.trackingId}</Text>
          {!!routeSummary(p) && (
            <Text style={s.route} numberOfLines={1}>
              <Ionicons name="location-outline" size={12} color={colors.accentIcon} /> {routeSummary(p)}
            </Text>
          )}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Pressable onPress={() => onMenu(p)} hitSlop={8}
            accessibilityLabel="Parcel options" style={s.menuBtn}>
            <Ionicons name="ellipsis-horizontal" size={18} color={colors.textMuted} />
          </Pressable>
          <Text style={[s.status, { color: sc }]}>{STATUS_LABEL[p.status]}</Text>
          <Text style={s.eta}>{etaFor(p)}</Text>
          {!!ai && <Text style={s.eta}>AI: {ai.windowLabel}</Text>}
        </View>
      </View>
      <ProgressBar value={STATUS_PROGRESS[p.status]} color={sc} />
    </Pressable>
  );
});

function makeStyles(c: ThemeColors) { return StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg },
  stats: { flexDirection: "row", gap: 8, marginBottom: 12 },
  stat: { flex: 1, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  statTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  statN: { color: c.text, fontSize: 20, fontWeight: "800" },
  statL: { color: c.textMuted, fontSize: 12, fontWeight: "600" },
  filterScroll: { marginBottom: 4 },
  codBanner: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: c.accent,
    borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, marginBottom: 12 },
  codT: { flex: 1, color: c.onAccent, fontWeight: "800", fontSize: 14 },
  refreshMsg: { color: c.textMuted, lineHeight: 19, marginBottom: 10 },
  row: { flexDirection: "row", flexWrap: "nowrap", gap: 8, paddingRight: 4 },
  chip: { flexShrink: 0, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 999, paddingHorizontal: 16, minHeight: 44, justifyContent: "center" },
  chipOn: { backgroundColor: c.accent, borderColor: c.accent },
  chipT: { color: c.textSecondary, fontWeight: "600" }, chipTOn: { color: c.onAccent },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  card: { flex: 1, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 20, padding: 16, gap: 14 },
  cardPressed: { backgroundColor: c.pressedCard, transform: [{ scale: 0.99 }] },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: { width: 52, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  thumb: { width: 52, height: 52, borderRadius: 14, backgroundColor: c.statBg,
    borderWidth: 1, borderColor: c.border },
  order: { color: c.accentIcon, marginTop: 3, fontSize: 13, fontWeight: "700" },
  item: { color: c.text, fontSize: 16, fontWeight: "700" },
  meta: { color: c.textMuted, marginTop: 3, fontSize: 13 },
  route: { color: c.textSecondary, marginTop: 4, fontSize: 13, fontWeight: "600" },
  menuBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginTop: -10, marginRight: -10 },
  status: { fontWeight: "700", textAlign: "right", fontSize: 13 },
  eta: { color: c.textMuted, textAlign: "right", marginTop: 3, fontSize: 13 },
  track: { height: 6, borderRadius: 3, backgroundColor: c.track, overflow: "hidden" },
  fill: { height: "100%", width: "100%", borderRadius: 3, transformOrigin: "0% 50%" },
  empty: { alignItems: "center", gap: 8, paddingVertical: 48, paddingHorizontal: 24 },
  emptyT: { color: c.text, fontWeight: "700", fontSize: 17 },
  emptyMeta: { textAlign: "center", lineHeight: 19 },
  actions: { position: "absolute", flexDirection: "row", gap: 12, maxWidth: 1080, alignSelf: "center", width: "100%" },
  btn: { flex: 1, flexDirection: "row", gap: 6, backgroundColor: c.accent, borderRadius: 16,
    padding: 16, alignItems: "center", justifyContent: "center" },
  btnT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
}); }
