import { useEffect, useMemo, useState } from "react";
import {
  AccessibilityInfo, Animated, Platform, Pressable, ScrollView,
  StyleSheet, Text, View,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ACCENT_OPTIONS, ThemePreference, useTheme,
} from "@/lib/theme";
import {
  IPHONE_SHORTCUT_STEPS, ONBOARDING_STEPS, saveOnboardingDone,
} from "@/lib/onboarding";
import { Btn, FadeIn } from "@/components/ui";
import { DacovoLogo } from "@/components/Logo";
import { AutoImportCard } from "@/components/AutoImportCard";

const THEMES: { value: ThemePreference; label: string;
  icon: React.ComponentProps<typeof Ionicons>["name"] }[] = [
  { value: "dark", label: "Dark", icon: "moon-outline" },
  { value: "amoled", label: "AMOLED", icon: "contrast-outline" },
  { value: "light", label: "Light", icon: "sunny-outline" },
  { value: "system", label: "System", icon: "phone-portrait-outline" },
];

/** Parcel cube gliding along a dashed route (welcome animation). */
function CubeRoute() {
  const { colors } = useTheme();
  const [trackW, setTrackW] = useState(300);
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let live = true;
    const start = (reduce: boolean) => {
      if (!live) return;
      if (reduce) { anim.setValue(0.55); return; }
      loop = Animated.loop(Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 2600,
          useNativeDriver: true }),
        Animated.delay(500),
        Animated.timing(anim, { toValue: 0, duration: 0,
          useNativeDriver: true }),
      ]));
      loop.start();
    };
    if (Platform.OS === "web") {
      start(typeof window !== "undefined"
        && typeof window.matchMedia === "function"
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } else {
      AccessibilityInfo.isReduceMotionEnabled?.()
        .then(start).catch(() => start(false));
    }
    return () => { live = false; loop?.stop(); };
  }, [anim]);
  const x = anim.interpolate({ inputRange: [0, 1],
    outputRange: [0, Math.max(0, trackW - 124)] });
  const bob = anim.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, -9, 0, -9, 0] });
  // Evenly spaced stops on the inner track only — clear of the
  // shop (left), home (right) and the cube start/end positions.
  const stops = [0.2, 0.4, 0.6, 0.8];
  return (
    <View style={{ height: 92, justifyContent: "center" }}
      accessibilityLabel="Animated parcel route"
      onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}>
      <View style={{ height: 2, marginHorizontal: 36, borderTopWidth: 2,
        borderStyle: "dashed", borderColor: colors.borderStrong }} />
      {stops.map((f, i) => (
        <View key={f} style={{ position: "absolute",
          left: 36 + f * Math.max(0, trackW - 72) - 5,
          top: 40, width: 10, height: 10,
          borderRadius: 5, borderWidth: 2,
          borderColor: colors.accentIcon,
          backgroundColor: colors.bg }} />
      ))}
      <View style={{ position: "absolute", left: 0, top: 30 }}>
        <Ionicons name="storefront-outline" size={28}
          color={colors.textMuted} />
      </View>
      <Animated.View style={{ position: "absolute", left: 36, top: 16,
        transform: [{ translateX: x }, { translateY: bob }] }}>
        <View style={{ width: 52, height: 52, borderRadius: 16,
          backgroundColor: colors.accent, alignItems: "center",
          justifyContent: "center" }}>
          <Ionicons name="cube" size={30} color={colors.onAccent} />
        </View>
      </Animated.View>
      <View style={{ position: "absolute", right: 0, top: 30 }}>
        <Ionicons name="home-outline" size={28}
          color={colors.accentIcon} />
      </View>
    </View>
  );
}

