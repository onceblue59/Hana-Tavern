import fs from "node:fs/promises";
import path from "node:path";
import { createId, nowIso, paths, readJson, writeJson } from "./store.js";

export async function listChats(ctx = {}) {
  const p = paths(ctx);
  await fs.mkdir(p.chats, { recursive: true });
  const files = await fs.readdir(p.chats);
  const chats = [];

  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const chat = await readJson(path.join(p.chats, file), null);
    if (chat) chats.push(chat);
  }

  return chats.sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
}

export async function listChatsForCharacter(characterId, ctx = {}) {
  const chats = await listChats(ctx);
  return chats.filter((chat) => chat.characterId === characterId && chat.mode !== "group");
}

export async function getChat(id, ctx = {}) {
  if (!id) return null;
  return readJson(path.join(paths(ctx).chats, `${id}.json`), null);
}

export async function createChat(character, ctx = {}) {
  const chat = {
    id: createId(`${character.name}-chat`),
    characterId: character.id,
    characterName: character.name,
    title: `${character.name} / ${new Date().toLocaleString("zh-CN", { hour12: false })}`,
    contextMemory: {},
    loadedWorldBookIds: [],
    messages: [],
    createdAt: nowIso(),
    updatedAt: nowIso()
  };

  if (character.greeting) {
    chat.messages.push({
      id: createId("assistant"),
      role: "assistant",
      content: character.greeting,
      createdAt: nowIso()
    });
  }

  await writeChat(chat, ctx);
  return chat;
}

export async function createRoomChat(room, members = [], ctx = {}) {
  const title = room.title || "群聊房间";
  const chat = {
    id: createId(`${title}-chat`),
    mode: "group",
    roomId: room.id,
    memberIds: [...(room.memberIds || [])],
    characterId: room.memberIds?.[0] || null,
    characterName: title,
    title: `${title} / ${new Date().toLocaleString("zh-CN", { hour12: false })}`,
    contextMemory: {},
    loadedWorldBookIds: Array.isArray(room.loadedWorldBookIds) ? [...room.loadedWorldBookIds] : [],
    messages: [],
    createdAt: nowIso(),
    updatedAt: nowIso()
  };

  for (const member of members || []) {
    if (!member?.greeting) continue;
    chat.messages.push({
      id: createId("assistant"),
      role: "assistant",
      speakerId: member.id,
      speakerName: member.name,
      content: member.greeting,
      createdAt: nowIso()
    });
  }

  await writeChat(chat, ctx);
  return chat;
}

export async function ensureChatForCharacter(character, state, ctx = {}) {
  const active = await getChat(state.activeChatId, ctx);
  // Must be single chat, not a group-mode room chat
  if (active?.characterId === character.id && active?.mode !== "group") return active;

  const existing = (await listChatsForCharacter(character.id, ctx))[0];
  if (existing) return existing;

  return createChat(character, ctx);
}

export async function ensureChatForRoom(room, members = [], state = {}, ctx = {}) {
  const active = await getChat(state.activeChatId || room.activeChatId, ctx);
  if (active?.mode === "group" && active?.roomId === room.id) return active;

  const existing = (await listChats(ctx)).find((chat) => chat.mode === "group" && chat.roomId === room.id);
  if (existing) return existing;

  return createRoomChat(room, members, ctx);
}

export async function appendMessage(chat, role, content, ctx = {}, extra = {}) {
  const next = {
    ...chat,
    messages: [
      ...(chat.messages || []),
      {
        id: createId(role),
        role,
        content: String(content || "").trim(),
        createdAt: nowIso(),
        ...extra
      }
    ],
    updatedAt: nowIso()
  };
  await writeChat(next, ctx);
  return next;
}

export async function replaceLastAssistantMessage(chat, content, ctx = {}, extra = {}) {
  const messages = [...(chat.messages || [])];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === "assistant") {
      messages[index] = {
        ...messages[index],
        content,
        updatedAt: nowIso(),
        ...extra
      };
      const next = { ...chat, messages, updatedAt: nowIso() };
      await writeChat(next, ctx);
      return next;
    }
  }
  return appendMessage(chat, "assistant", content, ctx, extra);
}

export async function writeChat(chat, ctx = {}) {
  await writeJson(path.join(paths(ctx).chats, `${chat.id}.json`), {
    ...chat,
    updatedAt: nowIso()
  });
}

export async function deleteChat(id, ctx = {}) {
  if (!id) return false;
  try {
    await fs.unlink(path.join(paths(ctx).chats, `${id}.json`));
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}
