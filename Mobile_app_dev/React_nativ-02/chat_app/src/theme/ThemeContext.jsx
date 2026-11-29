import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Platform, useColorScheme } from "react-native";
import { DarkTheme, DefaultTheme } from "@react-navigation/native";
import { NavigationBar } from "expo-navigation-bar";
import * as SystemUI from "expo-system-ui";
import { StatusBar } from "expo-status-bar";

export const ACCENT_PRESETS = {
  blue: { label: "Ocean Blue", primary: "#1f7aec", softLight: "#e7f1ff", softDark: "#152b47" },
  emerald: { label: "Emerald", primary: "#10a37f", softLight: "#e5f8f2", softDark: "#10352b" },
  violet: { label: "Violet", primary: "#7c3aed", softLight: "#f1eafe", softDark: "#2a194b" },
  coral: { label: "Coral", primary: "#e14d43", softLight: "#fdecea", softDark: "#451b18" },
};

const LIGHT_COLORS = {
  background: "#f4f6f9",
  surface: "#ffffff",
  surfaceElevated: "#ffffff",
  surfaceMuted: "#eef2f6",
  border: "#e3e8ee",
  text: "#111c26",
  textSecondary: "#5d6e7e",
  textMuted: "#8c9ba8",
  incomingBubble: "#e7ecef",
  incomingText: "#13212b",
  danger: "#dc2626",
  success: "#16a34a",
  warning: "#d97706",
  overlay: "rgba(15, 23, 42, 0.48)",
};

const DARK_COLORS = {
  background: "#0d131a",
  surface: "#151e28",
  surfaceElevated: "#1c2734",
  surfaceMuted: "#212e3d",
  border: "#263445",
  text: "#f1f5f9",
  textSecondary: "#9fb0c2",
  textMuted: "#6c8094",
  incomingBubble: "#222f3e",
  incomingText: "#f1f5f9",
  danger: "#f87171",
  success: "#4ade80",
  warning: "#fbbf24",
  overlay: "rgba(0, 0, 0, 0.65)",
};

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const systemScheme = useColorScheme();
  const [themeMode, setThemeMode] = useState("system");
  const [accentKey, setAccentKey] = useState("blue");

  const isDark = themeMode === "system" ? systemScheme === "dark" : themeMode === "dark";
  const accent = ACCENT_PRESETS[accentKey] || ACCENT_PRESETS.blue;

  const colors = useMemo(() => {
    const base = isDark ? DARK_COLORS : LIGHT_COLORS;
    return {
      ...base,
      primary: accent.primary,
      primarySoft: isDark ? accent.softDark : accent.softLight,
      outgoingBubble: accent.primary,
      outgoingText: "#ffffff",
      ripple: isDark ? "rgba(255,255,255,0.08)" : "rgba(17,28,38,0.08)",
    };
  }, [isDark, accent]);

  const navigationTheme = useMemo(() => {
    const baseNav = isDark ? DarkTheme : DefaultTheme;
    return {
      ...baseNav,
      dark: isDark,
      colors: {
        ...baseNav.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
        notification: colors.danger,
      },
    };
  }, [isDark, colors]);

  // Keep native root window and Android navigation bar synchronized with active theme
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
    if (Platform.OS === "android") {
      try {
        NavigationBar.setStyle(isDark ? "dark" : "light");
      } catch {
        // Ignore on unsupported Android builds
      }
    }
  }, [isDark, colors.background]);

  const value = useMemo(
    () => ({
      isDark,
      themeMode,
      setThemeMode,
      accentKey,
      setAccentKey,
      colors,
      navigationTheme,
    }),
    [isDark, themeMode, accentKey, colors, navigationTheme]
  );

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style={isDark ? "light" : "dark"} />
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
