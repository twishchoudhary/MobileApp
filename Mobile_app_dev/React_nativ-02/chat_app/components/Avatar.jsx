import { Image, StyleSheet, Text, View } from "react-native";

const AVATAR_PALETTE = [
  "#2563eb",
  "#0d9488",
  "#7c3aed",
  "#db2777",
  "#ea580c",
  "#0284c7",
  "#4f46e5",
  "#16a34a",
];

function pickColor(seed = "") {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export default function Avatar({
  initials = "?",
  name = "",
  uri = null,
  size = 46,
  online = false,
  badgeBorderColor = "#ffffff",
}) {
  const bg = pickColor(name || initials);
  const dotSize = Math.max(10, Math.round(size * 0.25));

  return (
    <View style={{ width: size, height: size }}>
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width: size, height: size, borderRadius: size / 2 }}
        />
      ) : (
        <View
          style={[
            styles.circle,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: bg,
            },
          ]}
        >
          <Text style={[styles.initials, { fontSize: Math.round(size * 0.36) }]}>
            {initials}
          </Text>
        </View>
      )}
      {online ? (
        <View
          style={[
            styles.onlineDot,
            {
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              borderColor: badgeBorderColor,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    justifyContent: "center",
    alignItems: "center",
  },
  initials: {
    color: "#ffffff",
    fontWeight: "700",
  },
  onlineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    backgroundColor: "#22c55e",
    borderWidth: 2,
  },
});
