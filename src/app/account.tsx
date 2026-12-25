import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { DacovoUser, deleteAccount, isGuest, loadUser,
  regenerateRecoveryCodes, resetPassword, setGuest,
  signin, signout, signup } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { Btn, Chip, FadeIn, Field, Notice, pageStyle, Row, Section } from "@/components/ui";
import { DacovoLogo } from "@/components/Logo";
import { Alert } from "@/lib/alert";

export default function Account() {
  const router = useRouter();
  const { colors } = useTheme();
  const pg = useMemo(() => pageStyle(colors), [colors]);
  const [user, setUser] = useState<DacovoUser | null>(null);
  const [guest, setGuestState] = useState(false);
  const [tab, setTab] = useState<"signin" | "signup" | "reset">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [shownCodes, setShownCodes] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    setUser(await loadUser());
    setGuestState(await isGuest());
    setLoaded(true);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function submit() {
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErr("Enter a valid email address."); return;
    }
    if (tab === "signup" && !name.trim()) { setErr("Enter your name."); return; }
    if (tab === "reset" && recoveryCode.trim().length < 8) {
      setErr("Enter a recovery code you saved at signup."); return;
    }
    if (tab !== "signin" && (password.length < 8
        || !/[A-Za-z]/.test(password) || !/\d/.test(password))) {
      setErr("Password must be 8+ characters with a letter and a number."); return;
    }
    if (tab === "signin" && password.length < 8) {
      setErr("Password must be at least 8 characters."); return;
    }
    setErr(""); setBusy(true);
    const r = tab === "signup" ? await signup(name, email, password)
      : tab === "reset" ? await resetPassword(email, recoveryCode, password)
      : await signin(email, password);
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    setUser(r.user); setGuestState(false); setPassword(""); setRecoveryCode("");
    if (r.recoveryCodes?.length) {
      // Shown once — user must save before continuing.
      setShownCodes(r.recoveryCodes);
    } else {
      Alert.alert("Welcome", `Signed in as ${r.user.email}.`,
        [{ text: "OK", onPress: () => router.navigate("/") }]);
    }
  }

  return (
    <ScrollView style={pg.wrap} contentContainerStyle={pg.content}
      keyboardShouldPersistTaps="handled">
      <FadeIn>
        <DacovoLogo size={64} accent={colors.accent} />
        <Text style={[pg.h1, { marginTop: 12 }]}>Account</Text>
        <Text style={pg.muted}>Guest mode works fully — parcels stay on this device. An account keeps your identity ready for cloud sync and Premium.</Text>
      </FadeIn>

      {!loaded ? (
        <Text style={pg.muted} accessibilityLiveRegion="polite">Loading account…</Text>
      ) : user ? (
        <FadeIn>
          <Section title={user.name} icon="person-circle-outline" sub={user.email}>
            {!!shownCodes.length && (<>
              <Notice text="Save these recovery codes now — shown once. Each code resets your password once if you forget it. Keep them somewhere safe, not in a parcel note." />
              {shownCodes.map((c) => (
                <Text key={c} selectable accessibilityLabel={`Recovery code ${c}`}
                  style={[pg.strong, { letterSpacing: 1 }]}>{c}</Text>))}
              <Btn label="I saved my recovery codes" icon="checkmark-circle-outline"
                onPress={() => { setShownCodes([]); router.navigate("/"); }} />
            </>)}
            <Btn label="Generate new recovery codes" ghost icon="key-outline"
              onPress={async () => {
                const codes = await regenerateRecoveryCodes();
                if (codes?.length) setShownCodes(codes);
                else setErr("Could not generate codes. Sign in again and retry.");
              }} />
            <Btn label="Sign out" ghost icon="log-out-outline" onPress={async () => {
              await signout(); setUser(null);
            }} />
            <Btn label="Delete account" ghost icon="trash-outline" onPress={() =>
              Alert.alert("Delete account?", "Your Dacovo account is deleted. Parcels on this device stay.",
                [{ text: "Cancel", style: "cancel" },
                 { text: "Delete", style: "destructive", onPress: async () => {
                    if (await deleteAccount()) setUser(null);
                    else setErr("Could not delete. Sign in again and retry.");
                  } }])} />
            <Notice text={err} error />
          </Section>
        </FadeIn>
      ) : (
        <FadeIn delay={60}>
          <Section title={tab === "signup" ? "Create account"
              : tab === "reset" ? "Reset password" : "Sign in"}
            icon="person-outline"
            sub={tab === "reset"
              ? "Use a recovery code saved at signup. No email reset link — codes are the recovery path."
              : "Password is hashed on the server — never stored in plain text. Signup shows one-time recovery codes; save them."}>
            <Row>
              <Chip label="Sign in" on={tab === "signin"} onPress={() => setTab("signin")} />
              <Chip label="Sign up" on={tab === "signup"} onPress={() => setTab("signup")} />
              <Chip label="Forgot password" on={tab === "reset"} onPress={() => setTab("reset")} />
            </Row>
            {tab === "signup" && (
              <Field label="Name" value={name} onChangeText={setName}
                placeholder="Your name" autoCapitalize="words" />)}
            <Field label="Email" value={email} onChangeText={setEmail}
              placeholder="you@example.com" autoCapitalize="none"
              keyboardType="email-address" autoComplete="email" />
            {tab === "reset" && (
              <Field label="Recovery code" value={recoveryCode}
                onChangeText={setRecoveryCode} placeholder="DACO-XXXX-XXXX-XXXX"
                autoCapitalize="characters" autoComplete="one-time-code" />)}
            <Field label={tab === "reset" ? "New password" : "Password"}
              value={password} onChangeText={setPassword}
              placeholder={tab === "signin" ? "Your password" : "8+ chars, letter + number"}
              secureTextEntry autoCapitalize="none"
              autoComplete={tab === "signin" ? "current-password" : "new-password"} />
            <Notice text={err} error />
            <Btn label={busy ? "Please wait…" : tab === "signup" ? "Create account"
                : tab === "reset" ? "Reset password" : "Sign in"}
              icon="arrow-forward-circle-outline" busy={busy} onPress={submit} />
            <Btn label={guest ? "Continuing as guest ✓" : "Continue as guest"}
              ghost icon="person-outline" onPress={async () => {
                await setGuest(true); setGuestState(true); router.navigate("/");
              }} />
          </Section>
        </FadeIn>
      )}

      <FadeIn delay={120}>
        <Section title="Your Dacovo" icon="grid-outline"
          sub="Family, addresses, Premium and settings live here.">
          <Btn label="Family & sharing" ghost icon="people-outline"
            onPress={() => router.push("/family")} />
          <Btn label="Utilities · OTP · Premium" ghost icon="construct-outline"
            onPress={() => router.push("/tools")} />
          <Btn label="Settings" ghost icon="settings-outline"
            onPress={() => router.push("/settings")} />
        </Section>
      </FadeIn>
    </ScrollView>
  );
}
