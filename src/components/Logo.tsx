import Svg, { Path, Polygon } from "react-native-svg";
import { View } from "react-native";

/** Original Dacovo logo, flat SVG (not a 3D model): cyan cube parcel
 * on a black rounded square — same mark as the app icon. */
export function DacovoLogo({ size = 46, accent = "#00E5FF" }: { size?: number; accent?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3,
      backgroundColor: "#000000", alignItems: "center", justifyContent: "center",
      borderWidth: 1, borderColor: "#262626" }} accessibilityLabel="Dacovo logo">
      <Svg width={size * 0.72} height={size * 0.72} viewBox="0 0 100 100">
        {/* flat isometric cube: top / left / right faces */}
        <Polygon points="50,8 88,29 50,50 12,29" fill={accent} />
        <Polygon points="12,29 50,50 50,92 12,71" fill={accent} opacity={0.72} />
        <Polygon points="88,29 50,50 50,92 88,71" fill={accent} opacity={0.45} />
        {/* parcel tape cross */}
        <Path d="M50 8 L50 50 M12 29 L88 29" stroke="#000000" strokeWidth={4} opacity={0.55} />
        <Path d="M50 50 L50 92" stroke="#000000" strokeWidth={4} opacity={0.4} />
      </Svg>
    </View>
  );
}
