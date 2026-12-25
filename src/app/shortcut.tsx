import { useEffect } from "react";
import { Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme } from "@/lib/theme";
import { pageStyle } from "@/components/ui";

/** Siri / Google Assistant / App Shortcut entry point.
 * Examples:
 *   trackly://shortcut?action=add
 *   trackly://shortcut?action=track&trackingId=ABC12345
 *   trackly://shortcut?action=cod
 */
export default function Shortcut() {
  const router = useRouter();
  const { colors } = useTheme();
  const pg = pageStyle(colors);
  const { action, trackingId } = useLocalSearchParams<{
    action?: string; trackingId?: string;
  }>();
  useEffect(() => {
    const timer = setTimeout(() => {
      if (action === "add") router.replace("/add");
      else if (action === "cod") router.replace("/delivery");
      else if (action === "gmail") router.replace("/gmail");
      else if (action === "more") router.replace("/more");
      else if (action === "track" && trackingId) {
        router.replace((`/add?trackingId=${encodeURIComponent(trackingId)}`) as never);
      } else router.replace("/");
    }, 50);
    return () => clearTimeout(timer);
  }, [action, router, trackingId]);
  return (
    <View style={[pg.wrap, { alignItems: "center",
      justifyContent: "center", padding: 24 }]}>
      <Text style={pg.muted} accessibilityLiveRegion="polite">
        Opening Dacovo…
      </Text>
    </View>
  );
}