/** Animated first-launch onboarding (also replayable from Settings).
 * Steps: welcome cube route → Gmail auto-import → theme/accent live
 * preview → message auto-import (Android permission / iPhone
 * Shortcut guide). Back is a plain red "<" chevron top-left on
 * slides 2-4 (no circle); Skip top-right; Next/Finish full-width at
 * the bottom. Each slide fills the full height, blocks distributed
 * top-to-bottom — no empty bottom half. Persisted. */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, preference, setPreference, accent, setAccent } =
    useTheme();
  const [step, setStep] = useState(0);
  const last = step === ONBOARDING_STEPS.length - 1;
  const s = useMemo(() => StyleSheet.create({
    title: { color: colors.text, fontSize: 28, fontWeight: "900",
      lineHeight: 34 },
    sub: { color: colors.textMuted, fontSize: 16, lineHeight: 23 },
    body: { color: colors.textMuted, lineHeight: 21 },
    strong: { color: colors.text, fontWeight: "800", fontSize: 16 },
    card: { backgroundColor: colors.surface, borderWidth: 1,
      borderColor: colors.border, borderRadius: 18, padding: 16,
      gap: 10 },
    // Fill the whole height on every slide: blocks distributed
    // top-to-bottom (space-between, min 20 gap) so there is never a
    // huge empty bottom; 8 inside a heading group, 12 in a picker.
    // flexGrow (not flex: 1) + flexShrink 0: a tall slide (step 4's
    // Shortcut guide + Open Import) must grow the scroll content,
    // never shrink below its content and spill under the footer dots.
    slide: { flexGrow: 1, flexShrink: 0, gap: 20,
      justifyContent: "space-between" },
    head: { gap: 8 },
    group: { gap: 12 },
    label: { color: colors.text, fontWeight: "800", fontSize: 14 },
  }), [colors]);

  async function finish(skipped: boolean, go?: string) {
    await saveOnboardingDone(skipped);
    onDone();
    if (go) router.navigate(go as never);
  }

  return (
    <View style={{
      position: Platform.OS === "web" ? "fixed" as never : "absolute",
      top: 0, left: 0, right: 0, bottom: 0, zIndex: 60, elevation: 60,
      backgroundColor: colors.bg,
      paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16,
      paddingHorizontal: 20,
    }} accessibilityViewIsModal>
      <View style={{ flexDirection: "row", alignItems: "center",
        justifyContent: "space-between", maxWidth: 720, width: "100%",
        alignSelf: "center" }}>
        {step > 0 ? (
          <Pressable onPress={() => setStep(step - 1)} hitSlop={10}
            accessibilityRole="button" accessibilityLabel="Back"
            style={({ pressed }) => ({ width: 52, height: 48,
              paddingLeft: 6,
              alignItems: "flex-start", justifyContent: "center",
              opacity: pressed ? 0.55 : 1 })}>
            <Ionicons name="chevron-back" size={32}
              color={colors.danger} />
          </Pressable>
        ) : <DacovoLogo size={40} accent={colors.accent} />}
        <Pressable onPress={() => finish(true)} hitSlop={10}
          accessibilityRole="button" accessibilityLabel="Skip onboarding"
          style={({ pressed }) => ({ padding: 8,
            opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: colors.textMuted, fontWeight: "800" }}>
            Skip</Text>
        </Pressable>
      </View>

      <ScrollView style={{ flex: 1, minHeight: 0 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ maxWidth: 720, width: "100%",
          alignSelf: "center", flexGrow: 1,
          paddingTop: 20, paddingBottom: 36 }}>
        <FadeIn key={step} style={{ flexGrow: 1, flexShrink: 0 }}>
          {step === 0 && (
          <View style={s.slide}>
            <CubeRoute />
            <View style={s.head}>
              <Text style={s.title} accessibilityRole="header">
                Every parcel, tracked.</Text>
              <Text style={s.sub}>Dacovo follows your Indian parcels —
                courier scans, movement map, COD and delivery OTP — with
                no clutter and no demo orders. Guest mode works fully;
                nothing is added without your approval.</Text>
            </View>
            <View style={{ gap: 16 }}>
              {([
                ["map-outline", "Live movement map + ETA"],
                ["mail-outline", "Gmail orders, reviewed before adding"],
                ["shield-checkmark-outline", "Scam detector for fake delivery messages"],
              ] as const).map(([icon, label]) => (
                <View key={label} style={{ flexDirection: "row", gap: 12,
                  alignItems: "center", minHeight: 48 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 12,
                    backgroundColor: colors.surface, borderWidth: 1,
                    borderColor: colors.border, alignItems: "center",
                    justifyContent: "center" }}>
                    <Ionicons name={icon} size={20}
                      color={colors.accentIcon} />
                  </View>
                  <Text style={[s.strong, { flex: 1, lineHeight: 22 }]}>
                    {label}</Text>
                </View>
              ))}
            </View>
          </View>)}

          {step === 1 && (
          <View style={s.slide}>
            <View style={s.head}>
              <Text style={s.title} accessibilityRole="header">
                Gmail auto-import</Text>
              <Text style={s.sub}>Connect Gmail once and Dacovo finds
                shipping emails for you. It is read-only, and every order
                is shown for your approval first — no flooding, no random
                orders. You can disconnect any time in Settings.</Text>
            </View>
            <View style={s.card}>
              <Text style={s.strong}>How it works</Text>
              <Text style={s.body}>1. Connect Gmail (Google sign-in).</Text>
              <Text style={s.body}>2. Tap Sync — Dacovo lists likely parcels.</Text>
              <Text style={s.body}>3. Tick what to add. Nothing is added silently.</Text>
            </View>
            <View style={{ gap: 12 }}>
              <Btn label="Connect Gmail" icon="mail-outline"
                onPress={() => finish(false, "/gmail")} />
              <Text style={s.body}>Or tap Next and connect later from
                the menu or Settings → Account linking.</Text>
            </View>
          </View>)}

          {step === 2 && (
          <View style={s.slide}>
            <View style={s.head}>
              <Text style={s.title} accessibilityRole="header">
                Make it yours</Text>
              <Text style={s.sub}>Pick a theme and accent — the preview
                (and the whole app) updates live. Change any time in
                Settings.</Text>
            </View>
            <View style={s.group}>
              <Text style={s.label}>Theme</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap",
                gap: 12 }}>
                {THEMES.map((t) => {
                  const on = preference === t.value;
                  return (
                    <Pressable key={t.value}
                      onPress={() => setPreference(t.value)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${t.label} theme`}
                      style={({ pressed }) => ({
                        flexBasis: "47%", flexGrow: 1, minHeight: 52,
                        flexDirection: "row", alignItems: "center",
                        justifyContent: "center", gap: 8,
                        paddingHorizontal: 12, borderRadius: 16,
                        borderWidth: 1,
                        borderColor: on ? colors.accent : colors.border,
                        backgroundColor: on ? colors.accent
                          : colors.surface,
                        opacity: pressed ? 0.75 : 1,
                      })}>
                      <Ionicons name={t.icon} size={18}
                        color={on ? colors.onAccent : colors.accentIcon} />
                      <Text style={{ fontWeight: "800", fontSize: 14,
                        color: on ? colors.onAccent : colors.text }}>
                        {t.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <View style={s.group}>
              <Text style={s.label}>Accent</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap",
                justifyContent: "space-between", rowGap: 16 }}>
                {ACCENT_OPTIONS.map((opt) => {
                  const selected = accent === opt.value;
                  return (
                    <Pressable key={opt.value}
                      onPress={() => setAccent(opt.value)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${opt.label} accent`}
                      style={({ pressed }) => ({
                        alignItems: "center", gap: 6, width: "18%",
                        paddingVertical: 2,
                        opacity: pressed ? 0.75 : 1,
                      })}>
                      <View style={{ width: 44, height: 44,
                        borderRadius: 22, backgroundColor: opt.accent,
                        borderWidth: 3,
                        borderColor: selected ? colors.text
                          : opt.value === "white" ? colors.border
                          : "transparent",
                        alignItems: "center", justifyContent: "center" }}>
                        {selected && <Ionicons name="checkmark" size={22}
                          color={opt.onAccent} />}
                      </View>
                      <Text numberOfLines={1}
                        style={{ color: selected ? colors.text
                            : colors.textMuted, fontSize: 12,
                          fontWeight: selected ? "800" : "600" }}>
                        {opt.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <View style={s.group}>
              <Text style={s.label}>Preview</Text>
              <View style={[s.card, { borderColor: colors.accent }]}>
                <View style={{ flexDirection: "row", gap: 12,
                  alignItems: "center" }}>
                  <View style={{ width: 44, height: 44, borderRadius: 14,
                    backgroundColor: colors.accent, alignItems: "center",
                    justifyContent: "center" }}>
                    <Ionicons name="cube" size={24}
                      color={colors.onAccent} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={s.strong}>Delhivery parcel</Text>
                    <Text style={s.body}>Out for delivery · arriving today</Text>
                  </View>
                  <Text style={{ color: colors.accentIcon,
                    fontWeight: "900", flexShrink: 0 }}>COD ₹499</Text>
                </View>
              </View>
            </View>
          </View>)}

          {step === 3 && (
          <View style={s.slide}>
            <View style={s.head}>
              <Text style={s.title} accessibilityRole="header">
                Message auto-import</Text>
              {Platform.OS === "android" ? (
                <Text style={s.sub}>Turn this on and Dacovo checks SMS +
                  WhatsApp delivery notifications on your phone, queues
                  parcels for your approval, and saves delivery OTPs to
                  the vault. Personal messages are ignored.</Text>
              ) : (
                <Text style={s.sub}>On iPhone, Apple and WhatsApp block
                  apps from reading SMS/WhatsApp — so Dacovo cannot
                  auto-read messages here. (The Android app can, with
                  Notification access.) Use this Shortcut instead: one
                  tap from a delivery message into Dacovo Import.</Text>
              )}
            </View>
            {Platform.OS === "android" ? (
              <AutoImportCard />
            ) : (<>
              <View style={s.card}>
                <Text style={s.strong}>iPhone Shortcut guide</Text>
                {IPHONE_SHORTCUT_STEPS.map((line, i) => (
                  <View key={line} style={{ flexDirection: "row",
                    gap: 10, alignItems: "flex-start" }}>
                    <Text style={[s.body, { fontWeight: "800",
                      color: colors.accentIcon, minWidth: 18 }]}>
                      {i + 1}.</Text>
                    <Text style={[s.body, { flex: 1 }]}>{line}</Text>
                  </View>
                ))}
              </View>
              <Btn label="Open Import" icon="download-outline"
                onPress={() => finish(false, "/import")} />
            </>)}
          </View>)}
        </FadeIn>
      </ScrollView>

      {/* Footer sits outside the ScrollView on a solid background
          with top padding, so the dots/Next can never overlap slide
          content (e.g. step 4's Open Import button) on any slide. */}
      <View style={{ maxWidth: 720, width: "100%", alignSelf: "center",
        gap: 14, paddingTop: 16, backgroundColor: colors.bg,
        zIndex: 2 }}>
        <View style={{ flexDirection: "row", gap: 8,
          justifyContent: "center" }} accessibilityLabel={
            `Step ${step + 1} of ${ONBOARDING_STEPS.length}`}>
          {ONBOARDING_STEPS.map((id, i) => (
            <View key={id} style={{ width: i === step ? 26 : 9,
              height: 9, borderRadius: 5,
              backgroundColor: i === step ? colors.accent
                : colors.border }} />
          ))}
        </View>
        <Btn label={last ? "Finish" : "Next"}
          icon={last ? "checkmark-circle-outline"
            : "arrow-forward-circle-outline"}
          onPress={() => last ? finish(false) : setStep(step + 1)} />
      </View>
    </View>
  );
}
