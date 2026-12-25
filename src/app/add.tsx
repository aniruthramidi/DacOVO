import { useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/lib/alert";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { applyShip24, COURIERS, etaFor, loadParcels, makeTimeline,
  normalizeTrackingId, Parcel, saveParcels, unblockTrackingId } from "@/lib/parcels";
import { NOT_CONFIGURED_MSG, trackingTrack } from "@/lib/backend";
import { ThemeColors, useTheme } from "@/lib/theme";
import { confidenceLabel, STRONG_CONFIDENCE, suggestCouriers } from "@/lib/courierSuggest";

export default function Add() {
  const params = useLocalSearchParams<{ trackingId?: string }>();
  const [trackingId, setTrackingId] = useState(params.trackingId ?? "");
  const [courier, setCourier] = useState("Delhivery");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [partnerSearch, setPartnerSearch] = useState("");
  // Once the user picks a partner themselves, suggestions stop overriding.
  const manualPick = useRef(false);
  const suggestions = useMemo(() => suggestCouriers(trackingId), [trackingId]);
  const topSuggestion = suggestions[0];

  useEffect(() => {
    if (!manualPick.current && topSuggestion
        && topSuggestion.confidence >= STRONG_CONFIDENCE) {
      setCourier(topSuggestion.courier);
    }
  }, [topSuggestion]);
  const [err, setErr] = useState("");
  const [existingId, setExistingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  const query = partnerSearch.trim().toLowerCase();
  const visibleCouriers = COURIERS.filter((c) =>
    !query || c.toLowerCase().includes(query));
  const visibleSuggestions = suggestions.filter((sug) =>
    !query || sug.courier.toLowerCase().includes(query));

  function pickCourier(c: string) {
    manualPick.current = true;
    setCourier(c);
    setPickerOpen(false);
  }

  async function save() {
    if (busy) return;
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{4,49}$/.test(trackingId.trim().replace(/[\s_]+/g, ""))) {
      setErr("Enter a valid tracking ID (5-50 letters/numbers)."); return;
    }
    setErr("");
    setBusy(true);
    try {
      const parcels = await loadParcels();
      const existing = parcels.find((p) =>
        normalizeTrackingId(p.trackingId) === normalizeTrackingId(trackingId));
      if (existing) {
        setExistingId(existing.id);
        setErr("This parcel is already tracked."); return;
      }
      // Everything else — order details, origin/current/delivery cities and
      // the route journey — is fetched automatically from Gmail and the
      // shipping partner. The user only gives tracking ID + partner.
      // Fetch from the shipping partner BEFORE saving/navigating, so the
      // saved parcel already carries status, cities, route and ETA.
      const parcel: Parcel = { id: Date.now().toString(),
        trackingId: trackingId.trim().toUpperCase(), courier,
        item: `${courier} parcel`,
        status: "shipped", source: "manual",
        eta: "", timeline: makeTimeline("shipped") };
      parcel.eta = etaFor(parcel);
      const live = await trackingTrack(parcel.trackingId, courier);
      const final = live.ok ? applyShip24(parcel, live.result) : parcel;
      parcels.unshift(final);
      // Manually re-adding a removed/cleared parcel unblocks it.
      await unblockTrackingId(final.trackingId);
      await saveParcels(parcels);
      if (!live.ok) {
        // Still saved — tell the user, then go back.
        Alert.alert("Parcel saved",
          `${live.notConfigured ? NOT_CONFIGURED_MSG : live.message}\n\nIt will update when the courier shares tracking.`,
          [{ text: "OK", onPress: () =>
              router.canGoBack() ? router.back() : router.navigate("/") }]);
        return;
      }
      if (router.canGoBack()) router.back(); else router.navigate("/");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.wrap}
      keyboardShouldPersistTaps="handled">
      <Text style={s.label}>Tracking ID</Text>
      <View>
        <TextInput style={[s.input, !!trackingId && { paddingRight: 52 }]}
          value={trackingId}
          onChangeText={(v) => { setTrackingId(v); setErr(""); setExistingId(null); }}
          placeholder="e.g. 2821234567890" placeholderTextColor={colors.placeholder}
          autoCapitalize="characters" autoCorrect={false} editable={!busy}
          autoFocus={!params.trackingId}
          maxLength={50} accessibilityLabel="Tracking ID"
          returnKeyType="done" onSubmitEditing={save} />
        {!!trackingId && !busy && (
          <Pressable onPress={() => { setTrackingId(""); setErr("");
              setExistingId(null); }}
            hitSlop={8} accessibilityRole="button"
            accessibilityLabel="Clear tracking ID"
            style={{ position: "absolute", right: 4, top: 0, bottom: 0,
              width: 44, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="close-circle" size={20} color={colors.textMuted} />
          </Pressable>)}
      </View>
      <Pressable style={s.scanBtn} onPress={() => router.push("/scan")}
        accessibilityRole="button" accessibilityLabel="Scan barcode or QR code">
        <Ionicons name="barcode-outline" size={20} color={colors.accentIcon} />
        <Text style={s.scanT}>Scan barcode / QR</Text>
      </Pressable>
      <Text style={s.label}>Shipping partner</Text>
      <Pressable style={s.dropdown} disabled={busy} onPress={() => { setPartnerSearch(""); setPickerOpen(true); }}
        accessibilityRole="button" accessibilityLabel={`Shipping partner, ${courier}`}>
        <Text style={s.dropdownT}>{courier}</Text>
        <Ionicons name="chevron-down" size={20} color={colors.textMuted} />
      </Pressable>
      {!!topSuggestion && (
        <Pressable accessibilityRole="button"
          accessibilityLabel={topSuggestion.courier === courier
            ? `Suggested partner ${topSuggestion.courier}. Tap to change partner`
            : `Use suggested partner ${topSuggestion.courier}`}
          onPress={() => topSuggestion.courier === courier
            ? setPickerOpen(true) : pickCourier(topSuggestion.courier)}
          style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={s.hint}>
            {topSuggestion.courier === courier
              ? `Looks like ${topSuggestion.courier} — ${topSuggestion.reason}. Tap to change.`
              : `This ID looks like ${topSuggestion.courier} (${topSuggestion.reason}). Tap here to switch.`}
          </Text>
        </Pressable>
      )}
      {!!err && <Text style={s.err} accessibilityLiveRegion="polite">{err}</Text>}
      {!!existingId && (
        <Pressable style={s.scanBtn}
          onPress={() => router.push(`/parcel/${existingId}`)}
          accessibilityRole="button" accessibilityLabel="Open the tracked parcel">
          <Ionicons name="cube-outline" size={20} color={colors.accentIcon} />
          <Text style={s.scanT}>Open tracked parcel</Text>
        </Pressable>)}
      <Pressable style={[s.btn, busy && { opacity: 0.7 }]} onPress={save}
        disabled={busy} accessibilityRole="button"
        accessibilityLabel="Track parcel"
        accessibilityState={{ disabled: busy, busy }}>
        {busy && <ActivityIndicator color={colors.onAccent} />}
        <Text style={s.btnT}>{busy ? `Fetching from ${courier}…` : "Track parcel"}</Text>
      </Pressable>

      <Modal visible={pickerOpen} transparent animationType="slide"
        onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setPickerOpen(false)}>
          <Pressable style={s.sheet} onPress={() => {}}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={[s.sheetTitle, { flex: 1 }]}>Shipping partner</Text>
              <Pressable onPress={() => setPickerOpen(false)} hitSlop={8}
                accessibilityRole="button" accessibilityLabel="Close partner picker"
                style={{ width: 44, height: 44, alignItems: "center",
                  justifyContent: "center" }}>
                <Ionicons name="close" size={23} color={colors.textMuted} />
              </Pressable>
            </View>
            <View style={s.searchBox}>
              <Ionicons name="search-outline" size={18} color={colors.textMuted} />
              <TextInput style={s.searchInput} value={partnerSearch}
                onChangeText={setPartnerSearch} placeholder="Search partners"
                placeholderTextColor={colors.placeholder}
                autoCorrect={false} autoCapitalize="none" />
              {!!partnerSearch && (
                <Pressable onPress={() => setPartnerSearch("")} hitSlop={12}
                  accessibilityRole="button" accessibilityLabel="Clear search">
                  <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                </Pressable>
              )}
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {!!visibleSuggestions.length && (
                <>
                  <Text style={s.sectionH}>Recommended for this ID</Text>
                  {visibleSuggestions.map((sug) => (
                    <Pressable key={sug.courier} style={s.option}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: sug.courier === courier }}
                      accessibilityLabel={sug.courier}
                      onPress={() => pickCourier(sug.courier)}>
                      <View style={{ flex: 1 }}>
                        <Text style={[s.optionT, sug.courier === courier && s.optionTOn]}>
                          {sug.courier}</Text>
                        <Text style={s.optionSub}>
                          {confidenceLabel(sug.confidence)} · {sug.reason}</Text>
                      </View>
                      {sug.courier === courier && (
                        <Ionicons name="checkmark" size={20} color={colors.accentIcon} />)}
                    </Pressable>
                  ))}
                </>
              )}
              <Text style={s.sectionH}>All shipping partners</Text>
              {visibleCouriers.map((c) => (
                <Pressable key={c} style={s.option} onPress={() => pickCourier(c)}
                  accessibilityRole="radio" accessibilityLabel={c}
                  accessibilityState={{ selected: c === courier }}>
                  <Text style={[s.optionT, c === courier && s.optionTOn]}>{c}</Text>
                  {c === courier && (
                    <Ionicons name="checkmark" size={20} color={colors.accentIcon} />)}
                </Pressable>
              ))}
              {!visibleCouriers.length && !visibleSuggestions.length && (
                <Text style={s.noResults}>No partner matches “{partnerSearch}”.</Text>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

function makeStyles(c: ThemeColors) { return StyleSheet.create({
  scroll: { flex: 1, backgroundColor: c.bg },
  wrap: { padding: 20, paddingBottom: 120, width: "100%", maxWidth: 820, alignSelf: "center" },
  label: { color: c.textSecondary, fontWeight: "700", marginTop: 18, marginBottom: 8 },
  input: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 14, color: c.text, padding: 16, fontSize: 16, minHeight: 56 },
  dropdown: { flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 14, padding: 16 },
  dropdownT: { color: c.text, fontSize: 16, fontWeight: "600" },
  err: { color: c.error, marginTop: 16, lineHeight: 20 },
  btn: { flexDirection: "row", gap: 10, backgroundColor: c.accent, borderRadius: 16, padding: 18, minHeight: 56,
    alignItems: "center", justifyContent: "center", marginTop: 28 },
  btnT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 40, maxHeight: "85%", width: "100%", maxWidth: 640, alignSelf: "center" },
  sheetTitle: { color: c.text, fontWeight: "800", fontSize: 17, marginBottom: 8 },
  option: { flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    minHeight: 52, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border },
  optionT: { color: c.textSecondary, fontSize: 16 },
  optionTOn: { color: c.text, fontWeight: "800" },
  scanBtn: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14, minHeight: 52, marginTop: 12, backgroundColor: c.surface },
  scanT: { color: c.text, fontWeight: "700" },
  hint: { color: c.accentIcon, marginTop: 8, lineHeight: 19, fontSize: 13 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border,
    borderRadius: 12, paddingHorizontal: 12, marginBottom: 8 },
  searchInput: { flex: 1, color: c.text, paddingVertical: 12, fontSize: 15 },
  sectionH: { color: c.textMuted, fontWeight: "800", fontSize: 12,
    textTransform: "uppercase", marginTop: 14, marginBottom: 4 },
  optionSub: { color: c.textMuted, fontSize: 12, marginTop: 2 },
  noResults: { color: c.textMuted, paddingVertical: 16 },
}); }
