import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, View } from "react-native";
import Svg, { Path } from "react-native-svg";

/** Aricons (free set) icons rendered natively.
 *
 * Why not `@aricons/react` itself: that package is React DOM — it
 * renders a DOM svg element with inner-HTML injection, and its morph
 * engine samples paths via DOM geometry APIs (`getPointAtLength`)
 * and browser event listeners. None of that exists in Metro/Hermes,
 * so importing it would break the native bundle.
 *
 * The icon data itself is just arrays of SVG path strings on a
 * 24x24 viewBox (stroke-only, round caps/joins, default strokeWidth
 * 1.75), which `react-native-svg` (already a dependency) renders
 * identically on native and web. Only the handful of icons Dacovo
 * actually shows are included here — the free licence allows using
 * the icons in personal/work/client/open-source projects, but not
 * redistributing them as an icon set, so do not grow this into one.
 *
 * Morph: the upstream path-sampling morph needs DOM geometry APIs,
 * so a name change here cross-fades + scales/rotates between the two
 * glyphs (e.g. menu -> close) instead of interpolating path points.
 * `active` thickens the stroke and springs the glyph up slightly,
 * standing in for Ionicons' outline -> filled swap. Reduced-motion
 * users get an instant swap. */
const PATHS = {
  home: [
    "M4 11.2c0-1.2 .5-2.2 1.4-3l4.4-3.8c1.27-1.08 3.13-1.08 4.4 0l4.4 3.8c.9 .8 1.4 1.8 1.4 3v5.3c0 2.21-1.79 4-4 4h-8c-2.21 0-4-1.79-4-4Z",
    "M9.5 16.25c1.5 1 3.5 1 5 0",
  ],
  download: [
    "M4 16.5a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4",
    "M8 12l2.9 2.9a1.55 1.55 0 0 0 2.2 0L16 12",
    "M12 4v11.2",
  ],
  plus: [
    "M12 5v14",
    "M5 12h14",
  ],
  cube: [
    "M10.61 3.4c.86-.5 1.92-.5 2.78 0l5.4 3.09c.87 .5 1.41 1.43 1.41 2.43v6.16c0 1-.54 1.93-1.41 2.43l-5.4 3.09c-.86 .5-1.92 .5-2.78 0l-5.4-3.09c-.87-.5-1.41-1.43-1.41-2.43v-6.16c0-1 .54-1.93 1.41-2.43Z",
    "M4.3 7.8l7.11 3.97c.37 .21 .81 .21 1.18 0l7.11-3.97",
    "M12 11.9v8.7",
  ],
  menu: [
    "M4 6.5h16",
    "M4 17.5h16",
    "M4 12h16",
  ],
  close: [
    "M6 6l12 12",
    "M6 18L18 6",
  ],
  settings: [
    "M3.75 6h9.25",
    "M18 6h2.25",
    "M3.75 12h2.25",
    "M11 12h9.25",
    "M3.75 18h7.75",
    "M16.5 18h3.75",
    "M15.5 3.5c1.38 0 2.5 1.12 2.5 2.5c0 1.38-1.12 2.5-2.5 2.5c-1.38 0-2.5-1.12-2.5-2.5c0-1.38 1.12-2.5 2.5-2.5Z",
    "M8.5 9.5c1.38 0 2.5 1.12 2.5 2.5c0 1.38-1.12 2.5-2.5 2.5c-1.38 0-2.5-1.12-2.5-2.5c0-1.38 1.12-2.5 2.5-2.5Z",
    "M14 15.5c1.38 0 2.5 1.12 2.5 2.5c0 1.38-1.12 2.5-2.5 2.5c-1.38 0-2.5-1.12-2.5-2.5c0-1.38 1.12-2.5 2.5-2.5Z",
  ],
  grid: [
    "M3.5 5.9c0-1.33 1.07-2.4 2.4-2.4h2.2c1.33 0 2.4 1.07 2.4 2.4v2.2c0 1.33-1.07 2.4-2.4 2.4h-2.2c-1.33 0-2.4-1.07-2.4-2.4Z",
    "M18.1 3.5c1.33 0 2.4 1.07 2.4 2.4v2.2c0 1.33-1.07 2.4-2.4 2.4h-2.2c-1.33 0-2.4-1.07-2.4-2.4v-2.2c0-1.33 1.07-2.4 2.4-2.4Z",
    "M20.5 18.1c0 1.33-1.07 2.4-2.4 2.4h-2.2c-1.33 0-2.4-1.07-2.4-2.4v-2.2c0-1.33 1.07-2.4 2.4-2.4h2.2c1.33 0 2.4 1.07 2.4 2.4Z",
    "M5.9 20.5c-1.33 0-2.4-1.07-2.4-2.4v-2.2c0-1.33 1.07-2.4 2.4-2.4h2.2c1.33 0 2.4 1.07 2.4 2.4v2.2c0 1.33-1.07 2.4-2.4 2.4Z",
  ],
  chevronRight: [
    "M9.25 6l4.9 4.9c.29 .29 .46 .69 .46 1.1c0 .41-.17 .81-.46 1.1l-4.9 4.9",
  ],
  externalLink: [
    "M11 5h-2.5c-2.21 0-4 1.79-4 4v6.5c0 2.21 1.79 4 4 4h6.5c2.21 0 4-1.79 4-4v-2.5",
    "M15 4.25h3.25c.83 0 1.5 .67 1.5 1.5v3.25",
    "M19.25 4.75l-7.25 7.25",
  ],
} as const;

