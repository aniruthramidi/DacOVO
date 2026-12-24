import { useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/lib/alert";
import { Animated, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { applyShip24, blockTrackingIds, etaFor, loadParcels, markDelivered, Parcel,
  routeSummary, saveParcels, statusColor, STATUS_LABEL, STATUS_PROGRESS,
  undoManualDelivered } from "@/lib/parcels";
import { NOT_CONFIGURED_MSG, trackingRefresh } from "@/lib/backend";
import { distanceKm, findCity } from "@/lib/cities";
import { predictDelivery, type AiAggregates } from "@/lib/tracklyAi";
import { learnAndLoadAggregates } from "@/lib/tracklyAiStore";
import { ThemeColors, useTheme } from "@/lib/theme";

export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<Parcel | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [liveMsg, setLiveMsg] = useState("");
  const [aiAgg, setAiAgg] = useState<AiAggregates>({});
  const router = useRouter();
  const { colors, scheme } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [anim] = useState(() => new Animated.Value(0));
  const autoRefreshed = useRef<string | null>(null);
  useEffect(() => {
    loadParcels().then(async (all) => {
      learnAndLoadAggregates(all).then(setAiAgg).catch(() => {});
      const found = all.find((x) => x.id === id) ?? null;
      setP(found);
      // Auto-fetch origin/current/destination from the shipping partner.
      // Missing cities always refetch on open, even if recently updated.
      const citiesMissing = !!found && (!found.originCity || !found.currentCity
        || !found.routePoints?.length);
      if (found && autoRefreshed.current !== found.id
          && (citiesMissing || found.status !== "delivered")) {
        autoRefreshed.current = found.id;
        const live = await trackingRefresh(found.trackingId, found.courier);
        if (live.ok) {
          const updated = applyShip24(found, live.result);
          const latest = await loadParcels();
          await saveParcels(latest.map((x) => (x.id === id ? updated : x)));
          setP(updated);
        }
      }
    });
  }, [id]);
  useEffect(() => {
    if (p) Animated.timing(anim, { toValue: STATUS_PROGRESS[p.status],
      duration: 500, useNativeDriver: true }).start();
  }, [anim, p]);
  if (!p) return (
    <View style={[s.wrap, { padding: 20, gap: 16 }]}>
      <Text style={s.sub}>This parcel is no longer on this device.</Text>
      <Pressable onPress={() => router.back()} accessibilityRole="button"
        accessibilityLabel="Back to parcels">
        <Text style={s.note}>← Back to parcels</Text>
      </Pressable>
    </View>);
  async function refresh() {
    if (!p) return;
    setRefreshing(true); setLiveMsg("");
    const live = await trackingRefresh(p.trackingId, p.courier);
    setRefreshing(false);
    if (live.ok) {
      const updated = applyShip24(p, live.result);
      const all = await loadParcels();
      await saveParcels(all.map((x) => (x.id === id ? updated : x)));
      setP(updated);
      setLiveMsg(live.result.note ?? "Live status updated from the courier.");
    } else {
      setLiveMsg(live.notConfigured ? NOT_CONFIGURED_MSG : live.message);
    }
  }
  async function persist(updated: Parcel) {
    const all = await loadParcels();
    await saveParcels(all.map((x) => (x.id === id ? updated : x)));
    setP(updated);
  }
  async function toggleDelivered() {
    if (!p) return;
    await persist(p.manualDelivered ? undoManualDelivered(p) : markDelivered(p));
  }
  function confirmDelete() {
    if (!p) return;
    Alert.alert("Delete this order?",
      `${p.item} (${p.trackingId}) will be removed and will not be re-added from Gmail.`,
      [{ text: "Cancel", style: "cancel" },
       { text: "Delete order", style: "destructive", onPress: async () => {
          const all = await loadParcels();
          // Block the tracking ID so Gmail sync does not re-import it.
          await blockTrackingIds([p.trackingId]);
          await saveParcels(all.filter((x) => x.id !== id));
          router.back();
        } }]);
  }
  // Stored parcels may have live events but no parsed cities (facility
  // strings like "Mumbai_Nerul_C (Maharashtra)") — derive for display.
  const eventCities = (p.liveEvents ?? [])
    .map((e) => findCity(e.detail)).filter(Boolean);
  const origin = findCity(p.originCity)
    ?? findCity(p.routePoints?.[0]?.city) ?? eventCities[eventCities.length - 1];
  const current = findCity(p.currentCity)
    ?? findCity(p.routePoints?.[p.routePoints.length - 1]?.city) ?? eventCities[0];
  const dest = findCity(p.destinationCity);
  const km = origin && dest && origin.name !== dest.name
    ? distanceKm(origin, dest) : null;
  const display: Parcel = { ...p, originCity: origin?.name ?? p.originCity,
    currentCity: current?.name ?? p.currentCity };
  return (
    <ScrollView style={s.wrap} contentContainerStyle={{ padding: 20, paddingBottom: 64, width: "100%", maxWidth: 820, alignSelf: "center" }}>
      <View style={s.headerRow}>
        {!!p.productImageUrl && (
          <Image source={{ uri: p.productImageUrl }} style={s.headerThumb}
            resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
        )}
        <View style={{ flex: 1 }}>
          <Text style={s.item}>{p.item}</Text>
          <Text style={s.sub}>{p.courier} · {p.trackingId}</Text>
          {!!p.store && <Text style={s.storeLine}>{p.store}
            {p.orderId ? ` · Order #${p.orderId}` : ""}</Text>}
        </View>
      </View>
      <View style={s.statusRow}>
        <Text style={[s.status, { color: statusColor(p.status, scheme, colors.accent, colors.accentIcon) }]}>{STATUS_LABEL[p.status]}</Text>
        <Text style={s.eta}><Ionicons name="time-outline" size={14} color={colors.textMuted} /> {etaFor(display)}</Text>
      </View>
      <View style={s.track}>
        <Animated.View style={[s.fill, { backgroundColor: statusColor(p.status, scheme, colors.accent, colors.accentIcon),
          transform: [{ scaleX: anim }] }]} />
      </View>

      <View style={s.routeCard}>
        <Ionicons name="navigate-outline" size={20} color={colors.accentIcon} />
        <View style={{ flex: 1 }}>
          <Text style={s.routeT}>{routeSummary(display) ?? "Route updating from courier"}</Text>
          <Text style={s.sub}>Origin: {origin?.name ?? "updating from courier"}</Text>
          <Text style={s.sub}>
            {current ? `Currently in ${current.name}` : "Current city: updating from courier"}
            {km ? ` · ${km} km total` : ""}
          </Text>
          <Text style={s.sub}>Destination: {dest?.name ?? p.destinationCity ?? "courier will update"}</Text>
        </View>
      </View>

      {!!p.routePoints?.length && (
        <>
          <Text style={s.section}>Route</Text>
          <View style={s.card}>
            {p.routePoints.map((pt, i) => (
              <View key={`${pt.city}-${i}`} style={s.step}>
                <View style={[s.dot, s.dotOn]}>
                  <Ionicons name={i === p.routePoints!.length - 1 ? "location" : "checkmark"}
                    size={10} color={colors.onAccent} />
                </View>
                {i < p.routePoints!.length - 1 && <View style={[s.line, s.lineOn]} />}
                <View style={{ flex: 1, paddingBottom: 22 }}>
                  <Text style={s.stepT}>{pt.city}
                    {i === 0 ? " · Shipment created" : ""}
                    {i === p.routePoints!.length - 1 && p.status !== "delivered" ? " · Current" : ""}</Text>
                  {!!(pt.status || pt.datetime) && (
                    <Text style={s.sub}>{[pt.status, pt.datetime
                      ? new Date(pt.datetime).toLocaleString("en-IN",
                          { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
                      : null].filter(Boolean).join(" · ")}</Text>
                  )}
                </View>
              </View>))}
          </View>
        </>
      )}

      {(() => {
        const ai = predictDelivery(display, aiAgg, km);
        if (!ai) return null;
        return (
          <View style={s.routeCard}>
            <Ionicons name="sparkles-outline" size={20}
              color={colors.accentIcon} />
            <View style={{ flex: 1 }}>
              <Text style={s.routeT}>
                Trackly AI: likely {ai.windowLabel} · delay risk {ai.delayRisk}
              </Text>
              <Text style={s.sub}>
                Based on {ai.basis}. On-device estimate, not a guarantee.
              </Text>
            </View>
          </View>
        );
      })()}

      <OrderDetails parcel={p} styles={s} colors={colors} />

      <Pressable style={({ pressed }) => [s.refresh, pressed && { opacity: 0.7 }]}
        onPress={refresh} disabled={refreshing}>
        <Ionicons name="refresh" size={18} color={colors.onAccent} />
        <Text style={s.refreshT}>{refreshing ? "Refreshing…" : "Refresh live status"}</Text>
      </Pressable>
      {!!liveMsg && <Text style={s.note} accessibilityLiveRegion="polite">{liveMsg}</Text>}
      {!!p.liveEvents?.length && (
        <>
          <Text style={s.section}>Live updates</Text>
          <View style={s.card}>
            {p.liveEvents.map((e, i) => (
              <View key={`${e.status}-${i}`} style={{ paddingBottom: i < p.liveEvents!.length - 1 ? 16 : 0 }}>
                <Text style={s.stepT}>{e.status}</Text>
                {!!e.detail && <Text style={s.sub}>{e.detail}</Text>}
              </View>))}
          </View>
        </>
      )}
      <Text style={s.section}>Journey</Text>
      <View style={s.card}>
        {p.timeline.map((t, i) => (
          <View key={t.label} style={s.step}>
            <View style={[s.dot, t.done && s.dotOn]}>
              {t.done && <Ionicons name="checkmark" size={10} color={colors.onAccent} />}
            </View>
            {i < p.timeline.length - 1 && <View style={[s.line, t.done && s.lineOn]} />}
            <View style={{ flex: 1, paddingBottom: 26 }}>
              <Text style={[s.stepT, !t.done && s.dim]}>{t.label}</Text>
              <Text style={s.sub}>{t.detail}</Text>
            </View>
          </View>))}
      </View>
      <View style={s.actions}>
        {p.status !== "delivered" || p.manualDelivered ? (
          <Pressable style={({ pressed }) => [s.deliveredBtn, pressed && { opacity: 0.7 }]}
            onPress={toggleDelivered}>
            <Ionicons name={p.manualDelivered ? "arrow-undo" : "checkmark-done"}
              size={18} color={colors.onAccent} />
            <Text style={s.deliveredT}>
              {p.manualDelivered ? "Undo delivered" : "Mark as delivered"}</Text>
          </Pressable>
        ) : null}
        <Pressable style={({ pressed }) => [s.remove, pressed && { opacity: 0.7 }]}
          onPress={confirmDelete}>
          <Ionicons name="trash-outline" size={18} color={colors.danger} />
          <Text style={s.removeT}>Delete order</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
function OrderDetails({ parcel: p, styles: s, colors }: {
  parcel: Parcel; styles: ReturnType<typeof makeStyles>; colors: ThemeColors;
}) {
  const emailWhen = p.emailDate
    ? new Date(p.emailDate).toLocaleString("en-IN",
        { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
    : undefined;
  const rows: [string, string | undefined][] = [
    ["Item", p.item],
    ["Store", p.store],
    ["Order ID", p.orderId],
    ["Seller", p.seller],
    ["Quantity", p.quantity ? String(p.quantity) : undefined],
    ["Order amount", p.amount],
    ["Cash on delivery", p.codAmount ? `${p.codAmount} to pay at delivery` : undefined],
    ["Expected delivery", p.expectedDelivery],
    ["Courier", p.courier],
    ["Tracking ID", p.trackingId],
    ["From email", p.emailSubject],
    ["Email received", emailWhen && !emailWhen.includes("Invalid") ? emailWhen : p.emailDate],
  ];
  const shown = rows.filter(([, value]) => !!value);
  if (shown.length <= 3 && !p.productImageUrl) return null;
  return (
    <>
      <Text style={s.section}>Order details</Text>
      <View style={s.card}>
        {!!p.productImageUrl && (
          <Image source={{ uri: p.productImageUrl }} style={s.orderImage}
            resizeMode="contain" />
        )}
        {shown.map(([label, value], i) => (
          <View key={label} style={[s.detailRow,
            i < shown.length - 1 && s.detailRowBorder]}>
            <Text style={s.detailLabel}>{label}</Text>
            <Text style={s.detailValue}>{value}</Text>
          </View>
        ))}
        <Text style={[s.sub, { marginTop: 12 }]}>
          <Ionicons name="mail-outline" size={13} color={colors.textMuted} />
          {" "}{p.source === "email"
            ? "Recognised from your shipping email."
            : "Added manually."}
        </Text>
      </View>
    </>
  );
}

function makeStyles(c: ThemeColors) { return StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg }, item: { color: c.text, fontSize: 26, fontWeight: "800" },
  headerRow: { flexDirection: "row", gap: 14, alignItems: "center" },
  headerThumb: { width: 72, height: 72, borderRadius: 18, backgroundColor: c.statBg,
    borderWidth: 1, borderColor: c.border },
  storeLine: { color: c.accentIcon, fontWeight: "700", marginTop: 4 },
  orderImage: { width: "100%", height: 180, borderRadius: 14, marginBottom: 8,
    backgroundColor: c.statBg },
  detailRow: { flexDirection: "row", gap: 16, paddingVertical: 10 },
  detailRowBorder: { borderBottomWidth: 1, borderBottomColor: c.border },
  detailLabel: { color: c.textMuted, fontWeight: "600", width: 128 },
  detailValue: { color: c.text, fontWeight: "700", flex: 1 },
  sub: { color: c.textMuted, marginTop: 4 },
  statusRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 16 },
  status: { fontWeight: "800", fontSize: 17 }, eta: { color: c.textMuted, fontWeight: "600" },
  track: { height: 8, borderRadius: 4, backgroundColor: c.track, overflow: "hidden", marginTop: 12 },
  fill: { height: "100%", width: "100%", borderRadius: 4, transformOrigin: "0% 50%" },
  routeCard: { flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: c.surface,
    borderWidth: 1, borderColor: c.border, borderRadius: 18, padding: 16, marginTop: 20 },
  routeT: { color: c.text, fontWeight: "800", fontSize: 16 },
  section: { color: c.text, fontWeight: "800", fontSize: 18, marginTop: 24, marginBottom: 12 },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 20, padding: 20 },
  step: { flexDirection: "row", gap: 14 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: c.borderStrong,
    alignItems: "center", justifyContent: "center", marginTop: 1, zIndex: 1, backgroundColor: c.surface },
  dotOn: { backgroundColor: c.accent, borderColor: c.accent },
  line: { position: "absolute", left: 9, top: 24, bottom: 0, width: 2, backgroundColor: c.border },
  lineOn: { backgroundColor: c.accent }, stepT: { color: c.text, fontWeight: "700", fontSize: 16 },
  dim: { color: c.placeholder }, note: { color: c.textMuted, marginTop: 16, lineHeight: 20 },
  refresh: { flexDirection: "row", gap: 8, backgroundColor: c.accent, borderRadius: 16,
    padding: 16, alignItems: "center", justifyContent: "center", marginTop: 20 },
  refreshT: { color: c.onAccent, fontWeight: "800" },
  actions: { gap: 12, marginTop: 24 },
  deliveredBtn: { flexDirection: "row", gap: 8, backgroundColor: c.accent, borderRadius: 16,
    padding: 16, alignItems: "center", justifyContent: "center" },
  deliveredT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
  remove: { flexDirection: "row", gap: 8, borderWidth: 1, borderColor: c.dangerBorder,
    backgroundColor: c.surface, borderRadius: 16, padding: 16, alignItems: "center",
    justifyContent: "center" },
  removeT: { color: c.danger, fontWeight: "700" },
}); }
