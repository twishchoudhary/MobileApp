import { useCallback, useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as LocalAuthentication from "expo-local-authentication";
import { useTheme } from "../src/theme/ThemeContext";
import { useChat } from "../src/context/ChatContext";
import { platformShadow, triggerHaptic } from "../src/utils/platform";

export default function BiometricLockOverlay() {
  const { colors, isDark } = useTheme();
  const { isLocked, setIsLocked, settings } = useChat();
  const [errorMsg, setErrorMsg] = useState("");
  const [authenticating, setAuthenticating] = useState(false);

  const authenticateOnce = useCallback(async () => {
    if (Platform.OS === "web") {
      setIsLocked(false);
      return;
    }

    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();

    if (!hasHardware || !isEnrolled) {
      setIsLocked(false);
      return;
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: "Unlock ChatPulse",
      fallbackLabel: "Use Device Passcode",
      cancelLabel: "Cancel",
    });

    if (result.success) {
      triggerHaptic("success", settings.hapticsEnabled);
      setIsLocked(false);
    } else {
      setErrorMsg("Authentication failed or was canceled. Tap below to try again.");
    }
  }, [setIsLocked, settings.hapticsEnabled]);

  const unlock = useCallback(async () => {
    if (authenticating) return;
    setAuthenticating(true);
    setErrorMsg("");
    try {
      await authenticateOnce();
    } catch {
      setErrorMsg("Biometric prompt unavailable. Tap below to retry.");
    } finally {
      setAuthenticating(false);
    }
  }, [authenticating, authenticateOnce]);

  useEffect(() => {
    if (!isLocked) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      authenticateOnce().catch(() => {
        if (!cancelled) {
          setErrorMsg("Biometric prompt unavailable. Tap below to retry.");
        }
      });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isLocked, authenticateOnce]);

  if (!isLocked) return null;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
          platformShadow("lg", isDark),
        ]}
      >
        <View style={[styles.iconWrap, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="lock-closed" size={34} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>ChatPulse Locked</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Authenticate with {Platform.OS === "ios" ? "Face ID / Touch ID" : "Biometrics"} to view your messages.
        </Text>

        {errorMsg ? (
          <Text style={[styles.error, { color: colors.danger }]}>{errorMsg}</Text>
        ) : null}

        <Pressable
          android_ripple={{ color: "rgba(255,255,255,0.2)" }}
          onPress={unlock}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: colors.primary },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Ionicons name="finger-print" size={20} color="#ffffff" />
          <Text style={styles.buttonText}>
            {authenticating ? "Authenticating…" : "Unlock Chats"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 24,
    padding: 28,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  title: {
    fontSize: 21,
    fontWeight: "700",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  error: {
    fontSize: 13,
    textAlign: "center",
    marginBottom: 14,
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 22,
    borderRadius: 14,
    width: "100%",
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
});
