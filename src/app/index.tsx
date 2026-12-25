import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/lib/alert";
import { Animated, FlatList, Image, Modal, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLayout } from "@/lib/responsive";
import { Ionicons } from "@expo/vector-icons";
import { blockTrackingIds, etaFor, loadParcels, markDelivered,
  orderSummary, Parcel, routeSummary, saveParcels, sortParcels, statusColor, STATUS_LABEL,
  STATUS_PROGRESS, unblockTrackingId, undoManualDelivered } from "@/lib/parcels";
import { CARD_SHADOW, FloatingNotice } from "@/components/ui";
import { runHourlyRefresh } from "@/lib/refresh";
import { predictDelivery, type AiAggregates } from "@/lib/tracklyAi";
import { learnAndLoadAggregates } from "@/lib/tracklyAiStore";
import { distanceKm, findCity } from "@/lib/cities";
import { ThemeColors, useTheme } from "@/lib/theme";
import { codParcels, codTotal, saveWidgetSnapshot, shareLink } from "@/lib/features";

const FILTERS = ["All", "Shipped", "Out for delivery", "Delivered"] as const;

function ProgressBar({ value, color }: { value: number; color: string }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(anim, { toValue: value, duration: 500, useNativeDriver: true }).start();
  }, [anim, value]);
  return (
    <View style={s.track} accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <Animated.View style={[s.fill, { backgroundColor: color,
        transform: [{ scaleX: anim }] }]} />
    </View>
  );
}

