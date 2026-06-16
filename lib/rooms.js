/**
 * rooms.js — Room-First 存储层
 *
 * 房间作为一级容器，直接持有自己的 messages[]。
 * 每个 room 文件包含完整消息和 summary 缓存。
 * data/rooms/*.json 是群聊消息的唯一持久化位置。
 */

import fs from "node:fs/promises";
import path from "node:path";

import { createId, nowIso, paths, readJson, writeJson, readState, writeState } from "./store.js";
import { getCharacter } from "./characters.js";

// ── Types (documentation only, no runtime enforcement) ──
//
// RoomMessage = {
//   id: string;
//   role: "user" | "assistant" | "system";
//   content: string;
//   speakerId?: string;
//   speakerName?: string;
//   createdAt: string;
//   variants?: { id: string; content: string; createdAt: string }[];
//   error?: boolean;
// }
//
// Room = {
//   id: string;
//   name: string;              // was title
//   memberIds: string[];
//   mode: "free" | "round_robin" | "called";
//   currentSpeakerId?: string;  // was activeSpeakerId
//   nextSpeakerId?: string;
//   messages: RoomMessage[];
//   createdAt: string;
//   updatedAt: string;
// }

// ── Room CRUD ──

export async function listRooms(ctx = {}) {
  await migrateLegacyGroupChats(ctx);

  const p = paths(ctx);
  await fs.mkdir(p.rooms, { recursive: true });
  const files = await fs.readdir(p.rooms);
  const rooms = [];

  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const room = await readJson(path.join(p.rooms, file), null);
    if (room) rooms.push(room);
  }

  // Sort by updatedAt descending; prefer summary for efficiency
  return rooms.sort((a, b) => {
    const aTime = a.summary?.updatedAt || a.updatedAt || "";
    const bTime = b.summary?.updatedAt || b.updatedAt || "";
    return String(bTime).localeCompare(String(aTime));
  });
}

export async function getRoom(id, ctx = {}) {
  if (!id) return null;
  return readJson(path.join(paths(ctx).rooms, `${id}.json`), null);
}

export async function writeRoom(room, ctx = {}) {
  const now = nowIso();
  const normalizedMemberIds = normalizeMemberIds(room.memberIds);
  const toWrite = {
    ...room,
    memberIds: normalizedMemberIds,
    mutedMemberIds: normalizeMemberIds(room.mutedMemberIds).filter((id) => normalizedMemberIds.includes(id)),
    summary: buildRoomSummary({ ...room, memberIds: normalizedMemberIds, mutedMemberIds: normalizeMemberIds(room.mutedMemberIds).filter((id) => normalizedMemberIds.includes(id)) }),
    updatedAt: now
  };
  await writeJson(path.join(paths(ctx).rooms, `${room.id}.json`), toWrite);
  return toWrite;
}

export async function createRoom(input = {}, ctx = {}) {
  const memberIds = normalizeMemberIds(input.memberIds);
  if (memberIds.length < 1) {
    throw new Error("房间至少需要 1 个成员。");
  }
  const now = nowIso();
  const room = {
    id: input.id || createId(input.name || input.title || "room"),
    name: String(input.name || input.title || "群聊房间").trim() || "群聊房间",
    memberIds,
    mode: input.mode || "free",
    messages: [],
    contextMemory: {},
    mutedMemberIds: normalizeMemberIds(input.mutedMemberIds).filter((id) => memberIds.includes(id)),
    currentSpeakerId: input.currentSpeakerId || memberIds[0],
    nextSpeakerId: input.nextSpeakerId || "",
    createdAt: now,
    updatedAt: now
  };
  return await writeRoom(room, ctx);
}

