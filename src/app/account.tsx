import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, Text } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { DacovoUser, emailResetConfigured, isGuest, loadUser,
  requestPasswordReset, setGuest, signin, signout, signup } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { Btn, Chip, FadeIn, Field, Notice, pageStyle, Row, Section } from "@/components/ui";
import { DacovoLogo } from "@/components/Logo";
import { DeleteAccountSection } from "@/components/DeleteAccount";
import Constants from "expo-constants";
import { COPYRIGHT } from "@/lib/parcels";
import { SUPPORT_EMAIL } from "@/lib/legal";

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
  const [err, setErr] = useState("");
  const [resetMsg, setResetMsg] = useState("");
  const [resetReady, setResetReady] = useState<boolean | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    setUser(await loadUser());
    setGuestState(await isGuest());
    setLoaded(true);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    if (tab === "reset") emailResetConfigured().then(setResetReady);
  }, [tab]);

  async function submit() {
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErr("Enter a valid email address."); return;
    }
    if (tab === "signup" && !name.trim()) { setErr("Enter your name."); return; }
    if (tab === "signup" && (password.length < 8
        || !/[A-Za-z]/.test(password) || !/\d/.test(password))) {
      setErr("Password must be 8+ characters with a letter and a number."); return;
    }
    if (tab === "signin" && password.length < 8) {
      setErr("Password must be at least 8 characters."); return;
    }
    setErr(""); setResetMsg(""); setBusy(true);
    if (tab === "reset") {
      const r = await requestPasswordReset(email.trim());
      setBusy(false);
      setResetReady(r.emailResetConfigured);
      if (!r.ok) { setErr(r.message); return; }
      // Generic by design: same message whether or not the account
      // exists, so this never reveals registered emails.
      setResetMsg(r.emailResetConfigured ? r.message
        : "Email reset isn't set up on the server yet, so no link was "
          + "sent. The Dacovo backend needs a Resend or SMTP provider "
          + "in its env (see backend/.env.example). Guest mode still "
          + "works fully meanwhile.");
      return;
    }
    const r = tab === "signup" ? await signup(name, email, password)
      : await signin(email, password);
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    setUser(r.user); setGuestState(false); setPassword("");
    router.navigate("/");
  }
  return (
    <ScrollView style={pg.wrap} contentContainerStyle={pg.content}
      keyboardShouldPersistTaps="handled">
      <FadeIn>
        <DacovoLogo size={64} accent={colors.accent} />
        <Text style={[pg.muted, { marginTop: 12 }]}>Guest mode works fully — parcels stay on this device. An account keeps your identity ready for cloud sync and Premium.</Text>
      </FadeIn>

      {!loaded ? (
        <Text style={pg.muted} accessibilityLiveRegion="polite">Loading account…</Text>
      ) : user ? (
        <FadeIn>
          <Section title={user.name} icon="person-circle-outline" sub={user.email}>
            <Btn label="Sign out" ghost icon="log-out-outline" onPress={async () => {
              await signout(); setUser(null);
              setErr("Signed out. You can continue as guest.");
            }} />
            <Notice text={err} error />
          </Section>
        </FadeIn>
      ) : (
        <FadeIn delay={60}>
          <Section title={tab === "signup" ? "Create account"
              : tab === "reset" ? "Reset password" : "Sign in"}
            icon="person-outline"
            sub={tab === "reset"
              ? "We email you an expiring single-use reset link. The response is the same whether or not the account exists."
              : "Password is hashed on the server — never stored in plain text. Forgot it later? Reset by email link."}>
            <Row>
              {([["signin", "Sign in"], ["signup", "Sign up"],
                 ["reset", "Forgot password"]] as const).map(([id, label]) => (
                <Chip key={id} label={label} on={tab === id}
                  onPress={() => { setTab(id); setErr(""); setResetMsg(""); setPassword(""); }} />))}
            </Row>
            {tab === "signup" && (
              <Field label="Name" value={name} onChangeText={setName}
                placeholder="Your name" autoCapitalize="words"
                autoComplete="name" returnKeyType="next" />)}
            <Field label="Email" value={email} onChangeText={setEmail}
              placeholder="you@example.com" autoCapitalize="none"
              keyboardType="email-address" autoComplete="email"
              returnKeyType="next" />
            {tab !== "reset" && (
              <Field label="Password"
                value={password} onChangeText={setPassword}
                placeholder={tab === "signin" ? "Your password" : "8+ chars, letter + number"}
                secureTextEntry autoCapitalize="none" returnKeyType="done"
                onSubmitEditing={submit}
                autoComplete={tab === "signin" ? "current-password" : "new-password"} />)}
            {tab === "reset" && resetReady === false && (
              <Notice text="Email reset isn't set up on the server yet (needs a Resend or SMTP provider in backend env), so links cannot be sent right now. Guest mode still works fully." />)}
            <Notice text={resetMsg} />
            <Notice text={err} error />
            <Btn label={busy ? "Please wait…" : tab === "signup" ? "Create account"
                : tab === "reset" ? "Email me a reset link" : "Sign in"}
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
          sub="More tools, family, addresses, Premium and settings live here.">
          <Btn label="More tools" ghost icon="grid-outline"
            onPress={() => router.navigate("/more")} />
          <Btn label="Family & sharing" ghost icon="people-outline"
            onPress={() => router.navigate("/family")} />
          <Btn label="Utilities · OTP · Premium" ghost icon="construct-outline"
            onPress={() => router.navigate("/tools")} />
          <Btn label="Settings" ghost icon="settings-outline"
            onPress={() => router.navigate("/settings")} />
        </Section>
        <Section title="About" icon="information-circle-outline"
          sub={`Dacovo v${Constants.expoConfig?.version ?? "1.4.0"} — Every parcel, tracked.`}>
          <Text style={{ color: colors.textMuted, lineHeight: 20 }}>
            {COPYRIGHT}{"\n"}Support: {SUPPORT_EMAIL}
          </Text>
        </Section>
      </FadeIn>
      {!!user && (
        <FadeIn delay={180}>
          <DeleteAccountSection onDeleted={() => {
            setUser(null); setGuestState(true);
          }} />
        </FadeIn>)}
    </ScrollView>
  );
}
