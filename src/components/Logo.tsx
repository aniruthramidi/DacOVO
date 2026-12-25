import Svg, { Circle, Path, Rect } from "react-native-svg";
import { View } from "react-native";

/** Dacovo logo: white courier holding a parcel (Aniruth's mark,
 * vectorised in assets/dacovo-logo.svg / assets/icon.svg).
 * `DacovoMark` is the icon-only courier; gaps are cut in `gap`
 * so it adapts: white on dark, black on light. */
const GAPS: [number, number, number, number][] = [
  [70, 58, 2.5, 34], [34, 56, 38.5, 2.5], [34, 58, 2.5, 18],
  [47.5, 58, 2.5, 18], [34, 73.5, 16, 2.5], [72.5, 77, 27.5, 3],
];

export function DacovoMark({ size = 46, color = "#E8E6E1",
  gap = "#000000" }: { size?: number; color?: string; gap?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120"
      accessibilityLabel="Dacovo logo">
      {/* torso / shoulder */}
      <Path d="M42,84 V62 Q42,40 64,40 H78 Q100,40 100,62 V84 Z"
        fill={color} />
      {/* parcel */}
      <Rect x={12} y={58} width={58} height={42} fill={color} />
      {/* tape flap + parcel/arm separation lines */}
      {GAPS.map(([x, y, w, h]) => (
        <Rect key={`${x}-${y}`} x={x} y={y} width={w} height={h}
          fill={gap} />
      ))}
      <Rect x={47} y={87} width={43} height={20} rx={10} fill={gap} />
      {/* arm + hand under the parcel */}
      <Path d="M72,80 H100 V98 Q100,110 88,110 H60 Q50,110 50,100
        Q50,90 60,90 H72 Z" fill={color} />
      {/* head with cap line */}
      <Circle cx={66} cy={26} r={17} fill={color} />
      <Rect x={49} y={21} width={34} height={2.5} fill={gap} />
    </Svg>
  );
}

/** Logo tile: courier mark on a black rounded square (white tile
 * with a black mark when `tone="light"`). `accent` is accepted for
 * older call sites and no longer recolours the mark. */
export function DacovoLogo({ size = 46, tone = "dark" }:
  { size?: number; accent?: string; tone?: "dark" | "light" }) {
  const dark = tone === "dark";
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3,
      backgroundColor: dark ? "#000000" : "#FFFFFF",
      alignItems: "center", justifyContent: "center",
      borderWidth: 1, borderColor: dark ? "#404040" : "#DDDDDD" }}
      accessibilityLabel="Dacovo logo">
      <DacovoMark size={size * 0.78}
        color={dark ? "#E8E6E1" : "#111111"}
        gap={dark ? "#000000" : "#FFFFFF"} />
    </View>
  );
}
