import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { DacovoUser, loadUser } from "@/lib/auth";
import { useTheme } from "@/lib/theme";

/** Top-right account avatar: initial when signed in, person icon as guest. */
export function AccountButton() {
  const router = useRouter();
  const { colors } = useTheme();
  const [user, setUser] = useState<DacovoUser | null>(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    loadUser().then((u) => { if (live) setUser(u); });
    return () => { live = false; };
  }, []));
  const initial = (user?.name || user?.email || "").trim().charAt(0).toUpperCase();
  return (
    <Pressable onPress={() => router.navigate("/account")} hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={user ? `Account, ${user.name || user.email}` : "Sign in or sign up"}
      style={({ pressed }) => [s.wrap, pressed && { opacity: 0.65 }]}>
      <View style={[s.btn,
        { backgroundColor: user ? colors.accent : colors.surface,
          borderColor: colors.borderStrong }]}>
        {initial
          ? <Text style={[s.initial, { color: colors.onAccent }]}>{initial}</Text>
          : <Ionicons name="person" size={18} color={colors.accentIcon} />}
      </View>
    </Pressable>
  );
}
const s = StyleSheet.create({
  // Invisible padded touch area, inset clear of the screen edge;
  // the visible avatar stays 32pt inside it.
  wrap: { width: 48, height: 48, marginRight: 8, padding: 8,
    alignItems: "center", justifyContent: "center" },
  btn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1,
    alignItems: "center", justifyContent: "center" },
  initial: { fontSize: 14, fontWeight: "800" },
});
