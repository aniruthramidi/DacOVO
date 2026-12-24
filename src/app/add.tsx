import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { applyShip24, COURIERS, etaFor, loadParcels, makeTimeline,
  normalizeTrackingId, Parcel, saveParcels, unblockTrackingId } from "@/lib/parcels";
import { NOT_CONFIGURED_MSG, trackingTrack } from "@/lib/backend";
import { ThemeColors, useTheme } from "@/lib/theme";

export default function Add() {
  const [trackingId, setTrackingId] = useState("");
  const [courier, setCourier] = useState("Delhivery");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  async function save() {
    if (busy) return;
    if (trackingId.trim().length < 6) { setErr("Enter a valid tracking ID (at least 6 characters)."); return; }
    setErr("");
    setBusy(true);
    try {
      const parcels = await loadParcels();
      if (parcels.some((p) => normalizeTrackingId(p.trackingId) === normalizeTrackingId(trackingId))) {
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
        eta: "ETA updating", timeline: makeTimeline("shipped") };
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
          [{ text: "OK", onPress: () => router.back() }]);
        return;
      }
      router.back();
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.wrap}>
      <Text style={s.label}>Tracking ID</Text>
      <TextInput style={s.input} value={trackingId} onChangeText={setTrackingId}
        placeholder="e.g. 2821234567890" placeholderTextColor={colors.placeholder}
        autoCapitalize="characters" autoCorrect={false} editable={!busy} />
      <Text style={s.label}>Shipping partner</Text>
      <Pressable style={s.dropdown} disabled={busy} onPress={() => setPickerOpen(true)}
        accessibilityRole="button" accessibilityLabel={`Shipping partner, ${courier}`}>
        <Text style={s.dropdownT}>{courier}</Text>
        <Ionicons name="chevron-down" size={20} color={colors.textMuted} />
      </Pressable>
      {!!err && <Text style={s.err}>{err}</Text>}
      <Pressable style={[s.btn, busy && { opacity: 0.7 }]} onPress={save} disabled={busy}>
        {busy && <ActivityIndicator color={colors.onAccent} />}
        <Text style={s.btnT}>{busy ? `Fetching from ${courier}…` : "Track parcel"}</Text>
      </Pressable>

      <Modal visible={pickerOpen} transparent animationType="slide"
        onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setPickerOpen(false)}>
          <Pressable style={s.sheet} onPress={() => {}}>
            <Text style={s.sheetTitle}>Shipping partner</Text>
            <FlatList
              data={COURIERS}
              keyExtractor={(c) => c}
              renderItem={({ item: c }) => (
                <Pressable style={s.option}
                  onPress={() => { setCourier(c); setPickerOpen(false); }}>
                  <Text style={[s.optionT, c === courier && s.optionTOn]}>{c}</Text>
                  {c === courier && (
                    <Ionicons name="checkmark" size={20} color={colors.accentIcon} />)}
                </Pressable>
              )}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function makeStyles(c: ThemeColors) { return StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg, padding: 20 },
  label: { color: c.textSecondary, fontWeight: "700", marginTop: 18, marginBottom: 8 },
  input: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 14, color: c.text, padding: 16, fontSize: 16 },
  dropdown: { flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 14, padding: 16 },
  dropdownT: { color: c.text, fontSize: 16, fontWeight: "600" },
  err: { color: c.danger, marginTop: 16 },
  btn: { flexDirection: "row", gap: 10, backgroundColor: c.accent, borderRadius: 16, padding: 18,
    alignItems: "center", justifyContent: "center", marginTop: 28 },
  btnT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, paddingBottom: 32, maxHeight: "75%" },
  sheetTitle: { color: c.text, fontWeight: "800", fontSize: 17, marginBottom: 8 },
  option: { flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border },
  optionT: { color: c.textSecondary, fontSize: 16 },
  optionTOn: { color: c.text, fontWeight: "800" },
}); }
