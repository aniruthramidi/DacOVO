import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme";

/** Visible back button on every non-home route: red-accent ring, red
 * arrow and a red dot, on a soft red wash. `colors.danger` is the
 * accessible red per theme (#FF5252 on dark/AMOLED, #C62828 on light,
 * both ≥4.5:1 on their backgrounds). Falls back Home on direct
 * entry/refresh when there is no history to go back to. */
export function BackButton() {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => router.canGoBack() ? router.back() : router.navigate("/")}
      accessibilityRole="button" accessibilityLabel="Back"
      hitSlop={8}
      style={({ pressed }) => ({
        width: 40, height: 40, borderRadius: 20, marginLeft: 4,
        alignItems: "center", justifyContent: "center",
        borderWidth: 1.5, borderColor: colors.danger,
        backgroundColor: `${colors.danger}1F`,
        opacity: pressed ? 0.65 : 1,
      })}>
      <Ionicons name="arrow-back" size={20} color={colors.danger} />
      <View style={{
        position: "absolute", top: 5, right: 6,
        width: 7, height: 7, borderRadius: 4,
        backgroundColor: colors.danger,
      }} />
    </Pressable>
  );
}
