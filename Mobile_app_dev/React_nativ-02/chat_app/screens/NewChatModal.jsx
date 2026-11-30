import { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Contacts from "expo-contacts";
import { useChat } from "../src/context/ChatContext";
import { useTheme } from "../src/theme/ThemeContext";
import { triggerHaptic } from "../src/utils/platform";

const SUGGESTIONS = [
  { name: "Study Group • React Native", role: "Project Team" },
  { name: "Prof. Aditya Kumar", role: "Instructor" },
  { name: "Lab Partner", role: "Classmate" },
];

export default function NewChatModal({ navigation }) {
  const { colors } = useTheme();
  const { createOrOpenChat, settings } = useChat();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("Classmate");
  const [submitting, setSubmitting] = useState(false);

  const startChat = async (payload) => {
    if (!payload.name.trim() || submitting) return;
    setSubmitting(true);
    try {
      const chat = await createOrOpenChat(payload);
      if (chat) {
        triggerHaptic("success", settings.hapticsEnabled);
        navigation.goBack();
        navigation.navigate("MainTabs", {
          screen: "ChatsTab",
          params: {
            screen: "IndividualChat",
            params: { chatId: chat.id, name: chat.name },
          },
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const pickDeviceContact = async () => {
    if (Platform.OS === "web") {
      Alert.alert("Mobile Only", "Native contact picker is available on iOS and Android devices.");
      return;
    }

    try {
      const perm = await Contacts.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Permission Required", "Contacts permission is needed to pick a contact.");
        return;
      }
      const picked = await Contacts.Contact.presentPicker();
      if (!picked) return;
      const details = await picked.getDetails([
        Contacts.ContactField.FULL_NAME,
        Contacts.ContactField.GIVEN_NAME,
        Contacts.ContactField.FAMILY_NAME,
        Contacts.ContactField.PHONES,
      ]);
      const fullName =
        details.fullName ||
        [details.givenName, details.familyName].filter(Boolean).join(" ") ||
        "New Contact";
      setName(fullName);
      setPhone(details.phones?.[0]?.number || "");
      setRole("Device Contact");
    } catch {
      Alert.alert("Contacts Unavailable", "Could not open the system contact picker.");
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable
          android_ripple={{ color: colors.ripple }}
          onPress={pickDeviceContact}
          style={[
            styles.pickerButton,
            { backgroundColor: colors.primarySoft, borderColor: colors.primary },
          ]}
        >
          <Ionicons name="people" size={20} color={colors.primary} />
          <Text style={[styles.pickerText, { color: colors.primary }]}>
            Import from Device Contacts
          </Text>
        </Pressable>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Contact or Group Name</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.surfaceMuted, color: colors.text }]}
            placeholder="e.g. Riya Sharma"
            placeholderTextColor={colors.textMuted}
            value={name}
            onChangeText={setName}
            autoFocus
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>Phone (Optional)</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.surfaceMuted, color: colors.text }]}
            placeholder="+91 98765 43210"
            placeholderTextColor={colors.textMuted}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>Label / Role</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.surfaceMuted, color: colors.text }]}
            placeholder="Classmate, Project Team, Friend"
            placeholderTextColor={colors.textMuted}
            value={role}
            onChangeText={setRole}
          />

          <Pressable
            onPress={() => startChat({ name, phone: phone.trim() || null, role })}
            disabled={!name.trim() || submitting}
            style={({ pressed }) => [
              styles.createBtn,
              { backgroundColor: name.trim() ? colors.primary : colors.primarySoft },
              pressed && name.trim() && { opacity: 0.85 },
            ]}
          >
            <Text style={[styles.createBtnText, { color: name.trim() ? "#ffffff" : colors.primary }]}>
              {submitting ? "Creating…" : "Start Conversation"}
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>Quick Starters</Text>
        <View style={styles.suggestionsWrap}>
          {SUGGESTIONS.map((item) => (
            <Pressable
              key={item.name}
              onPress={() => startChat(item)}
              style={[
                styles.suggestionChip,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Ionicons name="add-circle-outline" size={16} color={colors.primary} />
              <Text style={[styles.suggestionText, { color: colors.text }]}>{item.name}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  pickerButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1,
  },
  pickerText: {
    fontSize: 15,
    fontWeight: "700",
  },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 15,
    marginBottom: 6,
  },
  createBtn: {
    marginTop: 14,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
  },
  createBtnText: {
    fontSize: 16,
    fontWeight: "700",
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  suggestionsWrap: {
    gap: 8,
  },
  suggestionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  suggestionText: {
    fontSize: 15,
    fontWeight: "600",
  },
});
