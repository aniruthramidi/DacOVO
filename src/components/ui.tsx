import { ReactNode, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text, TextInput, View, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SPACING, ThemeColors, useTheme } from "@/lib/theme";

/** Visible card shadow in light + dark (parcel/stat/section cards). */
export const CARD_SHADOW = {
  shadowColor: "#000000", shadowOpacity: 0.18, shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 }, elevation: 4,
} as const;

/** Shared UI kit — one spacing scale, one colour system (accent +
 * black/white/grey), native-driver animations for a 120fps feel. */

export function FadeIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: ViewStyle }) {
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let a: Animated.CompositeAnimation | undefined;
    let live = true;
    const start = (reduce: boolean) => {
      if (!live) return;
      if (reduce) { anim.setValue(1); return; }
      a = Animated.timing(anim, { toValue: 1, duration: 320, delay, useNativeDriver: true });
      a.start();
    };
    if (Platform.OS === "web") {
      start(typeof window !== "undefined"
        && typeof window.matchMedia === "function"
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } else {
      AccessibilityInfo.isReduceMotionEnabled?.()
        .then(start).catch(() => start(false));
    }
    return () => { live = false; a?.stop(); };
  }, [anim, delay]);
  return <Animated.View style={[{ gap: SPACING.lg }, style, { opacity: anim,
    transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
    {children}</Animated.View>;
}

export function Section({ title, sub, icon, children }: {
  title: string; sub?: string; icon: React.ComponentProps<typeof Ionicons>["name"]; children?: ReactNode;
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={s.card}>
      <View style={s.head}>
        <View style={s.iconWrap}><Ionicons name={icon} size={20} color={colors.accentIcon} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.title} accessibilityRole="header">{title}</Text>
          {!!sub && <Text style={s.sub}>{sub}</Text>}
        </View>
      </View>
      <View style={{ gap: SPACING.sm + 2 }}>{children}</View>
    </View>
  );
}

export function Field({ label, ...props }: { label: string } &
    React.ComponentProps<typeof TextInput>) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [shown, setShown] = useState(false);
  const secure = !!props.secureTextEntry;
  return (
    <View style={{ gap: SPACING.xs }}>
      <Text style={s.label}>{label}</Text>
      <View>
        <TextInput {...props}
          secureTextEntry={secure && !shown}
          style={[s.input, secure && { paddingRight: 52 },
            props.multiline && { minHeight: 96, textAlignVertical: "top" }]}
          placeholderTextColor={colors.placeholder} accessibilityLabel={label} />
        {secure && (
          <Pressable onPress={() => setShown(!shown)} hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={shown ? `Hide ${label}` : `Show ${label}`}
            style={{ position: "absolute", right: 4, top: 0, bottom: 0,
              width: 44, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name={shown ? "eye-off-outline" : "eye-outline"}
              size={21} color={colors.textMuted} />
          </Pressable>)}
      </View>
    </View>
  );
}

export function Btn({ label, onPress, ghost, disabled, icon, busy, accessibilityLabel }: {
  label: string; onPress: () => void; ghost?: boolean; disabled?: boolean;
  accessibilityLabel?: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"]; busy?: boolean;
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [scale] = useState(() => new Animated.Value(1));
  const press = (v: number) => Animated.spring(scale,
    { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable onPress={onPress} disabled={disabled || busy}
        onPressIn={() => press(0.97)} onPressOut={() => press(1)}
        accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
        style={({ pressed }) => [ghost ? s.btnGhost : s.btn,
          (pressed || disabled) && { opacity: disabled ? 0.45 : 0.85 }]}>
        {busy
          ? <ActivityIndicator size="small"
              color={ghost ? colors.accentIcon : colors.onAccent} />
          : !!icon && <Ionicons name={icon} size={18}
          color={ghost ? colors.accentIcon : colors.onAccent} />}
        <Text style={ghost ? s.btnGhostT : s.btnT}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

export function Chip({ label, on, onPress, accessibilityLabel, icon }: {
  label: string; on?: boolean; onPress: () => void; accessibilityLabel?: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [s.chip, on && s.chipOn, pressed && { opacity: 0.7 }]}>
      {!!icon && <Ionicons name={icon} size={16}
        color={on ? colors.onAccent : colors.accentIcon} />}
      <Text style={[s.chipT, on && s.chipTOn]}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm }}>{children}</View>;
}

/** Inline status/error message — one look everywhere. */
export function Notice({ text, error }: { text: string; error?: boolean }) {
  const { colors } = useTheme();
  if (!text) return null;
  return (
    <View style={{ flexDirection: "row", gap: SPACING.sm, alignItems: "flex-start",
      backgroundColor: colors.surfaceAlt, borderWidth: 1,
      borderColor: error ? colors.dangerBorder : colors.border,
      borderRadius: 14, padding: SPACING.md }}>
      <Ionicons name={error ? "alert-circle-outline" : "information-circle-outline"}
        size={18} color={error ? colors.error : colors.accentIcon} />
      <Text accessibilityLiveRegion="polite"
        style={{ flex: 1, color: error ? colors.error : colors.textSecondary,
          fontSize: 13.5, lineHeight: 19 }}>{text}</Text>
    </View>
  );
}

/** Calm empty state: icon, one line, optional hint. No clutter. */
export function EmptyState({ icon, title, sub }: {
  icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; sub?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: "center", gap: SPACING.sm,
      paddingVertical: SPACING.xl, paddingHorizontal: SPACING.lg }}>
      <Ionicons name={icon} size={34} color={colors.borderStrong} />
      <Text style={{ color: colors.text, fontWeight: "700", fontSize: 15,
        textAlign: "center" }}>{title}</Text>
      {!!sub && <Text style={{ color: colors.textMuted, fontSize: 13,
        lineHeight: 18, textAlign: "center" }}>{sub}</Text>}
    </View>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
      borderRadius: SPACING.radius, padding: SPACING.card, gap: SPACING.md,
      ...CARD_SHADOW },
    head: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
    iconWrap: { width: 36, height: 36, borderRadius: 12, backgroundColor: c.surfaceAlt,
      alignItems: "center", justifyContent: "center" },
    title: { color: c.text, fontSize: 16, fontWeight: "800", lineHeight: 20 },
    sub: { color: c.textMuted, fontSize: 12.5, marginTop: 2, lineHeight: 17 },
    label: { color: c.textSecondary, fontSize: 13, fontWeight: "700" },
    input: { backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border,
      borderRadius: 14, paddingHorizontal: SPACING.lg, paddingVertical: 11,
      color: c.text, fontSize: 15, minHeight: 48 },
    btn: { backgroundColor: c.accent, borderRadius: 14, minHeight: 48,
      paddingHorizontal: SPACING.xl, flexDirection: "row", gap: SPACING.sm,
      alignItems: "center", justifyContent: "center" },
    btnT: { color: c.onAccent, fontSize: 14.5, fontWeight: "800", textAlign: "center", flexShrink: 1 },
    btnGhost: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 14, minHeight: 48,
      paddingHorizontal: SPACING.xl, flexDirection: "row", gap: SPACING.sm,
      alignItems: "center", justifyContent: "center", backgroundColor: c.surface },
    btnGhostT: { color: c.text, fontSize: 14.5, fontWeight: "700", textAlign: "center", flexShrink: 1 },
    chip: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: c.border, borderRadius: 999,
      paddingHorizontal: 14, minHeight: 44, justifyContent: "center",
      backgroundColor: c.surface },
    chipOn: { backgroundColor: c.accent, borderColor: c.accent },
    chipT: { color: c.textSecondary, fontSize: 13.5, fontWeight: "700" },
    chipTOn: { color: c.onAccent },
  });
}
export const pageStyle = (c: ThemeColors) => StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: SPACING.page, paddingTop: SPACING.lg, paddingBottom: 120, gap: SPACING.lg,
    width: "100%", maxWidth: 760, alignSelf: "center" },
  h1: { color: c.text, fontSize: 26, fontWeight: "900", letterSpacing: -0.4 },
  muted: { color: c.textMuted, fontSize: 13.5, lineHeight: 19 },
  body: { color: c.textSecondary, fontSize: 14.5, lineHeight: 20 },
  strong: { color: c.text, fontWeight: "800" },
});

