// message-target.js — single / room message target resolution for edit/delete
// Keeps the branching in one place so action handlers don't repeat chatId/roomId logic.

import { nowIso, readState, writeState, setSessionUpdate } from "./store.js";
import { getChat, writeChat } from "./chats.js";
import { getRoom, writeRoom } from "./rooms.js";

/**
 * Resolve an edit/delete target from incoming form fields.
 * roomId takes priority over chatId when both are present.
 * Throws on invalid / missing target — caller wraps into { ok:false, error }.
 */
export async function resolveMessageTarget({ chatId, roomId }, ctx = {}) {
  if (roomId) {
    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");
    return { type: "room", id: room.id, room };
  }
  if (chatId) {
    const chat = await getChat(chatId, ctx);
    if (!chat) throw new Error("聊天不存在。");
    return { type: "single", id: chat.id, chat };
  }
  throw new Error("参数不完整。");
}

/**
 * Find a message by id inside a resolved target. Returns null if not found.
 */
export function findTargetMessage(target, messageId) {
  const messages = target.type === "room"
    ? (target.room.messages || [])
    : (target.chat.messages || []);
  return messages.find((m) => m.id === messageId) || null;
}

/**
 * Replace (patch) a single message in-place. Handles allVersions update for
 * single-chat assistant messages. Returns the updated target + the patched message.
 */
export async function replaceTargetMessage(target, messageId, patch, ctx = {}) {
  if (!messageId) throw new Error("参数不完整。");
  if (target.type === "room") {
    const messages = [...(target.room.messages || [])];
    const index = messages.findIndex((m) => m.id === messageId);
    if (index < 0) throw new Error("消息不存在。");
    const message = { ...messages[index], ...patch, updatedAt: nowIso() };
    // allVersions: when editing a room assistant message, update the current
    // version slot just like single-chat messages do. Regenerate appends via
    // replaceRoomMessage() in lib/rooms.js.
    if (patch.content != null && Array.isArray(message.allVersions)) {
      const cv = message.currentVersion ?? (message.allVersions.length - 1);
      if (cv >= 0 && cv < message.allVersions.length) {
        message.allVersions[cv] = patch.content;
      }
    }
    messages[index] = message;
    const room = await writeRoom({ ...target.room, messages, updatedAt: nowIso() }, ctx);
    return { ...target, room, message: room.messages[index] };
  }

  // single chat
  const messages = [...(target.chat.messages || [])];
  const index = messages.findIndex((m) => m.id === messageId);
  if (index < 0) throw new Error("消息不存在。");
  const message = { ...messages[index], ...patch, updatedAt: nowIso() };
  // allVersions: update the current version slot when content changes
  if (patch.content != null && Array.isArray(message.allVersions)) {
    const cv = message.currentVersion ?? (message.allVersions.length - 1);
    if (cv >= 0 && cv < message.allVersions.length) {
      message.allVersions[cv] = patch.content;
    }
  }
  messages[index] = message;
  const chat = { ...target.chat, messages };
  await writeChat(chat, ctx);
  return { ...target, chat, message };
}

/**
 * Delete a message by id. Uses filter — non-existent id is a no-op (no error).
 */
export async function deleteTargetMessage(target, messageId, ctx = {}) {
  if (!messageId) throw new Error("参数不完整。");
  if (target.type === "room") {
    const messages = (target.room.messages || []).filter((m) => m.id !== messageId);
    const room = await writeRoom({ ...target.room, messages, updatedAt: nowIso() }, ctx);
    return { ...target, room };
  }
  const messages = (target.chat.messages || []).filter((m) => m.id !== messageId);
  const chat = { ...target.chat, messages };
  await writeChat(chat, ctx);
  return { ...target, chat };
}

/**
 * Sync the persisted session state after an edit/delete operation.
 */
export async function syncTargetSession(target, ctx = {}) {
  const state = await readState(ctx);
  if (target.type === "room") {
    await writeState({
      ...state,
      ...setSessionUpdate({ type: "room", id: target.room.id })
    }, ctx);
    return;
  }
  await writeState({
    ...state,
    ...setSessionUpdate({ type: "single", id: target.chat.characterId }, { chatId: target.chat.id })
  }, ctx);
}
