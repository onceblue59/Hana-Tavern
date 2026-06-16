// messages-api.js - message CRUD, generation, regeneration, and version switching.
import { field } from "../actions/utils.js";
import { nowIso, readSettings, readState, writeState } from "../../lib/store.js";
import { getCharacter } from "../../lib/characters.js";
import { appendMessage, ensureChatForCharacter, ensureChatForRoom, getChat, writeChat } from "../../lib/chats.js";
import { getRoom, getRoomMembers } from "../../lib/rooms.js";
import { createRenderContext } from "../../lib/render-context.js";
import { enrichMessage } from "../../lib/message-renderer.js";
import { generateAndAppendReply, regenerateLastReply } from "../../lib/reply-service.js";
import { streamReplyResponse } from "../stream-routes.js";
import { jsonError } from "./shared.js";
import { ApiError } from "../../lib/errors.js";
import { applyRegexRules } from "../../lib/rules.js";
import { USER_SPEAKER_ID, selectTargetSpeaker } from "../../lib/group-chat.js";

async function roomContextForChat(chat, state, ctx) {
  if (chat?.mode !== "group") return null;
  const room = await getRoom(chat.roomId || state.activeRoomId, ctx);
  if (!room) throw new ApiError("房间不存在。", 404);
  const members = await getRoomMembers(room, ctx);
  return { room, members };
}

function groupRenderContext(character, settings, roomContext, state = {}, activeSpeakerId = "") {
  if (!roomContext) return createRenderContext(character, settings);
  return createRenderContext(character, settings, {
    mode: "group",
    room: roomContext.room,
    members: roomContext.members,
    activeSpeakerId,
    nextSpeakerId: state.nextSpeakerId || ""
  });
}

