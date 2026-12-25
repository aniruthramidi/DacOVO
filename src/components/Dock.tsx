import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/lib/theme";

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
const SHOW_ON = new Set(["/", "/import", "/gmail", "/add", "/scan",
  "/shipping", "/estimate", "/delivery", "/account", "/family",
  "/tools", "/settings"]);

/** Bottom dock: Home · Import · Add/Scan (center) · Shipping · Account.
 * Center long-press = Scan. Hidden on parcel/share/legal detail pages. */
export function Dock() {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  if (!SHOW_ON.has(pathname)) return null;
  return (
    <View style={[s.wrap, { bottom: Math.max(insets.bottom, 10),
      backgroundColor: colors.surface, borderColor: colors.border }]}>
      {ITEMS.map((item) => {
        const active = item.match.includes(pathname);
        const center = item.label === "Add";
        return (
          <Pressable key={item.label} accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={center ? "Add parcel, long press to scan" : item.label}
            onPress={() => { if (pathname !== item.href) router.navigate(item.href as never); }}
            onLongPress={center ? () => router.push("/scan") : undefined}
            style={({ pressed }) => [s.item, pressed && { opacity: 0.65 }]}>
            <View style={[center ? s.center : s.iconWrap,
              center && { backgroundColor: colors.accent },
              !center && active && { backgroundColor: colors.surfaceAlt }]}>
              <Ionicons name={item.icon} size={center ? 26 : 22}
                color={center ? colors.onAccent
                  : active ? colors.accentIcon : colors.textMuted} />
            </View>
            <Text style={[s.label, { color: active ? colors.text : colors.textMuted },
              active && { fontWeight: "800" }]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const s = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16, maxWidth: 560,
    alignSelf: "center", flexDirection: "row", borderWidth: 1,
    borderRadius: 24, paddingHorizontal: 8, paddingVertical: 8,
    shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 }, elevation: 10, zIndex: 50 },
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
