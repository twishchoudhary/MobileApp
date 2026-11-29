import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import * as Network from "expo-network";
import seedChatsData from "../../data/chats.json";
import { useTheme } from "../theme/ThemeContext";
import {
  configureNotificationsAsync,
  normalizeServerHost,
  resolveServerHost,
  sendLocalNotificationAsync,
  triggerHaptic,
} from "../utils/platform";
import {
  clearChatCacheStorage,
  DEFAULT_SETTINGS,
  loadCachedChats,
  loadCachedMessages,
  loadOutbox,
  loadSettings,
  saveCachedChats,
  saveCachedMessages,
  saveOutbox,
  saveSettings,
} from "../utils/storage";

const ChatContext = createContext(null);

const LOCAL_REPLIES = [
  "Got it, thanks!",
  "Sounds good 👍",
  "Nice! Let's review it in class.",
  "Looks awesome on mobile!",
  "Give me a minute to check that.",
  "Haha, true 😄",
];

function computeInitials(name = "") {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "?"
  );
}

function formatCurrentTime() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function normalizeSeedData() {
  const chats = [];
  const messagesByChat = {};

  for (const item of seedChatsData) {
    const msgs = (item.messages || []).map((m) => ({
      id: m.id,
      sender: m.sender,
      text: m.text,
      time: m.time,
      type: m.type || "text",
      metadata: m.metadata || null,
    }));
    const last = msgs[msgs.length - 1];
    chats.push({
      id: item.id,
      name: item.name,
      avatar: item.avatar || computeInitials(item.name),
      unreadCount: item.unreadCount ?? 0,
      pinned: Boolean(item.pinned),
      muted: Boolean(item.muted),
      phone: item.phone || null,
      role: item.role || "Classmate",
      lastMessage: last ? last.text : "",
      lastMessageType: last?.type || "text",
      lastTime: last ? last.time : "",
      lastSender: last ? last.sender : "",
    });
    messagesByChat[item.id] = msgs;
  }

  return { chats, messagesByChat };
}