export async function deleteRoom(id, ctx = {}) {
  if (!id) return false;
  try {
    await fs.unlink(path.join(paths(ctx).rooms, `${id}.json`));
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}


// ── Legacy migration ──

/**
 * Idempotently migrate V1 group-mode chats into V2 Room-First files.
 * V2 stores room messages in data/rooms/*.json; some V1 builds stored
 * group chats in data/chats/*.json with mode:"group". This function is
 * intentionally conservative: it never overwrites an existing room file.
 */
export async function migrateLegacyGroupChats(ctx = {}) {
  const p = paths(ctx);
  await fs.mkdir(p.chats, { recursive: true });
  await fs.mkdir(p.rooms, { recursive: true });

  const files = await fs.readdir(p.chats).catch(() => []);
  if (!files.length) return { migrated: 0, skipped: 0 };

  const state = await readState(ctx).catch(() => ({}));
  const migratedIds = new Set(Array.isArray(state.migratedGroupChatIds) ? state.migratedGroupChatIds : []);
  let migrated = 0;
  let skipped = 0;
  let markerChanged = false;

  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const chat = await readJson(path.join(p.chats, file), null);
    if (!chat || chat.mode !== "group") continue;

    const roomId = String(chat.roomId || `legacy-${chat.id || file.replace(/\.json$/, "")}`);
    const roomPath = path.join(p.rooms, `${roomId}.json`);
    let roomExists = false;
    try {
      await fs.access(roomPath);
      roomExists = true;
    } catch {
      roomExists = false;
    }

    const alreadyMigrated = chat.id && migratedIds.has(chat.id);

    if (!roomExists && !alreadyMigrated) {
      const memberIds = normalizeMemberIds(
        chat.memberIds ||
        (Array.isArray(chat.members) ? chat.members.map((member) => member?.id || member).filter(Boolean) : []) ||
        (chat.characterId ? [chat.characterId] : [])
      );

      if (!memberIds.length) {
        skipped += 1;
      } else {
        const title = String(chat.roomName || chat.name || chat.title || chat.characterName || "群聊房间").split(" / ")[0] || "群聊房间";
        const room = {
          id: roomId,
          name: title,
          memberIds,
          mode: ["free", "round_robin", "called"].includes(chat.roomMode || chat.speakerMode) ? (chat.roomMode || chat.speakerMode) : "free",
          currentSpeakerId: chat.currentSpeakerId || chat.activeSpeakerId || memberIds[0] || "",
          nextSpeakerId: chat.nextSpeakerId || "",
          messages: Array.isArray(chat.messages) ? chat.messages.map(normalizeLegacyRoomMessage) : [],
          contextMemory: chat.contextMemory || {},
          createdAt: chat.createdAt || nowIso(),
          updatedAt: chat.updatedAt || nowIso(),
          migratedFromChatId: chat.id || file.replace(/\.json$/, "")
        };
        await writeRoom(room, ctx);
        migrated += 1;
      }
    } else {
      skipped += 1;
    }

    if (chat.id && !alreadyMigrated) {
      migratedIds.add(chat.id);
      markerChanged = true;
    }
  }

  if (markerChanged || migrated > 0) {
    await writeState({
      ...state,
      migratedGroupChatIds: [...migratedIds]
    }, ctx);
  }

  return { migrated, skipped };
}

function normalizeLegacyRoomMessage(message = {}) {
  return {
    ...message,
    id: message.id || createId(message.role || "message"),
    role: message.role || "assistant",
    content: String(message.content || ""),
    speakerId: message.speakerId || (message.role === "user" ? "__user" : undefined),
    speakerName: message.speakerName || undefined,
    createdAt: message.createdAt || nowIso()
  };
}

// ── Message operations ──

/**
 * Append a message to a room's messages array and update summary.
 */
export async function appendRoomMessage(room, role, content, ctx = {}, extra = {}) {
  if (!room || !room.id) throw new Error("房间对象不可用。");

  const message = {
    id: extra.id || createId(role),
    role,
    content: String(content || "").trim(),
    speakerId: extra.speakerId || undefined,
    speakerName: extra.speakerName || undefined,
    kind: extra.kind || extra.messageKind || undefined,
    createdAt: nowIso(),
    ...(extra.error !== undefined ? { error: extra.error } : {})
  };

  const updated = {
    ...room,
    messages: [...(room.messages || []), message],
    updatedAt: nowIso()
  };

  const written = await writeRoom(updated, ctx);
  return { room: written, message };
}

/**
 * Replace a specific message in a room by message id.
 * Used by regenerate and edit.
 */
