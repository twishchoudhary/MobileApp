import AsyncStorage from "@react-native-async-storage/async-storage";

const KEYS = {
  SETTINGS: "@chatpulse/settings_v1",
  CHATS: "@chatpulse/chats_v1",
  MESSAGES: "@chatpulse/messages_v1",
  OUTBOX: "@chatpulse/outbox_v1",
};

export const DEFAULT_SETTINGS = {
  profileName: "Twish Choudhary",
  profileStatus: "Building React Native Apps",
  profileAvatarUri: null,
  themeMode: "system",
  accentKey: "blue",
  hapticsEnabled: true,
  notificationsEnabled: true,
  biometricLockEnabled: false,
  serverHost: "",
};

async function readJson(key, fallback) {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJson(key, value) {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export async function loadSettings() {
  const saved = await readJson(KEYS.SETTINGS, null);
  return saved ? { ...DEFAULT_SETTINGS, ...saved } : { ...DEFAULT_SETTINGS };
}

export function saveSettings(settings) {
  return writeJson(KEYS.SETTINGS, settings);
}

export function loadCachedChats() {
  return readJson(KEYS.CHATS, null);
}

export function saveCachedChats(chats) {
  return writeJson(KEYS.CHATS, chats);
}

export function loadCachedMessages() {
  return readJson(KEYS.MESSAGES, {});
}

export function saveCachedMessages(messagesMap) {
  return writeJson(KEYS.MESSAGES, messagesMap);
}

export function loadOutbox() {
  return readJson(KEYS.OUTBOX, []);
}

export function saveOutbox(queue) {
  return writeJson(KEYS.OUTBOX, queue);
}

export async function clearChatCacheStorage() {
  await AsyncStorage.multiRemove([KEYS.CHATS, KEYS.MESSAGES, KEYS.OUTBOX]);
}

export async function estimateStorageFootprint() {
  try {
    const pairs = await AsyncStorage.multiGet(Object.values(KEYS));
    const totalBytes = pairs.reduce((acc, [, val]) => acc + (val ? val.length : 0), 0);
    return totalBytes;
  } catch {
    return 0;
  }
}
