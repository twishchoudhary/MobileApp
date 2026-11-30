import { useMemo } from "react";
import {
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Avatar from "../components/Avatar";
import { useChat } from "../src/context/ChatContext";
import { useTheme } from "../src/theme/ThemeContext";
import { openInPlatformMaps, platformShadow, triggerHaptic } from "../src/utils/platform";

export default function ContactInfo({ route, navigation }) {
  const chatId = Number(route.params.chatId);
  const { colors, isDark } = useTheme();
  const {
    chats,
    messagesByChat,
    settings,
    togglePinChat,
    toggleMuteChat,
    clearChatHistory,
  } = useChat();

  const chat = useMemo(
    () => chats.find((c) => c.id === chatId),
    [chats, chatId]
  );

  const messages = useMemo(
    () => messagesByChat[chatId] || [],
    [messagesByChat, chatId]
  );

  const sharedImages = useMemo(
    () => messages.filter((m) => m.type === "image" && m.metadata?.imageUri),
    [messages]
  );

  const sharedLocations = useMemo(
    () => messages.filter((m) => m.type === "location" && m.metadata?.location),
    [messages]
  );

  const handleExportTranscript = async () => {
    triggerHaptic("light", settings.hapticsEnabled);
    const lines = messages.map(
      (m) => `[${m.time}] ${m.sender === "me" ? settings.profileName : chat?.name}: ${m.text}`
    );
    const body = lines.length
      ? `Chat transcript with ${chat?.name}:\n\n${lines.join("\n")}`
      : `No messages with ${chat?.name} yet.`;

    try {
      await Share.share({
        title: `Chat with ${chat?.name}`,
        message: body,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const confirmClear = () => {
    Alert.alert(
      "Clear Chat History",
      `Delete all ${messages.length} messages with ${chat?.name}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear",
          style: "destructive",
          onPress: async () => {
            await clearChatHistory(chatId);
            navigation.goBack();
          },
        },
      ]
    );
  };

  if (!chat) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.background }]}>
        <Text style={{ color: colors.textSecondary }}>Conversation not found.</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <View
        style={[
          styles.heroCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
          platformShadow("sm", isDark),
        ]}
      >
        <Avatar
          initials={chat.avatar}
          name={chat.name}
          size={84}
          online
          badgeBorderColor={colors.surface}
        />
        <Text style={[styles.name, { color: colors.text }]}>{chat.name}</Text>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>
          {chat.role || "Classmate"}
          {chat.phone ? ` • ${chat.phone}` : ""}
        </Text>
        <Text style={[styles.countPill, { backgroundColor: colors.primarySoft, color: colors.primary }]}>
          {messages.length} messages • {sharedImages.length} photos • {sharedLocations.length} pins
        </Text>
      </View>

      <View
        style={[
          styles.section,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={[styles.row, { borderBottomColor: colors.border }]}>
          <View style={styles.rowLeft}>
            <Ionicons name="pin-outline" size={20} color={colors.primary} />
            <Text style={[styles.rowLabel, { color: colors.text }]}>Pin Conversation</Text>
          </View>
          <Switch
            value={Boolean(chat.pinned)}
            onValueChange={() => togglePinChat(chatId)}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </View>

        <View style={styles.rowNoBorder}>
          <View style={styles.rowLeft}>
            <Ionicons name="notifications-off-outline" size={20} color={colors.primary} />
            <Text style={[styles.rowLabel, { color: colors.text }]}>Mute Notifications</Text>
          </View>
          <Switch
            value={Boolean(chat.muted)}
            onValueChange={() => toggleMuteChat(chatId)}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </View>
      </View>

      <View
        style={[
          styles.section,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
          Shared Photos ({sharedImages.length})
        </Text>
        {sharedImages.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.mediaStrip}>
            {sharedImages.map((img) => (
              <Image
                key={String(img.id)}
                source={{ uri: img.metadata.imageUri }}
                style={styles.mediaThumb}
              />
            ))}
          </ScrollView>
        ) : (
          <Text style={[styles.emptyHint, { color: colors.textMuted }]}>
            Photos shared in this chat will appear here.
          </Text>
        )}
      </View>

      <View
        style={[
          styles.section,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
          Shared Locations ({sharedLocations.length})
        </Text>
        {sharedLocations.length > 0 ? (
          sharedLocations.map((loc) => (
            <Pressable
              key={String(loc.id)}
              android_ripple={{ color: colors.ripple }}
              onPress={() =>
                openInPlatformMaps(
                  loc.metadata.location.latitude,
                  loc.metadata.location.longitude,
                  loc.metadata.location.label
                )
              }
              style={({ pressed }) => [
                styles.locationRow,
                { borderTopColor: colors.border },
                pressed && Platform.OS !== "android" && { opacity: 0.7 },
              ]}
            >
              <Ionicons name="location-outline" size={18} color={colors.primary} />
              <View style={styles.locationTextWrap}>
                <Text style={[styles.rowLabel, { color: colors.text }]}>
                  {loc.metadata.location.label || "Pinned Location"}
                </Text>
                <Text style={[styles.coordSub, { color: colors.textSecondary }]}>
                  {loc.metadata.location.latitude.toFixed(4)}, {loc.metadata.location.longitude.toFixed(4)}
                </Text>
              </View>
              <Ionicons name="open-outline" size={16} color={colors.textMuted} />
            </Pressable>
          ))
        ) : (
          <Text style={[styles.emptyHint, { color: colors.textMuted }]}>
            GPS pins shared in this chat will appear here.
          </Text>
        )}
      </View>

      <View
        style={[
          styles.section,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Pressable
          android_ripple={{ color: colors.ripple }}
          onPress={handleExportTranscript}
          style={[styles.actionRow, { borderBottomColor: colors.border }]}
        >
          <Ionicons name="share-outline" size={20} color={colors.primary} />
          <Text style={[styles.rowLabel, { color: colors.primary }]}>
            Export & Share Transcript
          </Text>
        </Pressable>

        <Pressable
          android_ripple={{ color: colors.ripple }}
          onPress={confirmClear}
          style={styles.actionRowNoBorder}
        >
          <Ionicons name="trash-outline" size={20} color={colors.danger} />
          <Text style={[styles.rowLabel, { color: colors.danger }]}>Clear Chat History</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 16,
    paddingBottom: 32,
  },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  heroCard: {
    borderRadius: 18,
    padding: 22,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
  },
  name: {
    fontSize: 22,
    fontWeight: "700",
    marginTop: 12,
  },
  sub: {
    fontSize: 14,
    marginTop: 4,
  },
  countPill: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    fontSize: 12,
    fontWeight: "600",
    overflow: "hidden",
  },
  section: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowNoBorder: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: "600",
  },
  mediaStrip: {
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  mediaThumb: {
    width: 84,
    height: 84,
    borderRadius: 10,
    marginRight: 10,
    backgroundColor: "#cbd5e1",
  },
  emptyHint: {
    fontSize: 13,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  locationTextWrap: {
    flex: 1,
  },
  coordSub: {
    fontSize: 12,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionRowNoBorder: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
});