export async function replaceRoomMessage(room, messageId, updates, ctx = {}) {
  if (!room || !room.id) throw new Error("房间对象不可用。");

  const messages = [...(room.messages || [])];
  let found = false;

  for (let i = 0; i < messages.length; i++) {
    if (messages[i].id === messageId) {
      const previous = messages[i];
      const next = { ...previous, ...updates, updatedAt: nowIso() };

      if (updates.content != null && previous.role === "assistant") {
        const allVersions = Array.isArray(previous.allVersions)
          ? [...previous.allVersions]
          : [...(previous.versions || []), previous.content].filter((item) => item != null);
        allVersions.push(next.content);
        next.allVersions = allVersions;
        next.currentVersion = allVersions.length - 1;
      }

      messages[i] = next;
      found = true;
      break;
    }
  }

  if (!found) throw new Error(`消息未找到: ${messageId}`);

  const updated = { ...room, messages, updatedAt: nowIso() };
  return await writeRoom(updated, ctx);
}

/**
 * Find the last assistant message in a room, optionally before a given index.
 */
export function findLastAssistantMessage(room, beforeIndex) {
  const messages = room?.messages || [];
  const end = beforeIndex != null ? beforeIndex : messages.length;

  for (let i = end - 1; i >= 0; i--) {
    if (messages[i].role === "assistant") return { message: messages[i], index: i };
  }
  return null;
}

// ── Summary caching ──

export function buildRoomSummary(room) {
  const messages = room?.messages || [];
  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  let lastMessagePreview = undefined;

  if (lastMessage?.content) {
    const preview = lastMessage.content.replace(/\n/g, " ").slice(0, 80);
    lastMessagePreview = preview + (lastMessage.content.length > 80 ? "..." : "");
  }

  return {
    id: room.id,
    name: room.name || room.title || "",
    memberIds: [...(room.memberIds || [])],
    mode: room.mode || "free",
    currentSpeakerId: room.currentSpeakerId || room.activeSpeakerId || "",
    nextSpeakerId: room.nextSpeakerId || "",
    updatedAt: room.updatedAt || nowIso(),
    lastMessagePreview
  };
}

/**
 * Quick list: returns summaries only (no full message payload).
 * Falls back to full room data if summary field is missing (old format).
 */
export async function listRoomSummaries(ctx = {}) {
  const rooms = await listRooms(ctx);
  const { getCharacter } = await import("./characters.js");
  const valid = [];
  for (const room of rooms) {
    const memberIds = room.memberIds || [];
    if (memberIds.length === 0) continue;
    // 至少有一个成员角色仍存在时才显示房间
    let hasValid = false;
    for (const id of memberIds) {
      const ch = await getCharacter(id, ctx);
      if (ch) { hasValid = true; break; }
    }
    if (hasValid) valid.push(normalizeRoomForSummary(room));
  }
  return valid;
}

/**
 * Normalize a raw room object (possibly old format) into summary form.
 * Maps old field names to new ones.
 */
export function normalizeRoomForSummary(room) {
  if (!room) return null;
  if (room.summary) {
    // Re-normalize summary too
    const s = room.summary;
    return {
      id: room.id,
      name: s.name || s.title || room.name || room.title || "",
      memberIds: s.memberIds || room.memberIds || [],
      mode: s.mode || room.mode || "free",
      currentSpeakerId: s.currentSpeakerId || s.activeSpeakerId || room.currentSpeakerId || room.activeSpeakerId || "",
      nextSpeakerId: s.nextSpeakerId || room.nextSpeakerId || "",
      updatedAt: s.updatedAt || room.updatedAt || "",
      lastMessagePreview: s.lastMessagePreview || ""
    };
  }
  return buildRoomSummary(room);
}

// ── Member helpers ──

export async function getRoomMembers(room, ctx = {}) {
  const members = [];
  for (const id of normalizeMemberIds(room?.memberIds || [])) {
    const character = await getCharacter(id, ctx);
    if (character) members.push(character);
  }
  return members;
}

export function normalizeMemberIds(value) {
  const raw = Array.isArray(value)
    ? value
    : String(value || "").split(",");
  return [...new Set(raw.map((id) => String(id || "").trim()).filter(Boolean))];
}
