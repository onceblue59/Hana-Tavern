// messages/send-actions.js — send-message, generate-reply, regenerate-last
import { field } from "../utils.js";
import { ensureStore, readSettings, readState, writeState, setSessionUpdate } from "../../../lib/store.js";
import { getCharacter } from "../../../lib/characters.js";
import { getChat, appendMessage, ensureChatForCharacter } from "../../../lib/chats.js";
import { getRoom, getRoomMembers } from "../../../lib/rooms.js";
import { generateAndAppendReply, regenerateLastReply } from "../../../lib/reply-service.js";
import { enrichMessage } from "../../../lib/message-renderer.js";
import { createRenderContext } from "../../../lib/render-context.js";
import { applyRegexRules } from "../../../lib/rules.js";
import { selectTargetSpeaker } from "../../../lib/group-chat.js";

export const actions = new Set(["send-message", "generate-reply", "regenerate-last"]);

async function roomContextForChat(chat, state, ctx) {
  if (chat?.mode !== "group") return null;
  const room = await getRoom(chat.roomId || state.activeRoomId, ctx);
  if (!room) throw new Error("房间不存在。");
  const members = await getRoomMembers(room, ctx);
  return { room, members };
}

function renderContextFor(character, settings, roomContext, state = {}, activeSpeakerId = "") {
  if (!roomContext) return createRenderContext(character, settings);
  return createRenderContext(character, settings, {
    mode: "group",
    room: roomContext.room,
    members: roomContext.members,
    activeSpeakerId,
    nextSpeakerId: state.nextSpeakerId || ""
  });
}

export async function handleSendMessageAction(action, body, ctx = {}) {
  await ensureStore(ctx);

  if (action === "send-message") {
    const content = field(body, "message");
    const isAjax = field(body, "ajax") === "1";
    if (!content) throw new Error("消息不能为空。");

    const state = await readState(ctx);
    const character = await getCharacter(state.activeCharacterId, ctx);
    if (!character) throw new Error("请先选择角色。");

    const settings = await readSettings(ctx);

    // 防止 lib/chats.js 模块缓存导致 ensureChatForCharacter 返回旧群聊 chat
    const { createChat } = await import("../../../lib/chats.js");
    let baseChat = await ensureChatForCharacter(character, state, ctx);
    if (baseChat?.mode === "group") {
      // 群聊 chat 被误当成单聊 chat 返回了，创建一个真正的单聊
      baseChat = await createChat(character, ctx);
    }

    const messageKind = field(body, "messageKind") === "narration" ? "narration" : "character";
    const chat = await appendMessage(
      baseChat,
      "user",
      applyRegexRules(settings.regexRules, content, "user"),
      ctx,
      messageKind === "narration" ? { speakerId: "__narration", speakerName: "旁白", kind: "narration" } : {}
    );
    await writeState({
      ...state,
      ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id })
    }, ctx);

    if (isAjax) {
      const lastMsg = chat.messages[chat.messages.length - 1];
      return {
        type: "ajax-ok",
        data: {
          chatId: chat.id,
          message: enrichMessage(lastMsg, settings),
          renderContext: createRenderContext(character, settings)
        }
      };
    }
    return { type: "pending-reply", text: chat.id };
  }

  if (action === "generate-reply") {
    const chatId = field(body, "chatId");
    if (!chatId) throw new Error("参数不完整。");

    const state = await readState(ctx);
    let character = await getCharacter(state.activeCharacterId, ctx);
    if (!character && !(state.activeMode === "group" && state.activeRoomId)) throw new Error("角色未加载。");

    const chat = await getChat(chatId, ctx);
    if (!chat) throw new Error("聊天不存在。");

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
      if (!character) throw new Error("指定角色不存在。");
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
      return { type: "ajax-error", text: result.error };
    }
    const lastMsg = result.chat.messages[result.chat.messages.length - 1];
    return {
      type: "ajax-ok",
      data: {
        chatId: result.chat.id,
        message: enrichMessage(lastMsg, settings),
        renderContext: renderContextFor(character, settings, roomContext, state, character.id)
      }
    };
  }

  if (action === "regenerate-last") {
    const isAjax = field(body, "ajax") === "1";
    const state = await readState(ctx);
    let chat = await getChat(state.activeChatId, ctx);
    if (!chat) throw new Error("聊天不存在。");
    const character = await getCharacter(state.activeCharacterId, ctx);
    if (!character) throw new Error("角色未选择。");

    await writeState({
      ...state,
      ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id })
    }, ctx);

    const settings = await readSettings(ctx);
    const result = await regenerateLastReply({ character, chat, settings, ctx });
    if (isAjax) {
      if (result.error) {
        return { type: "ajax-error", text: result.error };
      }
      const lastMsg = result.lastMsg || result.chat.messages[result.chat.messages.length - 1];
      return {
        type: "ajax-ok",
        data: {
          chatId: result.chat.id,
          message: enrichMessage(lastMsg, settings),
          renderContext: createRenderContext(character, settings)
        }
      };
    }
    return null;
  }

  return null;
}
