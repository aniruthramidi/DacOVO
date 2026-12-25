import { StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import { useTheme } from "@/lib/theme";

/**
 * Liquid Glass backdrop: real blur (iOS/web; Android SDK 31+ native
 * blur, translucent fallback below). Render inside a container with
 * overflow:"hidden" and a border radius; content goes after it.
 * Normally follows the user's Liquid Glass setting; `force` keeps it
 * always on (the dock is always liquid glass).
 */
export function GlassBackdrop({ force = false }: { force?: boolean }) {
  const { glass, scheme } = useTheme();
  if (!glass && !force) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <BlurView intensity={60}
        tint={scheme === "dark" ? "dark" : "light"}
        blurMethod="dimezisBlurViewSdk31Plus"
        style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, {
        backgroundColor: scheme === "dark"
          ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.22)" }]} />
    </View>
  );
}
