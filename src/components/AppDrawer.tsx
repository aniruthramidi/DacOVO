import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Animated, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ThemeColors, useTheme } from "@/lib/theme";
import { GlassBackdrop } from "@/components/Glass";
import { DacovoLogo } from "@/components/Logo";
import { Aricon, AriconName } from "@/components/Aricon";

import { DISCORD_URL, SUPPORT_EMAIL, TELEGRAM_URL } from "@/lib/legal";
import { APP_VERSION } from "@/lib/appVersion";
export { DISCORD_URL, TELEGRAM_URL };


const DrawerContext = createContext<{ openDrawer: () => void; closeDrawer: () => void }>({
  openDrawer: () => {},
  closeDrawer: () => {},
});

export function useDrawer() {
  return useContext(DrawerContext);
}

export function HamburgerButton() {
  const { openDrawer } = useDrawer();
  const { colors } = useTheme();
  return (
    <Pressable onPress={openDrawer} hitSlop={12} accessibilityLabel="Open menu"
      style={({ pressed }) => [hb.btn, pressed && { opacity: 0.6 }]}>
      <Aricon name="menu" size={26} color={colors.text} />
    </Pressable>
  );
}
// Fully transparent: no pill/circle/border/shadow behind the icon
// (iOS 26 shared glass background is hidden in _layout).
const hb = StyleSheet.create({ btn: { width: 52, height: 48, marginLeft: 12,
  paddingLeft: 8, alignItems: "flex-start", justifyContent: "center",
  backgroundColor: "transparent", borderWidth: 0,
  shadowOpacity: 0, elevation: 0 } });

type IconName = React.ComponentProps<typeof Ionicons>["name"];
interface Item { label: string; sub?: string; icon: IconName;
  aricon?: AriconName; href: string }

const GROUPS: { title: string; items: Item[] }[] = [
  { title: "Home — daily", items: [
    { label: "Home", sub: "Tracking", icon: "home-outline", aricon: "home", href: "/" },
    { label: "Add parcel", icon: "add-circle-outline", aricon: "plus", href: "/add" },
    { label: "Scan barcode", sub: "Barcode / QR tracking ID", icon: "barcode-outline", href: "/scan" },
    { label: "Import", sub: "WhatsApp / SMS / screenshot / voice / scam check", icon: "download-outline", aricon: "download", href: "/import" },
    { label: "Connect Gmail", sub: "Review orders from email", icon: "mail-outline", href: "/gmail" },
    { label: "Shipping", sub: "Compare · pickup · pincode", icon: "cube-outline", aricon: "cube", href: "/shipping" },
    { label: "Shipping estimator", sub: "Live rates pincode → pincode", icon: "calculator-outline", href: "/estimate" },
    { label: "Delivery", sub: "COD · calendar · returns · ratings", icon: "bicycle-outline", href: "/delivery" },
  ]},
  { title: "Account", items: [
    { label: "Account", sub: "Profile · sign in / guest", icon: "person-circle-outline", href: "/account" },
    { label: "More tools", sub: "Search cloud · refunds · seller · teams · watch", icon: "grid-outline", aricon: "grid", href: "/more" },
    { label: "Family & sharing", sub: "Members · share links · addresses", icon: "people-outline", href: "/family" },
    { label: "Utilities", sub: "OTP vault · language · widget · Premium", icon: "construct-outline", href: "/tools" },
    { label: "Settings", sub: "Appearance & parcels", icon: "settings-outline", aricon: "settings", href: "/settings" },
    { label: "About", sub: `Version ${APP_VERSION} · copyright · support`, icon: "information-circle-outline", href: "/account" },
  ]},
];

