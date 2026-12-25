import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { DEFAULT_BACKEND_URL } from "./backend";

/** Dacovo account client. Guest mode is the default — the app works
 * fully without an account; signing in only adds identity/sync-ready
 * state. Token lives in SecureStore on native, AsyncStorage on web. */
export interface DacovoUser { id: string; email: string; name: string }
const TOKEN_KEY = "dacovo.authToken.v1";
const USER_KEY = "dacovo.authUser.v1";
const GUEST_KEY = "dacovo.guest.v1";
const GMAIL_SESSION_KEY = "trackly.gmailSession.v1";

async function tokenGet(): Promise<string | null> {
  if (Platform.OS !== "web") {
    try { const S = await import("expo-secure-store"); return await S.getItemAsync(TOKEN_KEY); } catch { /* fall through */ }
  }
  return AsyncStorage.getItem(TOKEN_KEY);
}
async function tokenSet(v: string | null): Promise<void> {
  if (Platform.OS !== "web") {
    try {
      const S = await import("expo-secure-store");
      if (v) await S.setItemAsync(TOKEN_KEY, v); else await S.deleteItemAsync(TOKEN_KEY);
      return;
    } catch { /* fall through */ }
  }
  if (v) await AsyncStorage.setItem(TOKEN_KEY, v); else await AsyncStorage.removeItem(TOKEN_KEY);
}

export const loadAuthToken = tokenGet;
export async function loadUser(): Promise<DacovoUser | null> {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) as DacovoUser : null;
  } catch { return null; }
}
export const isGuest = async () => (await AsyncStorage.getItem(GUEST_KEY)) === "1";
export const setGuest = async (v: boolean) =>
  v ? AsyncStorage.setItem(GUEST_KEY, "1") : AsyncStorage.removeItem(GUEST_KEY);

type Outcome = { ok: true; user: DacovoUser } | { ok: false; message: string };
async function call(path: string, body?: unknown): Promise<any> {
  const token = await tokenGet();
  const gmailSid = await AsyncStorage.getItem(GMAIL_SESSION_KEY).catch(() => null);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const r = await fetch(`${DEFAULT_BACKEND_URL}${path}`, {
      method: "POST", signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "X-Trackly-Client": "app",
        ...(token ? { "X-Dacovo-Auth": token } : {}),
        ...(gmailSid ? { "X-Trackly-Session": gmailSid } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof data.detail === "string"
      ? data.detail : "Something went wrong. Please try again.");
    return data;
  } finally { clearTimeout(timer); }
}
async function finish(data: { token: string;
    user: DacovoUser }): Promise<Outcome> {
  await tokenSet(data.token);
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(data.user));
  await setGuest(false);
  return { ok: true, user: data.user };
}
export async function signup(name: string, email: string, password: string): Promise<Outcome> {
  try { return await finish(await call("/api/auth/signup", { name, email, password })); }
  catch (e) { return { ok: false, message: e instanceof Error ? e.message : "Signup failed." }; }
}
export async function signin(email: string, password: string): Promise<Outcome> {
  try { return await finish(await call("/api/auth/signin", { email, password })); }
  catch (e) { return { ok: false, message: e instanceof Error ? e.message : "Sign-in failed." }; }
}
/** Forgot password: server emails an expiring single-use reset link
 * (hashed token server-side) and always answers generically, so the
 * response never reveals whether the account exists. When no email
 * provider (Resend/SMTP) is configured on the backend, the response
 * says so honestly via emailResetConfigured=false. */
export async function requestPasswordReset(email: string): Promise<{
    ok: boolean; message: string; emailResetConfigured: boolean }> {
  try {
    const data = await call("/api/auth/forgot-password", { email });
    return { ok: true,
      message: typeof data.message === "string" ? data.message
        : "If an account exists for that email, a password reset link is on its way.",
      emailResetConfigured: data.emailResetConfigured === true };
  } catch (e) {
    return { ok: false, emailResetConfigured: false,
      message: e instanceof Error ? e.message : "Could not request a reset link." };
  }
}
/** Complete reset from the emailed link (?token=…). On success all
 * old sessions are revoked server-side and this device signs in. */
export async function resetPasswordWithToken(token: string,
    newPassword: string): Promise<Outcome> {
  try {
    return await finish(await call("/api/auth/reset-password-token",
      { token, new_password: newPassword }));
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Reset failed." };
  }
}
/** Whether the backend has an email provider for reset links. */
export async function emailResetConfigured(): Promise<boolean | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const r = await fetch(`${DEFAULT_BACKEND_URL}/api/health`,
      { signal: ctrl.signal, headers: { "X-Trackly-Client": "app" } });
    clearTimeout(timer);
    if (!r.ok) return null;
    const data = await r.json().catch(() => ({}));
    return data.emailResetConfigured === true;
  } catch { return null; }
}
export async function signout(): Promise<void> {
  try { await call("/api/auth/signout"); } catch { /* local sign-out still applies */ }
  await tokenSet(null);
  await AsyncStorage.removeItem(USER_KEY);
}
/** Delete account: server re-hashes the password and constant-time
 * compares it with the stored one-way PBKDF2 hash; a mismatch is
 * denied (access is never generated). Requires typing DELETE.
 * On success: user/sessions/reset tokens + Gmail tokens/server
 * data deleted server-side; locally signed out into guest mode. */
export async function deleteAccount(password: string,
    confirmation: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    await call("/api/auth/delete", { password, confirmation });
  } catch (e) {
    return { ok: false,
      message: e instanceof Error ? e.message : "Could not delete account." };
  }
  await tokenSet(null);
  await AsyncStorage.removeItem(USER_KEY);
  await AsyncStorage.removeItem(GMAIL_SESSION_KEY);
  await setGuest(true);
  return { ok: true };
}
