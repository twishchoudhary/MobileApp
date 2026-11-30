import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import ChatItem from "../components/ChatItem";
import { usePlatformActionSheet } from "../components/PlatformActionSheet";
import { useChat } from "../src/context/ChatContext";
import { useTheme } from "../src/theme/ThemeContext";
import { platformShadow, triggerHaptic } from "../src/utils/platform";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "pinned", label: "Pinned" },
];

export default function ChatList({ navigation }) {
  const { colors, isDark } = useTheme();
  const {
    chats,
    typingByChat,
    serverStatus,
    networkState,
    outbox,
    resolvedHost,
    settings,
    refreshChats,
    togglePinChat,
    toggleMuteChat,
    markChatRead,
    markChatUnread,
  } = useChat();
  const showActionSheet = usePlatformActionSheet();

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [refreshing, setRefreshing] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Chats",
      headerRight: () => (
        <Pressable
          onPress={() => {
            triggerHaptic("light", settings.hapticsEnabled);
            navigation.navigate("NewChatModal");
          }}
          hitSlop={10}
          style={({ pressed }) => [styles.headerBtn, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="create-outline" size={23} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [navigation, colors.primary, settings.hapticsEnabled]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    triggerHaptic("light", settings.hapticsEnabled);
    await refreshChats();
    setRefreshing(false);
  }, [refreshChats, settings.hapticsEnabled]);

  const counts = useMemo(
    () => ({
      all: chats.length,
      unread: chats.filter((c) => (c.unreadCount || 0) > 0).length,
      pinned: chats.filter((c) => c.pinned).length,
    }),
    [chats]
  );

  const filteredChats = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chats.filter((c) => {
      if (filter === "unread" && !(c.unreadCount > 0)) return false;
      if (filter === "pinned" && !c.pinned) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.lastMessage || "").toLowerCase().includes(q)
      );
    });
  }, [chats, filter, query]);

  const openChatActions = useCallback(
    (chat) => {
      triggerHaptic("medium", settings.hapticsEnabled);
      showActionSheet({
        title: chat.name,
        message: "Manage conversation",
        options: [
          {
            label: chat.pinned ? "Unpin Chat" : "Pin to Top",
            icon: chat.pinned ? "pin-outline" : "pin",
            onPress: () => togglePinChat(chat.id),
          },
          {
            label: chat.muted ? "Unmute Notifications" : "Mute Notifications",
            icon: chat.muted ? "notifications-outline" : "notifications-off-outline",
            onPress: () => toggleMuteChat(chat.id),
          },
          {
            label: chat.unreadCount > 0 ? "Mark as Read" : "Mark as Unread",
            icon: chat.unreadCount > 0 ? "mail-open-outline" : "mail-unread-outline",
            onPress: () =>
              chat.unreadCount > 0 ? markChatRead(chat.id) : markChatUnread(chat.id),
          },
          {
            label: "Contact Info",
            icon: "person-circle-outline",
            onPress: () => navigation.navigate("ContactInfo", { chatId: chat.id }),
          },
        ],
      });
    },
    [
      settings.hapticsEnabled,
      showActionSheet,
      togglePinChat,
      toggleMuteChat,
      markChatRead,
      markChatUnread,
      navigation,
    ]
  );

  const statusMeta = useMemo(() => {
    if (networkState.isConnected === false) {
      return {
        color: colors.danger,
        icon: "cloud-offline-outline",
        label:
          outbox.length > 0
            ? `Offline • ${outbox.length} queued to send`
            : "Device Offline • Cached chats available",
      };
    }
    if (serverStatus === "live") {
      return {
        color: colors.success,
        icon: "radio-outline",
        label: `Live Server • ${resolvedHost}`,
      };
    }
    return {
      color: colors.warning,
      icon: "phone-portrait-outline",
      label: `Local Mode • Tap to retry (${resolvedHost})`,
    };
  }, [networkState.isConnected, serverStatus, outbox.length, resolvedHost, colors]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList
        data={filteredChats}
        keyExtractor={(item) => String(item.id)}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListHeaderComponent={
          <View style={[styles.headerBlock, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
            <Pressable
              onPress={onRefresh}
              style={[
                styles.statusBanner,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
              ]}
            >
              <View style={[styles.statusDot, { backgroundColor: statusMeta.color }]} />
              <Ionicons name={statusMeta.icon} size={14} color={statusMeta.color} />
              <Text style={[styles.statusText, { color: colors.textSecondary }]} numberOfLines={1}>
                {statusMeta.label}
              </Text>
              <Ionicons name="refresh" size={14} color={colors.textMuted} />
            </Pressable>

            <View
              style={[
                styles.searchBar,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
              ]}
            >
              <Ionicons name="search" size={18} color={colors.textMuted} />
              <TextInput
                style={[styles.searchInput, { color: colors.text }]}
                placeholder="Search chats or messages"
                placeholderTextColor={colors.textMuted}
                value={query}
                onChangeText={setQuery}
                returnKeyType="search"
                clearButtonMode="while-editing"
              />
              {query.length > 0 && Platform.OS !== "ios" ? (
                <Pressable onPress={() => setQuery("")} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>

            <View style={styles.filterRow}>
              {FILTERS.map((f) => {
                const active = filter === f.key;
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => {
                      triggerHaptic("selection", settings.hapticsEnabled);
                      setFilter(f.key);
                    }}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                        borderColor: active ? colors.primary : "transparent",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        { color: active ? colors.primary : colors.textSecondary },
                      ]}
                    >
                      {f.label} ({counts[f.key]})
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <ChatItem
            chat={item}
            typingFrom={typingByChat[item.id]}
            onPress={() =>
              navigation.navigate("IndividualChat", {
                chatId: item.id,
                name: item.name,
              })
            }
            onLongPress={() => openChatActions(item)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="chatbubbles-outline" size={44} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No matching chats</Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Try clearing your filter or start a new conversation.
            </Text>
          </View>
        }
        contentContainerStyle={filteredChats.length === 0 ? styles.emptyContainer : styles.listPadding}
      />

      <Pressable
        android_ripple={{ color: "rgba(255,255,255,0.25)", borderless: true }}
        onPress={() => {
          triggerHaptic("light", settings.hapticsEnabled);
          navigation.navigate("NewChatModal");
        }}
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: colors.primary },
          platformShadow("lg", isDark),
          pressed && Platform.OS !== "android" && { transform: [{ scale: 0.95 }] },
        ]}
      >
        <Ionicons name="add" size={28} color="#ffffff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  headerBlock: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  statusBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 6,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterText: {
    fontSize: 13,
    fontWeight: "600",
  },
  listPadding: {
    paddingBottom: 88,
  },
  emptyContainer: {
    flexGrow: 1,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 64,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    marginTop: 12,
  },
  emptySub: {
    fontSize: 14,
    textAlign: "center",
    marginTop: 4,
  },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
});
