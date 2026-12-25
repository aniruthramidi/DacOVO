import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemePreference = "light" | "dark" | "amoled" | "system";
export type ColorScheme = "light" | "dark";
export type AccentName = "cyan" | "violet" | "green" | "orange" | "pink" | "blue"
  | "red" | "gold" | "teal" | "white";

export interface AccentOption {
  value: AccentName; label: string;
  /** Bright accent used on dark/AMOLED and for filled buttons. */
  accent: string;
  /** Darker shade readable as text/icons on white. */
  deep: string;
  /** Text/icon colour on a filled accent surface. */
  onAccent: string;
  heroDark: string; heroLight: string; heroLightMid: string;
}

export const ACCENT_OPTIONS: AccentOption[] = [
  { value: "cyan", label: "Cyan", accent: "#00E5FF", deep: "#00838F",
    onAccent: "#000000", heroDark: "#00363D", heroLight: "#B2EBF2", heroLightMid: "#E0F7FA" },
  { value: "violet", label: "Violet", accent: "#B388FF", deep: "#6A1B9A",
    onAccent: "#000000", heroDark: "#2A1A4A", heroLight: "#D1C4E9", heroLightMid: "#EDE7F6" },
  { value: "green", label: "Green", accent: "#00E676", deep: "#00796B",
    onAccent: "#000000", heroDark: "#003D2B", heroLight: "#B9F6CA", heroLightMid: "#E8F5E9" },
  { value: "orange", label: "Orange", accent: "#FF9100", deep: "#E65100",
    onAccent: "#000000", heroDark: "#3D2400", heroLight: "#FFE0B2", heroLightMid: "#FFF3E0" },
  { value: "pink", label: "Pink", accent: "#FF4081", deep: "#C2185B",
    onAccent: "#000000", heroDark: "#3D0A1E", heroLight: "#F8BBD0", heroLightMid: "#FCE4EC" },
  { value: "blue", label: "Blue", accent: "#448AFF", deep: "#1565C0",
    onAccent: "#000000", heroDark: "#0A2540", heroLight: "#BBDEFB", heroLightMid: "#E3F2FD" },
  { value: "red", label: "Red", accent: "#FF5252", deep: "#C62828",
    onAccent: "#000000", heroDark: "#3D0A0A", heroLight: "#FFCDD2", heroLightMid: "#FFEBEE" },
  { value: "gold", label: "Gold", accent: "#FFD600", deep: "#8D6E00",
    onAccent: "#000000", heroDark: "#3D3200", heroLight: "#FFF9C4", heroLightMid: "#FFFDE7" },
  { value: "teal", label: "Teal", accent: "#14B8A6", deep: "#0F766E",
    onAccent: "#000000", heroDark: "#042F2E", heroLight: "#99F6E4", heroLightMid: "#CCFBF1" },
  // Monochrome: white accent on dark/AMOLED; buildColors flips it to black
  // on light so filled buttons stay visible/readable in every theme.
  { value: "white", label: "White", accent: "#FFFFFF", deep: "#000000",
    onAccent: "#000000", heroDark: "#262626", heroLight: "#EEEEEE", heroLightMid: "#F5F5F5" },
];

export function accentOption(name: AccentName): AccentOption {
  return ACCENT_OPTIONS.find((a) => a.value === name) ?? ACCENT_OPTIONS[0];
}

/** One spacing scale everywhere (4pt grid) — cross-checked screens. */
export const SPACING = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, page: 20, card: 16, radius: 18 } as const;
export interface ThemeColors {
  bg: string; surface: string; surfaceAlt: string; solidSurface: string;
  border: string; borderStrong: string;
  text: string; textSecondary: string; textMuted: string; placeholder: string;
  accent: string; accentIcon: string; onAccent: string;
  danger: string; dangerBorder: string; error: string; track: string;
  statBg: string; pressedCard: string; overlay: string;
  heroGradient: [string, string, string];
}

// Black/white/grey base with one user-chosen accent colour.
function buildColors(preference: ThemePreference, scheme: ColorScheme,
    a: AccentOption): ThemeColors {
  // Liquid Glass is always on: translucent surfaces + brighter
  // hairline borders in every theme (AMOLED keeps a pure-black
  // background for battery). Real blur comes from GlassBackdrop.
  if (preference !== "amoled") {
    const base = buildBaseColors(preference, scheme, a);
    return scheme === "dark" ? {
      ...base, bg: "#07090B",
      surface: "rgba(24,28,32,0.55)", surfaceAlt: "rgba(255,255,255,0.08)",
      border: "rgba(255,255,255,0.18)", pressedCard: "rgba(255,255,255,0.10)",
    } : {
      ...base, bg: "#EEF3F5",
      surface: "rgba(255,255,255,0.55)", surfaceAlt: "rgba(255,255,255,0.45)",
      border: "rgba(0,0,0,0.12)", pressedCard: "rgba(255,255,255,0.75)",
    };
  }
  const base = buildBaseColors(preference, scheme, a);
  return { ...base,
    surface: "rgba(24,28,32,0.55)", surfaceAlt: "rgba(255,255,255,0.08)",
    border: "rgba(255,255,255,0.18)", pressedCard: "rgba(255,255,255,0.10)" };
}