/** Floating feedback above the fixed dock — visible wherever the user
 * acted, instead of a message stranded at the top of a long page.
 * Auto-dismisses; optional action (e.g. Undo / View). */
export function FloatingNotice({ text, error, onClose, actionLabel, onAction }: {
  text: string; error?: boolean; onClose: () => void;
  actionLabel?: string; onAction?: () => void;
}) {
  const { colors } = useTheme();
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(onClose, error ? 7000 : 5000);
    return () => clearTimeout(t);
  }, [text, error, onClose]);
  if (!text) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{
      position: Platform.OS === "web" ? "fixed" as never : "absolute",
      left: 16, right: 16, bottom: 96, zIndex: 60, elevation: 12,
      maxWidth: 560, marginHorizontal: "auto" as never,
      flexDirection: "row", alignItems: "center", gap: SPACING.sm,
      backgroundColor: colors.surface, borderWidth: 1,
      borderColor: error ? colors.dangerBorder : colors.borderStrong,
      borderRadius: 16, paddingHorizontal: SPACING.lg,
      paddingVertical: SPACING.md,
      shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 } }}>
      <Ionicons name={error ? "alert-circle-outline" : "checkmark-circle-outline"}
        size={20} color={error ? colors.error : colors.accentIcon} />
      <Text style={{ flex: 1, color: colors.text, fontSize: 13.5,
        lineHeight: 18, fontWeight: "600" }}>{text}</Text>
      {!!actionLabel && !!onAction && (
        <Pressable onPress={onAction} accessibilityRole="button"
          accessibilityLabel={actionLabel} hitSlop={8}
          style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 6 }}>
          <Text style={{ color: colors.accentIcon, fontWeight: "800",
            fontSize: 14 }}>{actionLabel}</Text>
        </Pressable>)}
      <Pressable onPress={onClose} accessibilityRole="button"
        accessibilityLabel="Dismiss message" hitSlop={8}
        style={{ width: 36, height: 44, alignItems: "center",
          justifyContent: "center" }}>
        <Ionicons name="close" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

/** Progressive-disclosure row: keeps long tool hubs calm until tapped. */
export function Accordion({ title, sub, icon, open, onToggle, children }: {
  title: string; sub?: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  open: boolean; onToggle: () => void; children?: ReactNode;
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={s.card}>
      <Pressable onPress={onToggle} accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [{ flexDirection: "row",
          alignItems: "center", gap: SPACING.md, minHeight: 48 },
          pressed && { opacity: 0.7 }]}>
        <View style={s.iconWrap}>
          <Ionicons name={icon} size={20} color={colors.accentIcon} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{title}</Text>
          {!!sub && <Text style={s.sub}>{sub}</Text>}
        </View>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20}
          color={colors.textMuted} />
      </Pressable>
      {open && <View style={{ gap: SPACING.sm + 2 }}>{children}</View>}
    </View>
  );
}
