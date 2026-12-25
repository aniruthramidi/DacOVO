import { Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme";

/** Back on every non-home route: just a plain red "<" chevron — no
 * circle, ring, dot or wash. Invisible padding keeps the chevron
 * clear of the screen edge with a 52x48 touch target. Red is
 * `colors.danger`, the accessible red per theme. Falls back Home on
 * direct entry/refresh when there is no history to go back to. */
export function BackButton() {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => router.canGoBack() ? router.back() : router.navigate("/")}
      accessibilityRole="button" accessibilityLabel="Back"
      hitSlop={10}
      style={({ pressed }) => ({
        width: 52, height: 48, marginLeft: 12, paddingLeft: 8,
        alignItems: "flex-start", justifyContent: "center",
        opacity: pressed ? 0.55 : 1,
      })}>
      <Ionicons name="chevron-back" size={30} color={colors.danger} />
    </Pressable>
  );
}
