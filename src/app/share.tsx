import { useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { Link, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { parseSharePayload } from "@/lib/features";
import { STATUS_LABEL, Status } from "@/lib/parcels";
import { useTheme } from "@/lib/theme";
import { FadeIn, pageStyle, Section } from "@/components/ui";
import { DacovoLogo } from "@/components/Logo";

/** Public share page — works from a link, no app/account needed.
 * Data travels inside the link itself; nothing is stored server-side. */
export default function ShareScreen() {
  const { d } = useLocalSearchParams<{ d?: string }>();
  const { colors } = useTheme();
  const pg = useMemo(() => pageStyle(colors), [colors]);
  const data = d ? parseSharePayload(d) : null;
  const status = data && data.s in STATUS_LABEL
    ? STATUS_LABEL[data.s as Status] : data?.s;
  return (
    <ScrollView style={pg.wrap} contentContainerStyle={[pg.content, { paddingBottom: 48 }]}>
      <FadeIn>
        <DacovoLogo size={64} accent={colors.accent} />
        <Text style={[pg.h1, { marginTop: 12 }]}>Shared parcel</Text>
        <Text style={pg.muted}>Every parcel, tracked.</Text>
      </FadeIn>
      {data ? (
        <FadeIn delay={60}>
          <Section title={data.i} icon="cube-outline"
            sub={`${data.c} · ${data.t}`}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Ionicons name="bicycle-outline" size={22} color={colors.accentIcon} />
              <Text style={[pg.body, { fontSize: 17 }]}>
                <Text style={pg.strong}>{status}</Text> · {data.e}</Text>
            </View>
            {!!(data.from || data.now || data.to) && (
              <Text style={pg.body}>
                {[data.from, data.now ? `now ${data.now}` : "", data.to]
                  .filter(Boolean).join(" → ")}</Text>)}
            <Text style={pg.muted}>Shared from Dacovo. Status was captured when the link was created.</Text>
          </Section>
        </FadeIn>
      ) : (
        <FadeIn delay={60}>
          <Section title="Link not readable" icon="alert-circle-outline"
            sub="Ask the sender to share again from Dacovo." />
        </FadeIn>
      )}
      <Link href="/" accessibilityLabel="Track your parcels in Dacovo"
        style={{ color: colors.accentIcon, fontWeight: "800", fontSize: 15,
          paddingVertical: 12 }}>
        Track your parcels in Dacovo →
      </Link>
    </ScrollView>
  );
}