function buildBaseColors(preference: ThemePreference, scheme: ColorScheme,
    a: AccentOption): ThemeColors {
  if (preference === "amoled") return {
    bg: "#000000", surface: "#000000", surfaceAlt: "#0A0A0A", solidSurface: "#0A0A0A",
    border: "#1F1F1F", borderStrong: a.accent,
    text: "#FFFFFF", textSecondary: "#E0E0E0", textMuted: "#9E9E9E", placeholder: "#8A8A8A",
    accent: a.accent, accentIcon: a.accent, onAccent: a.onAccent,
    danger: "#FF5252", dangerBorder: "#7A2E2E", error: "#FF6B6B", track: "#1F1F1F",
    statBg: `${a.accent}14`, pressedCard: "#0A0A0A",
    overlay: "rgba(0,0,0,0.7)", heroGradient: [a.heroDark, "#000000", "#000000"],
  };
  if (scheme === "dark") return {
    bg: "#050505", surface: "#0D0D0D", surfaceAlt: "#111111", solidSurface: "#14181C",
    border: "#262626", borderStrong: "#404040",
    text: "#FFFFFF", textSecondary: "#E0E0E0", textMuted: "#9E9E9E", placeholder: "#8A8A8A",
    accent: a.accent, accentIcon: a.accent, onAccent: a.onAccent,
    danger: "#FF5252", dangerBorder: "#7A2E2E", error: "#FF6B6B", track: "#262626",
    statBg: "rgba(255,255,255,0.06)", pressedCard: "#161616",
    overlay: "rgba(0,0,0,0.6)", heroGradient: [a.heroDark, "#0D0D0D", "#050505"],
  };
  return {
    bg: "#FFFFFF", surface: "#FFFFFF", surfaceAlt: "#F5F5F5", solidSurface: "#FFFFFF",
    border: "#E0E0E0", borderStrong: "#BDBDBD",
    text: "#000000", textSecondary: "#212121", textMuted: "#616161", placeholder: "#757575",
    // White/monochrome flips to a black accent (white text) on light.
    accent: a.value === "white" ? "#000000" : a.accent, accentIcon: a.deep,
    onAccent: a.value === "white" ? "#FFFFFF" : a.onAccent,
    danger: "#C62828", dangerBorder: "#EF9A9A", error: "#C62828", track: "#E0E0E0",
    statBg: "rgba(0,0,0,0.05)", pressedCard: "#F5F5F5",
    overlay: "rgba(0,0,0,0.45)", heroGradient: [a.heroLight, a.heroLightMid, "#FFFFFF"],
  };
}

const KEY = "trackly.theme.v1";
const ACCENT_KEY = "trackly.accent.v1";
// Dark + cyan are the defaults so the app keeps its original look.
const DEFAULT_PREFERENCE: ThemePreference = "dark";
const DEFAULT_ACCENT: AccentName = "cyan";

interface ThemeContextValue {
  preference: ThemePreference;
  accent: AccentName;
  scheme: ColorScheme;
  colors: ThemeColors;
  setPreference: (pref: ThemePreference) => void;
  setAccent: (accent: AccentName) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: DEFAULT_PREFERENCE,
  accent: DEFAULT_ACCENT,
  scheme: "dark",
  colors: buildColors(DEFAULT_PREFERENCE, "dark", accentOption(DEFAULT_ACCENT)),
  setPreference: () => {},
  setAccent: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>(DEFAULT_PREFERENCE);
  const [accent, setAccentState] = useState<AccentName>(DEFAULT_ACCENT);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(ACCENT_KEY)])
      .then(([raw, rawAccent]) => {
        if (raw === "light" || raw === "dark" || raw === "amoled" || raw === "system") {
          setPreferenceState(raw);
        }
        if (ACCENT_OPTIONS.some((a) => a.value === rawAccent)) {
          setAccentState(rawAccent as AccentName);
        }
      }).catch(() => {}).finally(() => setReady(true));
  }, []);

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    AsyncStorage.setItem(KEY, pref).catch(() => {});
  }, []);

  const setAccent = useCallback((next: AccentName) => {
    setAccentState(next);
    AsyncStorage.setItem(ACCENT_KEY, next).catch(() => {});
  }, []);

  const scheme: ColorScheme =
    preference === "system" ? (systemScheme === "light" ? "light" : "dark")
    : preference === "light" ? "light" : "dark";

  const value = useMemo<ThemeContextValue>(() => ({
    preference,
    accent,
    scheme,
    colors: buildColors(preference, scheme, accentOption(accent)),
    setPreference,
    setAccent,
  }), [preference, accent, scheme, setPreference, setAccent]);

  // Hold first paint until saved choices load, so they don't flash.
  if (!ready) return <View style={{ flex: 1, backgroundColor: "#050505" }} />;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