export default function Home() {
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState("");
  const [aiAgg, setAiAgg] = useState<AiAggregates>({});
  const [query, setQuery] = useState("");
  const [undo, setUndo] = useState<{ parcels: Parcel[]; label: string } | null>(null);
  const [menuParcel, setMenuParcel] = useState<Parcel | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const router = useRouter();
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const filterScroll = useRef<any>(null);
  const chipX = useRef<Record<string, number>>({});
  const pickFilter = useCallback((f: (typeof FILTERS)[number]) => {
    setFilter(f);
    setSelected(new Set());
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
  useEffect(() => {
    if (!refreshMsg) return;
    const t = setTimeout(() => setRefreshMsg(""), 5000);
    return () => clearTimeout(t);
  }, [refreshMsg]);
  const load = useCallback(async () => {
    const list = await loadParcels();
    setParcels(list); setLoaded(true);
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
  const deleteParcels = useCallback(async (victims: Parcel[]) => {
    const all = await loadParcels();
    await blockTrackingIds(victims.map((x) => x.trackingId));
    const next = all.filter((x) => !victims.some((v) => v.id === x.id));
    await saveParcels(next); setParcels(next);
    setUndo({ parcels: victims,
      label: victims.length === 1 ? `Deleted ${victims[0].item}`
        : `Deleted ${victims.length} parcels` });
  }, []);
  const undoDelete = useCallback(async () => {
    if (!undo) return;
    const all = await loadParcels();
    for (const v of undo.parcels) await unblockTrackingId(v.trackingId);
    const restored = [...undo.parcels.filter((v) =>
      !all.some((x) => x.id === v.id)), ...all];
    await saveParcels(restored); setParcels(restored); setUndo(null);
  }, [undo]);
  const confirmDelete = useCallback((p: Parcel) => {
    Alert.alert("Delete this order?",
      `${p.item} (${p.trackingId}) will be removed and will not be re-added from Gmail. You can undo right after.`,
      [{ text: "Cancel", style: "cancel" },
       { text: "Delete order", style: "destructive",
         onPress: () => deleteParcels([p]) }]);
  }, [deleteParcels]);
  const parcelMenu = useCallback((p: Parcel) => setMenuParcel(p), []);
  const openParcel = useCallback((p: Parcel) => router.push(`/parcel/${p.id}`), [router]);

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => { const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }, []);
  const exitSelect = useCallback(() => {
    setSelectMode(false); setSelected(new Set());
  }, []);
  const bulk = useCallback(async (action: "delivered" | "delete" | "share") => {
    const chosen = parcels.filter((x) => selected.has(x.id));
    if (!chosen.length) return;
    if (action === "share") {
      await Share.share({ title: "Dacovo parcels", message: chosen.map((x) =>
        `${x.item} (${x.courier}) — ${STATUS_LABEL[x.status]}\n${shareLink(x)}`).join("\n\n") }).catch(() => {});
      return;
    }
    if (action === "delete") {
      Alert.alert(`Delete ${chosen.length} parcel(s)?`,
        "They will not be re-added from Gmail. You can undo right after.",
        [{ text: "Cancel", style: "cancel" },
         { text: "Delete", style: "destructive", onPress: async () => {
            await deleteParcels(chosen); exitSelect();
          } }]);
      return;
    }
    const next = parcels.map((x) => selected.has(x.id) ? markDelivered(x) : x);
    await saveParcels(next); setParcels(next); exitSelect();
    setRefreshMsg(`Marked ${chosen.length} parcel${chosen.length === 1 ? "" : "s"} delivered.`);
  }, [parcels, selected, exitSelect, deleteParcels]);
  const matchesFilter = (p: Parcel) => filter === "All"
    || (filter === "Shipped"
      ? ["ordered", "shipped", "exception"].includes(p.status)
      : STATUS_LABEL[p.status] === filter);
  const q = query.trim().toLowerCase();
  const shown = sortParcels(parcels).filter((p) => matchesFilter(p)
    && (!q || [p.item, p.courier, p.trackingId, p.store ?? "",
      p.currentCity ?? "", p.destinationCity ?? ""]
      .some((v) => v.toLowerCase().includes(q))));
  const filterCount = (f: (typeof FILTERS)[number]) => f === "All"
    ? parcels.length
    : parcels.filter((p) => f === "Shipped"
      ? ["ordered", "shipped", "exception"].includes(p.status)
      : STATUS_LABEL[p.status] === f).length;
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
          paddingBottom: 120 + insets.bottom, gap: 12, width: "100%",
          maxWidth: layout.contentMaxWidth, alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh}
          tintColor={colors.accentIcon} colors={[colors.accent]} />}
        ListHeaderComponent={(
          <View>
            <View style={s.stats}>
              {([["In transit", inTransit, "airplane-outline", "Shipped"],
                 ["Out today", outToday, "bicycle-outline", "Out for delivery"],
                 ["Delivered", delivered, "checkmark-done-outline", "Delivered"]] as const).map(([label, n, icon, f]) => (
                <Pressable key={label} onPress={() => pickFilter(f)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: filter === f }}
                  accessibilityLabel={`${label}: ${n}. Show these parcels`}
                  style={({ pressed }) => [s.stat,
                    filter === f && { borderColor: colors.accent, borderWidth: 2 },
                    pressed && s.pressed]}>
                  <View style={s.statTop}>
                    <Ionicons name={icon} size={18} color={colors.accentIcon} />
                    <Text style={s.statN}>{n}</Text>
                  </View>
                  <Text style={s.statL} numberOfLines={1}>{label}</Text>
                </Pressable>
              ))}
            </View>


            {parcels.length > 0 && (
              <View style={s.searchBox}>
                <Ionicons name="search-outline" size={18} color={colors.textMuted} />
                <TextInput value={query} onChangeText={setQuery}
                  placeholder="Search item, courier or tracking ID"
                  placeholderTextColor={colors.placeholder}
                  autoCorrect={false} returnKeyType="search"
                  accessibilityLabel="Search parcels" style={s.searchInput} />
                {!!query && (
                  <Pressable onPress={() => setQuery("")} hitSlop={10}
                    accessibilityRole="button" accessibilityLabel="Clear search"
                    style={{ width: 36, height: 44, alignItems: "center",
                      justifyContent: "center" }}>
                    <Ionicons name="close-circle" size={19} color={colors.textMuted} />
                  </Pressable>)}
              </View>)}
            {parcels.length > 0 && (
              <View style={s.selectBar}>
                {selectMode ? (<>
                  <Text style={s.selectT}>{selected.size} selected</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Select all"
                    onPress={() => setSelected(new Set(shown.map((x) => x.id)))}
                    style={({ pressed }) => [s.selectBtn, pressed && s.pressed]}>
                    <Text style={s.selectBtnT}>Select all</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Clear selection"
                    onPress={() => setSelected(new Set())}
                    style={({ pressed }) => [s.selectBtn, pressed && s.pressed]}>
                    <Text style={s.selectBtnT}>Clear</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Done selecting"
                    onPress={exitSelect}
                    style={({ pressed }) => [s.selectBtn, pressed && s.pressed]}>
                    <Text style={s.selectBtnT}>Done</Text>
                  </Pressable>
                </>) : (<>
                  <Text style={s.selectT}>Parcels</Text>
                  <Pressable accessibilityRole="button"
                    accessibilityLabel="Check for courier updates"
                    accessibilityState={{ busy: refreshing, disabled: refreshing }}
                    disabled={refreshing} onPress={onRefresh}
                    style={({ pressed }) => [s.selectBtn, pressed && s.pressed]}>
                    <Ionicons name="refresh-outline" size={16} color={colors.accentIcon} />
                    <Text style={s.selectBtnT}>{refreshing ? "Checking…" : "Refresh"}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Select parcels"
                    onPress={() => setSelectMode(true)}
                    style={({ pressed }) => [s.selectBtn, pressed && s.pressed]}>
                    <Ionicons name="checkmark-circle-outline" size={16} color={colors.accentIcon} />
                    <Text style={s.selectBtnT}>Select</Text>
                  </Pressable>
                </>)}
              </View>
            )}

            {codParcels(parcels).length > 0 && (
              <Link href="/delivery" asChild>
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
                <Pressable key={f} onPress={() => pickFilter(f)} hitSlop={{ top: 6, bottom: 6 }}
                  onLayout={(e) => { chipX.current[f] = e.nativeEvent.layout.x; }}
                  accessibilityRole="button" accessibilityState={{ selected: filter === f }}
                  style={({ pressed }) => [s.chip, filter === f && s.chipOn, pressed && s.pressed]}>
                  <Text numberOfLines={1} style={[s.chipT, filter === f && s.chipTOn]}>{f} · {filterCount(f)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
        ListEmptyComponent={!loaded ? (
          <View style={s.empty} accessibilityLiveRegion="polite">
            <Text style={s.meta}>Loading parcels…</Text>
          </View>
        ) : (
          <View style={s.empty}>
            <Ionicons name="cube-outline" size={40} color={colors.borderStrong} />
            <Text style={s.emptyT}>{parcels.length === 0 ? "No parcels yet"
              : q ? `No match for “${query.trim()}”` : "Nothing in this filter"}</Text>
            <Text style={[s.meta, s.emptyMeta]}>{parcels.length === 0
              ? "Tap Add below, import a WhatsApp/SMS message, or connect Gmail and review orders from email."
              : q ? "Check the spelling, or clear the search."
              : "Try another filter above."}</Text>
            {parcels.length > 0 && (
              <Pressable onPress={() => { setQuery(""); pickFilter("All"); }}
                accessibilityRole="button" accessibilityLabel="Show all parcels"
                style={({ pressed }) => [s.emptyBtn, pressed && s.pressed]}>
                <Text style={s.emptyBtnT}>Show all parcels</Text>
              </Pressable>)}
            {parcels.length === 0 && (
              <Pressable onPress={() => router.push("/add")}
                accessibilityRole="button" accessibilityLabel="Add your first parcel"
                style={({ pressed }) => [s.emptyBtn, pressed && s.pressed]}>
                <Ionicons name="add" size={18} color={colors.onAccent} />
                <Text style={s.emptyBtnT}>Add parcel</Text>
              </Pressable>)}
          </View>
        )}
        renderItem={({ item: p }) => (
          <ParcelCard p={p} s={s} colors={colors} scheme={scheme}
            aiAgg={aiAgg} selectMode={selectMode} checked={selected.has(p.id)}
            onPress={selectMode ? () => toggleSelect(p.id) : openParcel}
            onMenu={selectMode ? () => toggleSelect(p.id) : parcelMenu} />
        )}
      />
      {selectMode && selected.size > 0 && (
        <View style={s.bulkBar}>
          {([["Delivered", "checkmark-done-outline", "delivered"],
             ["Share", "share-social-outline", "share"],
             ["Delete", "trash-outline", "delete"]] as const).map(([label, icon, action]) => (
            <Pressable key={action} accessibilityRole="button"
              accessibilityLabel={`${label} selected parcels`}
              onPress={() => bulk(action)}
              style={({ pressed }) => [s.bulkBtn, pressed && s.pressed]}>
              <Ionicons name={icon} size={17}
                color={action === "delete" ? colors.danger : colors.accentIcon} />
              <Text style={[s.selectBtnT,
                action === "delete" && { color: colors.danger }]}>{label}</Text>
            </Pressable>
          ))}
        </View>)}
      <FloatingNotice text={undo?.label ?? ""} actionLabel="Undo"
        onAction={undoDelete} onClose={() => setUndo(null)} />
      <Modal visible={!!menuParcel} transparent animationType="slide"
        onRequestClose={() => setMenuParcel(null)}>
        <Pressable style={s.backdrop} onPress={() => setMenuParcel(null)}>
          <Pressable style={s.sheet} onPress={() => {}}>
            {!!menuParcel && (<>
              <Text style={s.sheetTitle} numberOfLines={2}>{menuParcel.item}</Text>
              <Text style={s.sheetSub}>{menuParcel.courier} · {menuParcel.trackingId} · {STATUS_LABEL[menuParcel.status]}</Text>
              {([
                ["Open parcel", "cube-outline", () => openParcel(menuParcel)],
                ...(menuParcel.manualDelivered
                  ? [["Undo delivered", "arrow-undo-outline",
                      () => persistParcel(undoManualDelivered(menuParcel))] as const]
                  : menuParcel.status !== "delivered"
                    ? [["Mark as delivered", "checkmark-done-outline",
                        () => persistParcel(markDelivered(menuParcel))] as const]
                    : []),
                ["Share tracking link", "share-social-outline", async () => {
                  await Share.share({ title: "Dacovo parcel",
                    message: `${menuParcel.item} (${menuParcel.courier}) — ${STATUS_LABEL[menuParcel.status]}\n${shareLink(menuParcel)}` }).catch(() => {});
                }],
                ["Delete order", "trash-outline",
                  () => confirmDelete(menuParcel)],
              ] as const).map(([label, icon, fn]) => (
                <Pressable key={label} accessibilityRole="button"
                  accessibilityLabel={label}
                  onPress={() => { setMenuParcel(null); fn(); }}
                  style={({ pressed }) => [s.sheetRow, pressed && s.pressed]}>
                  <Ionicons name={icon} size={20}
                    color={label === "Delete order" ? colors.danger : colors.accentIcon} />
                  <Text style={[s.sheetRowT,
                    label === "Delete order" && { color: colors.danger }]}>{label}</Text>
                </Pressable>))}
              <Pressable accessibilityRole="button" accessibilityLabel="Cancel"
                onPress={() => setMenuParcel(null)}
                style={({ pressed }) => [s.sheetRow, pressed && s.pressed]}>
                <Ionicons name="close-outline" size={20} color={colors.textMuted} />
                <Text style={s.sheetRowT}>Cancel</Text>
              </Pressable>
            </>)}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}


type Styles = ReturnType<typeof makeStyles>;
const ParcelCard = memo(function ParcelCard({ p, s, colors, scheme, aiAgg, onPress, onMenu, selectMode, checked }: {
  p: Parcel; s: Styles; colors: ThemeColors; scheme: "light" | "dark";
  aiAgg: AiAggregates; selectMode?: boolean; checked?: boolean;
  onPress: (p: Parcel) => void; onMenu: (p: Parcel) => void;
}) {
  const origin = findCity(p.originCity), dest = findCity(p.destinationCity);
  const ai = predictDelivery(p, aiAgg,
    origin && dest ? distanceKm(origin, dest) : null);
  const sc = statusColor(p.status, scheme, colors.accent, colors.accentIcon);
  return (
    <Pressable onPress={() => onPress(p)} onLongPress={() => onMenu(p)}
      accessibilityRole="button" accessibilityLabel={`${p.item}, ${STATUS_LABEL[p.status]}, ${etaFor(p)}`}
      accessibilityState={selectMode ? { checked: !!checked } : undefined}
      style={({ pressed }) => [s.card, checked && { borderColor: colors.accent, borderWidth: 2 },
        pressed && s.cardPressed]}>
      <View style={s.cardTop}>
        {selectMode && (
          <Ionicons name={checked ? "checkmark-circle" : "ellipse-outline"}
            size={26} color={checked ? colors.accentIcon : colors.placeholder} />)}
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
          <Pressable onPress={(e) => { e.stopPropagation?.(); onMenu(p); }} hitSlop={8}
            accessibilityRole="button"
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
  stats: { flexDirection: "row", gap: 8, marginBottom: 16 },
  stat: { flex: 1, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12, gap: 2,
    ...CARD_SHADOW },
  statTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  statN: { color: c.text, fontSize: 20, fontWeight: "800" },
  statL: { color: c.textMuted, fontSize: 12, fontWeight: "600" },
  filterScroll: { marginBottom: 8 },
  selectBar: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  selectT: { flex: 1, color: c.text, fontSize: 16, fontWeight: "800" },
  selectBtn: { flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 999, paddingHorizontal: 13, minHeight: 44, justifyContent: "center" },
  selectBtnT: { color: c.text, fontSize: 13, fontWeight: "700" },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 14, paddingLeft: 14, marginBottom: 12, minHeight: 50 },
  searchInput: { flex: 1, color: c.text, fontSize: 15, paddingVertical: 12 },
  bulkBar: { position: "absolute", left: 16, right: 16, bottom: 96,
    flexDirection: "row", gap: 8, zIndex: 55, maxWidth: 560,
    alignSelf: "center", width: "100%" as never,
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.borderStrong,
    borderRadius: 18, padding: 8,
    shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 }, elevation: 12 },
  // Sheet floats ABOVE the fixed dock (dock 60 + bottom offset + gap)
  // so Cancel is never overlapped; zIndex/elevation over dock z50.
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end", paddingHorizontal: 16,
    paddingBottom: 104, zIndex: 100, elevation: 100 },
  // Opaque solid sheet: no liquid glass / translucency, no text
  // selection or long-press callout (web + iOS Safari/PWA).
  sheet: { backgroundColor: c.solidSurface, borderRadius: 24,
    borderWidth: 1, borderColor: c.border,
    padding: 20, paddingBottom: 12,
    width: "100%", maxWidth: 640, alignSelf: "center",
    zIndex: 101, elevation: 101,
    userSelect: "none" as never,
    WebkitUserSelect: "none" as never,
    WebkitTouchCallout: "none" } as never,
  sheetTitle: { color: c.text, fontWeight: "800", fontSize: 17,
    userSelect: "none" as never },
  sheetSub: { color: c.textMuted, fontSize: 13, marginTop: 3, marginBottom: 10,
    userSelect: "none" as never },
  sheetRow: { flexDirection: "row", alignItems: "center", gap: 14,
    minHeight: 54, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border, userSelect: "none" as never,
    WebkitTouchCallout: "none" } as never,
  sheetRowT: { color: c.text, fontSize: 16, fontWeight: "700",
    userSelect: "none" as never },
  bulkBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border,
    borderRadius: 14, minHeight: 48 },
  codBanner: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: c.accent,
    borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, marginBottom: 12 },
  codT: { flex: 1, color: c.onAccent, fontWeight: "800", fontSize: 14 },
  refreshMsg: { color: c.textMuted, lineHeight: 19, marginBottom: 10 },
  row: { flexDirection: "row", flexWrap: "nowrap", gap: 8, paddingRight: 4 },
  chip: { flexShrink: 0, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 999, paddingHorizontal: 14, minHeight: 36, justifyContent: "center" },
  chipOn: { backgroundColor: c.accent, borderColor: c.accent },
  chipT: { color: c.textSecondary, fontWeight: "600", fontSize: 13 }, chipTOn: { color: c.onAccent },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  card: { flex: 1, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 20, padding: 16, gap: 14, ...CARD_SHADOW,
    userSelect: "none" as never,
    WebkitUserSelect: "none" as never,
    WebkitTouchCallout: "none" } as never,
  cardPressed: { backgroundColor: c.pressedCard, transform: [{ scale: 0.99 }] },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: { width: 52, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  thumb: { width: 52, height: 52, borderRadius: 14, backgroundColor: c.statBg,
    borderWidth: 1, borderColor: c.border },
  order: { color: c.accentIcon, marginTop: 3, fontSize: 13, fontWeight: "700" },
  item: { color: c.text, fontSize: 16, fontWeight: "700", userSelect: "none" as never },
  meta: { color: c.textMuted, marginTop: 3, fontSize: 13, userSelect: "none" as never },
  route: { color: c.textSecondary, marginTop: 4, fontSize: 13, fontWeight: "600" },
  menuBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginTop: -10, marginRight: -10 },
  status: { fontWeight: "700", textAlign: "right", fontSize: 13 },
  eta: { color: c.textMuted, textAlign: "right", marginTop: 3, fontSize: 13 },
  track: { height: 6, borderRadius: 3, backgroundColor: c.track, overflow: "hidden" },
  fill: { height: "100%", width: "100%", borderRadius: 3, transformOrigin: "0% 50%" },
  empty: { alignItems: "center", gap: 8, paddingVertical: 48, paddingHorizontal: 24 },
  emptyT: { color: c.text, fontWeight: "700", fontSize: 17 },
  emptyMeta: { textAlign: "center", lineHeight: 19 },
  emptyBtn: { flexDirection: "row", gap: 6, backgroundColor: c.accent,
    borderRadius: 14, paddingHorizontal: 18, minHeight: 48,
    alignItems: "center", justifyContent: "center", marginTop: 8 },
  emptyBtnT: { color: c.onAccent, fontWeight: "800", fontSize: 15 },
}); }