export function DrawerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [anim] = useState(() => new Animated.Value(0));
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const drawerWidth = Math.min(340, winW * 0.85);
  const { colors, preference } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);

  const openDrawer = useCallback(() => { setMounted(true); setOpen(true); }, []);
  const closeDrawer = useCallback(() => setOpen(false), []);

  useEffect(() => {
    // Native (Hermes) defines a `window` global without DOM methods,
    // so typeof alone is not a guard — require web + the method.
    if (!open || Platform.OS !== "web" || typeof window === "undefined"
        || typeof window.addEventListener !== "function") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener?.("keydown", onKey);
  }, [open, closeDrawer]);
  useEffect(() => {
    Animated.timing(anim, {
      toValue: open ? 1 : 0, duration: 240, useNativeDriver: true,
    }).start(({ finished }) => { if (finished && !open) setMounted(false); });
  }, [anim, open]);

  const go = (href: string) => {
    closeDrawer();
    if (pathname === href) return;
    router.navigate(href as never);
  };

  const themeLabel = preference === "system" ? "System" : preference === "amoled" ? "AMOLED Black" : preference === "dark" ? "Dark" : "Light";

  return (
    <DrawerContext.Provider value={{ openDrawer, closeDrawer }}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {children}
        {mounted && (
          <View style={[StyleSheet.absoluteFill, { zIndex: 100, elevation: 20 }]} pointerEvents="box-none">
            <Animated.View style={[s.overlay, { opacity: anim }]}>
              <Pressable style={StyleSheet.absoluteFill} onPress={closeDrawer}
                accessibilityLabel="Close menu" />
            </Animated.View>
            <Animated.View style={[s.drawer, {
              paddingTop: insets.top + 14,
              paddingBottom: insets.bottom + 14, width: drawerWidth,
              transform: [{ translateX: anim.interpolate({
                inputRange: [0, 1], outputRange: [-drawerWidth - 24, 0] }) }],
            }]}>
              <GlassBackdrop />
              <View style={s.head}>
                <DacovoLogo size={42} accent={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={s.appName}>Dacovo</Text>
                  <Text style={s.appSub}>Every parcel, tracked.</Text>
                </View>
                <Pressable onPress={closeDrawer} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close menu" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                  <Aricon name="close" size={26} color={colors.text} />
                </Pressable>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} style={{ flexShrink: 1 }}>
              {GROUPS.map((group) => (
              <View key={group.title} style={[s.items, { marginBottom: 12 }]}>
                <Text style={s.groupTitle}>{group.title}</Text>
                {group.items.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Pressable key={`${item.label}-${item.href}`} onPress={() => go(item.href)}
                      accessibilityRole="button" accessibilityLabel={item.label}
                      accessibilityState={{ selected: active }}
                      style={({ pressed }) => [s.item, active && s.itemActive, pressed && s.itemPressed]}>
                      <View style={s.iconSlot}>{item.aricon
                        ? <Aricon name={item.aricon} size={21} active={active}
                            color={active ? colors.accentIcon
                              : colors.textSecondary} />
                        : <Ionicons name={item.icon} size={21}
                            color={active ? colors.accentIcon
                              : colors.textSecondary} />}</View>
                      <View style={{ flex: 1 }}>
                        <Text style={[s.itemLabel, active && s.itemLabelActive]}>{item.label}</Text>
                        {!!item.sub && <Text style={s.itemSub}>{item.sub}</Text>}
                      </View>
                      {item.href === "/settings" && <Text style={s.itemSub}>{themeLabel}</Text>}
                      <View style={s.chevSlot}><Aricon name="chevronRight" size={17} color={colors.textSecondary} /></View>
                    </Pressable>
                  );
                })}
              </View>
              ))}

              <View style={s.items}>
                <Text style={[s.about, { paddingHorizontal: 12 }]}>Support</Text>
                {([
                  { label: "Telegram", sub: "Community support & updates",
                    icon: "paper-plane-outline" as IconName,
                    url: TELEGRAM_URL },
                  { label: "Discord", sub: "Community support & updates",
                    icon: "logo-discord" as IconName, url: DISCORD_URL },
                  { label: "Email support", sub: SUPPORT_EMAIL,
                    icon: "mail-outline" as IconName,
                    url: `mailto:${SUPPORT_EMAIL}` },
                ]).map((row) => (
                <Pressable key={row.label} onPress={() => { closeDrawer();
                    Linking.openURL(row.url).catch(() => {}); }}
                  style={({ pressed }) => [s.item, pressed && s.itemPressed]}
                  accessibilityRole="link"
                  accessibilityLabel={`${row.label} support`}>
                  <View style={s.iconSlot}><Ionicons name={row.icon} size={21}
                    color={colors.textSecondary} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.itemLabel}>{row.label}</Text>
                    <Text style={s.itemSub}>{row.sub}</Text>
                  </View>
                  <View style={s.chevSlot}><Aricon name="externalLink"
                    size={17} color={colors.textSecondary} /></View>
                </Pressable>
                ))}
              </View>

              </ScrollView>
            </Animated.View>
          </View>
        )}
      </View>
    </DrawerContext.Provider>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    overlay: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: c.overlay },
    drawer: {
      position: "absolute", left: 0, top: 0, bottom: 0, overflow: "hidden",
      backgroundColor: c.surface, borderRightWidth: 1, borderRightColor: c.border,
      paddingHorizontal: 14,
      shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 18,
      shadowOffset: { width: 4, height: 0 }, elevation: 16,
    },
    head: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16, paddingHorizontal: 4 },
    logo: { width: 46, height: 46, borderRadius: 15, backgroundColor: c.accent,
      alignItems: "center", justifyContent: "center" },
    appName: { color: c.text, fontSize: 22, fontWeight: "800" },
    appSub: { color: c.textMuted, fontSize: 12, marginTop: 1 },
    items: { gap: 2 },
    groupTitle: { color: c.textMuted, fontSize: 11.5, fontWeight: "800",
      letterSpacing: 0.8, textTransform: "uppercase",
      paddingHorizontal: 10, marginBottom: 4, marginTop: 2 },
    item: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 7,
      paddingHorizontal: 10, borderRadius: 13 },
    iconSlot: { width: 28, alignItems: "center", justifyContent: "center" },
    chevSlot: { width: 20, alignItems: "center", justifyContent: "center" },
    itemActive: { backgroundColor: c.surfaceAlt },
    itemPressed: { opacity: 0.7 },
    itemLabel: { color: c.text, fontSize: 15, fontWeight: "700", lineHeight: 19 },
    itemLabelActive: { color: c.accentIcon },
    itemSub: { color: c.textMuted, fontSize: 11.5, lineHeight: 15, marginTop: 1 },
    footer: { marginTop: "auto", borderTopWidth: 1, borderTopColor: c.border, paddingTop: 16, gap: 4 },
    about: { color: c.text, fontWeight: "700", fontSize: 14 },
  });
}
