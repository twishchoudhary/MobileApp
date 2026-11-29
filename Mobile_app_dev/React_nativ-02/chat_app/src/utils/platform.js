import { Alert, Linking, Platform, PixelRatio, Dimensions } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";

const DEFAULT_PORT = 3001;

/**
 * Normalizes a user-entered server address into `host:port` form without scheme or path.
 */
export function normalizeServerHost(input) {
  if (!input || typeof input !== "string") return "";
  return input
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^wss?:\/\//i, "")
    .replace(/\/+.*$/, "");
}

/**
 * Resolves the default chat-server host based on Expo dev hostUri and runtime platform.
 * Physical devices use the Metro LAN IP; Android emulator uses 10.0.2.2; iOS simulator/web use localhost.
 */
export function resolveServerHost(customHost) {
  const cleaned = normalizeServerHost(customHost);
  if (cleaned) return cleaned;

  const hostUri =
    Constants.expoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoGo?.debuggerHost ||
    "";

  if (hostUri) {
    const host = hostUri.split(":")[0];
    if (host && host !== "localhost" && host !== "127.0.0.1") {
      return `${host}:${DEFAULT_PORT}`;
    }
  }

  if (Platform.OS === "android" && !Device.isDevice) {
    return `10.0.2.2:${DEFAULT_PORT}`;
  }
  return `localhost:${DEFAULT_PORT}`;
}

/**
 * Returns platform-appropriate shadow (iOS/Web) or elevation (Android) styling.
 */
export function platformShadow(level = "sm", isDark = false) {
  const presets = {
    sm: { elevation: 2, opacity: isDark ? 0.35 : 0.08, radius: 4, offsetY: 2 },
    md: { elevation: 5, opacity: isDark ? 0.45 : 0.14, radius: 10, offsetY: 4 },
    lg: { elevation: 9, opacity: isDark ? 0.55 : 0.22, radius: 16, offsetY: 8 },
  };
  const cfg = presets[level] || presets.sm;

  return Platform.select({
    ios: {
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: cfg.offsetY },
      shadowOpacity: cfg.opacity,
      shadowRadius: cfg.radius,
    },
    android: {
      elevation: cfg.elevation,
    },
    default: {
      boxShadow: `0px ${cfg.offsetY}px ${cfg.radius}px rgba(0, 0, 0, ${cfg.opacity})`,
    },
  });
}

/**
 * Triggers safe tactile haptic feedback on native devices when enabled.
 */
export async function triggerHaptic(kind = "light", enabled = true) {
  if (!enabled || Platform.OS === "web") return;
  try {
    if (kind === "selection") {
      await Haptics.selectionAsync();
    } else if (kind === "success") {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else if (kind === "warning") {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } else if (kind === "medium") {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // Ignore haptic failures on simulators or unsupported hardware
  }
}

/**
 * Opens coordinates in the platform-native Maps application (Apple Maps on iOS, geo URI on Android).
 */
export async function openInPlatformMaps(latitude, longitude, label = "Shared Location") {
  const encodedLabel = encodeURIComponent(label);
  const url = Platform.select({
    ios: `http://maps.apple.com/?ll=${latitude},${longitude}&q=${encodedLabel}`,
    android: `geo:${latitude},${longitude}?q=${latitude},${longitude}(${encodedLabel})`,
    default: `https://maps.google.com/?q=${latitude},${longitude}`,
  });

  try {
    const canOpen = await Linking.canOpenURL(url);
    if (canOpen) {
      await Linking.openURL(url);
      return;
    }
    await Linking.openURL(`https://maps.google.com/?q=${latitude},${longitude}`);
  } catch {
    Alert.alert("Could not open Maps", `Coordinates: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
  }
}

/**
 * Initializes foreground notification handler and Android notification channel.
 */
export async function configureNotificationsAsync() {
  if (Platform.OS === "web") return;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("messages", {
      name: "Chat Messages",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: "#1f7aec",
    });
  }
}

/**
 * Requests permission if needed and fires an immediate local notification.
 */
export async function sendLocalNotificationAsync({ title, body, data = {} }) {
  if (Platform.OS === "web") return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    let status = current.status;
    if (status !== "granted") {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }
    if (status !== "granted") return false;

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data,
        ...(Platform.OS === "android" ? { channelId: "messages" } : {}),
      },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Collects live platform and hardware metrics for the Diagnostics view.
 */
export function getPlatformDiagnostics() {
  const { width, height } = Dimensions.get("window");
  return {
    os: Platform.OS,
    osVersion: String(Platform.Version),
    deviceName: Device.modelName || (Device.isDevice ? "Physical Device" : "Simulator / Web"),
    brand: Device.brand || Platform.OS,
    isPhysicalDevice: Boolean(Device.isDevice),
    pixelRatio: PixelRatio.get(),
    fontScale: Number(PixelRatio.getFontScale().toFixed(2)),
    screenSize: `${Math.round(width)} × ${Math.round(height)} pt`,
    nativeActionPattern: Platform.select({
      ios: "ActionSheetIOS + Large Titles",
      android: "Material Sheet + Ripple + NavigationBar",
      default: "Web Responsive Sheet",
    }),
  };
}
