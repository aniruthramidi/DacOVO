import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { COURIERS, etaFor, loadParcels, makeTimeline, Parcel, saveParcels } from "@/lib/parcels";
import CityPicker from "@/components/CityPicker";

export default function Add() {
  const [trackingId, setTrackingId] = useState("");
  const [item, setItem] = useState("");
  const [courier, setCourier] = useState("Delhivery");
  const [originCity, setOriginCity] = useState("");
  const [destinationCity, setDestinationCity] = useState("");
  const [currentCity, setCurrentCity] = useState("");
  const [err, setErr] = useState("");
  const router = useRouter();
  async function save() {
    if (trackingId.trim().length < 6) { setErr("Enter a valid tracking ID (at least 6 characters)."); return; }
    const parcels = await loadParcels();
    if (parcels.some((p) => p.trackingId === trackingId.trim().toUpperCase())) {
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
    parcels.unshift(parcel);
    await saveParcels(parcels); router.back();
  }
  return (
    <ScrollView style={s.wrap} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={s.label}>Tracking ID</Text>
      <TextInput style={s.input} value={trackingId} onChangeText={setTrackingId}
        placeholder="e.g. 2821234567890" placeholderTextColor="#5C6B7E" autoCapitalize="characters" />
      <Text style={s.label}>Item name (optional)</Text>
      <TextInput style={s.input} value={item} onChangeText={setItem}
        placeholder="e.g. Running shoes" placeholderTextColor="#5C6B7E" />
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
      <Pressable style={s.btn} onPress={save}><Text style={s.btnT}>Track parcel</Text></Pressable>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  wrap: { flex: 1, padding: 20 }, label: { color: "#C7D2E0", fontWeight: "700", marginTop: 18, marginBottom: 8 },
  input: { backgroundColor: "#141B24", borderWidth: 1, borderColor: "#26303D", borderRadius: 14,
    color: "#fff", padding: 16, fontSize: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: "#26303D", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10 },
  chipOn: { backgroundColor: "#FFB020", borderColor: "#FFB020" },
  chipT: { color: "#C7D2E0", fontWeight: "600" }, chipTOn: { color: "#111" },
  err: { color: "#FF6B6B", marginTop: 16 },
  btn: { backgroundColor: "#FFB020", borderRadius: 16, padding: 18, alignItems: "center", marginTop: 28 },
  btnT: { color: "#111", fontWeight: "800", fontSize: 16 },
});
