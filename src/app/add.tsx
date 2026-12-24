import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { applyShip24, COURIERS, etaFor, loadParcels, makeTimeline,
  normalizeTrackingId, Parcel, saveParcels, unblockTrackingId } from "@/lib/parcels";
import { NOT_CONFIGURED_MSG, trackingTrack } from "@/lib/backend";
import CityPicker from "@/components/CityPicker";
import { ThemeColors, useTheme } from "@/lib/theme";

export default function Add() {
  const [trackingId, setTrackingId] = useState("");
  const [item, setItem] = useState("");
  const [courier, setCourier] = useState("Delhivery");
  const [originCity, setOriginCity] = useState("");
  const [destinationCity, setDestinationCity] = useState("");
  const [currentCity, setCurrentCity] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  async function save() {
    if (trackingId.trim().length < 6) { setErr("Enter a valid tracking ID (at least 6 characters)."); return; }
    const parcels = await loadParcels();
    if (parcels.some((p) => normalizeTrackingId(p.trackingId) === normalizeTrackingId(trackingId))) {
      setErr("This parcel is already tracked."); return;
    }
    const route = { originCity: originCity || undefined,
      destinationCity: destinationCity || undefined,
      currentCity: currentCity || originCity || undefined };
    const parcel: Parcel = { id: Date.now().toString(),
      trackingId: trackingId.trim().toUpperCase(), courier,
      item: item.trim() || `${courier} parcel`, status: "shipped", source: "manual",
      eta: "Checking…", ...route, timeline: makeTimeline("shipped", route) };
    parcel.eta = etaFor(parcel);
    setBusy(true);
    const live = await trackingTrack(parcel.trackingId, courier);
    setBusy(false);
    const final = live.ok ? applyShip24(parcel, live.result) : parcel;
    parcels.unshift(final);
    // Manually re-adding a removed/cleared parcel unblocks it.
    await unblockTrackingId(final.trackingId);
    await saveParcels(parcels);
    if (!live.ok) setErr(live.notConfigured ? NOT_CONFIGURED_MSG : live.message);
    router.back();
  }
  return (
    <ScrollView style={s.wrap} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.label}>Tracking ID</Text>
      <TextInput style={s.input} value={trackingId} onChangeText={setTrackingId}
        placeholder="e.g. 2821234567890" placeholderTextColor={colors.placeholder} autoCapitalize="characters" />
      <Text style={s.label}>Item name (optional)</Text>
      <TextInput style={s.input} value={item} onChangeText={setItem}
        placeholder="e.g. Running shoes" placeholderTextColor={colors.placeholder} />
      <Text style={s.label}>Courier</Text>
      <View style={s.grid}>
        {COURIERS.map((c) => (
          <Pressable key={c} onPress={() => setCourier(c)} style={[s.chip, courier === c && s.chipOn]}>
            <Text style={[s.chipT, courier === c && s.chipTOn]}>{c}</Text>
          </Pressable>))}
      </View>
      <CityPicker label="Shipped from (origin city)" value={originCity}
        onChange={setOriginCity} placeholder="Select origin city" />
      <CityPicker label="Delivering to (destination city)" value={destinationCity}
        onChange={setDestinationCity} placeholder="Select destination city" />
      <CityPicker label="Currently in (optional)" value={currentCity}
        onChange={setCurrentCity} placeholder="Select current city" />
      {!!err && <Text style={s.err}>{err}</Text>}
      <Text style={s.note}>Live status (ShipTrack free/no-key first, then Trace/Ship24/LastScanned) is fetched automatically through your backend.</Text>
      <Pressable style={s.btn} onPress={save} disabled={busy}>
        <Text style={s.btnT}>{busy ? "Checking live status…" : "Track parcel"}</Text></Pressable>
    </ScrollView>
  );
}
function makeStyles(c: ThemeColors) { return StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg, padding: 20 }, label: { color: c.textSecondary, fontWeight: "700", marginTop: 18, marginBottom: 8 },
  input: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14,
    color: c.text, padding: 16, fontSize: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10 },
  chipOn: { backgroundColor: c.accent, borderColor: c.accent },
  chipT: { color: c.textSecondary, fontWeight: "600" }, chipTOn: { color: c.onAccent },
  err: { color: c.danger, marginTop: 16 }, note: { color: c.textMuted, marginTop: 20, lineHeight: 20 },
  btn: { backgroundColor: c.accent, borderRadius: 16, padding: 18, alignItems: "center", marginTop: 28 },
  btnT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
}); }
