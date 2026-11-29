// server.js — REST + WebSocket chat server
//   REST:  GET    /chats                           → list of chats with last message
//          POST   /chats                           → create (or return existing) chat
//          GET    /chats/:id                       → one chat with all its messages
//          PATCH  /chats/:id                       → update pinned, muted, unreadCount
//          POST   /chats/:id/read                  → mark a chat as read (unreadCount = 0)
//          POST   /chats/:id/messages              → send a message via REST
//          POST   /chats/:id/messages/:msgId/react → toggle emoji reaction
//          DELETE /chats/:id/messages/:msgId       → delete one message
//          DELETE /chats/:id/messages              → clear all messages in a chat
//   WS:    ws://<your-ip>:3001/ws
//          client → { type: "send", chatId, text, msgType?, metadata? }
//          client → { type: "typing", chatId }
//          client → { type: "react", chatId, messageId, emoji }
//          client → { type: "delete", chatId, messageId }
//          server → { type: "message", chatId, message }
//          server → { type: "typing",  chatId, from }
//          server → { type: "reaction", chatId, messageId, reactions }
//          server → { type: "message_deleted", chatId, messageId }
import express from "express";
import cors from "cors";
import http from "node:http";
import os from "node:os";
import { WebSocketServer } from "ws";
import {
  seedIfEmpty,
  listChats,
  getChat,
  createChat,
  updateChat,
  addMessage,
  toggleReaction,
  deleteMessage,
  clearMessages,
  setUnread,
  chatExists,
} from "./db.js";

const PORT = Number(process.env.PORT) || 3001;
const AUTO_REPLY = process.env.AUTO_REPLY !== "false"; // the other person replies, so one phone is enough

// ---------- database ----------
const seed = seedIfEmpty();

// ---------- REST ----------
const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));

app.get("/", (_req, res) =>
  res.json({
    ok: true,
    endpoints: [
      "/chats",
      "/chats/:id",
      "/chats/:id/messages",
      "ws://<host>:" + PORT + "/ws",
    ],
  })
);
app.get("/chats", (_req, res) => res.json(listChats()));

app.post("/chats", (req, res) => {
  const { name, avatar, phone, role } = req.body ?? {};
  const chat = createChat({ name, avatar, phone, role });
  if (!chat) return res.status(400).json({ error: "Chat name is required" });
  broadcast({ type: "chat_created", chat });
  res.status(201).json(chat);
});

app.get("/chats/:id", (req, res) => {
  const chat = getChat(Number(req.params.id));
  if (!chat) return res.status(404).json({ error: "Chat not found" });
  res.json(chat);
});

app.patch("/chats/:id", (req, res) => {
  const id = Number(req.params.id);
  const updated = updateChat(id, req.body ?? {});
  if (!updated) return res.status(404).json({ error: "Chat not found" });
  broadcast({ type: "chat_updated", chat: updated });
  res.json(updated);
});

app.post("/chats/:id/read", (req, res) => {
  const id = Number(req.params.id);
  if (!chatExists(id)) return res.status(404).json({ error: "Chat not found" });
  setUnread(id, 0);
  broadcast({ type: "read", chatId: id });
  res.json({ ok: true });
});

app.post("/chats/:id/messages", (req, res) => {
  const chatId = Number(req.params.id);
  if (!chatExists(chatId)) return res.status(404).json({ error: "Chat not found" });
  const msgType = String(req.body?.type || "text");
  const text = String(req.body?.text ?? "").trim();
  const metadata = req.body?.metadata ?? null;
  if (!text && msgType === "text") {
    return res.status(400).json({ error: "Message text is required" });
  }
  const message = createAndBroadcastMessage(chatId, text || previewLabel(msgType), msgType, metadata);
  res.status(201).json(message);
});

app.post("/chats/:id/messages/:msgId/react", (req, res) => {
  const chatId = Number(req.params.id);
  const messageId = Number(req.params.msgId);
  const emoji = String(req.body?.emoji ?? "").trim();
  if (!emoji) return res.status(400).json({ error: "Emoji is required" });
  const reactions = toggleReaction(chatId, messageId, emoji, "me");
  if (!reactions) return res.status(404).json({ error: "Message not found" });
  broadcast({ type: "reaction", chatId, messageId, reactions });
  res.json({ ok: true, reactions });
});

