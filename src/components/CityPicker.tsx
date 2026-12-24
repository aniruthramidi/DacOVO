import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { searchCities } from "@/lib/cities";
import { ThemeColors, useTheme } from "@/lib/theme";

export default function CityPicker({ label, value, onChange, placeholder }:
  { label: string; value: string; onChange: (city: string) => void; placeholder: string }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const results = searchCities(query, 6);
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  return (
    <View>
      <Text style={s.label}>{label}</Text>
      <Pressable style={s.field} onPress={() => setOpen((o) => !o)}>
        <Ionicons name="location-outline" size={18} color={colors.accentIcon} />
        <Text style={[s.fieldT, !value && s.dim]}>{value || placeholder}</Text>
        {!!value && (
          <Pressable hitSlop={10} onPress={() => onChange("")}>
            <Ionicons name="close-circle" size={18} color={colors.placeholder} />
          </Pressable>
        )}
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={colors.textMuted} />
      </Pressable>
      {open && (
        <View style={s.panel}>
          <TextInput style={s.search} value={query} onChangeText={setQuery} autoFocus
            placeholder="Search bigger cities…" placeholderTextColor={colors.placeholder} />
          {results.map((c) => (
            <Pressable key={c.name} style={({ pressed }) => [s.row, pressed && s.rowPressed]}
              onPress={() => { onChange(c.name); setOpen(false); setQuery(""); }}>
              <Ionicons name="pin-outline" size={16} color={value === c.name ? colors.accentIcon : colors.textMuted} />
              <Text style={s.rowT}>{c.name}</Text>
              <Text style={s.rowSub}>{c.state}</Text>
              {value === c.name && <Ionicons name="checkmark" size={18} color={colors.accentIcon} />}
            </Pressable>
          ))}
          {!results.length && <Text style={s.empty}>No matching big city yet.</Text>}
        </View>
      )}
    </View>
  );
}

function makeStyles(c: ThemeColors) { return StyleSheet.create({
  label: { color: c.textSecondary, fontWeight: "700", marginTop: 18, marginBottom: 8 },
  field: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: c.surface,
    borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 16 },
  fieldT: { flex: 1, color: c.text, fontSize: 16, fontWeight: "600" },
  dim: { color: c.placeholder, fontWeight: "400" },
  panel: { marginTop: 8, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border,
    borderRadius: 14, padding: 8 },
  search: { backgroundColor: c.surface, borderRadius: 10, color: c.text, padding: 12, fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 8 },
  rowPressed: { backgroundColor: c.pressedCard, borderRadius: 10 },
  rowT: { color: c.text, fontWeight: "700", flex: 1 },
  rowSub: { color: c.textMuted, fontSize: 13 },
  empty: { color: c.textMuted, padding: 12 },
}); }
