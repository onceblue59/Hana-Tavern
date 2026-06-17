// Streaming reply via SSE

import { ensureStore, readState, readSettings, writeState, setSessionUpdate } from "../lib/store.js";
import { getCharacter } from "../lib/characters.js";
import { getChat, writeChat } from "../lib/chats.js";
import { getRoom, getRoomMembers } from "../lib/rooms.js";
import { field } from "./actions/utils.js";
import { enrichMessage } from "../lib/message-renderer.js";
import { createRenderContext } from "../lib/render-context.js";
import {
  streamAndAppendReply,
  streamModelAPI,
  buildReplyMessagesUpTo
} from "../lib/reply-service.js";
import { applyRegexRules } from "../lib/rules.js";
import { selectTargetSpeaker } from "../lib/group-chat.js";
import * as worldBook from "../lib/world-book.js";

function sseEvent(event, data) {
  return `event: ${event}\ndata: ${JSON.stringify(data ?? {})}\n\n`;
}

async function resolveWorldBookActivationForPromptSafe(options = {}) {
  return typeof worldBook.resolveWorldBookActivationForPrompt === "function"
    ? worldBook.resolveWorldBookActivationForPrompt(options)
    : null;
}

async function settingsWithSingleWorldBook(chat, character, settings = {}, ctx = {}, history = null) {
  const activation = await resolveWorldBookActivationForPromptSafe({
    ctx,
    settings,
    chat,
    character,
    history: Array.isArray(history) ? history : chat?.messages || []
  }).catch(() => null);
  if (!activation) return settings;
  return {
    ...settings,
    activeWorldBookEntries: activation.activeWorldBookEntries,
    worldBookActivationPreview: activation.worldBookActivationPreview,
    worldBookBooks: activation.books,
    worldBookPrompt: activation.worldBookPrompt
  };
}

function findAssistantTarget(messages = [], messageId = "") {
  if (messageId) {
    const index = messages.findIndex((msg) => msg?.id === messageId && msg.role === "assistant");
    if (index >= 0) return { message: messages[index], index };
  }
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === "assistant") return { message: messages[index], index };
  }
  return null;
}

async function streamRegenerateSingleReply({ chat, character, settings, ctx, messageId, onDelta }) {
  const messages = [...(chat.messages || [])];
  const target = findAssistantTarget(messages, messageId);
  if (!target) {
    const error = new Error("没有可重新生成的回复。");
    error.status = 422;
    throw error;
  }

  const lastMsg = { ...target.message };
  if (!lastMsg.allVersions || !Array.isArray(lastMsg.allVersions)) {
    lastMsg.allVersions = [...(lastMsg.versions || []), lastMsg.content].filter((item) => item != null);
    lastMsg.currentVersion = Math.max(0, lastMsg.allVersions.length - 1);
  }
  delete lastMsg.error;

  const promptSettings = await settingsWithSingleWorldBook(
    chat,
    character,
    settings,
    ctx,
    (chat.messages || []).slice(0, target.index)
  );
  const apiMessages = buildReplyMessagesUpTo(character, chat, promptSettings, target.index);
  const rawReply = await streamModelAPI(apiMessages, settings, { onDelta });
  const reply = applyRegexRules(settings.regexRules, rawReply, "ai");

  lastMsg.content = reply;
  lastMsg.displayContent = undefined;
  lastMsg.allVersions = [...lastMsg.allVersions, reply];
  lastMsg.currentVersion = lastMsg.allVersions.length - 1;
  lastMsg.updatedAt = new Date().toISOString();
  messages[target.index] = lastMsg;

  const updatedChat = { ...chat, messages };
  await writeChat(updatedChat, ctx);

  const state = await readState(ctx);
  await writeState({
    ...state,
    ...setSessionUpdate({ type: "single", id: character.id }, { chatId: updatedChat.id })
  }, ctx);

  return { chat: updatedChat, lastMsg, reply };
}

function streamReplyResponse(body, ctx = {}) {
  const actionType = String(field(body, "action") || "");
  const isRegenerate = actionType === "regenerate-reply-stream";
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, data) => controller.enqueue(encoder.encode(sseEvent(event, data)));
      try {
        await ensureStore(ctx);
        const chatId = field(body, "chatId");
        const state = await readState(ctx);
        const chat = await getChat(chatId, ctx);
        if (!chat) throw new Error("Chat not found.");
        const settings = await readSettings(ctx);
        let character = await getCharacter(chat.characterId || state.activeCharacterId, ctx);
        let room = null;
        let members = [];
        if (chat.mode === "group") {
          room = await getRoom(chat.roomId || state.activeRoomId, ctx);
          if (!room) throw new Error("Room not found.");
          members = await getRoomMembers(room, ctx);
          const targetSpeakerId = selectTargetSpeaker({
            requestedSpeakerId: field(body, "targetSpeakerId"),
            state,
            room: { ...room, recentMessages: chat.messages },
            members
          });
          character = await getCharacter(targetSpeakerId, ctx);
          if (!character) throw new Error("Target speaker not found.");
        } else if (!character) {
          throw new Error("Character is not loaded.");
        }
        if (isRegenerate && chat.mode === "group") {
          throw new Error("群聊重新生成请使用 regenerate-room-reply-stream。");
        }

        const renderExtra = room ? {
          mode: "group",
          room,
          members,
          activeSpeakerId: character.id,
          nextSpeakerId: state.nextSpeakerId || ""
        } : {};

        send("context", {
          chatId: chat.id,
          renderContext: createRenderContext(character, settings, renderExtra)
        });

        const result = isRegenerate
          ? await streamRegenerateSingleReply({
              chat,
              character,
              settings,
              ctx,
              messageId: field(body, "messageId"),
              onDelta: (text) => send("delta", { text })
            })
          : await streamAndAppendReply({
              character,
              chat,
              settings,
              ctx,
              room,
              members,
              onDelta: (text) => send("delta", { text })
            });

        const lastMsg = result.lastMsg || result.chat.messages[result.chat.messages.length - 1];
        const data = {
          chatId: result.chat.id,
          message: enrichMessage(lastMsg, settings),
          renderContext: createRenderContext(character, settings, renderExtra)
        };
        if (result.error) {
          send("error", { ...data, error: result.error });
        } else {
          send("final", data);
        }
      } catch (error) {
        send("error", { error: error?.message || String(error) });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive"
    }
  });
}

export default function registerStreamRoutes(app, ctx = {}) {
  // streamReplyResponse is shared by page action dispatch and the standard API route.
}

export { streamReplyResponse };
