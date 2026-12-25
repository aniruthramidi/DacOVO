import { useCallback, useState } from "react";
import { Text } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { DacovoUser, deleteAccount, loadUser } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { Btn, Field, Notice, pageStyle, Section } from "@/components/ui";

/** Account deletion, shown in both Account and Settings.
 * Requires the current password (re-hashed + compared server-side
 * against the stored one-way PBKDF2 hash) and typing DELETE.
 * On success the server deletes the user, all sessions, recovery
 * codes and any Gmail tokens/server data for this device, and the
 * app continues as guest. Parcels saved on this device stay. */
export function DeleteAccountSection({ onDeleted }: {
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const pg = pageStyle(colors);
  const [user, setUser] = useState<DacovoUser | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);

  const load = useCallback(async () => {
    setUser(await loadUser());
    setLoaded(true);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function submit() {
    if (busy || confirmation !== "DELETE" || !password) return;
    setErr(""); setBusy(true);
    const r = await deleteAccount(password, confirmation);
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    setPassword(""); setConfirmation(""); setUser(null); setDone(true);
    onDeleted?.();
  }

  return (
    <Section title="Delete account" icon="trash-outline"
      sub="Permanently deletes your Dacovo account, sessions, recovery codes and Gmail access/server data. Parcels on this device stay, and you continue as guest.">
      {!loaded ? (
        <Text style={pg.muted} accessibilityLiveRegion="polite">
          Loading account…</Text>
      ) : done ? (
        <Notice text="Account deleted. You are now continuing as guest." />
      ) : !user ? (
        <>
          <Text style={pg.muted}>
            Sign in first — deletion needs your account password.</Text>
          <Btn label="Go to Account" ghost icon="person-outline"
            onPress={() => router.navigate("/account")} />
        </>
      ) : (
        <>
          <Text style={pg.muted}>Signed in as {user.email}. Enter your
            password and type DELETE to confirm. This cannot be undone.</Text>
          <Field label="Current password" value={password}
            onChangeText={setPassword} placeholder="Your password"
            secureTextEntry autoCapitalize="none"
            autoComplete="current-password" />
          <Field label="Type DELETE to confirm" value={confirmation}
            onChangeText={setConfirmation} placeholder="DELETE"
            autoCapitalize="characters" autoCorrect={false} />
          <Notice text={err} error />
          <Btn label={busy ? "Deleting…" : "Delete my account"}
            icon="trash-outline" busy={busy}
            disabled={confirmation !== "DELETE" || !password}
            accessibilityLabel="Delete my account permanently"
            onPress={submit} />
        </>
      )}
    </Section>
  );
}
