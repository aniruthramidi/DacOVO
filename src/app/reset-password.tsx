import { useMemo, useState } from "react";
import { ScrollView, Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { resetPasswordWithToken } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { Btn, FadeIn, Field, Notice, pageStyle, Section } from "@/components/ui";
import { DacovoLogo } from "@/components/Logo";

/** Landing page for the emailed reset link: /reset-password?token=…
 * Token is single-use and expiring (hashed server-side); on success
 * every old session is revoked and this device signs in. */
export default function ResetPassword() {
  const router = useRouter();
  const { colors } = useTheme();
  const pg = useMemo(() => pageStyle(colors), [colors]);
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === "string" ? params.token : "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);

  async function submit() {
    if (busy) return;
    if (password.length < 8 || !/[A-Za-z]/.test(password)
        || !/\d/.test(password)) {
      setErr("Password must be 8+ characters with a letter and a number.");
      return;
    }
    if (password !== confirm) {
      setErr("Passwords do not match."); return;
    }
    setErr(""); setBusy(true);
    const r = await resetPasswordWithToken(token, password);
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    setDone(true);
  }

  return (
    <ScrollView style={pg.wrap} contentContainerStyle={pg.content}
      keyboardShouldPersistTaps="handled">
      <FadeIn>
        <DacovoLogo size={64} accent={colors.accent} />
        <Text style={[pg.muted, { marginTop: 12 }]}>
          Choose a new password for your Dacovo account. This link works
          once and expires soon; resetting signs out every other device.
        </Text>
      </FadeIn>
      <FadeIn delay={60}>
        {done ? (
          <Section title="Password updated" icon="checkmark-circle-outline"
            sub="You are signed in on this device.">
            <Btn label="Go to my parcels" icon="cube-outline"
              onPress={() => router.navigate("/")} />
          </Section>
        ) : !token ? (
          <Section title="Reset link missing" icon="link-outline"
            sub="Open the link from your email, or request a new one.">
            <Btn label="Request a reset link" icon="mail-outline"
              onPress={() => router.navigate("/account")} />
          </Section>
        ) : (
          <Section title="New password" icon="key-outline"
            sub="Password is hashed on the server — never stored in plain text.">
            <Field label="New password" value={password}
              onChangeText={setPassword} secureTextEntry
              placeholder="8+ chars, letter + number" autoCapitalize="none"
              autoComplete="new-password" returnKeyType="next" />
            <Field label="Confirm new password" value={confirm}
              onChangeText={setConfirm} secureTextEntry
              placeholder="Repeat it" autoCapitalize="none"
              autoComplete="new-password" returnKeyType="done"
              onSubmitEditing={submit} />
            <Notice text={err} error />
            <Btn label={busy ? "Please wait…" : "Set new password"}
              icon="arrow-forward-circle-outline" busy={busy}
              onPress={submit} />
            <Btn label="Request a new link instead" ghost
              icon="mail-outline"
              onPress={() => router.navigate("/account")} />
          </Section>
        )}
      </FadeIn>
    </ScrollView>
  );
}
