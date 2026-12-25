import { useMemo } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { PRIVACY_POLICY, TERMS } from "@/lib/legal";
import { ThemeColors, useTheme } from "@/lib/theme";

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const { colors } = useTheme();
  const s = useMemo(() => makeStyles(colors), [colors]);
  return (
    <ScrollView style={s.wrap}
      contentContainerStyle={{ padding: 20, paddingBottom: 128,
        width: "100%", maxWidth: 820, alignSelf: "center" }}>
      <Text style={s.body} selectable>
        {doc === "terms" ? TERMS : PRIVACY_POLICY}
      </Text>
    </ScrollView>
  );
}

function makeStyles(c: ThemeColors) {
  return StyleSheet.create({
    wrap: { flex: 1, backgroundColor: c.bg },
    body: { color: c.textSecondary, fontSize: 15, lineHeight: 23 },
  });
}
