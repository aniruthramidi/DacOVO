import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemePreference = "light" | "dark" | "system";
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

const DARK: ThemeColors = {
  bg: "#0B0F14",
  surface: "#141B24",
  surfaceAlt: "#10161F",
  border: "#223041",
  borderStrong: "#33465C",
  text: "#FFFFFF",
  textSecondary: "#C7D2E0",
  textMuted: "#8B9BB4",
  placeholder: "#5C6B7E",
  accent: "#FFB020",
  accentIcon: "#FFB020",
  onAccent: "#111111",
  danger: "#FF6B6B",
  dangerBorder: "#5C2B2B",
  track: "#223041",
  statBg: "rgba(255,255,255,0.05)",
  pressedCard: "#18222E",
  overlay: "rgba(0,0,0,0.55)",
  heroGradient: ["#2A1E08", "#141B24", "#0B0F14"],
};

const LIGHT: ThemeColors = {
  bg: "#F4F6F9",
  surface: "#FFFFFF",
  surfaceAlt: "#EEF2F7",
  border: "#DCE3EC",
  borderStrong: "#B9C6D6",
  text: "#10161F",
  textSecondary: "#33465C",
  textMuted: "#5C6B7E",
  placeholder: "#8B9BB4",
  accent: "#FFB020",
  accentIcon: "#C47A00",
  onAccent: "#111111",
  danger: "#D64545",
  dangerBorder: "#E5B4B4",
  track: "#DCE3EC",
  statBg: "rgba(16,22,31,0.05)",
  pressedCard: "#EEF2F7",
  overlay: "rgba(16,22,31,0.45)",
  heroGradient: ["#FFE3A3", "#FFF4D6", "#FFFFFF"],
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
      if (raw === "light" || raw === "dark" || raw === "system") setPreferenceState(raw);
    }).catch(() => {}).finally(() => setReady(true));
  }, []);

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    AsyncStorage.setItem(KEY, pref).catch(() => {});
  }, []);

  const scheme: ColorScheme =
    preference === "system" ? (systemScheme === "light" ? "light" : "dark") : preference;

  const value = useMemo<ThemeContextValue>(() => ({
    preference,
    scheme,
    colors: scheme === "dark" ? DARK : LIGHT,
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
