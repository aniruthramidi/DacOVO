import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemePreference = "light" | "dark" | "amoled" | "system";
export type ColorScheme = "light" | "dark";

export interface ThemeColors {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  placeholder: string;
  accent: string;
  accentIcon: string;
  onAccent: string;
  danger: string;
  dangerBorder: string;
  track: string;
  statBg: string;
  pressedCard: string;
  overlay: string;
  heroGradient: [string, string, string];
}

// Strict 2-color theme: cyan accents on black/white/grey only.
const CYAN = "#00E5FF";
const DARK: ThemeColors = {
  bg: "#050505", surface: "#0D0D0D", surfaceAlt: "#111111",
  border: "#262626", borderStrong: "#404040",
  text: "#FFFFFF", textSecondary: "#E0E0E0", textMuted: "#9E9E9E", placeholder: "#616161",
  accent: CYAN, accentIcon: CYAN, onAccent: "#000000",
  danger: "#FFFFFF", dangerBorder: "#616161", track: "#262626",
  statBg: "rgba(255,255,255,0.06)", pressedCard: "#161616",
  overlay: "rgba(0,0,0,0.6)", heroGradient: ["#00363D", "#0D0D0D", "#050505"],
};

const AMOLED: ThemeColors = {
  bg: "#000000", surface: "#000000", surfaceAlt: "#0A0A0A",
  border: "#1F1F1F", borderStrong: "#00E5FF",
  text: "#FFFFFF", textSecondary: "#E0E0E0", textMuted: "#9E9E9E", placeholder: "#616161",
  accent: CYAN, accentIcon: CYAN, onAccent: "#000000",
  danger: "#FFFFFF", dangerBorder: "#616161", track: "#1F1F1F",
  statBg: "rgba(0,229,255,0.08)", pressedCard: "#0A0A0A",
  overlay: "rgba(0,0,0,0.7)", heroGradient: ["#00262B", "#000000", "#000000"],
};

const LIGHT: ThemeColors = {
  bg: "#FFFFFF", surface: "#FFFFFF", surfaceAlt: "#F5F5F5",
  border: "#E0E0E0", borderStrong: "#BDBDBD",
  text: "#000000", textSecondary: "#212121", textMuted: "#616161", placeholder: "#9E9E9E",
  accent: CYAN, accentIcon: "#00838F", onAccent: "#000000",
  danger: "#000000", dangerBorder: "#9E9E9E", track: "#E0E0E0",
  statBg: "rgba(0,0,0,0.05)", pressedCard: "#F5F5F5",
  overlay: "rgba(0,0,0,0.45)", heroGradient: ["#B2EBF2", "#E0F7FA", "#FFFFFF"],
};

const KEY = "trackly.theme.v1";
// Dark is the default so the app keeps its original look until changed in Settings.
const DEFAULT_PREFERENCE: ThemePreference = "dark";

interface ThemeContextValue {
  preference: ThemePreference;
  scheme: ColorScheme;
  colors: ThemeColors;
  setPreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: DEFAULT_PREFERENCE,
  scheme: "dark",
  colors: DARK,
  setPreference: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>(DEFAULT_PREFERENCE);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((raw) => {
      if (raw === "light" || raw === "dark" || raw === "amoled" || raw === "system") setPreferenceState(raw);
    }).catch(() => {}).finally(() => setReady(true));
  }, []);

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    AsyncStorage.setItem(KEY, pref).catch(() => {});
  }, []);

  const scheme: ColorScheme =
    preference === "system" ? (systemScheme === "light" ? "light" : "dark")
    : preference === "light" ? "light" : "dark";

  const value = useMemo<ThemeContextValue>(() => ({
    preference,
    scheme,
    colors: preference === "amoled" ? AMOLED : scheme === "dark" ? DARK : LIGHT,
    setPreference,
  }), [preference, scheme, setPreference]);

  // Hold first paint until the saved preference loads, so a saved Light
  // theme doesn't flash dark on launch.
  if (!ready) return <View style={{ flex: 1, backgroundColor: DARK.bg }} />;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
