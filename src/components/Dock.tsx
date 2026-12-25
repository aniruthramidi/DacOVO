import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/lib/theme";
import { GlassBackdrop } from "@/components/Glass";

type IconName = React.ComponentProps<typeof Ionicons>["name"];
const ITEMS: { label: string; icon: IconName; href: string; match: string[] }[] = [
  { label: "Home", icon: "home-outline", href: "/", match: ["/"] },
  { label: "Import", icon: "download-outline", href: "/import", match: ["/import", "/gmail"] },
  { label: "Add", icon: "add", href: "/add", match: ["/add", "/scan"] },
  { label: "Shipping", icon: "cube-outline", href: "/shipping",
    match: ["/shipping", "/estimate", "/delivery"] },
  { label: "Account", icon: "person-outline", href: "/account",
    match: ["/account", "/family", "/tools", "/settings"] },
];

/** Fixed dock height (excluding safe-area offset). Screens reserve
 * DOCK_CLEARANCE of bottom padding so nothing hides underneath. */
export const DOCK_HEIGHT = 68;
export const DOCK_CLEARANCE = 128;

/** Bottom dock (always liquid glass): Home · Import · Add/Scan (center) · Shipping · Account.
 * Center long-press = Scan.
 *
 * Stationary by construction:
 * - rendered once, outside the navigation stack, so page transitions
 *   slide underneath it and it never re-mounts between routes;
 * - position fixed on web / absolute on native, anchored to the
 *   viewport bottom + safe area — content scrolling, bounce and the
 *   keyboard (which overlays it) cannot move it;
 * - no entry/press transform animations on the bar itself;
 * - shown on every route except the public share page and onboarding
 *   (whose footer owns the bottom edge), so it does not pop in/out
 *   (and shift layout) when opening a parcel. */
export function Dock() {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, scheme } = useTheme();
  if (pathname === "/share") return null;
  return (
    <View
      accessibilityRole="tablist"
      style={[s.wrap, { bottom: Math.max(insets.bottom, 10),
        // Always liquid glass: translucent fill + real blur behind,
        // whatever the Liquid Glass setting / theme.
        backgroundColor: scheme === "dark"
          ? "rgba(22,26,30,0.55)" : "rgba(255,255,255,0.55)",
        borderColor: scheme === "dark"
          ? "rgba(255,255,255,0.20)" : "rgba(0,0,0,0.12)" }]}>
      {/* Clipped glass layer (separate so the raised Add button can
          still protrude above the bar). */}
      <View pointerEvents="none" style={s.glassLayer}>
        <GlassBackdrop force />
      </View>
      {ITEMS.map((item) => {
        const active = item.match.includes(pathname)
          || (item.label === "Home" && pathname.startsWith("/parcel"));
        const center = item.label === "Add";
        return (
          <Pressable key={item.label} accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={center ? "Add parcel" : item.label}
            accessibilityHint={center ? "Long press to scan a barcode" : undefined}
            onPress={() => { if (pathname !== item.href) router.navigate(item.href as never); }}
            onLongPress={center ? () => router.push("/scan") : undefined}
            delayLongPress={350}
            style={({ pressed }) => [s.item, pressed && { opacity: 0.65 }]}>
            <View style={[center ? s.center : s.iconWrap,
              center && { backgroundColor: colors.accent },
              !center && active && { backgroundColor: scheme === "dark"
                ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.07)" }]}>
              <Ionicons name={item.icon} size={center ? 26 : 22}
                color={center ? colors.onAccent
                  : active ? colors.accentIcon : colors.textMuted} />
            </View>
            <Text numberOfLines={1}
              style={[s.label, { color: active ? colors.text : colors.textMuted },
                active && { fontWeight: "800" }]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const s = StyleSheet.create({
  wrap: {
    // Web: truly fixed to the viewport (keyboard/scroll cannot move it).
    // Native: absolute in the root view, same anchoring.
    ...(Platform.OS === "web"
      ? { position: "fixed" as never, left: 0, right: 0,
          marginHorizontal: "auto" as never,
          width: "min(560px, calc(100% - 32px))" as never }
      : { position: "absolute" as const, left: 16, right: 16,
          maxWidth: 560, alignSelf: "center" as const }),
    height: DOCK_HEIGHT, flexDirection: "row", borderWidth: 1,
    borderRadius: 24, paddingHorizontal: 8, paddingVertical: 8,
    shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 }, elevation: 10, zIndex: 50,
  },
  glassLayer: { position: "absolute", top: 0, left: 0, right: 0,
    bottom: 0, borderRadius: 24, overflow: "hidden" },
  item: { flex: 1, alignItems: "center", gap: 3, minHeight: 52,
    justifyContent: "center" },
  iconWrap: { width: 44, height: 30, borderRadius: 999,
    alignItems: "center", justifyContent: "center" },
  center: { width: 52, height: 52, borderRadius: 26, marginTop: -22,
    alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  label: { fontSize: 11, fontWeight: "600" },
});
