import { useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/lib/alert";
import { Animated, Image, Platform, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { applyShip24, blockTrackingIds, etaFor, loadParcels, markDelivered, Parcel,
  saveParcels, statusColor, STATUS_LABEL, STATUS_PROGRESS,
  undoManualDelivered } from "@/lib/parcels";
import { shareLink, SHARE_LINK_WARNING } from "@/lib/features";
import { NOT_CONFIGURED_MSG, trackingRefresh } from "@/lib/backend";
import { distanceKm, findCity } from "@/lib/cities";
import { predictDelivery, type AiAggregates } from "@/lib/tracklyAi";
import { learnAndLoadAggregates } from "@/lib/tracklyAiStore";
import { ThemeColors, useTheme } from "@/lib/theme";
import ParcelMap from "@/components/ParcelMap";
import { V14ParcelTools } from "@/components/V14ParcelTools";


/** Plain-language headline for where the parcel is right now. */
function headline(p: Parcel, currentCity?: string): string {
  if (p.status === "delivered") return "Delivered";
  if (p.status === "out_for_delivery") return "Out for delivery today";
  if (p.status === "exception") return "Needs attention";
  if (p.status === "ordered") return "Order placed — waiting for pickup";
  return currentCity ? `On its way · in ${currentCity}` : "On its way";
}

function relativeAgo(iso?: string): string | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  const mins = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** Days since the first courier scan (or shipping email). */
function transitDays(p: Parcel): number | null {
  const first = p.routePoints?.find((pt) => pt.datetime)?.datetime
    ?? p.emailDate;
  if (!first) return null;
  const then = new Date(first).getTime();
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.floor((Date.now() - then) / 86400000));
}

const STAGES = ["Ordered", "Shipped", "Out for delivery", "Delivered"];

export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<Parcel | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [autoChecking, setAutoChecking] = useState(false);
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
      setP(found); setLoaded(true);
      // Auto-fetch origin/current/destination from the shipping partner.
      // Missing cities always refetch on open, even if recently updated.
      const citiesMissing = !!found && (!found.originCity || !found.currentCity
        || !found.routePoints?.length);
      if (found && autoRefreshed.current !== found.id
          && (citiesMissing || found.status !== "delivered")) {
        autoRefreshed.current = found.id;
        setAutoChecking(true);
        const live = await trackingRefresh(found.trackingId, found.courier);
        setAutoChecking(false);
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
    <View style={[s.wrap, { padding: 20, paddingBottom: 128, gap: 16,
      alignItems: "center", justifyContent: "center" }]}>
      <Ionicons name={loaded ? "cube-outline" : "hourglass-outline"}
        size={40} color={colors.borderStrong} />
      <Text style={s.sub} accessibilityLiveRegion="polite">
        {loaded ? "This parcel is no longer on this device." : "Loading parcel…"}</Text>
      {loaded && (
        <Pressable onPress={() => router.canGoBack()
            ? router.back() : router.navigate("/")}
          accessibilityRole="button"
          accessibilityLabel="Back to parcels"
          style={({ pressed }) => [s.backBtn, pressed && { opacity: 0.7 }]}>
          <Ionicons name="arrow-back" size={18} color={colors.danger} />
          <Text style={s.backBtnT}>Back to parcels</Text>
        </Pressable>)}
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
          if (router.canGoBack()) router.back();
          else router.navigate("/");
        } }]);
  }

  function shareParcel() {
    if (!p) return;
    Alert.alert("Share tracking link?", SHARE_LINK_WARNING,
      [{ text: "Cancel", style: "cancel" },
       { text: "Share", onPress: () => { void doShareParcel(); } }]);
  }
  async function doShareParcel() {
    if (!p) return;
    const text = `${p.item} — ${STATUS_LABEL[p.status]}`
      + `${current ? ` · in ${current.name}` : ""}\n`
      + `${p.courier} tracking ${p.trackingId}\n${shareLink(p)}\nTracked with Dacovo`;
    try {
      if (Platform.OS === "web" && typeof navigator !== "undefined"
          && navigator.share) {
        await navigator.share({ title: "Dacovo parcel", text });
      } else if (Platform.OS === "web" && typeof navigator !== "undefined"
          && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setLiveMsg("Tracking details copied.");
      } else {
        await Share.share({ message: text });
      }
    } catch { /* user cancelled the share sheet */ }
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

  // Map stops: courier scan cities in order; fall back to the cities we
  // know so the map still shows where the parcel is.
  const mapPoints = p.routePoints?.length ? p.routePoints
    : [origin, current].filter(Boolean)
        .filter((c, i, arr) => arr.findIndex((x) => x!.name === c!.name) === i)
        .map((c) => ({ city: c!.name, lat: c!.lat, lng: c!.lng }));
  // Scan timeline, newest first: full courier events when we have them,
  // otherwise the route stops.
  const scanTimeline = p.liveEvents?.length
    ? p.liveEvents.map((e) => ({ title: e.status, detail: e.detail }))
    : [...(p.routePoints ?? [])].reverse().map((pt) => ({
        title: pt.status ?? pt.city,
        detail: [pt.location ?? pt.city, pt.datetime
          ? new Date(pt.datetime).toLocaleString("en-IN",
              { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
          : null].filter(Boolean).join(" · "),
      }));
  return (
    <ScrollView style={s.wrap}
      refreshControl={<RefreshControl refreshing={refreshing}
        onRefresh={refresh} tintColor={colors.accentIcon}
        colors={[colors.accent]} />}
      contentContainerStyle={{ padding: 20, paddingBottom: 128, width: "100%", maxWidth: 820, alignSelf: "center" }}>
      <View style={s.headerRow}>
        {!!p.productImageUrl && (
          <Image source={{ uri: p.productImageUrl }} style={s.headerThumb}
            resizeMode="cover" resizeMethod="resize" fadeDuration={0} />
        )}
        <View style={{ flex: 1 }}>
          <Text style={s.item}>{p.item}</Text>
          {!!p.store && <Text style={s.storeLine}>{p.store}
            {p.orderId ? ` · Order #${p.orderId}` : ""}</Text>}
        </View>
        <Pressable onPress={shareParcel} accessibilityRole="button"
          accessibilityLabel="Share tracking details"
          style={({ pressed }) => [s.shareBtn, pressed && { opacity: 0.7 }]}>
          <Ionicons name="share-outline" size={20} color={colors.text} />
        </Pressable>
      </View>

      <Text style={s.headline}>{headline(p, current?.name)}</Text>
      {autoChecking && (
        <Text style={s.sub} accessibilityLiveRegion="polite">
          Checking courier for updates…</Text>)}
      {!!p.liveEvents?.[0]?.status && p.status !== "delivered" && (
        <Text style={s.sub}>{p.liveEvents[0].status}</Text>
      )}
      <View style={s.track}>
        <Animated.View style={[s.fill, { backgroundColor: statusColor(p.status, scheme, colors.accent, colors.accentIcon),
          transform: [{ scaleX: anim }] }]} />
      </View>
      <View style={s.stageRow}>
        {STAGES.map((stage, i) => {
          const reached = STATUS_PROGRESS[p.status] >= [0.15, 0.5, 0.85, 1][i];
          return (
            <Text key={stage} numberOfLines={2}
              style={[s.stage, reached && s.stageOn,
              STATUS_PROGRESS[p.status] >= [0.15, 0.5, 0.85, 1][i]
                && (i === 3 || STATUS_PROGRESS[p.status]
                  < [0.15, 0.5, 0.85, 1][i + 1])
                && { color: colors.accentIcon, fontWeight: "900" },
              { textAlign: i === 0 ? "left"
                : i === STAGES.length - 1 ? "right" : "center" }]}>
              {stage}
            </Text>
          );
        })}
      </View>

      <Text style={s.routeLine}>
        {origin?.name ?? "Origin updating"}
        <Text style={{ color: colors.accentIcon }}>{"  →  "}</Text>
        {dest?.name ?? p.destinationCity ?? "destination updating"}
      </Text>
      <Text style={s.sub}>
        <Ionicons name="time-outline" size={14} color={colors.textMuted} />
        {" "}{etaFor(display)}{km ? ` · ${km} km route` : ""}
      </Text>

      {!mapPoints.length && (
        <Text style={s.mapCaption}>Map appears after the courier first
          scan city is known.</Text>)}
      {!!mapPoints.length && (
        <>
          <ParcelMap points={mapPoints} destination={dest}
            delivered={p.status === "delivered"} />
          <Text style={s.mapCaption}>
            {current
              ? `Last scanned in ${current.name}. City-level location from courier scans — not live GPS. The map moves when the courier scans it next.`
              : "City-level route from courier scans — not live GPS."}
          </Text>
        </>
      )}

      {(() => {
        const days = transitDays(p);
        const ago = relativeAgo(p.liveUpdatedAt);
        if (days === null && !ago) return null;
        return (
          <Text style={s.transitLine}>
            <Ionicons name="cube-outline" size={15} color={colors.textMuted} />
            {" "}{[
              days === null ? null
                : days === 0 ? "Shipped today"
                : `In transit ${days} ${days === 1 ? "day" : "days"}`,
              ago ? `Updated ${ago}` : null,
            ].filter(Boolean).join(" · ")}
          </Text>
        );
      })()}

      <View style={s.card}>
        {([
          ["Tracking ID", p.trackingId],
          ["Carrier", p.courier],
          ["Origin", origin?.name],
          ["Currently in", current?.name],
          ["Destination", dest?.name ?? p.destinationCity],
        ] as [string, string | undefined][]).filter(([, v]) => !!v)
          .map(([label, value], i, rows) => (
            <View key={label} style={[s.detailRow,
              i < rows.length - 1 && s.detailRowBorder]}>
              <Text style={s.detailLabel}>{label}</Text>
              <Text style={s.detailValue} selectable>{value}</Text>
              {label === "Tracking ID" && (
                <Pressable hitSlop={8} accessibilityRole="button"
                  accessibilityLabel="Copy tracking ID"
                  onPress={async () => {
                    if (Platform.OS === "web" && typeof navigator !== "undefined"
                        && navigator.clipboard) {
                      await navigator.clipboard.writeText(p.trackingId).catch(() => {});
                      setLiveMsg("Tracking ID copied.");
                    } else {
                      await Share.share({ message: p.trackingId }).catch(() => {});
                    }
                  }}
                  style={{ width: 44, height: 44, alignItems: "center",
                    justifyContent: "center", marginVertical: -8 }}>
                  <Ionicons name="copy-outline" size={18}
                    color={colors.accentIcon} />
                </Pressable>)}
            </View>
          ))}
      </View>

      {!scanTimeline.length && (<>
        <Text style={s.section}>Tracking updates</Text>
        <View style={s.card}>
          <Text style={s.sub}>No courier scans yet. Refresh below, or
            check again after the courier picks it up.</Text>
        </View>
      </>)}
      {!!scanTimeline.length && (
        <>
          <Text style={s.section}>Tracking updates</Text>
          <View style={s.card}>
            {scanTimeline.map((e, i) => (
              <View key={`${e.title}-${i}`} style={s.step}>
                <View style={[s.dot, i === 0 && s.dotOn]}>
                  {i === 0 && <Ionicons name="location" size={10}
                    color={colors.onAccent} />}
                </View>
                {i < scanTimeline.length - 1
                  && <View style={[s.line, i === 0 && s.lineOn]} />}
                <View style={{ flex: 1, paddingBottom: i < scanTimeline.length - 1 ? 22 : 0 }}>
                  <Text style={[s.stepT, i > 0 && s.dim]}>{e.title}</Text>
                  {!!e.detail && <Text style={s.sub}>{e.detail}</Text>}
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
                Dacovo AI: likely {ai.windowLabel} · delay risk {ai.delayRisk}
              </Text>
              <Text style={s.sub}>
                Based on {ai.basis}. On-device estimate, not a guarantee.
              </Text>
            </View>
          </View>
        );
      })()}

      <OrderDetails parcel={p} styles={s} colors={colors} />
      <V14ParcelTools parcel={p} onChange={persist}
        onNotice={(text) => setLiveMsg(text)} />

      <Pressable style={({ pressed }) => [s.refresh, pressed && { opacity: 0.7 },
          refreshing && { opacity: 0.6 }]}
        onPress={refresh} disabled={refreshing} accessibilityRole="button"
        accessibilityLabel="Refresh live status"
        accessibilityState={{ disabled: refreshing, busy: refreshing }}>
        <Ionicons name="refresh" size={18} color={colors.onAccent} />
        <Text style={s.refreshT}>{refreshing ? "Refreshing…" : "Refresh live status"}</Text>
      </Pressable>
      {!!liveMsg && <Text style={s.note} accessibilityLiveRegion="polite">{liveMsg}</Text>}
      <View style={s.actions}>
        {p.status !== "delivered" || p.manualDelivered ? (
          <Pressable style={({ pressed }) => [s.deliveredBtn, pressed && { opacity: 0.7 }]}
            onPress={toggleDelivered} accessibilityRole="button"
            accessibilityLabel={p.manualDelivered ? "Undo delivered" : "Mark as delivered"}>
            <Ionicons name={p.manualDelivered ? "arrow-undo" : "checkmark-done"}
              size={18} color={colors.text} />
            <Text style={[s.deliveredT, { color: colors.text }]}>
              {p.manualDelivered ? "Undo delivered" : "Mark as delivered"}</Text>
          </Pressable>
        ) : null}
        <Pressable style={({ pressed }) => [s.remove, pressed && { opacity: 0.7 }]}
          onPress={confirmDelete} accessibilityRole="button"
          accessibilityLabel="Delete order">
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
    ["Order amount", p.hidePrice ? undefined : p.amount],
    ["Cash on delivery", p.codAmount && !p.hidePrice ? `${p.codAmount} to pay at delivery` : undefined],
    ["Expected delivery", p.expectedDelivery],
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
  detailLabel: { color: c.textMuted, fontWeight: "600", width: 118, flexShrink: 0 },
  detailValue: { color: c.text, fontWeight: "700", flex: 1 },
  sub: { color: c.textMuted, marginTop: 4 },
  shareBtn: { width: 44, height: 44, borderRadius: 14, borderWidth: 1,
    borderColor: c.border, backgroundColor: c.surface, alignItems: "center",
    justifyContent: "center" },
  headline: { color: c.text, fontSize: 27, fontWeight: "800", marginTop: 22,
    lineHeight: 33 },
  stageRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
  stage: { color: c.placeholder, fontSize: 11, fontWeight: "700", flex: 1 },
  stageOn: { color: c.textMuted },
  routeLine: { color: c.text, fontSize: 17, fontWeight: "800", marginTop: 18 },
  mapCaption: { color: c.textMuted, marginTop: 10, lineHeight: 19, fontSize: 13 },
  transitLine: { color: c.textMuted, fontWeight: "600", marginTop: 16,
    marginBottom: 16 },
  status: { fontWeight: "800", fontSize: 17 }, eta: { color: c.textMuted, fontWeight: "600" },
  track: { height: 8, borderRadius: 4, backgroundColor: c.track, overflow: "hidden", marginTop: 12 },
  fill: { height: "100%", width: "100%", borderRadius: 4, transformOrigin: "0% 50%" },
  routeCard: { flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: c.surface,
    borderWidth: 1, borderColor: c.border, borderRadius: 18, padding: 16, marginTop: 20 },
  routeT: { color: c.text, fontWeight: "800", fontSize: 16 },
  section: { color: c.text, fontWeight: "800", fontSize: 18, marginTop: 24, marginBottom: 12 },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 20, padding: 20, marginTop: 4 },
  step: { flexDirection: "row", gap: 14 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: c.borderStrong,
    alignItems: "center", justifyContent: "center", marginTop: 1, zIndex: 1, backgroundColor: c.surface },
  dotOn: { backgroundColor: c.accent, borderColor: c.accent },
  line: { position: "absolute", left: 9, top: 24, bottom: 0, width: 2, backgroundColor: c.border },
  lineOn: { backgroundColor: c.accent }, stepT: { color: c.text, fontWeight: "700", fontSize: 16 },
  dim: { color: c.placeholder }, note: { color: c.textMuted, marginTop: 16, lineHeight: 20 },
  refresh: { flexDirection: "row", gap: 8, backgroundColor: c.accent, borderRadius: 16,
    padding: 16, minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 20 },
  refreshT: { color: c.onAccent, fontWeight: "800" },
  backBtn: { flexDirection: "row", gap: 8, borderWidth: 1.5,
    borderColor: c.danger, backgroundColor: `${c.danger}1F`,
    borderRadius: 16, padding: 16, minHeight: 52, alignItems: "center",
    justifyContent: "center", marginTop: 20 },
  backBtnT: { color: c.danger, fontWeight: "800" },
  actions: { gap: 12, marginTop: 24 },
  deliveredBtn: { flexDirection: "row", gap: 8, backgroundColor: c.surface,
    borderWidth: 1, borderColor: c.borderStrong, borderRadius: 16,
    padding: 16, minHeight: 52, alignItems: "center", justifyContent: "center" },
  deliveredT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
  remove: { flexDirection: "row", gap: 8, borderWidth: 1, borderColor: c.dangerBorder,
    backgroundColor: c.surface, borderRadius: 16, padding: 16, minHeight: 52, alignItems: "center",
    justifyContent: "center" },
  removeT: { color: c.danger, fontWeight: "700" },
}); }