app.delete("/chats/:id/messages/:msgId", (req, res) => {
  const chatId = Number(req.params.id);
  const messageId = Number(req.params.msgId);
  const deleted = deleteMessage(chatId, messageId);
  if (!deleted) return res.status(404).json({ error: "Message not found" });
  broadcast({ type: "message_deleted", chatId, messageId });
  res.json({ ok: true });
});

app.delete("/chats/:id/messages", (req, res) => {
  const chatId = Number(req.params.id);
  if (!chatExists(chatId)) return res.status(404).json({ error: "Chat not found" });
  clearMessages(chatId);
  broadcast({ type: "chat_cleared", chatId });
  res.json({ ok: true });
});

// ---------- WebSocket ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

function broadcast(payload) {
  const data = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === client.OPEN) client.send(data);
  }
}

const REPLIES = [
  "Okay 👍",
  "Sounds good!",
  "Haha, true",
  "Got it, thanks for sharing!",
  "Let me check and get back to you",
  "Can we discuss this after class?",
  "Done!",
  "Awesome, looks great!",
];

function previewLabel(msgType) {
  if (msgType === "image") return "📷 Photo";
  if (msgType === "location") return "📍 Shared location";
  return "";
}

function buildAutoReply(msgType, chat) {
  if (msgType === "image") return "Nice photo! 📸";
  if (msgType === "location") return "Thanks for sharing the location 📍";
  const firstName = chat.name.split(" ")[0];
  if (firstName && Math.random() < 0.2) {
    return `Hey! ${REPLIES[Math.floor(Math.random() * REPLIES.length)]}`;
  }
  return REPLIES[Math.floor(Math.random() * REPLIES.length)];
}

function createAndBroadcastMessage(chatId, text, msgType = "text", metadata = null) {
  const message = addMessage(chatId, "me", text, msgType, metadata);
  broadcast({ type: "message", chatId, message });

  if (AUTO_REPLY) {
    const chat = getChat(chatId);
    if (chat) {
      const from = chat.name.split(" ")[0];
      setTimeout(() => broadcast({ type: "typing", chatId, from }), 600);
      setTimeout(() => {
        const replyText = buildAutoReply(msgType, chat);
        const reply = addMessage(chatId, from, replyText, "text", null);
        broadcast({ type: "message", chatId, message: reply });
      }, 1800);
    }
  }
  return message;
}

wss.on("connection", (socket) => {
  socket.send(JSON.stringify({ type: "hello", message: "Connected to chat server" }));

  socket.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    const chatId = Number(msg.chatId);
    if (!chatExists(chatId)) {
      socket.send(JSON.stringify({ type: "error", error: `Chat ${msg.chatId} not found` }));
      return;
    }

    if (msg.type === "typing") {
      broadcast({ type: "typing", chatId, from: "me" });
      return;
    }

    if (msg.type === "read") {
      setUnread(chatId, 0);
      broadcast({ type: "read", chatId });
      return;
    }

    if (msg.type === "react") {
      const messageId = Number(msg.messageId);
      const emoji = String(msg.emoji ?? "").trim();
      if (!emoji) return;
      const reactions = toggleReaction(chatId, messageId, emoji, "me");
      if (reactions) broadcast({ type: "reaction", chatId, messageId, reactions });
      return;
    }

    if (msg.type === "delete") {
      const messageId = Number(msg.messageId);
      if (deleteMessage(chatId, messageId)) {
        broadcast({ type: "message_deleted", chatId, messageId });
      }
      return;
    }

    if (msg.type === "send") {
      const msgType = String(msg.msgType || "text");
      const text = String(msg.text ?? "").trim() || previewLabel(msgType);
      if (!text) return;
      createAndBroadcastMessage(chatId, text, msgType, msg.metadata ?? null);
    }
  });
});

// ---------- start ----------
function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address);
}

server.listen(PORT, "0.0.0.0", () => {
  const ips = lanAddresses();
  console.log("\n  Chat server is running");
  console.log(
    `  Database: chat.db (${seed.seeded ? `seeded ${seed.chats} chats from data/chats.json` : `${seed.chats} chats already saved`})`
  );
  console.log(`  Auto-reply: ${AUTO_REPLY ? "on" : "off"}\n`);
  console.log(`  This computer:   http://localhost:${PORT}/chats`);
  for (const ip of ips) {
    console.log(`  From your phone: http://${ip}:${PORT}/chats   ws://${ip}:${PORT}/ws`);
  }
  console.log("\n  Phone and computer must be on the same Wi-Fi.\n");
});
