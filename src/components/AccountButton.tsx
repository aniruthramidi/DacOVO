import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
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
    <Pressable onPress={() => router.navigate("/account")} hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={user ? `Account, ${user.name || user.email}` : "Sign in or sign up"}
      style={({ pressed }) => [s.btn,
        { backgroundColor: user ? colors.accent : colors.surface,
          borderColor: colors.border }, pressed && { opacity: 0.65 }]}>
      {initial
        ? <Text style={[s.initial, { color: colors.onAccent }]}>{initial}</Text>
        : <Ionicons name="person-outline" size={17} color={colors.accentIcon} />}
    </Pressable>
  );
}
const s = StyleSheet.create({
  btn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1,
    alignItems: "center", justifyContent: "center", marginRight: 4 },
  initial: { fontSize: 14, fontWeight: "800" },
});
