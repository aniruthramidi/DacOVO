import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { estimateShipping, Estimate } from "@/lib/shipping";
import { shippingEstimate } from "@/lib/backend";
import { CityField } from "@/components/CityField";
import { ThemeColors, useTheme } from "@/lib/theme";

const TYPES = [
  { id: "document", label: "Document" },
  { id: "standard", label: "Standard" },
  { id: "fragile", label: "Fragile" },
] as const;

export default function EstimateScreen() {
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [weight, setWeight] = useState("1");
  const [dims, setDims] = useState(["", "", ""]);
  const [type, setType] = useState<(typeof TYPES)[number]["id"]>("standard");
  const [cod, setCod] = useState(false);
  const [result, setResult] = useState<Estimate | null>(null);
  const [err, setErr] = useState("");
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  const [busy, setBusy] = useState(false);
  async function run() {
    const w = parseFloat(weight);
    if (!origin.trim() || !destination.trim()) { setErr("Enter from and to — pincode or city."); return; }
    if (origin.trim().toLowerCase() === destination.trim().toLowerCase()) {
      setErr("From and To are the same — pick a different destination."); return;
    }
    if (!Number.isFinite(w) || w <= 0 || w > 100) { setErr("Weight must be 0.1–100 kg."); return; }
    const [l, wd, h] = dims.map((d) => parseFloat(d) || undefined);
    if (dims.some((d) => d.trim()) && (!l || !wd || !h)) {
      setErr("Fill all three dimensions, or leave them empty."); return;
    }
    try {
      setErr(""); setBusy(true);
      const input = { origin, destination, weightKg: w,
        lengthCm: l, widthCm: wd, heightCm: h, parcelType: type, cod };
      setResult((await shippingEstimate(input)) ?? estimateShipping(input));
    } catch (e) {
      setResult(null);
      setErr(e instanceof Error ? e.message : "Could not estimate. Check the places.");
    } finally { setBusy(false); }
  }

  return (
    <ScrollView style={s.wrap} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={s.sub}>Live Shiprocket rates for pincode → pincode; city routes show a labelled estimate.</Text>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <CityField label="From" value={origin} onChangeText={(v) => { setOrigin(v); setResult(null); setErr(""); }}
            placeholder="Pincode or city" />
        </View>
        <Pressable onPress={() => { setOrigin(destination); setDestination(origin);
            setResult(null); setErr(""); }}
          accessibilityRole="button" accessibilityLabel="Swap from and to"
          hitSlop={6} style={{ marginTop: 32, width: 44, height: 44,
            alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="swap-horizontal" size={20} color={colors.accentIcon} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <CityField label="To" value={destination} onChangeText={(v) => { setDestination(v); setResult(null); setErr(""); }}
            placeholder="Pincode or city" />
        </View>
      </View>
      <Text style={s.label}>Weight (kg)</Text>
      <TextInput style={s.input} value={weight}
        onChangeText={(v) => { setWeight(v.replace(/[^0-9.]/g, ""));
          setResult(null); setErr(""); }}
        keyboardType="decimal-pad" placeholder="1" placeholderTextColor={colors.placeholder}
        accessibilityLabel="Weight in kilograms" />
      <Text style={s.label}>Size in cm — optional (L × W × H)</Text>
      <View style={s.row}>
        {["Length", "Width", "Height"].map((ph, i) => (
          <TextInput key={ph} style={[s.input, { flex: 1 }]} value={dims[i]}
            onChangeText={(v) => { setDims(dims.map((d, j) =>
              (j === i ? v.replace(/[^0-9.]/g, "") : d)));
              setResult(null); setErr(""); }}
            keyboardType="decimal-pad" placeholder={["L", "W", "H"][i]}
            placeholderTextColor={colors.placeholder} accessibilityLabel={`${ph} in centimetres`} />
        ))}
      </View>
      <Text style={s.label}>Parcel type</Text>
      <View style={s.row}>
        {TYPES.map((t) => (
          <Pressable key={t.id} onPress={() => setType(t.id)}
            style={[s.chip, type === t.id && s.chipOn]} accessibilityRole="button"
            accessibilityState={{ selected: type === t.id }}>
            <Text style={[s.chipT, type === t.id && s.chipTOn]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable style={s.codRow} onPress={() => { setCod(!cod); setResult(null); }}
        accessibilityRole="switch" accessibilityState={{ checked: cod }}
        accessibilityLabel="Cash on delivery">
        <Text style={s.codT}>Cash on delivery (COD)</Text>
        <Switch value={cod} onValueChange={(v) => { setCod(v); setResult(null); }}
          accessibilityLabel="Cash on delivery"
          trackColor={{ true: colors.accent }} />
      </Pressable>
      {!!err && <Text style={s.err} accessibilityLiveRegion="polite">{err}</Text>}
      <Pressable style={[s.btn, busy && { opacity: 0.6 }]} onPress={run}
        disabled={busy} accessibilityRole="button"
        accessibilityLabel="Estimate shipping cost"
        accessibilityState={{ disabled: busy, busy }}>
        <Text style={s.btnT}>{busy ? "Checking…" : "Check prices"}</Text>
      </Pressable>
      {!result && !err && (
        <Text style={s.note}>Enter a route and weight — live rates for
          pincode to pincode, labelled estimates for city routes.</Text>)}

      {!!result && (
        <View style={{ marginTop: 24 }}>
          <Text style={s.resultH}>
            {result.origin} → {result.destination} · {result.zone} · ~{result.distanceKm} km
          </Text>
          <Text style={s.resultSub}>
            {result.source === "live" ? "Live rates · " : "Estimate · "}
            Chargeable weight {result.chargeableWeightKg} kg
            {result.volumetricWeightKg > 0 ? ` (volumetric ${result.volumetricWeightKg} kg)` : ""}
          </Text>
          {result.results.map((r) => (
            <View key={r.courier} style={s.card}>
              <View style={{ flex: 1 }}>
                <Text style={s.courier}>{r.courier}</Text>
                <Text style={s.days}>{r.daysLow}–{r.daysHigh} days</Text>
                <View style={s.badges}>
                  {r.cheapest && <Text style={s.badge}>Cheapest</Text>}
                  {r.fastest && <Text style={s.badge}>Fastest</Text>}
                </View>
              </View>
              <Text style={s.price}>{r.priceLow === r.priceHigh ? `₹${r.priceLow}` : `₹${r.priceLow}–₹${r.priceHigh}`}</Text>
            </View>
          ))}
          <Text style={s.note}>{result.note}</Text>
        </View>
      )}
    </ScrollView>
  );
}

function makeStyles(c: ThemeColors) { return StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg },
  content: { padding: 20, paddingBottom: 128, width: "100%", maxWidth: 820, alignSelf: "center" },
  sub: { color: c.textMuted, fontSize: 14 },
  row: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  label: { color: c.textSecondary, fontWeight: "700", marginTop: 18, marginBottom: 8 },
  input: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    borderRadius: 14, color: c.text, padding: 16, fontSize: 16, minHeight: 56 },
  chip: { flex: 1, borderWidth: 1, borderColor: c.border, borderRadius: 999,
    minHeight: 44, justifyContent: "center", alignItems: "center", backgroundColor: c.surface },
  chipOn: { backgroundColor: c.accent, borderColor: c.accent },
  chipT: { color: c.textSecondary, fontWeight: "700" },
  chipTOn: { color: c.onAccent },
  codRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 22, minHeight: 48 },
  codT: { color: c.text, fontSize: 16, fontWeight: "600" },
  err: { color: c.error, marginTop: 16, lineHeight: 20 },
  btn: { backgroundColor: c.accent, borderRadius: 16, padding: 18, minHeight: 56, justifyContent: "center",
    alignItems: "center", marginTop: 28 },
  btnT: { color: c.onAccent, fontWeight: "800", fontSize: 16 },
  resultH: { color: c.text, fontWeight: "800", fontSize: 16 },
  resultSub: { color: c.textMuted, marginTop: 4, marginBottom: 12 },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: c.surface,
    borderWidth: 1, borderColor: c.border, borderRadius: 16, padding: 16, marginBottom: 10 },
  courier: { color: c.text, fontWeight: "800", fontSize: 16 },
  days: { color: c.textMuted, marginTop: 2 },
  badges: { flexDirection: "row", gap: 6, marginTop: 6 },
  badge: { color: c.onAccent, backgroundColor: c.accent, fontSize: 11, fontWeight: "800",
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  price: { color: c.text, fontWeight: "800", fontSize: 17 },
  note: { color: c.textMuted, fontSize: 12, lineHeight: 17, marginTop: 8 },
}); }
