import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Avatar from "./Avatar";
import { useTheme } from "../src/theme/ThemeContext";

export default function ChatItem({ chat, typingFrom, onPress, onLongPress }) {
  const { colors } = useTheme();

  const previewText = typingFrom
    ? `${typingFrom} is typing…`
    : chat.lastMessage
    ? chat.lastSender === "me"
      ? `You: ${chat.lastMessage}`
      : chat.lastMessage
    : "No messages yet";

  return (
    <Pressable
      android_ripple={{ color: colors.ripple }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.container,
        {
          backgroundColor: chat.pinned ? colors.surfaceElevated : colors.surface,
          borderBottomColor: colors.border,
        },
        pressed && Platform.OS !== "android" && { backgroundColor: colors.surfaceMuted },
      ]}
    >
      <Avatar
        initials={chat.avatar}
        name={chat.name}
        size={50}
        online={Boolean(typingFrom) || Number(chat.id) % 2 === 1}
        badgeBorderColor={chat.pinned ? colors.surfaceElevated : colors.surface}
      />

      <View style={styles.content}>
        <View style={styles.topRow}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
            {chat.name}
          </Text>
          <View style={styles.iconsRow}>
            {chat.muted ? (
              <Ionicons
                name="notifications-off"
                size={14}
                color={colors.textMuted}
                style={styles.statusIcon}
              />
            ) : null}
            {chat.pinned ? (
              <Ionicons
                name="pin"
                size={14}
                color={colors.primary}
                style={styles.statusIcon}
              />
            ) : null}
          </View>
        </View>

        <Text
          style={[
            styles.message,
            {
              color: typingFrom ? colors.primary : colors.textSecondary,
              fontStyle: typingFrom ? "italic" : "normal",
            },
          ]}
          numberOfLines={1}
        >
          {previewText}
        </Text>
      </View>

      <View style={styles.right}>
        <Text
          style={[
            styles.time,
            { color: chat.unreadCount > 0 ? colors.primary : colors.textMuted },
          ]}
        >
          {chat.lastTime || ""}
        </Text>

        {chat.unreadCount > 0 ? (
          <View
            style={[
              styles.badge,
              { backgroundColor: chat.muted ? colors.textMuted : colors.primary },
            ]}
          >
            <Text style={styles.badgeText}>
              {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
            </Text>
          </View>
        ) : (
          <View style={styles.badgeSpacer} />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 13,
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  content: {
    flex: 1,
    marginLeft: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  name: {
    fontSize: 16,
    fontWeight: "600",
    flexShrink: 1,
  },
  iconsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  statusIcon: {
    marginTop: 1,
  },
  message: {
    fontSize: 14,
    marginTop: 3,
  },
  right: {
    alignItems: "flex-end",
    marginLeft: 10,
    minWidth: 54,
  },
  time: {
    fontSize: 11,
    fontWeight: "500",
  },
  badge: {
    borderRadius: 11,
    minWidth: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
    paddingHorizontal: 6,
  },
  badgeText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
  },
  badgeSpacer: {
    height: 28,
  },
});
