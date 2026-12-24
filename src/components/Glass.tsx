import { Platform, StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import { useTheme } from "@/lib/theme";

/**
 * Liquid Glass backdrop: real blur on iOS, translucent surface only on
 * Android (live blur there costs frames; the theme already makes
 * surfaces translucent). Render inside a container with
 * overflow:"hidden" and a border radius; content goes after it.
 */
export function GlassBackdrop() {
  const { glass, scheme } = useTheme();
  if (!glass) return null;
  if (Platform.OS !== "ios") {
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill,
      { backgroundColor: scheme === "dark"
          ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.25)" }]} />;
  }
  return (
    <BlurView pointerEvents="none" intensity={55}
      tint={scheme === "dark" ? "dark" : "light"}
      style={StyleSheet.absoluteFill} />
  );
}
