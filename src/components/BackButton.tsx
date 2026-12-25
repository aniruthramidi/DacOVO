import { Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

/** Hot red for every back chevron in the app, all themes. */
export const BACK_RED = "#FF2E2E";

/** Back on every non-home route: just a plain hot-red "<" chevron —
 * no circle, pill, ring, dot or wash. The container is fully
 * transparent (no background/border/shadow) and _layout hides the
 * iOS 26 shared glass background behind it. Invisible padding keeps
 * the chevron clear of the screen edge with a 52x48 touch target.
 * Falls back Home on direct entry/refresh with no history. */
export function BackButton() {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.canGoBack() ? router.back() : router.navigate("/")}
      accessibilityRole="button" accessibilityLabel="Back"
      hitSlop={10}
      style={({ pressed }) => ({
        width: 52, height: 48, marginLeft: 12, paddingLeft: 8,
        alignItems: "flex-start", justifyContent: "center",
        backgroundColor: "transparent", borderWidth: 0,
        shadowOpacity: 0, elevation: 0,
        opacity: pressed ? 0.55 : 1,
      })}>
      <Ionicons name="chevron-back" size={30} color={BACK_RED} />
    </Pressable>
  );
}
