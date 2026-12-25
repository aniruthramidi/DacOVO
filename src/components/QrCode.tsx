import { useMemo } from "react";
import { View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { toQR } from "toqr";

/** On-device QR rendering for address labels. No external QR service,
 * so the address never leaves the device to make the code. */
export function QrCode({ value, size = 180 }: { value: string; size?: number }) {
  const modules = useMemo(() => {
    try { return toQR(value || "DACOVO"); }
    catch { return toQR("DACOVO"); }
  }, [value]);
  const side = Math.round(Math.sqrt(modules.length));
  const quiet = 2;
  const total = side + quiet * 2;
  const runs: { x: number; y: number; w: number }[] = [];
  for (let y = 0; y < side; y++) {
    let start = -1;
    for (let x = 0; x <= side; x++) {
      const on = x < side && modules[y * side + x] === 1;
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        runs.push({ x: start + quiet, y: y + quiet, w: x - start });
        start = -1;
      }
    }
  }
  return (
    <View accessibilityRole="image"
      accessibilityLabel="QR code for this address label"
      style={{ alignSelf: "center", backgroundColor: "#FFFFFF",
        padding: 10, borderRadius: 16 }}>
      <Svg width={size} height={size} viewBox={`0 0 ${total} ${total}`}>
        <Rect x={0} y={0} width={total} height={total} fill="#FFFFFF" />
        {runs.map((r, i) => (
          <Rect key={i} x={r.x} y={r.y} width={r.w} height={1}
            fill="#000000" />
        ))}
      </Svg>
    </View>
  );
}
