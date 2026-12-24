import { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { loadParcels, Parcel, STATUS_COLOR, STATUS_LABEL } from "@/lib/parcels";

const FILTERS = ["All", "Shipped", "Out for delivery", "Delivered"] as const;
export default function Home() {
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const router = useRouter();
  useFocusEffect(useCallback(() => { loadParcels().then(setParcels); }, []));
  const shown = parcels.filter((p) => filter === "All" || STATUS_LABEL[p.status] === filter);
  return (
    <View style={s.wrap}>
      <Text style={s.h}>Your parcels</Text>
      <Text style={s.sub}>{parcels.filter((p) => p.status !== "delivered").length} on the way · demo parcels are labelled</Text>
      <View style={s.row}>
        {FILTERS.map((f) => (
          <Pressable key={f} onPress={() => setFilter(f)} style={[s.chip, filter === f && s.chipOn]}>
            <Text style={[s.chipT, filter === f && s.chipTOn]}>{f}</Text>
          </Pressable>))}
      </View>
      <FlatList data={shown} keyExtractor={(p) => p.id} contentContainerStyle={{ gap: 12, paddingBottom: 120 }}
        ListEmptyComponent={<Text style={s.sub}>No parcels here yet. Add one below.</Text>}
        renderItem={({ item: p }) => (
          <Pressable style={s.card} onPress={() => router.push(`/parcel/${p.id}`)}>
            <View style={[s.dot, { backgroundColor: STATUS_COLOR[p.status] }]} />
            <View style={{ flex: 1 }}>
              <Text style={s.item}>{p.item}</Text>
              <Text style={s.meta}>{p.courier} · {p.trackingId}{p.source === "demo" ? " · DEMO" : ""}</Text>
            </View>
            <View>
              <Text style={[s.status, { color: STATUS_COLOR[p.status] }]}>{STATUS_LABEL[p.status]}</Text>
              <Text style={s.eta}>{p.eta}</Text>
            </View>
          </Pressable>)} />
      <View style={s.actions}>
        <Link href="/gmail" asChild><Pressable style={s.ghost}><Text style={s.ghostT}>Connect Gmail</Text></Pressable></Link>
        <Link href="/add" asChild><Pressable style={s.btn}><Text style={s.btnT}>+ Add parcel</Text></Pressable></Link>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  wrap: { flex: 1, padding: 20 }, h: { color: "#fff", fontSize: 30, fontWeight: "800" },
  sub: { color: "#8B9BB4", marginTop: 4, marginBottom: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  chip: { borderWidth: 1, borderColor: "#26303D", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipOn: { backgroundColor: "#FFB020", borderColor: "#FFB020" },
  chipT: { color: "#C7D2E0", fontWeight: "600" }, chipTOn: { color: "#111" },
  card: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#141B24",
    borderWidth: 1, borderColor: "#223041", borderRadius: 18, padding: 16 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  item: { color: "#fff", fontSize: 16, fontWeight: "700" },
  meta: { color: "#8B9BB4", marginTop: 3, fontSize: 13 },
  status: { fontWeight: "700", textAlign: "right" }, eta: { color: "#8B9BB4", textAlign: "right", marginTop: 3 },
  actions: { position: "absolute", left: 20, right: 20, bottom: 28, flexDirection: "row", gap: 12 },
  btn: { flex: 1, backgroundColor: "#FFB020", borderRadius: 16, padding: 16, alignItems: "center" },
  btnT: { color: "#111", fontWeight: "800", fontSize: 16 },
  ghost: { flex: 1, borderWidth: 1, borderColor: "#33465C", borderRadius: 16, padding: 16, alignItems: "center" },
  ghostT: { color: "#fff", fontWeight: "700", fontSize: 16 },
});
