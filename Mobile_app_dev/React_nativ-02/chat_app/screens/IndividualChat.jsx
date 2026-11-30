import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  BackHandler,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useHeaderHeight } from "@react-navigation/elements";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import Avatar from "../components/Avatar";
import MessageBubble from "../components/MessageBubble";
import { usePlatformActionSheet } from "../components/PlatformActionSheet";
import { useChat } from "../src/context/ChatContext";
import { useTheme } from "../src/theme/ThemeContext";
import { platformShadow, triggerHaptic } from "../src/utils/platform";

export default function IndividualChat({ route, navigation }) {
  const chatId = Number(route.params.chatId);
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const showActionSheet = usePlatformActionSheet();

  const {
    chats,
    messagesByChat,
    typingByChat,
    serverStatus,
    settings,
    setActiveChatId,
    loadChatMessages,
    sendMessage,
    sendTyping,
    toggleReaction,
    deleteMessage,
  } = useChat();

  const chat = useMemo(
    () => chats.find((c) => c.id === chatId) || { id: chatId, name: route.params.name, avatar: "?" },
    [chats, chatId, route.params.name]
  );
  const messages = useMemo(() => messagesByChat[chatId] || [], [messagesByChat, chatId]);
  const typingFrom = typingByChat[chatId];

  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [lightboxUri, setLightboxUri] = useState(null);
  const [busyAction, setBusyAction] = useState("");
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const listRef = useRef(null);
  const lastTypingSent = useRef(0);

  // Track active chat for foreground notification suppression & sync history
  useEffect(() => {
    setActiveChatId(chatId);
    loadChatMessages(chatId);
    return () => {
      setActiveChatId((prev) => (prev === chatId ? null : prev));
      Speech.stop();
    };
  }, [chatId, setActiveChatId, loadChatMessages]);

  // Android hardware Back closes lightbox or reply banner before navigating back
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (lightboxUri) {
        setLightboxUri(null);
        return true;
      }
      if (replyTo) {
        setReplyTo(null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [lightboxUri, replyTo]);

  useLayoutEffect(() => {
    const statusLabel = typingFrom
      ? `${typingFrom} is typing…`
      : serverStatus === "live"
      ? "Online • Live"
      : "Offline / Local Mode";

    navigation.setOptions({
      headerTitle: () => (
        <Pressable
          onPress={() => navigation.navigate("ContactInfo", { chatId })}
          style={styles.headerTitleWrap}
        >
          <Avatar
            initials={chat.avatar}
            name={chat.name}
            size={34}
            online={serverStatus === "live"}
            badgeBorderColor={colors.surface}
          />
          <View style={styles.headerTextWrap}>
            <Text style={[styles.headerName, { color: colors.text }]} numberOfLines={1}>
              {chat.name}
            </Text>
            <Text
              style={[
                styles.headerStatus,
                { color: typingFrom ? colors.primary : colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {statusLabel}
            </Text>
          </View>
        </Pressable>
      ),
      headerRight: () => (
        <Pressable
          onPress={() => navigation.navigate("ContactInfo", { chatId })}
          hitSlop={10}
          style={({ pressed }) => [styles.headerAction, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="information-circle-outline" size={23} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [navigation, chat, chatId, typingFrom, serverStatus, colors]);

  const handleChangeText = useCallback(
    (text) => {
      setDraft(text);
      const now = Date.now();
      if (now - lastTypingSent.current > 2000) {
        sendTyping(chatId);
        lastTypingSent.current = now;
      }
    },
    [chatId, sendTyping]
  );

  const handleSend = useCallback(() => {
    const text = draft.trim();
    if (!text) return;

    const metadata = replyTo
      ? {
          replyTo: {
            id: replyTo.id,
            sender: replyTo.sender,
            text: replyTo.text,
          },
        }
      : null;

    sendMessage(chatId, { text, type: "text", metadata });
    setDraft("");
    setReplyTo(null);
  }, [draft, replyTo, sendMessage, chatId]);

  const sendImageAsset = useCallback(
    (asset) => {
      if (!asset?.uri) return;
      const serverDataUri =
        asset.base64 && asset.base64.length < 600000
          ? `data:image/jpeg;base64,${asset.base64}`
          : undefined;

      sendMessage(chatId, {
        text: "📷 Photo",
        type: "image",
        metadata: {
          imageUri: asset.uri,
          serverDataUri,
        },
      });
    },
    [chatId, sendMessage]
  );

  const pickFromLibrary = useCallback(async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission Required", "Photo library permission is needed to attach images.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.35,
      base64: true,
    });
    if (!result.canceled && result.assets?.[0]) {
      sendImageAsset(result.assets[0]);
    }
  }, [sendImageAsset]);

  const takePhoto = useCallback(async () => {
    if (Platform.OS === "web") {
      pickFromLibrary();
      return;
    }
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission Required", "Camera permission is needed to take photos.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      quality: 0.35,
      base64: true,
    });
    if (!result.canceled && result.assets?.[0]) {
      sendImageAsset(result.assets[0]);
    }
  }, [pickFromLibrary, sendImageAsset]);

  const shareCurrentLocation = useCallback(async () => {
    setBusyAction("Getting GPS location…");
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Permission Required", "Location permission is needed to share your pin.");
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = pos.coords;

      let label = "Current Location";
      try {
        const places = await Location.reverseGeocodeAsync({ latitude, longitude });
        if (places?.[0]) {
          const p = places[0];
          label = [p.name || p.street, p.city || p.region].filter(Boolean).join(", ") || label;
        }
      } catch {
        // Reverse geocoding optional
      }

      await sendMessage(chatId, {
        text: `📍 ${label}`,
        type: "location",
        metadata: {
          location: { latitude, longitude, label },
        },
      });
    } catch {
      Alert.alert("Location Unavailable", "Could not read your device GPS coordinates.");
    } finally {
      setBusyAction("");
    }
  }, [chatId, sendMessage]);

  const openAttachmentsMenu = useCallback(() => {
    triggerHaptic("light", settings.hapticsEnabled);
    showActionSheet({
      title: "Share in Chat",
      message: "Select a device capability to attach",
      options: [
        { label: "Take Photo (Camera)", icon: "camera-outline", onPress: takePhoto },
        { label: "Photo Library", icon: "image-outline", onPress: pickFromLibrary },
        { label: "Share Current Location (GPS)", icon: "location-outline", onPress: shareCurrentLocation },
      ],
    });
  }, [settings.hapticsEnabled, showActionSheet, takePhoto, pickFromLibrary, shareCurrentLocation]);

  const openMessageActions = useCallback(
    (msg) => {
      triggerHaptic("medium", settings.hapticsEnabled);
      showActionSheet({
        title: msg.sender === "me" ? "Your Message" : chat.name,
        message: msg.text?.slice(0, 70),
        options: [
          {
            label: "Reply",
            icon: "arrow-undo-outline",
            onPress: () => setReplyTo(msg),
          },
          {
            label: "React ❤️",
            icon: "heart-outline",
            onPress: () => toggleReaction(chatId, msg.id, "❤️"),
          },
          {
            label: "React 👍",
            icon: "thumbs-up-outline",
            onPress: () => toggleReaction(chatId, msg.id, "👍"),
          },
          {
            label: "React 😂",
            icon: "happy-outline",
            onPress: () => toggleReaction(chatId, msg.id, "😂"),
          },
          {
            label: "Copy Text",
            icon: "copy-outline",
            onPress: async () => {
              await Clipboard.setStringAsync(msg.text || "");
              triggerHaptic("success", settings.hapticsEnabled);
            },
          },
          {
            label: "Read Aloud (TTS)",
            icon: "volume-high-outline",
            onPress: () => {
              Speech.stop();
              Speech.speak(msg.text || "Attachment message");
            },
          },
          {
            label: "Delete Message",
            icon: "trash-outline",
            destructive: true,
            onPress: () => deleteMessage(chatId, msg.id),
          },
        ],
      });
    },
    [settings.hapticsEnabled, showActionSheet, chat.name, chatId, toggleReaction, deleteMessage]
  );

  const handleScroll = useCallback((e) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distanceFromBottom =
      contentSize.height - (contentOffset.y + layoutMeasurement.height);
    setShowScrollBottom(distanceFromBottom > 180);
  }, []);

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={headerHeight}
    >
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        keyboardDismissMode="interactive"
        onScroll={handleScroll}
        scrollEventThrottle={100}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              Say hello to {chat.name} 👋
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <MessageBubble
            message={item}
            onLongPress={openMessageActions}
            onPressImage={setLightboxUri}
            onPressReaction={(m, emoji) => toggleReaction(chatId, m.id, emoji)}
          />
        )}
      />

      {showScrollBottom ? (
        <Pressable
          onPress={() => listRef.current?.scrollToEnd({ animated: true })}
          style={[
            styles.scrollBtn,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            platformShadow("md", isDark),
          ]}
        >
          <Ionicons name="chevron-down" size={20} color={colors.primary} />
        </Pressable>
      ) : null}

      {typingFrom || busyAction ? (
        <View style={styles.statusRow}>
          <Text style={[styles.typing, { color: colors.primary }]}>
            {busyAction || `${typingFrom} is typing…`}
          </Text>
        </View>
      ) : null}

      {replyTo ? (
        <View
          style={[
            styles.replyBar,
            { backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
        >
          <View style={[styles.replyAccent, { backgroundColor: colors.primary }]} />
          <View style={styles.replyBody}>
            <Text style={[styles.replyTitle, { color: colors.primary }]}>
              Replying to {replyTo.sender === "me" ? "yourself" : replyTo.sender}
            </Text>
            <Text style={[styles.replySnippet, { color: colors.textSecondary }]} numberOfLines={1}>
              {replyTo.text}
            </Text>
          </View>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
            <Ionicons name="close-circle" size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : null}

      <View
        style={[
          styles.inputBar,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <Pressable
          onPress={openAttachmentsMenu}
          style={({ pressed }) => [
            styles.attachBtn,
            { backgroundColor: colors.surfaceMuted },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Ionicons name="add" size={22} color={colors.primary} />
        </Pressable>

        <TextInput
          style={[
            styles.input,
            { backgroundColor: colors.surfaceMuted, color: colors.text },
          ]}
          value={draft}
          onChangeText={handleChangeText}
          placeholder="Message"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={2000}
        />

        <Pressable
          onPress={handleSend}
          disabled={!draft.trim()}
          style={({ pressed }) => [
            styles.sendButton,
            { backgroundColor: draft.trim() ? colors.primary : colors.primarySoft },
            pressed && draft.trim() && { opacity: 0.8 },
          ]}
        >
          <Ionicons
            name="send"
            size={17}
            color={draft.trim() ? "#ffffff" : colors.primary}
          />
        </Pressable>
      </View>

      <Modal
        visible={Boolean(lightboxUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxUri(null)}
      >
        <View style={styles.lightboxBackdrop}>
          <Pressable
            onPress={() => setLightboxUri(null)}
            style={[styles.lightboxClose, { top: Math.max(insets.top + 10, 40) }]}
          >
            <Ionicons name="close" size={28} color="#ffffff" />
          </Pressable>
          {lightboxUri ? (
            <Image
              source={{ uri: lightboxUri }}
              style={styles.lightboxImage}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  headerTextWrap: {
    maxWidth: 190,
  },
  headerName: {
    fontSize: 16,
    fontWeight: "700",
  },
  headerStatus: {
    fontSize: 11,
    fontWeight: "500",
  },
  headerAction: {
    paddingHorizontal: 4,
  },
  list: {
    paddingHorizontal: 12,
    paddingVertical: 14,
    flexGrow: 1,
  },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 15,
  },
  scrollBtn: {
    position: "absolute",
    right: 16,
    bottom: 84,
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  statusRow: {
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  typing: {
    fontSize: 12,
    fontStyle: "italic",
    fontWeight: "600",
  },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  replyAccent: {
    width: 3,
    height: 30,
    borderRadius: 2,
  },
  replyBody: {
    flex: 1,
  },
  replyTitle: {
    fontSize: 12,
    fontWeight: "700",
  },
  replySnippet: {
    fontSize: 12,
    marginTop: 1,
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  attachBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === "ios" ? 10 : 8,
    paddingBottom: Platform.OS === "ios" ? 10 : 8,
    fontSize: 16,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.94)",
    justifyContent: "center",
    alignItems: "center",
  },
  lightboxClose: {
    position: "absolute",
    right: 20,
    zIndex: 10,
    padding: 8,
  },
  lightboxImage: {
    width: "94%",
    height: "80%",
  },
});
