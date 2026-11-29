import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  ActionSheetIOS,
  BackHandler,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../src/theme/ThemeContext";
import { platformShadow } from "../src/utils/platform";

const ActionSheetContext = createContext(null);

/**
 * Provides a unified cross-platform action sheet:
 * - iOS uses native ActionSheetIOS.
 * - Android & Web render a Material-styled bottom sheet with ripple and hardware Back support.
 */
export function PlatformActionSheetProvider({ children }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [sheetState, setSheetState] = useState(null);

  const closeSheet = useCallback(() => setSheetState(null), []);

  useEffect(() => {
    if (!sheetState || Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closeSheet();
      return true;
    });
    return () => sub.remove();
  }, [sheetState, closeSheet]);

  const showActionSheet = useCallback(({ title, message, options = [] }) => {
    if (Platform.OS === "ios") {
      const labels = [...options.map((o) => o.label), "Cancel"];
      const cancelButtonIndex = labels.length - 1;
      const destructiveButtonIndex = options.findIndex((o) => o.destructive);

      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          message,
          options: labels,
          cancelButtonIndex,
          ...(destructiveButtonIndex >= 0 ? { destructiveButtonIndex } : {}),
        },
        (index) => {
          if (index >= 0 && index < options.length) {
            options[index].onPress?.();
          }
        }
      );
      return;
    }

    setSheetState({ title, message, options });
  }, []);

  return (
    <ActionSheetContext.Provider value={showActionSheet}>
      {children}
      <Modal
        visible={Boolean(sheetState)}
        transparent
        animationType="fade"
        onRequestClose={closeSheet}
      >
        <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeSheet} />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surfaceElevated,
                paddingBottom: Math.max(insets.bottom, 16),
                borderTopColor: colors.border,
              },
              platformShadow("lg", isDark),
            ]}
          >
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
            {sheetState?.title ? (
              <Text style={[styles.title, { color: colors.text }]}>{sheetState.title}</Text>
            ) : null}
            {sheetState?.message ? (
              <Text style={[styles.message, { color: colors.textSecondary }]}>
                {sheetState.message}
              </Text>
            ) : null}

            <View style={styles.optionsList}>
              {sheetState?.options.map((opt, idx) => (
                <Pressable
                  key={`${opt.label}-${idx}`}
                  android_ripple={{ color: colors.ripple }}
                  style={({ pressed }) => [
                    styles.optionRow,
                    { borderBottomColor: colors.border },
                    pressed && Platform.OS !== "android" && { backgroundColor: colors.surfaceMuted },
                  ]}
                  onPress={() => {
                    closeSheet();
                    opt.onPress?.();
                  }}
                >
                  {opt.icon ? (
                    <Ionicons
                      name={opt.icon}
                      size={20}
                      color={opt.destructive ? colors.danger : colors.primary}
                      style={styles.optionIcon}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.optionText,
                      { color: opt.destructive ? colors.danger : colors.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              android_ripple={{ color: colors.ripple }}
              onPress={closeSheet}
              style={[styles.cancelBtn, { backgroundColor: colors.surfaceMuted }]}
            >
              <Text style={[styles.cancelText, { color: colors.text }]}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ActionSheetContext.Provider>
  );
}

export function usePlatformActionSheet() {
  const fn = useContext(ActionSheetContext);
  if (!fn) {
    throw new Error("usePlatformActionSheet must be used inside PlatformActionSheetProvider");
  }
  return fn;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 4,
    paddingHorizontal: 4,
  },
  message: {
    fontSize: 13,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  optionsList: {
    marginTop: 4,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
  },
  optionIcon: {
    marginRight: 12,
  },
  optionText: {
    fontSize: 16,
    fontWeight: "500",
  },
  cancelBtn: {
    marginTop: 12,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: "center",
  },
  cancelText: {
    fontSize: 15,
    fontWeight: "700",
  },
});
