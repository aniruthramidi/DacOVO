import { StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import { useTheme } from "@/lib/theme";

/**
 * Liquid Glass backdrop: real blur (iOS/web; Android SDK 31+ native
 * blur, translucent fallback below). Render inside a container with
 * overflow:"hidden" and a border radius; content goes after it.
 * Liquid Glass is always on — no setting.
 */
export function GlassBackdrop() {
  const { scheme } = useTheme();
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
