// db.js — the local database (one SQLite file: chat.db)
// On first run it creates the tables and copies data/chats.json into them.
import Database from "better-sqlite3";
import { readFileSync, existsSync } from "node:fs";

const DB_FILE = new URL("./chat.db", import.meta.url).pathname;
const SEED_FILE = new URL("./data/chats.json", import.meta.url).pathname;

export const db = new Database(DB_FILE);
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS chats (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    name         TEXT NOT NULL,
    avatar       TEXT,
    unread_count INTEGER NOT NULL DEFAULT 0,
    pinned       INTEGER NOT NULL DEFAULT 0,
    muted        INTEGER NOT NULL DEFAULT 0,
    phone        TEXT,
    role         TEXT
  );
  CREATE TABLE IF NOT EXISTS messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id    INTEGER NOT NULL REFERENCES chats(id),
    sender     TEXT NOT NULL,
    text       TEXT NOT NULL,
    time       TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    type       TEXT NOT NULL DEFAULT 'text',
    metadata   TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id, id);
`);

function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn("chats", "pinned", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("chats", "muted", "INTEGER NOT NULL DEFAULT 0");
ensureColumn("chats", "phone", "TEXT");
ensureColumn("chats", "role", "TEXT");
ensureColumn("messages", "type", "TEXT NOT NULL DEFAULT 'text'");
ensureColumn("messages", "metadata", "TEXT");

function parseMetadata(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function serializeMessageRow(row) {
  return {
    id: row.id,
    sender: row.sender,
    text: row.text,
    time: row.time,
    type: row.type || "text",
    metadata: parseMetadata(row.metadata),
  };
}

function serializeChatRow(row) {
  return {
    ...row,
    pinned: Boolean(row.pinned),
    muted: Boolean(row.muted),
  };
}

// ---------- seed (only when the database is empty) ----------
export function seedIfEmpty() {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM chats").get();
  if (n > 0) return { seeded: false, chats: n };

  if (!existsSync(SEED_FILE)) {
    throw new Error(`Seed file not found: ${SEED_FILE}. Put your chats.json in the data/ folder.`);
  }
  const chats = JSON.parse(readFileSync(SEED_FILE, "utf8"));

  const insertChat = db.prepare(
    "INSERT INTO chats (id, name, avatar, unread_count, pinned, muted, phone, role) VALUES (@id, @name, @avatar, @unreadCount, @pinned, @muted, @phone, @role)"
  );
  const insertMsg = db.prepare(
    "INSERT INTO messages (chat_id, sender, text, time, created_at, type, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );

  const seed = db.transaction((list) => {
    let t = Date.now() - list.length * 1000 * 60;
    for (const c of list) {
      insertChat.run({
        id: c.id,
        name: c.name,
        avatar: c.avatar ?? initials(c.name),
        unreadCount: c.unreadCount ?? 0,
        pinned: c.pinned ? 1 : 0,
        muted: c.muted ? 1 : 0,
        phone: c.phone ?? null,
        role: c.role ?? "Classmate",
      });
      for (const m of c.messages ?? []) {
        insertMsg.run(
          c.id,
          m.sender,
          m.text,
          m.time ?? "",
          t++,
          m.type ?? "text",
          m.metadata ? JSON.stringify(m.metadata) : null
        );
      }
    }
  });
  seed(chats);
  return { seeded: true, chats: chats.length };
}

// ---------- queries ----------
export function listChats() {
  // every chat + its latest message (for the chat list screen)
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.avatar, c.unread_count AS unreadCount,
              c.pinned, c.muted, c.phone, c.role,
              m.text AS lastMessage, m.type AS lastMessageType,
              m.time AS lastTime, m.sender AS lastSender
         FROM chats c
         LEFT JOIN messages m ON m.id = (SELECT MAX(id) FROM messages WHERE chat_id = c.id)
        ORDER BY c.pinned DESC, COALESCE(m.created_at, 0) DESC, c.id ASC`
    )
    .all();
  return rows.map(serializeChatRow);
}