function sortChatsList(list) {
  return [...list].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return Number(Boolean(b.lastTime)) - Number(Boolean(a.lastTime));
  });
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 2800) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function ChatProvider({ children }) {
  const { setThemeMode, setAccentKey } = useTheme();

  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [chats, setChats] = useState([]);
  const [messagesByChat, setMessagesByChat] = useState({});
  const [outbox, setOutbox] = useState([]);
  const [typingByChat, setTypingByChat] = useState({});
  const [serverStatus, setServerStatus] = useState("connecting"); // 'connecting' | 'live' | 'offline'
  const [networkState, setNetworkState] = useState({
    isConnected: true,
    isInternetReachable: true,
    type: "UNKNOWN",
  });
  const [activeChatId, setActiveChatId] = useState(null);
  const [isLocked, setIsLocked] = useState(false);
  const [wsTick, setWsTick] = useState(0);

  const socketRef = useRef(null);
  const activeChatIdRef = useRef(null);
  const settingsRef = useRef(settings);
  const chatsRef = useRef(chats);
  const outboxRef = useRef(outbox);
  const typingTimersRef = useRef({});
  const appStateRef = useRef(AppState.currentState);
  const flushingRef = useRef(false);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);

  useEffect(() => {
    outboxRef.current = outbox;
  }, [outbox]);

  const resolvedHost = useMemo(
    () => resolveServerHost(settings.serverHost),
    [settings.serverHost]
  );

  // Persist changes back to AsyncStorage
  useEffect(() => {
    if (!ready) return;
    saveCachedChats(chats);
  }, [chats, ready]);

  useEffect(() => {
    if (!ready) return;
    saveCachedMessages(messagesByChat);
  }, [messagesByChat, ready]);

  useEffect(() => {
    if (!ready) return;
    saveOutbox(outbox);
  }, [outbox, ready]);

  const applySettings = useCallback(
    (next) => {
      setSettings(next);
      setThemeMode(next.themeMode || "system");
      setAccentKey(next.accentKey || "blue");
      saveSettings(next);
    },
    [setThemeMode, setAccentKey]
  );

  const updateSettings = useCallback(
    (patch) => {
      const next = { ...settingsRef.current, ...patch };
      if (patch.serverHost !== undefined) {
        next.serverHost = normalizeServerHost(patch.serverHost);
      }
      applySettings(next);
    },
    [applySettings]
  );

  const flushOutbox = useCallback(async (host) => {
    if (flushingRef.current || outboxRef.current.length === 0) return;
    flushingRef.current = true;
    const remaining = [];

    try {
      for (const item of outboxRef.current) {
        try {
          const res = await fetchWithTimeout(
            `http://${host}/chats/${item.chatId}/messages`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                text: item.text,
                type: item.type || "text",
                metadata: item.metadata || null,
              }),
            },
            3500
          );
          if (!res.ok) {
            remaining.push(item);
          } else {
            const serverMsg = await res.json();
            setMessagesByChat((prev) => {
              const existing = prev[item.chatId] || [];
              const replaced = existing.map((m) =>
                m.id === item.localId ? { ...serverMsg, deliveryStatus: "sent" } : m
              );
              return { ...prev, [item.chatId]: replaced };
            });
          }
        } catch {
          remaining.push(item);
        }
      }
      setOutbox(remaining);
    } finally {
      flushingRef.current = false;
    }
  }, []);

  const refreshChats = useCallback(
    async (hostOverride) => {
      const host = hostOverride || resolvedHost;
      try {
        const res = await fetchWithTimeout(`http://${host}/chats`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const serverChats = await res.json();
        setChats((prev) => {
          const prevMap = new Map(prev.map((c) => [c.id, c]));
          const merged = serverChats.map((sc) => {
            const local = prevMap.get(sc.id);
            return {
              ...sc,
              pinned: sc.pinned ?? local?.pinned ?? false,
              muted: sc.muted ?? local?.muted ?? false,
              role: sc.role || local?.role || "Classmate",
            };
          });
          return sortChatsList(merged);
        });
        setServerStatus("live");
        flushOutbox(host);
        return true;
      } catch {
        setServerStatus("offline");
        return false;
      }
    },
    [resolvedHost, flushOutbox]
  );

  // Initial hydration from AsyncStorage + Seed + Network + Notifications
  useEffect(() => {
    let mounted = true;
    (async () => {
      await configureNotificationsAsync();

      const [loadedSettings, cachedChats, cachedMsgs, cachedOutbox] = await Promise.all([
        loadSettings(),
        loadCachedChats(),
        loadCachedMessages(),
        loadOutbox(),
      ]);

      if (!mounted) return;

      setThemeMode(loadedSettings.themeMode || "system");
      setAccentKey(loadedSettings.accentKey || "blue");
      setSettings(loadedSettings);
      if (loadedSettings.biometricLockEnabled) {
        setIsLocked(true);
      }

      if (Array.isArray(cachedChats) && cachedChats.length > 0) {
        setChats(sortChatsList(cachedChats));
        setMessagesByChat(cachedMsgs || {});
      } else {
        const seed = normalizeSeedData();
        setChats(sortChatsList(seed.chats));
        setMessagesByChat(seed.messagesByChat);
      }
      setOutbox(Array.isArray(cachedOutbox) ? cachedOutbox : []);
      setReady(true);

      const host = resolveServerHost(loadedSettings.serverHost);
      refreshChats(host);
    })();

    return () => {
      mounted = false;
    };
  }, [setThemeMode, setAccentKey, refreshChats]);

  // Network connectivity listener (expo-network)
  useEffect(() => {
    let sub;
    Network.getNetworkStateAsync()
      .then((state) => setNetworkState(state))
      .catch(() => {});

    try {
      sub = Network.addNetworkStateListener((state) => {
        setNetworkState(state);
        if (state.isConnected) {
          setWsTick((t) => t + 1);
        } else {
          setServerStatus("offline");
        }
      });
    } catch {
      // Fallback if listener unavailable on platform
    }

    return () => {
      sub?.remove?.();
    };
  }, []);

  // AppState listener for biometric re-lock & foreground sync
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (prevState.match(/background/) && nextState === "active") {
        if (settingsRef.current.biometricLockEnabled) {
          setIsLocked(true);
        }
        refreshChats();
        setWsTick((t) => t + 1);
      }
    });
    return () => sub.remove();
  }, [refreshChats]);

  // Helper to update a single chat summary after message mutations
  const applyMessageToState = useCallback((chatId, incomingMsg) => {
    setMessagesByChat((prev) => {
      const current = prev[chatId] || [];
      if (current.some((m) => m.id === incomingMsg.id)) {
        return prev;
      }
      return { ...prev, [chatId]: [...current, incomingMsg] };
    });

    setChats((prev) => {
      const updated = prev.map((c) => {
        if (c.id !== chatId) return c;
        const shouldIncrementUnread =
          incomingMsg.sender !== "me" && activeChatIdRef.current !== chatId;
        return {
          ...c,
          lastMessage: incomingMsg.text,
          lastMessageType: incomingMsg.type || "text",
          lastTime: incomingMsg.time,
          lastSender: incomingMsg.sender,
          unreadCount: shouldIncrementUnread ? (c.unreadCount || 0) + 1 : c.unreadCount,
        };
      });
      return sortChatsList(updated);
    });
  }, []);

  // Persistent WebSocket connection while online
  useEffect(() => {
    if (!ready || networkState.isConnected === false) {
      return;
    }

    let closedByCleanup = false;
    let reconnectTimer = null;
    const socket = new WebSocket(`ws://${resolvedHost}/ws`);
    socketRef.current = socket;

    socket.onopen = () => {
      setServerStatus("live");
      flushOutbox(resolvedHost);
      refreshChats(resolvedHost);
    };

    socket.onmessage = (event) => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }

      if (data.type === "message" && data.message) {
        const cid = Number(data.chatId);
        setTypingByChat((prev) => ({ ...prev, [cid]: null }));
        applyMessageToState(cid, { ...data.message, deliveryStatus: "delivered" });

        if (
          data.message.sender !== "me" &&
          activeChatIdRef.current !== cid &&
          settingsRef.current.notificationsEnabled
        ) {
          const targetChat = chatsRef.current.find((c) => c.id === cid);
          if (!targetChat?.muted) {
            sendLocalNotificationAsync({
              title: targetChat?.name || data.message.sender,
              body: data.message.text,
              data: { chatId: cid },
            });
          }
        }
      } else if (data.type === "typing" && data.from !== "me") {
        const cid = Number(data.chatId);
        setTypingByChat((prev) => ({ ...prev, [cid]: data.from }));
        if (typingTimersRef.current[cid]) {
          clearTimeout(typingTimersRef.current[cid]);
        }
        typingTimersRef.current[cid] = setTimeout(() => {
          setTypingByChat((prev) => ({ ...prev, [cid]: null }));
        }, 3000);
      } else if (data.type === "reaction") {
        const cid = Number(data.chatId);
        const mid = Number(data.messageId);
        setMessagesByChat((prev) => ({
          ...prev,
          [cid]: (prev[cid] || []).map((m) =>
            m.id === mid
              ? { ...m, metadata: { ...(m.metadata || {}), reactions: data.reactions } }
              : m
          ),
        }));
      } else if (data.type === "message_deleted") {
        const cid = Number(data.chatId);
        const mid = Number(data.messageId);
        setMessagesByChat((prev) => ({
          ...prev,
          [cid]: (prev[cid] || []).filter((m) => m.id !== mid),
        }));
      } else if (data.type === "read") {
        const cid = Number(data.chatId);
        setChats((prev) => prev.map((c) => (c.id === cid ? { ...c, unreadCount: 0 } : c)));
      } else if (data.type === "chat_created" || data.type === "chat_updated") {
        refreshChats(resolvedHost);
      } else if (data.type === "chat_cleared") {
        const cid = Number(data.chatId);
        setMessagesByChat((prev) => ({ ...prev, [cid]: [] }));
        setChats((prev) =>
          prev.map((c) => (c.id === cid ? { ...c, lastMessage: "", lastTime: "", unreadCount: 0 } : c))
        );
      }
    };

    socket.onerror = () => {
      setServerStatus("offline");
    };

    socket.onclose = () => {
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
      setServerStatus("offline");
      if (!closedByCleanup) {
        reconnectTimer = setTimeout(() => setWsTick((t) => t + 1), 6000);
      }
    };

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket.close();
    };
  }, [ready, resolvedHost, networkState.isConnected, wsTick, flushOutbox, refreshChats, applyMessageToState]);

  const markChatRead = useCallback(
    async (chatId) => {
      setChats((prev) =>
        prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c))
      );
      try {
        await fetchWithTimeout(`http://${resolvedHost}/chats/${chatId}/read`, { method: "POST" });
      } catch {
        // Local state already updated
      }
    },
    [resolvedHost]
  );

  const markChatUnread = useCallback(
    async (chatId) => {
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId ? { ...c, unreadCount: Math.max(1, c.unreadCount || 0) } : c
        )
      );
      try {
        await fetchWithTimeout(`http://${resolvedHost}/chats/${chatId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ unreadCount: 1 }),
        });
      } catch {
        // Local state already updated
      }
    },
    [resolvedHost]
  );

  const loadChatMessages = useCallback(
    async (chatId) => {
      markChatRead(chatId);
      try {
        const res = await fetchWithTimeout(`http://${resolvedHost}/chats/${chatId}`);
        if (!res.ok) return;
        const chat = await res.json();
        const queuedForChat = outboxRef.current
          .filter((item) => item.chatId === chatId)
          .map((item) => ({
            id: item.localId,
            sender: "me",
            text: item.text,
            time: formatCurrentTime(),
            type: item.type || "text",
            metadata: item.metadata || null,
            deliveryStatus: "queued",
          }));

        setMessagesByChat((prev) => ({
          ...prev,
          [chatId]: [...(chat.messages || []), ...queuedForChat],
        }));
        setServerStatus("live");
      } catch {
        // Keep cached messages in offline/local mode
      }
    },
    [resolvedHost, markChatRead]
  );

  const sendTyping = useCallback((chatId) => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: "typing", chatId }));
    }
  }, []);

  const sendMessage = useCallback(
    async (chatId, { text = "", type = "text", metadata = null }) => {
      const cleanText =
        text.trim() ||
        (type === "image" ? "📷 Photo" : type === "location" ? "📍 Shared location" : "");
      if (!cleanText) return;

      triggerHaptic("light", settingsRef.current.hapticsEnabled);

      // Strip oversized local-only helper fields before sending to server
      const serverMeta = metadata
        ? {
            ...metadata,
            imageUri: metadata.serverDataUri || metadata.imageUri,
            serverDataUri: undefined,
          }
        : null;

      if (socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            type: "send",
            chatId,
            text: cleanText,
            msgType: type,
            metadata: serverMeta,
          })
        );
        return;
      }

      // REST fallback if server is reachable
      if (networkState.isConnected !== false) {
        try {
          const res = await fetchWithTimeout(
            `http://${resolvedHost}/chats/${chatId}/messages`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text: cleanText, type, metadata: serverMeta }),
            },
            2500
          );
          if (res.ok) {
            const saved = await res.json();
            applyMessageToState(chatId, { ...saved, deliveryStatus: "sent" });
            return;
          }
        } catch {
          // Fall through to local/queued mode
        }
      }

      // Offline / Local fallback mode: save locally + queue for sync
      const localId = `local-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const isNetworkDown = networkState.isConnected === false;
      const localMsg = {
        id: localId,
        sender: "me",
        text: cleanText,
        time: formatCurrentTime(),
        type,
        metadata,
        deliveryStatus: isNetworkDown ? "queued" : "local",
      };
      applyMessageToState(chatId, localMsg);

      if (isNetworkDown) {
        setOutbox((prev) => [
          ...prev,
          { localId, chatId, text: cleanText, type, metadata: serverMeta, createdAt: Date.now() },
        ]);
        return;
      }

      // When running standalone without chat-server, simulate a responsive peer reply locally
      const chat = chatsRef.current.find((c) => c.id === chatId);
      const peerName = chat?.name?.split(" ")[0] || "Contact";
      setTimeout(() => {
        setTypingByChat((prev) => ({ ...prev, [chatId]: peerName }));
      }, 450);
      setTimeout(() => {
        setTypingByChat((prev) => ({ ...prev, [chatId]: null }));
        const replyText =
          type === "image"
            ? "Nice photo! 📸"
            : type === "location"
            ? "Got your pin 📍"
            : LOCAL_REPLIES[Math.floor(Math.random() * LOCAL_REPLIES.length)];
        const replyMsg = {
          id: `reply-${Date.now()}`,
          sender: peerName,
          text: replyText,
          time: formatCurrentTime(),
          type: "text",
          metadata: null,
        };
        applyMessageToState(chatId, replyMsg);
        if (
          activeChatIdRef.current !== chatId &&
          settingsRef.current.notificationsEnabled &&
          !chat?.muted
        ) {
          sendLocalNotificationAsync({
            title: chat?.name || peerName,
            body: replyText,
            data: { chatId },
          });
        }
      }, 1500);
    },
    [networkState.isConnected, resolvedHost, applyMessageToState]
  );

  const toggleReaction = useCallback(
    async (chatId, messageId, emoji) => {
      triggerHaptic("selection", settingsRef.current.hapticsEnabled);
      setMessagesByChat((prev) => ({
        ...prev,
        [chatId]: (prev[chatId] || []).map((m) => {
          if (m.id !== messageId) return m;
          const prevReactions = { ...(m.metadata?.reactions || {}) };
          if (prevReactions.me === emoji) {
            delete prevReactions.me;
          } else {
            prevReactions.me = emoji;
          }
          return {
            ...m,
            metadata: { ...(m.metadata || {}), reactions: prevReactions },
          };
        }),
      }));

      if (socketRef.current?.readyState === WebSocket.OPEN && typeof messageId === "number") {
        socketRef.current.send(
          JSON.stringify({ type: "react", chatId, messageId, emoji })
        );
      }
    },
    []
  );

  const deleteMessage = useCallback(
    async (chatId, messageId) => {
      triggerHaptic("medium", settingsRef.current.hapticsEnabled);
      setMessagesByChat((prev) => {
        const nextList = (prev[chatId] || []).filter((m) => m.id !== messageId);
        const last = nextList[nextList.length - 1];
        setChats((prevChats) =>
          prevChats.map((c) =>
            c.id === chatId
              ? {
                  ...c,
                  lastMessage: last ? last.text : "",
                  lastTime: last ? last.time : "",
                }
              : c
          )
        );
        return { ...prev, [chatId]: nextList };
      });

      if (socketRef.current?.readyState === WebSocket.OPEN && typeof messageId === "number") {
        socketRef.current.send(JSON.stringify({ type: "delete", chatId, messageId }));
      }
    },
    []
  );

  const clearChatHistory = useCallback(
    async (chatId) => {
      triggerHaptic("warning", settingsRef.current.hapticsEnabled);
      setMessagesByChat((prev) => ({ ...prev, [chatId]: [] }));
      setChats((prev) =>
        prev.map((c) => (c.id === chatId ? { ...c, lastMessage: "", lastTime: "", unreadCount: 0 } : c))
      );
      try {
        await fetchWithTimeout(`http://${resolvedHost}/chats/${chatId}/messages`, {
          method: "DELETE",
        });
      } catch {
        // Local clear already applied
      }
    },
    [resolvedHost]
  );

  const togglePinChat = useCallback(
    async (chatId) => {
      triggerHaptic("selection", settingsRef.current.hapticsEnabled);
      let nextPinned = false;
      setChats((prev) =>
        sortChatsList(
          prev.map((c) => {
            if (c.id !== chatId) return c;
            nextPinned = !c.pinned;
            return { ...c, pinned: nextPinned };
          })
        )
      );
      try {
        await fetchWithTimeout(`http://${resolvedHost}/chats/${chatId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pinned: nextPinned }),
        });
      } catch {
        // Local state already updated
      }
    },
    [resolvedHost]
  );

  const toggleMuteChat = useCallback(
    async (chatId) => {
      triggerHaptic("selection", settingsRef.current.hapticsEnabled);
      let nextMuted = false;
      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== chatId) return c;
          nextMuted = !c.muted;
          return { ...c, muted: nextMuted };
        })
      );
      try {
        await fetchWithTimeout(`http://${resolvedHost}/chats/${chatId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ muted: nextMuted }),
        });
      } catch {
        // Local state already updated
      }
    },
    [resolvedHost]
  );

  const createOrOpenChat = useCallback(
    async ({ name, phone = null, role = "Contact" }) => {
      const trimmed = String(name || "").trim();
      if (!trimmed) return null;

      const existing = chatsRef.current.find(
        (c) => c.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (existing) return existing;

      try {
        const res = await fetchWithTimeout(`http://${resolvedHost}/chats`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: trimmed, phone, role }),
        });
        if (res.ok) {
          const created = await res.json();
          setChats((prev) => {
            if (prev.some((c) => c.id === created.id)) return prev;
            return sortChatsList([
              {
                ...created,
                lastMessage: "",
                lastTime: "",
                lastSender: "",
              },
              ...prev,
            ]);
          });
          setMessagesByChat((prev) => ({
            ...prev,
            [created.id]: created.messages || [],
          }));
          return created;
        }
      } catch {
        // Offline / local fallback
      }

      const maxId = chatsRef.current.reduce((acc, c) => Math.max(acc, Number(c.id) || 0), 0);
      const localChat = {
        id: maxId + 1,
        name: trimmed,
        avatar: computeInitials(trimmed),
        unreadCount: 0,
        pinned: false,
        muted: false,
        phone,
        role,
        lastMessage: "",
        lastMessageType: "text",
        lastTime: "",
        lastSender: "",
      };
      setChats((prev) => sortChatsList([localChat, ...prev]));
      setMessagesByChat((prev) => ({ ...prev, [localChat.id]: [] }));
      return localChat;
    },
    [resolvedHost]
  );

  const testServerConnection = useCallback(
    async (hostInput) => {
      const target = resolveServerHost(hostInput);
      const start = Date.now();
      try {
        const res = await fetchWithTimeout(`http://${target}/chats`, {}, 3000);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const list = await res.json();
        return {
          ok: true,
          host: target,
          latencyMs: Date.now() - start,
          chatCount: Array.isArray(list) ? list.length : 0,
        };
      } catch (err) {
        return {
          ok: false,
          host: target,
          error: err?.message || "Connection timed out",
        };
      }
    },
    []
  );

  const resetLocalCache = useCallback(async () => {
    await clearChatCacheStorage();
    const seed = normalizeSeedData();
    setChats(sortChatsList(seed.chats));
    setMessagesByChat(seed.messagesByChat);
    setOutbox([]);
    await refreshChats();
  }, [refreshChats]);

  const totalUnread = useMemo(
    () => chats.reduce((sum, c) => sum + (Number(c.unreadCount) || 0), 0),
    [chats]
  );

  const effectiveServerStatus =
    networkState.isConnected === false ? "offline" : serverStatus;

  const value = useMemo(
    () => ({
      ready,
      settings,
      updateSettings,
      resolvedHost,
      chats,
      messagesByChat,
      outbox,
      typingByChat,
      serverStatus: effectiveServerStatus,
      networkState,
      totalUnread,
      activeChatId,
      setActiveChatId,
      isLocked,
      setIsLocked,
      refreshChats,
      loadChatMessages,
      sendMessage,
      sendTyping,
      toggleReaction,
      deleteMessage,
      clearChatHistory,
      togglePinChat,
      toggleMuteChat,
      markChatRead,
      markChatUnread,
      createOrOpenChat,
      testServerConnection,
      resetLocalCache,
    }),
    [
      ready,
      settings,
      updateSettings,
      resolvedHost,
      chats,
      messagesByChat,
      outbox,
      typingByChat,
      effectiveServerStatus,
      networkState,
      totalUnread,
      activeChatId,
      isLocked,
      refreshChats,
      loadChatMessages,
      sendMessage,
      sendTyping,
      toggleReaction,
      deleteMessage,
      clearChatHistory,
      togglePinChat,
      toggleMuteChat,
      markChatRead,
      markChatUnread,
      createOrOpenChat,
      testServerConnection,
      resetLocalCache,
    ]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) {
    throw new Error("useChat must be used inside ChatProvider");
  }
  return ctx;
}
