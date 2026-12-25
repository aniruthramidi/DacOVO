import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { City, suggestCities } from "@/lib/cities";
import { SPACING, ThemeColors, useTheme } from "@/lib/theme";

/**
 * City autocomplete: type a few letters, tap a suggestion to fill.
 * Matches name prefix/contains, old names (bang → Bengaluru), state,
 * pincode prefix and typos (hyderbad → Hyderabad). Suggestions render
 * inline under the field (no overlay), so the fixed dock and keyboard
 * are never covered; the list closes on pick or blur.
 *
 * fill="pin" is for pincode fields: typing a city name suggests
 * cities and tapping fills that city's main pincode instead.
 */
export function CityField({ label, value, onChangeText, placeholder,
  onSelect, fill = "name" }: {
  label: string; value: string; onChangeText: (v: string) => void;
  placeholder?: string; onSelect?: (city: City) => void;
  fill?: "name" | "pin";
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (blurTimer.current) clearTimeout(blurTimer.current);
  }, []);

  const query = value.trim();
  // Pure digits in a name field = user is typing a pincode; don't nag.
  const digitsOnly = /^\d+$/.test(query);
  const suggestions = focused && query.length >= 1 && dismissed !== value
    && !(digitsOnly && fill === "name")
    ? suggestCities(query, 6).filter(({ city }) =>
        fill === "pin" ? city.pin !== query
          : city.name.toLowerCase() !== query.toLowerCase())
    : [];

  const pick = (city: City) => {
    const filled = fill === "pin" ? (city.pin ?? city.name) : city.name;
    onChangeText(filled);
    onSelect?.(city);
    setDismissed(filled);
  };

  return (
    <View style={{ gap: SPACING.xs }}>
      <Text style={s.label}>{label}</Text>
      <TextInput value={value} style={s.input}
        onChangeText={(v) => { setDismissed(null); onChangeText(v); }}
        onFocus={() => {
          if (blurTimer.current) clearTimeout(blurTimer.current);
          setFocused(true);
        }}
        onBlur={() => {
          // Small delay so a tap on a suggestion lands before closing.
          blurTimer.current = setTimeout(() => setFocused(false), 180);
        }}
        placeholder={placeholder} placeholderTextColor={colors.placeholder}
        autoCorrect={false} autoCapitalize="words" returnKeyType="done"
        accessibilityLabel={label}
        accessibilityHint={fill === "pin"
          ? "Type a pincode, or a few letters of a city and choose a suggestion"
          : "Type a few letters of a city, then choose a suggestion"} />
      {suggestions.length > 0 && (
        <View style={s.list} accessibilityLiveRegion="polite">
          {suggestions.map(({ city, alias }) => (
            <Pressable key={city.name} onPress={() => pick(city)}
              accessibilityRole="button"
              accessibilityLabel={`${city.name}, ${city.state}`
                + (city.pin ? `, pincode ${city.pin}` : "")
                + (fill === "pin" ? ". Fills this pincode" : ". Fills this city")}
              style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
              <Ionicons name="location-outline" size={18}
                color={colors.accentIcon} />
              <View style={{ flex: 1 }}>
                <Text style={s.name}>{city.name}
                  {alias && alias !== city.name.toLowerCase()
                    ? <Text style={s.alias}>  ({alias})</Text> : null}
                </Text>
                <Text style={s.meta}>{city.state}
                  {city.pin ? ` · ${city.pin}` : ""}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    label: { color: c.textSecondary, fontSize: 13, fontWeight: "700" },
    input: { backgroundColor: c.surfaceAlt, borderWidth: 1,
      borderColor: c.border, borderRadius: 14,
      paddingHorizontal: SPACING.lg, paddingVertical: 13,
      color: c.text, fontSize: 15, minHeight: 50 },
    list: { backgroundColor: c.surface, borderWidth: 1,
      borderColor: c.border, borderRadius: 14, overflow: "hidden" },
    row: { flexDirection: "row", alignItems: "center", gap: SPACING.md,
      paddingHorizontal: SPACING.lg, paddingVertical: 10, minHeight: 52,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border },
    name: { color: c.text, fontSize: 15, fontWeight: "700" },
    alias: { color: c.textMuted, fontSize: 12.5, fontWeight: "400" },
    meta: { color: c.textMuted, fontSize: 12.5, marginTop: 1 },
  });
}
