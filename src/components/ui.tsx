import { ReactNode, useEffect, useMemo, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SPACING, ThemeColors, useTheme } from "@/lib/theme";

/** Shared UI kit — one spacing scale, one colour system (accent +
 * black/white/grey), native-driver animations for a 120fps feel. */

export function FadeIn({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.timing(anim, { toValue: 1, duration: 320, delay, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [anim, delay]);
  return <Animated.View style={{ opacity: anim,
    transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }}>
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
          <Text style={s.title}>{title}</Text>
          {!!sub && <Text style={s.sub}>{sub}</Text>}
        </View>
      </View>
      <View style={{ gap: SPACING.md }}>{children}</View>
    </View>
  );
}

export function Field({ label, ...props }: { label: string } &
    React.ComponentProps<typeof TextInput>) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={{ gap: SPACING.xs }}>
      <Text style={s.label}>{label}</Text>
      <TextInput {...props} style={[s.input, props.multiline && { minHeight: 96, textAlignVertical: "top" }]}
        placeholderTextColor={colors.placeholder} accessibilityLabel={label} />
    </View>
  );
}

export function Btn({ label, onPress, ghost, disabled, icon }: {
  label: string; onPress: () => void; ghost?: boolean; disabled?: boolean;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
}) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  const [scale] = useState(() => new Animated.Value(1));
  const press = (v: number) => Animated.spring(scale,
    { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable onPress={onPress} disabled={disabled}
        onPressIn={() => press(0.97)} onPressOut={() => press(1)}
        accessibilityRole="button" accessibilityLabel={label}
        accessibilityState={{ disabled: !!disabled }}
        style={({ pressed }) => [ghost ? s.btnGhost : s.btn,
          (pressed || disabled) && { opacity: disabled ? 0.45 : 0.85 }]}>
        {!!icon && <Ionicons name={icon} size={18}
          color={ghost ? colors.accentIcon : colors.onAccent} />}
        <Text style={ghost ? s.btnGhostT : s.btnT}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      style={({ pressed }) => [s.chip, on && s.chipOn, pressed && { opacity: 0.7 }]}>
      <Text style={[s.chipT, on && s.chipTOn]}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm }}>{children}</View>;
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
      borderRadius: SPACING.radius, padding: SPACING.card, gap: SPACING.md },
    head: { flexDirection: "row", alignItems: "center", gap: SPACING.md },
    iconWrap: { width: 40, height: 40, borderRadius: 13, backgroundColor: c.surfaceAlt,
      alignItems: "center", justifyContent: "center" },
    title: { color: c.text, fontSize: 17, fontWeight: "800" },
    sub: { color: c.textMuted, fontSize: 12.5, marginTop: 2, lineHeight: 17 },
    label: { color: c.textSecondary, fontSize: 13, fontWeight: "700" },
    input: { backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border,
      borderRadius: 14, paddingHorizontal: SPACING.lg, paddingVertical: 13,
      color: c.text, fontSize: 15, minHeight: 50 },
    btn: { backgroundColor: c.accent, borderRadius: 15, minHeight: 50,
      paddingHorizontal: SPACING.xl, flexDirection: "row", gap: SPACING.sm,
      alignItems: "center", justifyContent: "center" },
    btnT: { color: c.onAccent, fontSize: 15, fontWeight: "800" },
    btnGhost: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 15, minHeight: 50,
      paddingHorizontal: SPACING.xl, flexDirection: "row", gap: SPACING.sm,
      alignItems: "center", justifyContent: "center", backgroundColor: c.surface },
    btnGhostT: { color: c.text, fontSize: 15, fontWeight: "700" },
    chip: { borderWidth: 1, borderColor: c.border, borderRadius: 999,
      paddingHorizontal: 14, paddingVertical: 9, backgroundColor: c.surface },
    chipOn: { backgroundColor: c.accent, borderColor: c.accent },
    chipT: { color: c.textSecondary, fontSize: 13.5, fontWeight: "700" },
    chipTOn: { color: c.onAccent },
  });
}
export const pageStyle = (c: ThemeColors) => StyleSheet.create({
  wrap: { flex: 1, backgroundColor: c.bg },
  content: { padding: SPACING.page, paddingBottom: 120, gap: SPACING.lg,
    width: "100%", maxWidth: 760, alignSelf: "center" },
  h1: { color: c.text, fontSize: 26, fontWeight: "900", letterSpacing: -0.4 },
  muted: { color: c.textMuted, fontSize: 13.5, lineHeight: 19 },
  body: { color: c.textSecondary, fontSize: 14.5, lineHeight: 20 },
  strong: { color: c.text, fontWeight: "800" },
});
