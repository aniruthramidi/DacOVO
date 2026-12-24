import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { searchCities } from "@/lib/cities";

export default function CityPicker({ label, value, onChange, placeholder }:
  { label: string; value: string; onChange: (city: string) => void; placeholder: string }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const results = searchCities(query, 6);

  return (
    <View>
      <Text style={s.label}>{label}</Text>
      <Pressable style={s.field} onPress={() => setOpen((o) => !o)}>
        <Ionicons name="location-outline" size={18} color="#FFB020" />
        <Text style={[s.fieldT, !value && s.dim]}>{value || placeholder}</Text>
        {!!value && (
          <Pressable hitSlop={10} onPress={() => onChange("")}>
            <Ionicons name="close-circle" size={18} color="#5C6B7E" />
          </Pressable>
        )}
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color="#8B9BB4" />
      </Pressable>
      {open && (
        <View style={s.panel}>
          <TextInput style={s.search} value={query} onChangeText={setQuery} autoFocus
            placeholder="Search bigger cities…" placeholderTextColor="#5C6B7E" />
          {results.map((c) => (
            <Pressable key={c.name} style={({ pressed }) => [s.row, pressed && s.rowPressed]}
              onPress={() => { onChange(c.name); setOpen(false); setQuery(""); }}>
              <Ionicons name="pin-outline" size={16} color={value === c.name ? "#FFB020" : "#8B9BB4"} />
              <Text style={s.rowT}>{c.name}</Text>
              <Text style={s.rowSub}>{c.state}</Text>
              {value === c.name && <Ionicons name="checkmark" size={18} color="#FFB020" />}
            </Pressable>
          ))}
          {!results.length && <Text style={s.empty}>No matching big city yet.</Text>}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  label: { color: "#C7D2E0", fontWeight: "700", marginTop: 18, marginBottom: 8 },
  field: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#141B24",
    borderWidth: 1, borderColor: "#26303D", borderRadius: 14, padding: 16 },
  fieldT: { flex: 1, color: "#fff", fontSize: 16, fontWeight: "600" },
  dim: { color: "#5C6B7E", fontWeight: "400" },
  panel: { marginTop: 8, backgroundColor: "#10161F", borderWidth: 1, borderColor: "#223041",
    borderRadius: 14, padding: 8 },
  search: { backgroundColor: "#141B24", borderRadius: 10, color: "#fff", padding: 12, fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 8 },
  rowPressed: { backgroundColor: "#18222E", borderRadius: 10 },
  rowT: { color: "#fff", fontWeight: "700", flex: 1 },
  rowSub: { color: "#8B9BB4", fontSize: 13 },
  empty: { color: "#8B9BB4", padding: 12 },
});