export function getChat(chatId) {
  const row = db
    .prepare(
      "SELECT id, name, avatar, unread_count AS unreadCount, pinned, muted, phone, role FROM chats WHERE id = ?"
    )
    .get(chatId);
  if (!row) return null;
  const chat = serializeChatRow(row);
  chat.messages = getMessages(chatId);
  return chat;
}

export function createChat({ name, avatar, phone = null, role = "Contact" }) {
  const trimmed = String(name ?? "").trim();
  if (!trimmed) return null;

  const existing = db
    .prepare("SELECT id FROM chats WHERE LOWER(name) = LOWER(?)")
    .get(trimmed);
  if (existing) {
    return getChat(existing.id);
  }

  const info = db
    .prepare(
      "INSERT INTO chats (name, avatar, unread_count, pinned, muted, phone, role) VALUES (?, ?, 0, 0, 0, ?, ?)"
    )
    .run(trimmed, avatar || initials(trimmed), phone, role);
  return getChat(Number(info.lastInsertRowid));
}

export function updateChat(chatId, patch = {}) {
  const current = db.prepare("SELECT id, pinned, muted, unread_count FROM chats WHERE id = ?").get(chatId);
  if (!current) return null;
  const pinned = patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : current.pinned;
  const muted = patch.muted !== undefined ? (patch.muted ? 1 : 0) : current.muted;
  const unreadCount =
    patch.unreadCount !== undefined ? Math.max(0, Number(patch.unreadCount) || 0) : current.unread_count;

  db.prepare("UPDATE chats SET pinned = ?, muted = ?, unread_count = ? WHERE id = ?").run(
    pinned,
    muted,
    unreadCount,
    chatId
  );
  return getChat(chatId);
}

export function getMessages(chatId) {
  return db
    .prepare("SELECT id, sender, text, time, type, metadata FROM messages WHERE chat_id = ? ORDER BY id")
    .all(chatId)
    .map(serializeMessageRow);
}

export function addMessage(chatId, sender, text, type = "text", metadata = null) {
  const time = new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  const serializedMeta = metadata ? JSON.stringify(metadata) : null;
  const info = db
    .prepare(
      "INSERT INTO messages (chat_id, sender, text, time, created_at, type, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    .run(chatId, sender, text, time, Date.now(), type, serializedMeta);
  return {
    id: Number(info.lastInsertRowid),
    sender,
    text,
    time,
    type,
    metadata: metadata || null,
  };
}

export function toggleReaction(chatId, messageId, emoji, actor = "me") {
  const row = db
    .prepare("SELECT id, metadata FROM messages WHERE id = ? AND chat_id = ?")
    .get(messageId, chatId);
  if (!row) return null;

  const metadata = parseMetadata(row.metadata) || {};
  const reactions = { ...(metadata.reactions || {}) };
  if (reactions[actor] === emoji) {
    delete reactions[actor];
  } else {
    reactions[actor] = emoji;
  }
  metadata.reactions = reactions;

  db.prepare("UPDATE messages SET metadata = ? WHERE id = ? AND chat_id = ?").run(
    JSON.stringify(metadata),
    messageId,
    chatId
  );
  return reactions;
}

export function deleteMessage(chatId, messageId) {
  const res = db
    .prepare("DELETE FROM messages WHERE id = ? AND chat_id = ?")
    .run(messageId, chatId);
  return res.changes > 0;
}

export function clearMessages(chatId) {
  db.prepare("DELETE FROM messages WHERE chat_id = ?").run(chatId);
  db.prepare("UPDATE chats SET unread_count = 0 WHERE id = ?").run(chatId);
  return true;
}

export function setUnread(chatId, count) {
  db.prepare("UPDATE chats SET unread_count = ? WHERE id = ?").run(count, chatId);
}

export function chatExists(chatId) {
  return !!db.prepare("SELECT 1 FROM chats WHERE id = ?").get(chatId);
}

function initials(name = "") {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
}
