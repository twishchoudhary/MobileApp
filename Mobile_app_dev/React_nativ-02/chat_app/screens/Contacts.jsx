import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Contacts from "expo-contacts";
import Avatar from "../components/Avatar";
import { useChat } from "../src/context/ChatContext";
import { useTheme } from "../src/theme/ThemeContext";
import { triggerHaptic } from "../src/utils/platform";

function initialsFor(name = "") {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "?"
  );
}

export default function ContactsScreen({ navigation }) {
  const { colors } = useTheme();
  const { chats, settings, createOrOpenChat } = useChat();

  const [query, setQuery] = useState("");
  const [permissionStatus, setPermissionStatus] = useState("undetermined");
  const [deviceContacts, setDeviceContacts] = useState([]);
  const [loadingContacts, setLoadingContacts] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Contacts",
      headerRight: () => (
        <Pressable
          onPress={() => {
            triggerHaptic("light", settings.hapticsEnabled);
            navigation.navigate("NewChatModal");
          }}
          hitSlop={10}
          style={({ pressed }) => [styles.headerBtn, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="person-add-outline" size={22} color={colors.primary} />
        </Pressable>
      ),
    });
  }, [navigation, colors.primary, settings.hapticsEnabled]);

  const fetchDeviceContacts = useCallback(async () => {
    if (Platform.OS === "web") {
      setPermissionStatus("unavailable");
      return;
    }

    setLoadingContacts(true);
    try {
      const details = await Contacts.Contact.getAllDetails(
        [
          Contacts.ContactField.FULL_NAME,
          Contacts.ContactField.GIVEN_NAME,
          Contacts.ContactField.FAMILY_NAME,
          Contacts.ContactField.PHONES,
          Contacts.ContactField.EMAILS,
        ],
        {
          limit: 120,
          sortOrder: Contacts.ContactsSortOrder.GivenName,
        }
      );

      const mapped = details
        .map((c) => {
          const name =
            c.fullName ||
            [c.givenName, c.familyName].filter(Boolean).join(" ").trim();
          if (!name) return null;
          return {
            id: `device-${c.id}`,
            name,
            avatar: initialsFor(name),
            phone: c.phones?.[0]?.number || null,
            subtitle: c.phones?.[0]?.number || c.emails?.[0]?.address || "Device Contact",
            source: "device",
          };
        })
        .filter(Boolean);

      setDeviceContacts(mapped);
    } catch {
      // Fallback gracefully if device contacts API is unavailable
    } finally {
      setLoadingContacts(false);
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") {
      setPermissionStatus("unavailable");
      return;
    }
    Contacts.getPermissionsAsync()
      .then((res) => {
        setPermissionStatus(res.status);
        if (res.granted) {
          fetchDeviceContacts();
        }
      })
      .catch(() => setPermissionStatus("unavailable"));
  }, [fetchDeviceContacts]);

  const handleRequestContacts = async () => {
    triggerHaptic("light", settings.hapticsEnabled);
    try {
      const res = await Contacts.requestPermissionsAsync();
      setPermissionStatus(res.status);
      if (res.granted) {
        await fetchDeviceContacts();
      } else if (!res.canAskAgain) {
        Alert.alert(
          "Contacts Permission Denied",
          "Enable Contacts access in system settings to import your address book.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => Linking.openSettings() },
          ]
        );
      }
    } catch {
      Alert.alert("Unavailable", "Device contacts are not supported in this runtime.");
    }
  };

  const openChatWithPerson = async (person) => {
    triggerHaptic("selection", settings.hapticsEnabled);
    const chat = await createOrOpenChat({
      name: person.name,
      phone: person.phone || null,
      role: person.source === "device" ? "Device Contact" : person.role || "Classmate",
    });
    if (!chat) return;
    navigation.navigate("ChatsTab", {
      screen: "IndividualChat",
      params: { chatId: chat.id, name: chat.name },
    });
  };

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (item) =>
      !q ||
      item.name.toLowerCase().includes(q) ||
      (item.subtitle || "").toLowerCase().includes(q);

    const directory = chats
      .map((c) => ({
        id: `chat-${c.id}`,
        name: c.name,
        avatar: c.avatar,
        phone: c.phone,
        role: c.role || "Classmate",
        subtitle: c.phone || c.role || "Active conversation",
        source: "directory",
      }))
      .filter(matches);

    const deviceFiltered = deviceContacts.filter(matches);
    const result = [];
    if (deviceFiltered.length > 0) {
      result.push({ title: `Device Contacts (${deviceFiltered.length})`, data: deviceFiltered });
    }
    result.push({ title: `Class & Chat Directory (${directory.length})`, data: directory });
    return result;
  }, [chats, deviceContacts, query]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View
            style={[
              styles.headerBox,
              { backgroundColor: colors.surface, borderBottomColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.searchBar,
                { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
              ]}
            >
              <Ionicons name="search" size={18} color={colors.textMuted} />
              <TextInput
                style={[styles.searchInput, { color: colors.text }]}
                placeholder="Search contacts or classmates"
                placeholderTextColor={colors.textMuted}
                value={query}
                onChangeText={setQuery}
              />
            </View>

            {permissionStatus !== "granted" && permissionStatus !== "unavailable" ? (
              <Pressable
                android_ripple={{ color: colors.ripple }}
                onPress={handleRequestContacts}
                style={[
                  styles.syncCard,
                  { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                ]}
              >
                <Ionicons name="book-outline" size={22} color={colors.primary} />
                <View style={styles.syncBody}>
                  <Text style={[styles.syncTitle, { color: colors.primary }]}>
                    Sync Device Contacts
                  </Text>
                  <Text style={[styles.syncSub, { color: colors.textSecondary }]}>
                    Grant Contacts access via expo-contacts to chat with people in your address book.
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.primary} />
              </Pressable>
            ) : null}

            {loadingContacts ? (
              <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
                Loading device address book…
              </Text>
            ) : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            {section.title}
          </Text>
        )}
        renderItem={({ item }) => (
          <Pressable
            android_ripple={{ color: colors.ripple }}
            onPress={() => openChatWithPerson(item)}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: colors.surface, borderBottomColor: colors.border },
              pressed && Platform.OS !== "android" && { backgroundColor: colors.surfaceMuted },
            ]}
          >
            <Avatar initials={item.avatar} name={item.name} size={44} />
            <View style={styles.rowBody}>
              <Text style={[styles.rowName, { color: colors.text }]}>{item.name}</Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]} numberOfLines={1}>
                {item.subtitle}
              </Text>
            </View>
            <View style={[styles.chatPill, { backgroundColor: colors.primarySoft }]}>
              <Ionicons name="chatbubble-outline" size={15} color={colors.primary} />
              <Text style={[styles.chatPillText, { color: colors.primary }]}>Message</Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              No contacts match &quot;{query}&quot;
            </Text>
          </View>
        }
      />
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
  headerBox: {
    padding: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
  },
  syncCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  syncBody: {
    flex: 1,
  },
  syncTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  syncSub: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  loadingText: {
    fontSize: 12,
    fontStyle: "italic",
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  rowBody: {
    flex: 1,
  },
  rowName: {
    fontSize: 16,
    fontWeight: "600",
  },
  rowSub: {
    fontSize: 13,
    marginTop: 2,
  },
  chatPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  chatPillText: {
    fontSize: 12,
    fontWeight: "700",
  },
  empty: {
    padding: 40,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 14,
  },
});
