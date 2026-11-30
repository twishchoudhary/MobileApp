import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import * as LocalAuthentication from "expo-local-authentication";
import Avatar from "../components/Avatar";
import { usePlatformActionSheet } from "../components/PlatformActionSheet";
import { useChat } from "../src/context/ChatContext";
import { ACCENT_PRESETS, useTheme } from "../src/theme/ThemeContext";
import {
  getPlatformDiagnostics,
  platformShadow,
  sendLocalNotificationAsync,
  triggerHaptic,
} from "../src/utils/platform";
import { estimateStorageFootprint } from "../src/utils/storage";

const THEME_MODES = [
  { key: "system", label: "System" },
  { key: "light", label: "Light" },
  { key: "dark", label: "Dark" },
];

export default function SettingsScreen() {
  const { colors, isDark } = useTheme();
  const {
    settings,
    updateSettings,
    resolvedHost,
    serverStatus,
    networkState,
    outbox,
    refreshChats,
    testServerConnection,
    resetLocalCache,
  } = useChat();
  const showActionSheet = usePlatformActionSheet();

  const [nameInput, setNameInput] = useState(settings.profileName);
  const [statusInput, setStatusInput] = useState(settings.profileStatus);
  const [serverInput, setServerInput] = useState(settings.serverHost);
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);
  const [cacheKb, setCacheKb] = useState("0");

  const diagnostics = useMemo(() => getPlatformDiagnostics(), []);

  useEffect(() => {
    setNameInput(settings.profileName);
    setStatusInput(settings.profileStatus);
    setServerInput(settings.serverHost);
  }, [settings.profileName, settings.profileStatus, settings.serverHost]);

  const refreshFootprint = useCallback(async () => {
    const bytes = await estimateStorageFootprint();
    setCacheKb((bytes / 1024).toFixed(1));
  }, []);

  useEffect(() => {
    refreshFootprint();
  }, [refreshFootprint, outbox.length]);

  const pickProfileAvatar = async (useCamera) => {
    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        Alert.alert("Permission Required", "Permission is needed to update your profile photo.");
        return;
      }

      const res = useCamera
        ? await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.4 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.4,
          });

      if (!res.canceled && res.assets?.[0]?.uri) {
        triggerHaptic("success", settings.hapticsEnabled);
        updateSettings({ profileAvatarUri: res.assets[0].uri });
      }
    } catch {
      Alert.alert("Camera Unavailable", "Could not open image capture on this device.");
    }
  };

  const openAvatarSheet = () => {
    showActionSheet({
      title: "Profile Photo",
      options: [
        { label: "Take Photo", icon: "camera-outline", onPress: () => pickProfileAvatar(true) },
        {
          label: "Choose from Library",
          icon: "image-outline",
          onPress: () => pickProfileAvatar(false),
        },
        ...(settings.profileAvatarUri
          ? [
              {
                label: "Remove Photo",
                icon: "trash-outline",
                destructive: true,
                onPress: () => updateSettings({ profileAvatarUri: null }),
              },
            ]
          : []),
      ],
    });
  };

  const handleSaveProfile = () => {
    triggerHaptic("success", settings.hapticsEnabled);
    updateSettings({
      profileName: nameInput.trim() || "Me",
      profileStatus: statusInput.trim() || "Available",
    });
    Alert.alert("Profile Saved", "Your display name and status have been persisted locally.");
  };

  const handleTestServer = async () => {
    setTesting(true);
    updateSettings({ serverHost: serverInput });
    const result = await testServerConnection(serverInput);
    setTestResult(result);
    if (result.ok) {
      triggerHaptic("success", settings.hapticsEnabled);
      await refreshChats(result.host);
    } else {
      triggerHaptic("warning", settings.hapticsEnabled);
    }
    setTesting(false);
  };

  const handleToggleBiometric = async (nextVal) => {
    if (!nextVal) {
      updateSettings({ biometricLockEnabled: false });
      return;
    }

    if (Platform.OS === "web") {
      Alert.alert("Mobile Only", "Biometric Lock requires an iOS or Android device.");
      return;
    }

    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) {
        Alert.alert(
          "Biometrics Not Enrolled",
          "Set up Face ID, Touch ID, or Fingerprint in device settings first."
        );
        return;
      }
      const auth = await LocalAuthentication.authenticateAsync({
        promptMessage: "Verify biometrics to enable App Lock",
      });
      if (auth.success) {
        triggerHaptic("success", settings.hapticsEnabled);
        updateSettings({ biometricLockEnabled: true });
      }
    } catch {
      Alert.alert("Biometrics Unavailable", "Could not verify device biometrics.");
    }
  };

  const handleTestNotification = async () => {
    triggerHaptic("light", settings.hapticsEnabled);
    const ok = await sendLocalNotificationAsync({
      title: "ChatPulse Notification",
      body: `Local alert active on ${diagnostics.os.toUpperCase()} (${diagnostics.deviceName})`,
    });
    if (!ok) {
      Alert.alert(
        "Notification Permission Needed",
        "Grant notification permissions on iOS/Android to preview local alerts."
      );
    }
  };

  const handleClearCache = () => {
    Alert.alert(
      "Reset Cached Data",
      "This resets locally cached messages and re-syncs from the seed/server.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: async () => {
            await resetLocalCache();
            await refreshFootprint();
            triggerHaptic("success", settings.hapticsEnabled);
          },
        },
      ]
    );
  };

  const initials = settings.profileName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* Profile Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
          platformShadow("sm", isDark),
        ]}
      >
        <View style={styles.profileTop}>
          <Pressable onPress={openAvatarSheet}>
            <Avatar
              initials={initials}
              name={settings.profileName}
              uri={settings.profileAvatarUri}
              size={66}
              online
              badgeBorderColor={colors.surface}
            />
            <View style={[styles.cameraBadge, { backgroundColor: colors.primary }]}>
              <Ionicons name="camera" size={12} color="#ffffff" />
            </View>
          </Pressable>

          <View style={styles.profileInputs}>
            <TextInput
              style={[styles.input, { backgroundColor: colors.surfaceMuted, color: colors.text }]}
              value={nameInput}
              onChangeText={setNameInput}
              placeholder="Display Name"
              placeholderTextColor={colors.textMuted}
            />
            <TextInput
              style={[styles.input, { backgroundColor: colors.surfaceMuted, color: colors.text }]}
              value={statusInput}
              onChangeText={setStatusInput}
              placeholder="Status"
              placeholderTextColor={colors.textMuted}
            />
          </View>
        </View>
        <Pressable
          onPress={handleSaveProfile}
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
        >
          <Text style={styles.primaryBtnText}>Save Profile</Text>
        </Pressable>
      </View>

      {/* Appearance & Theme */}
      <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
        Appearance & Mobile UI
      </Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.subLabel, { color: colors.textSecondary }]}>Theme Mode</Text>
        <View style={styles.segmentedRow}>
          {THEME_MODES.map((m) => {
            const active = settings.themeMode === m.key;
            return (
              <Pressable
                key={m.key}
                onPress={() => {
                  triggerHaptic("selection", settings.hapticsEnabled);
                  updateSettings({ themeMode: m.key });
                }}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    { color: active ? "#ffffff" : colors.textSecondary },
                  ]}
                >
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.subLabel, { color: colors.textSecondary, marginTop: 14 }]}>
          Accent Color
        </Text>
        <View style={styles.swatchRow}>
          {Object.entries(ACCENT_PRESETS).map(([key, preset]) => {
            const active = settings.accentKey === key;
            return (
              <Pressable
                key={key}
                onPress={() => {
                  triggerHaptic("selection", settings.hapticsEnabled);
                  updateSettings({ accentKey: key });
                }}
                style={[
                  styles.swatch,
                  { backgroundColor: preset.primary },
                  active && { borderWidth: 3, borderColor: colors.text },
                ]}
              >
                {active ? <Ionicons name="checkmark" size={16} color="#ffffff" /> : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Backend Sync */}
      <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
        Chat Server Connection
      </Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.serverStatusRow}>
          <View
            style={[
              styles.dot,
              { backgroundColor: serverStatus === "live" ? colors.success : colors.warning },
            ]}
          />
          <Text style={[styles.rowLabel, { color: colors.text }]}>
            {serverStatus === "live" ? "Connected (REST + WebSocket)" : "Local / Offline Mode"}
          </Text>
        </View>

        <Text style={[styles.helperText, { color: colors.textSecondary }]}>
          Leave blank to auto-detect Expo LAN host ({resolvedHost}), or enter custom IP:port.
        </Text>

        <View style={styles.serverInputRow}>
          <TextInput
            style={[
              styles.input,
              styles.serverInput,
              { backgroundColor: colors.surfaceMuted, color: colors.text },
            ]}
            value={serverInput}
            onChangeText={setServerInput}
            placeholder={resolvedHost}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable
            onPress={async () => {
              await Clipboard.setStringAsync(`http://${resolvedHost}/chats`);
              triggerHaptic("success", settings.hapticsEnabled);
            }}
            style={[styles.iconSquareBtn, { backgroundColor: colors.surfaceMuted }]}
          >
            <Ionicons name="copy-outline" size={18} color={colors.primary} />
          </Pressable>
        </View>

        <Pressable
          onPress={handleTestServer}
          disabled={testing}
          style={[styles.secondaryBtn, { backgroundColor: colors.primarySoft }]}
        >
          <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>
            {testing ? "Testing Connection…" : "Save & Test Connection"}
          </Text>
        </Pressable>

        {testResult ? (
          <Text
            style={[
              styles.testNote,
              { color: testResult.ok ? colors.success : colors.danger },
            ]}
          >
            {testResult.ok
              ? `Connected to ${testResult.host} in ${testResult.latencyMs} ms (${testResult.chatCount} chats)`
              : `Unreachable (${testResult.host}): ${testResult.error}`}
          </Text>
        ) : null}
      </View>

      {/* Device APIs & Security */}
      <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
        Device APIs & Privacy
      </Text>
      <View style={[styles.listCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.switchRow, { borderBottomColor: colors.border }]}>
          <View style={styles.rowLeft}>
            <Ionicons name="finger-print-outline" size={20} color={colors.primary} />
            <View>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Biometric App Lock</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Require Face ID / Touch ID on resume
              </Text>
            </View>
          </View>
          <Switch
            value={settings.biometricLockEnabled}
            onValueChange={handleToggleBiometric}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </View>

        <View style={[styles.switchRow, { borderBottomColor: colors.border }]}>
          <View style={styles.rowLeft}>
            <Ionicons name="phone-portrait-outline" size={20} color={colors.primary} />
            <View>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Haptic Feedback</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Tactile response on actions
              </Text>
            </View>
          </View>
          <Switch
            value={settings.hapticsEnabled}
            onValueChange={(v) => {
              updateSettings({ hapticsEnabled: v });
              if (v) triggerHaptic("light", true);
            }}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </View>

        <View style={[styles.switchRow, { borderBottomColor: colors.border }]}>
          <View style={styles.rowLeft}>
            <Ionicons name="notifications-outline" size={20} color={colors.primary} />
            <View>
              <Text style={[styles.rowLabel, { color: colors.text }]}>Message Notifications</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Alert for incoming messages
              </Text>
            </View>
          </View>
          <Switch
            value={settings.notificationsEnabled}
            onValueChange={(v) => updateSettings({ notificationsEnabled: v })}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </View>

        <Pressable
          android_ripple={{ color: colors.ripple }}
          onPress={handleTestNotification}
          style={styles.actionRow}
        >
          <Ionicons name="sparkles-outline" size={20} color={colors.primary} />
          <Text style={[styles.rowLabel, { color: colors.primary }]}>
            Trigger Test Local Notification
          </Text>
        </Pressable>
      </View>

      {/* Platform & Device Diagnostics */}
      <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
        Platform & Hardware Inspector
      </Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <DiagRow label="Platform OS" value={`${diagnostics.os} (v${diagnostics.osVersion})`} colors={colors} />
        <DiagRow label="Device Model" value={diagnostics.deviceName} colors={colors} />
        <DiagRow label="PixelRatio / FontScale" value={`${diagnostics.pixelRatio}x / ${diagnostics.fontScale}x`} colors={colors} />
        <DiagRow label="Window Size" value={diagnostics.screenSize} colors={colors} />
        <DiagRow
          label="Network State"
          value={`${networkState.type || "UNKNOWN"} (${networkState.isConnected === false ? "Offline" : "Connected"})`}
          colors={colors}
        />
        <DiagRow label="Platform UI Pattern" value={diagnostics.nativeActionPattern} colors={colors} />
        <DiagRow label="AsyncStorage Cache" value={`${cacheKb} KB • ${outbox.length} queued`} colors={colors} />

        <View style={styles.diagButtons}>
          <Pressable
            onPress={() =>
              showActionSheet({
                title: `Platform Sheet (${Platform.OS.toUpperCase()})`,
                message:
                  Platform.OS === "ios"
                    ? "Rendered via native ActionSheetIOS"
                    : "Rendered via Material Bottom Sheet + ripple + BackHandler",
                options: [
                  {
                    label: "Trigger Haptic Pulse",
                    icon: "pulse-outline",
                    onPress: () => triggerHaptic("success", true),
                  },
                ],
              })
            }
            style={[styles.secondaryBtn, styles.flexBtn, { backgroundColor: colors.primarySoft }]}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>
              Preview Platform Sheet
            </Text>
          </Pressable>

          <Pressable
            onPress={handleClearCache}
            style={[styles.secondaryBtn, styles.flexBtn, { backgroundColor: colors.surfaceMuted }]}
          >
            <Text style={[styles.secondaryBtnText, { color: colors.danger }]}>Reset Cache</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

function DiagRow({ label, value, colors }) {
  return (
    <View style={[styles.diagRow, { borderBottomColor: colors.border }]}>
      <Text style={[styles.diagLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.diagValue, { color: colors.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 36,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginTop: 18,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  listCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  profileTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  cameraBadge: {
    position: "absolute",
    left: 0,
    bottom: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  profileInputs: {
    flex: 1,
    gap: 8,
  },
  input: {
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  primaryBtn: {
    marginTop: 12,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
  },
  subLabel: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 8,
  },
  segmentedRow: {
    flexDirection: "row",
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: "center",
  },
  segmentText: {
    fontSize: 14,
    fontWeight: "600",
  },
  swatchRow: {
    flexDirection: "row",
    gap: 12,
  },
  swatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  serverStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  helperText: {
    fontSize: 12,
    marginBottom: 10,
    lineHeight: 17,
  },
  serverInputRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  serverInput: {
    flex: 1,
  },
  iconSquareBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: "700",
  },
  testNote: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 8,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
    paddingRight: 8,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: "600",
  },
  rowSub: {
    fontSize: 12,
    marginTop: 1,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  diagRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  diagLabel: {
    fontSize: 13,
    fontWeight: "500",
  },
  diagValue: {
    fontSize: 13,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
  },
  diagButtons: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  flexBtn: {
    flex: 1,
  },
});
