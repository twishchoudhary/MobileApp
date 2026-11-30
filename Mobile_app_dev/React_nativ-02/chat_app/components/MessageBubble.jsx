import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../src/theme/ThemeContext";
import { openInPlatformMaps, platformShadow } from "../src/utils/platform";

function summarizeReactions(reactionsObj) {
  if (!reactionsObj || typeof reactionsObj !== "object") return [];
  const counts = new Map();
  for (const [actor, emoji] of Object.entries(reactionsObj)) {
    if (!emoji) continue;
    const prev = counts.get(emoji) || { emoji, count: 0, byMe: false };
    prev.count += 1;
    if (actor === "me") prev.byMe = true;
    counts.set(emoji, prev);
  }
  return Array.from(counts.values());
}

function DeliveryStatusIcon({ status, color }) {
  if (status === "queued") {
    return <Ionicons name="time-outline" size={13} color={color} style={styles.statusIcon} />;
  }
  if (status === "local") {
    return (
      <Ionicons name="checkmark-outline" size={13} color={color} style={styles.statusIcon} />
    );
  }
  return <Ionicons name="checkmark-done" size={14} color={color} style={styles.statusIcon} />;
}

export default function MessageBubble({
  message,
  onLongPress,
  onPressImage,
  onPressReaction,
}) {
  const { colors, isDark } = useTheme();
  const isMe = message.sender === "me";
  const type = message.type || "text";
  const metadata = message.metadata || {};
  const reactions = summarizeReactions(metadata.reactions);

  const bubbleBg = isMe ? colors.outgoingBubble : colors.incomingBubble;
  const textColor = isMe ? colors.outgoingText : colors.incomingText;
  const mutedColor = isMe ? "rgba(255,255,255,0.78)" : colors.textSecondary;

  return (
    <View style={[styles.wrapper, isMe ? styles.wrapperMine : styles.wrapperTheirs]}>
      <Pressable
        onLongPress={() => onLongPress?.(message)}
        delayLongPress={260}
        style={({ pressed }) => [
          styles.bubble,
          { backgroundColor: bubbleBg },
          isMe ? styles.bubbleMine : styles.bubbleTheirs,
          platformShadow("sm", isDark),
          pressed && { opacity: 0.9 },
        ]}
      >
        {metadata.replyTo ? (
          <View
            style={[
              styles.replyPreview,
              {
                backgroundColor: isMe
                  ? "rgba(255,255,255,0.16)"
                  : colors.surfaceMuted,
                borderLeftColor: isMe ? "#ffffff" : colors.primary,
              },
            ]}
          >
            <Text style={[styles.replySender, { color: isMe ? "#ffffff" : colors.primary }]}>
              {metadata.replyTo.sender === "me" ? "You" : metadata.replyTo.sender}
            </Text>
            <Text style={[styles.replyText, { color: mutedColor }]} numberOfLines={1}>
              {metadata.replyTo.text}
            </Text>
          </View>
        ) : null}

        {type === "image" && metadata.imageUri ? (
          <Pressable
            onPress={() => onPressImage?.(metadata.imageUri)}
            onLongPress={() => onLongPress?.(message)}
          >
            <Image source={{ uri: metadata.imageUri }} style={styles.image} />
          </Pressable>
        ) : null}

        {type === "location" && metadata.location ? (
          <Pressable
            onPress={() =>
              openInPlatformMaps(
                metadata.location.latitude,
                metadata.location.longitude,
                metadata.location.label || "Shared Location"
              )
            }
            onLongPress={() => onLongPress?.(message)}
            style={[
              styles.locationCard,
              {
                backgroundColor: isMe ? "rgba(0,0,0,0.14)" : colors.surface,
                borderColor: isMe ? "rgba(255,255,255,0.22)" : colors.border,
              },
            ]}
          >
            <View style={styles.locationHeader}>
              <Ionicons
                name="location"
                size={18}
                color={isMe ? "#ffffff" : colors.primary}
              />
              <Text style={[styles.locationTitle, { color: textColor }]} numberOfLines={1}>
                {metadata.location.label || "Pinned Location"}
              </Text>
            </View>
            <Text style={[styles.locationCoords, { color: mutedColor }]}>
              {metadata.location.latitude.toFixed(4)}, {metadata.location.longitude.toFixed(4)}
            </Text>
            <View style={styles.mapsLinkRow}>
              <Text style={[styles.mapsLink, { color: isMe ? "#ffffff" : colors.primary }]}>
                Open in Maps
              </Text>
              <Ionicons
                name="open-outline"
                size={13}
                color={isMe ? "#ffffff" : colors.primary}
              />
            </View>
          </Pressable>
        ) : null}

        {type === "text" || (type === "image" && message.text && message.text !== "📷 Photo") ? (
          <Text style={[styles.text, { color: textColor }]}>{message.text}</Text>
        ) : null}

        <View style={styles.metaRow}>
          <Text style={[styles.time, { color: mutedColor }]}>{message.time}</Text>
          {isMe ? (
            <DeliveryStatusIcon
              status={message.deliveryStatus}
              color={mutedColor}
            />
          ) : null}
        </View>
      </Pressable>

      {reactions.length > 0 ? (
        <View
          style={[
            styles.reactionsRow,
            isMe ? styles.reactionsMine : styles.reactionsTheirs,
          ]}
        >
          {reactions.map((r) => (
            <Pressable
              key={r.emoji}
              onPress={() => onPressReaction?.(message, r.emoji)}
              style={[
                styles.reactionPill,
                {
                  backgroundColor: r.byMe ? colors.primarySoft : colors.surface,
                  borderColor: r.byMe ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={styles.reactionEmoji}>{r.emoji}</Text>
              {r.count > 1 ? (
                <Text style={[styles.reactionCount, { color: colors.textSecondary }]}>
                  {r.count}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: 4,
    maxWidth: "80%",
  },
  wrapperMine: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
  },
  wrapperTheirs: {
    alignSelf: "flex-start",
    alignItems: "flex-start",
  },
  bubble: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  bubbleMine: {
    borderBottomRightRadius: 5,
  },
  bubbleTheirs: {
    borderBottomLeftRadius: 5,
  },
  replyPreview: {
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 6,
  },
  replySender: {
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 1,
  },
  replyText: {
    fontSize: 12,
  },
  image: {
    width: 215,
    height: 165,
    borderRadius: 12,
    marginBottom: 4,
    backgroundColor: "#cbd5e1",
  },
  locationCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
    minWidth: 205,
    marginBottom: 4,
  },
  locationHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  locationTitle: {
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
  locationCoords: {
    fontSize: 12,
    marginTop: 4,
  },
  mapsLinkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 6,
  },
  mapsLink: {
    fontSize: 12,
    fontWeight: "700",
  },
  text: {
    fontSize: 15,
    lineHeight: 21,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 3,
  },
  time: {
    fontSize: 11,
  },
  statusIcon: {
    marginTop: 1,
  },
  reactionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginTop: -6,
    marginBottom: 2,
    paddingHorizontal: 6,
  },
  reactionsMine: {
    justifyContent: "flex-end",
  },
  reactionsTheirs: {
    justifyContent: "flex-start",
  },
  reactionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
  },
  reactionEmoji: {
    fontSize: 13,
  },
  reactionCount: {
    fontSize: 11,
    fontWeight: "600",
  },
});