export type AriconName = keyof typeof PATHS;

function Glyph({ name, size, color, strokeWidth }: {
  name: AriconName; size: number; color: string; strokeWidth: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {PATHS[name].map((d) => (
        <Path key={d} d={d} fill="none" stroke={color}
          strokeWidth={strokeWidth} strokeLinecap="round"
          strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

export function Aricon({ name, size = 24, color = "#111111",
  strokeWidth = 1.75, active = false }: {
  name: AriconName; size?: number; color?: string;
  strokeWidth?: number; active?: boolean;
}) {
  const [shown, setShown] = useState(name);
  const [leaving, setLeaving] = useState<AriconName | null>(null);
  const [progress] = useState(() => new Animated.Value(1));
  const [scale] = useState(() => new Animated.Value(1));
  const reduceMotion = useRef(false);

  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => { if (live) reduceMotion.current = v; })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged", (v) => { reduceMotion.current = v; });
    return () => { live = false; sub.remove(); };
  }, []);

  useEffect(() => {
    if (name === shown) return;
    if (reduceMotion.current) { setShown(name); setLeaving(null); return; }
    setLeaving(shown);
    setShown(name);
    progress.setValue(0);
    const anim = Animated.timing(progress, {
      toValue: 1, duration: 220, useNativeDriver: true,
    });
    anim.start(({ finished }) => { if (finished) setLeaving(null); });
    return () => anim.stop();
    // `shown` is read as the outgoing glyph; re-running on its change
    // would restart the swap, so only `name` drives this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, progress]);

  useEffect(() => {
    const anim = Animated.spring(scale, {
      toValue: active ? 1.1 : 1, friction: 6, tension: 160,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [active, scale]);

  const width = active ? Math.max(strokeWidth, 2.4) : strokeWidth;
  const layer = { position: "absolute" as const, left: 0, top: 0 };
  return (
    <Animated.View pointerEvents="none"
      style={{ width: size, height: size,
        transform: [{ scale }] }}>
      {leaving && (
        <Animated.View style={[layer, { opacity: progress.interpolate({
          inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ scale: progress.interpolate({
            inputRange: [0, 1], outputRange: [1, 0.8] }) },
            { rotate: progress.interpolate({
              inputRange: [0, 1], outputRange: ["0deg", "10deg"] }) }] }]}>
          <Glyph name={leaving} size={size} color={color}
            strokeWidth={width} />
        </Animated.View>
      )}
      <Animated.View style={leaving ? [layer, { opacity: progress,
        transform: [{ scale: progress.interpolate({
          inputRange: [0, 1], outputRange: [0.8, 1] }) },
          { rotate: progress.interpolate({
            inputRange: [0, 1], outputRange: ["-10deg", "0deg"] }) }] }]
        : undefined}>
        <Glyph name={shown} size={size} color={color}
          strokeWidth={width} />
      </Animated.View>
      {/* Keep layout size when the glyph layer is absolute. */}
      {leaving && <View style={{ width: size, height: size }} />}
    </Animated.View>
  );
}