export default function registerMessagesApi(app, ctx = {}) {
  app.delete("/api/messages/:id", async (c) => {
    try {
      const messageId = c.req.param("id");
      const chatId = c.req.query("chatId") || "";
      if (!chatId || !messageId) return c.json({ ok: false, error: "参数不完整。" }, 400);

      const chat = await getChat(chatId, ctx);
      if (!chat) return c.json({ ok: false, error: "聊天不存在。" }, 404);

      const msgExists = (chat.messages || []).some((m) => m.id === messageId);
      if (!msgExists) return c.json({ ok: false, error: "消息不存在。" }, 404);

      chat.messages = (chat.messages || []).filter((m) => m.id !== messageId);
      const state = await readState(ctx);
      await writeChat(chat, ctx);
      await writeState({ ...state, activeChatId: chat.id }, ctx);

      return c.json({ ok: true, data: { chatId } });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.post("/api/messages/:id/edit", async (c) => {
    try {
      const messageId = c.req.param("id");
      const body = await c.req.parseBody();
      const chatId = field(body, "chatId") || "";
      const content = field(body, "content");
      if (!chatId || !messageId) return c.json({ ok: false, error: "参数不完整。" }, 400);

      const chat = await getChat(chatId, ctx);
      if (!chat) return c.json({ ok: false, error: "聊天不存在。" }, 404);

      const msg = (chat.messages || []).find((m) => m.id === messageId);
      if (!msg) return c.json({ ok: false, error: "消息不存在。" }, 404);

      msg.content = content;
      if (msg.allVersions && Array.isArray(msg.allVersions)) {
        const cv = msg.currentVersion ?? (msg.allVersions.length - 1);
        if (cv >= 0 && cv < msg.allVersions.length) {
          msg.allVersions[cv] = content;
        }
      }
      msg.updatedAt = nowIso();
      const state = await readState(ctx);
      await writeChat(chat, ctx);
      await writeState({ ...state, activeChatId: chat.id }, ctx);

      const settings = await readSettings(ctx);
      const character = await getCharacter(chat.characterId, ctx);
      const lastAssistant = [...(chat.messages || [])].reverse().find((item) => item.role === "assistant" && !item.error);

      return c.json({
        ok: true,
        data: {
          chatId: chat.id,
          message: enrichMessage(msg, settings),
          isLastAssistant: lastAssistant?.id === msg.id,
          renderContext: createRenderContext(character, settings)
        }
      });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.post("/api/messages", async (c) => {
    try {
      const body = await c.req.parseBody();
      const content = field(body, "message");
      if (!content) return c.json({ ok: false, error: "消息不能为空。" }, 400);

      const state = await readState(ctx);
      const settings = await readSettings(ctx);
      let character = null;
      let roomContext = null;
      let baseChat = null;

      // select/chat select endpoints now properly reset activeMode/activeRoomId
      if (state.activeMode === "group" && state.activeRoomId) {
        const room = await getRoom(state.activeRoomId, ctx);
        if (!room) throw new ApiError("房间不存在。", 404);
        const members = await getRoomMembers(room, ctx);
        if (members.length < 2) throw new ApiError("房间成员不足。", 422);
        roomContext = { room, members };
        character = members[0] || null;
        baseChat = await ensureChatForRoom(room, members, state, ctx);
      } else {
        character = await getCharacter(state.activeCharacterId, ctx);
        if (!character) throw new ApiError("请先选择角色。", 422);
        baseChat = await ensureChatForCharacter(character, state, ctx);

        // 防止 lib/chats.js 模块缓存导致旧 ensureChatForCharacter 返回群聊 chat
        const { createChat } = await import("../../lib/chats.js");
        if (baseChat?.mode === "group") {
          baseChat = await createChat(character, ctx);
        }
      }

      const chat = await appendMessage(baseChat, "user", applyRegexRules(settings.regexRules, content, "user"), ctx, {
        speakerId: roomContext ? USER_SPEAKER_ID : undefined,
        speakerName: roomContext ? settings.userName || "用户" : undefined
      });
      await writeState({
        ...state,
        activeCharacterId: character?.id || state.activeCharacterId,
        activeChatId: chat.id,
        activeMode: roomContext ? "group" : "single",
        activeRoomId: roomContext ? roomContext.room.id : null
      }, ctx);

      const lastMsg = chat.messages[chat.messages.length - 1];
      return c.json({
        ok: true,
        data: {
          chatId: chat.id,
          message: enrichMessage(lastMsg, settings),
          renderContext: groupRenderContext(character, settings, roomContext, state)
        }
      });
    } catch (error) {
      c.status(error?.status || 500);
      return c.json({ ok: false, error: error?.message || String(error) });
    }
  });

  app.post("/api/messages/generate-reply", async (c) => {
    try {
      const body = await c.req.parseBody();
      const chatId = field(body, "chatId");
      if (!chatId) throw new ApiError("参数不完整。", 400);

      const state = await readState(ctx);
      let character = await getCharacter(state.activeCharacterId, ctx);
      if (!character && !(state.activeMode === "group" && state.activeRoomId)) {
        throw new ApiError("角色未加载。", 422);
      }

      const chat = await getChat(chatId, ctx);
      if (!chat) throw new ApiError("聊天不存在。", 404);

      const settings = await readSettings(ctx);
      const roomContext = await roomContextForChat(chat, state, ctx);
      if (roomContext) {
        const targetSpeakerId = selectTargetSpeaker({
          requestedSpeakerId: field(body, "targetSpeakerId"),
          state,
          room: { ...roomContext.room, recentMessages: chat.messages },
          members: roomContext.members
        });
        character = await getCharacter(targetSpeakerId, ctx);
        if (!character) throw new ApiError("指定角色不存在。", 404);
      } else if (!character) {
        throw new ApiError("角色未加载。", 422);
      }
      const result = await generateAndAppendReply({
        character,
        chat,
        settings,
        ctx,
        room: roomContext?.room,
        members: roomContext?.members
      });
      if (result.error) {
        c.status(result.errorStatus || 500);
        return c.json({ ok: false, error: result.error });
      }

      const lastMsg = result.chat.messages[result.chat.messages.length - 1];
      return c.json({
        ok: true,
        data: {
          chatId: result.chat.id,
          message: enrichMessage(lastMsg, settings),
          renderContext: groupRenderContext(character, settings, roomContext, state, character.id)
        }
      });
    } catch (error) {
      c.status(error?.status || 500);
      return c.json({ ok: false, error: error?.message || String(error) });
    }
  });

  app.post("/api/messages/generate-reply-stream", async (c) => {
    try {
      const body = await c.req.parseBody();
      return streamReplyResponse(body, ctx);
    } catch (error) {
      return c.json({ ok: false, error: error?.message || String(error) }, 400);
    }
  });

  app.post("/api/messages/regenerate-last", async (c) => {
    try {
      const state = await readState(ctx);
      const chat = await getChat(state.activeChatId, ctx);
      if (!chat) throw new ApiError("聊天不存在。", 404);

      const character = await getCharacter(state.activeCharacterId, ctx);
      if (!character) throw new ApiError("角色未选择。", 422);

      const settings = await readSettings(ctx);
      const result = await regenerateLastReply({ character, chat, settings, ctx });
      if (result.error) {
        c.status(result.errorStatus || 500);
        return c.json({ ok: false, error: result.error });
      }

      const lastMsg = result.lastMsg || result.chat.messages[result.chat.messages.length - 1];
      return c.json({
        ok: true,
        data: {
          chatId: result.chat.id,
          message: enrichMessage(lastMsg, settings),
          renderContext: createRenderContext(character, settings)
        }
      });
    } catch (error) {
      c.status(error?.status || 500);
      return c.json({ ok: false, error: error?.message || String(error) });
    }
  });

  app.post("/api/messages/switch-version", async (c) => {
    try {
      const body = await c.req.parseBody();
      const chatId = field(body, "chatId");
      const messageId = field(body, "messageId");
      const versionIdx = parseInt(field(body, "versionIdx"), 10);
      if (!chatId || !messageId || Number.isNaN(versionIdx)) {
        return c.json({ ok: false, error: "切换版本失败：参数不完整。" }, 400);
      }

      const chat = await getChat(chatId, ctx);
      if (!chat) return c.json({ ok: false, error: "切换版本失败：聊天不存在。" }, 404);

      const msg = (chat.messages || []).find((item) => item.id === messageId);
      if (!msg) return c.json({ ok: false, error: "切换版本失败：消息不存在。" }, 404);

      if (!Array.isArray(msg.allVersions)) {
        msg.allVersions = [...(msg.versions || []), msg.content];
        msg.currentVersion = msg.allVersions.length - 1;
      }

      if (versionIdx < 0 || versionIdx >= msg.allVersions.length) {
        return c.json({ ok: false, error: "切换版本失败：版本不存在。" }, 404);
      }

      msg.currentVersion = versionIdx;
      msg.content = msg.allVersions[versionIdx];
      msg.updatedAt = nowIso();
      await writeChat(chat, ctx);

      const state = await readState(ctx);
      await writeState({ ...state, activeChatId: chat.id }, ctx);

      const settings = await readSettings(ctx);
      const character = await getCharacter(chat.characterId, ctx);
      const lastAssistant = [...(chat.messages || [])].reverse().find((item) => item.role === "assistant" && !item.error);

      return c.json({
        ok: true,
        data: {
          chatId: chat.id,
          message: enrichMessage(msg, settings),
          isLastAssistant: lastAssistant?.id === msg.id,
          renderContext: createRenderContext(character, settings)
        }
      });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });
}
