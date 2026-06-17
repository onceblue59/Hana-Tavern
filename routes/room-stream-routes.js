// room-stream-routes.js — SSE streaming for room replies
// Streams room reply generation, applies Regex on done, returns cleanedText.

import { ensureStore, readState, readSettings, writeState, setSessionUpdate } from "../lib/store.js";
import { getRoom, getRoomMembers, appendRoomMessage, replaceRoomMessage, findLastAssistantMessage, writeRoom } from "../lib/rooms.js";
import { field } from "./actions/utils.js";
import { enrichMessage } from "../lib/message-renderer.js";
import { createRenderContext } from "../lib/render-context.js";
import { applyRegexRules } from "../lib/rules.js";
import * as worldBook from "../lib/world-book.js";
import {
  resolveRoomSpeaker,
  advanceRoomTurnAfterAssistant,
  claimRoomGeneration,
  releaseRoomGeneration,
  setRoomCurrentSpeakerTurnState
} from "../lib/room-runtime.js";
import {
  buildRoomReplyMessages
} from "./actions/room-actions.js";

// ── SSE helpers ──

function sseEvent(event, data) {
  return `event: ${event}\ndata: ${JSON.stringify(data ?? {})}\n\n`;
}

// ── Model API call (streaming) ──

async function streamModelAPI(messages, settings, { onDelta, signal } = {}) {
  const { streamModelAPI: sma } = await import("../lib/reply-service.js");
  return sma(messages, settings, { onDelta, signal });
}

// ── Non-streaming fallback (when streaming unavailable) ──

async function callModelAPI(messages, settings) {
  const { callModelAPI: cma } = await import("../lib/reply-service.js");
  return cma(messages, settings);
}

// ── Build context for room SSE ──

function renderContextFor(room, members, settings, activeSpeakerId) {
  return createRenderContext({
    session: { type: "room", id: room.id },
    settings,
    room,
    members,
    activeSpeakerId: activeSpeakerId || room.currentSpeakerId || "",
    nextSpeakerId: room.nextSpeakerId || ""
  });
}


function queueAutoSummaryRoom(room, members, settings, ctx) {
  import("../lib/context-summary.js")
    .then(({ runAutoSummaryInBackground, maybeAutoSummarizeRoom }) => {
      runAutoSummaryInBackground(() => maybeAutoSummarizeRoom(room, members, settings, ctx));
    })
    .catch((error) => {
      console.warn("[hana] auto summary helper unavailable:", error?.message || String(error));
    });
}

async function resolveWorldBookActivationForPromptSafe(options = {}) {
  return typeof worldBook.resolveWorldBookActivationForPrompt === "function"
    ? worldBook.resolveWorldBookActivationForPrompt(options)
    : null;
}

async function settingsWithRoomWorldBook(room, character, members, settings = {}, ctx = {}, history = null) {
  const activation = await resolveWorldBookActivationForPromptSafe({
    ctx,
    settings,
    room,
    character,
    roomMembers: members,
    history: Array.isArray(history) ? history : room?.messages || []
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

function resolveRoomIdForStream(body = {}, state = {}) {
  return String(field(body, "roomId") || field(body, "targetRoomId") || state.activeRoomId || (state.currentSession?.type === "room" ? state.currentSession.id : "")).trim();
}

async function clearRoomGenerationLock(roomId, requestId, ctx = {}) {
  const latest = await getRoom(roomId, ctx);
  if (!latest) return null;
  return writeRoom(releaseRoomGeneration(latest, requestId), ctx);
}

// ── Main room stream handler ──

function streamRoomReplyResponse(body, ctx = {}) {
  const actionType = String(field(body, "action") || "").trim();
  const isRegen = actionType === "regenerate-room-reply-stream";

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, data) => controller.enqueue(encoder.encode(sseEvent(event, data)));
      try {
        await ensureStore(ctx);
        const state = await readState(ctx);
        const settings = await readSettings(ctx);

        const roomId = resolveRoomIdForStream(body, state);
        if (!roomId) throw new Error("参数不完整：roomId。");
        let room = await getRoom(roomId, ctx);
        if (!room) throw new Error("Room not found.");

        const members = await getRoomMembers(room, ctx);

        let targetSpeakerId;
        let history;
        let targetMessageId;

        if (isRegen) {
          // Regenerate path: lock to original speaker
          const messageId = field(body, "messageId");
          const target = messageId
            ? (() => {
                const msgs = room.messages || [];
                for (let i = msgs.length - 1; i >= 0; i--) {
                  if (msgs[i].id === messageId && msgs[i].role === "assistant") {
                    return { message: msgs[i], index: i };
                  }
                }
                return null;
              })()
            : findLastAssistantMessage(room);

          if (!target) throw new Error("No assistant message to regenerate.");
          targetSpeakerId = resolveRoomSpeaker(room, {
            members,
            actionType: "regenerate",
            messageToRegenerate: target.message
          });
          targetMessageId = target.message.id;
          history = (room.messages || []).slice(0, target.index);
        } else {
          // Generate path: one deterministic speaker per request.
          targetSpeakerId = resolveRoomSpeaker(room, {
            members,
            actionType: "generate",
            requestedSpeakerId: field(body, "targetSpeakerId") || field(body, "speakerId") || ""
          });
          history = room.messages || [];

          // 流开始前没有消息时报错（除非 forceContinue）
          if (!history.length && !field(body, "forceContinue")) {
            throw new Error("房间没有消息。点击 Continue 让第一位成员开场。");
          }
        }

        const character = members.find((m) => m.id === targetSpeakerId);
        if (!character) throw new Error("Target speaker not found.");

        const requestId = String(field(body, "requestId") || `room-stream-${Date.now()}`);
        room = await writeRoom(claimRoomGeneration(
          isRegen ? room : setRoomCurrentSpeakerTurnState(room, character.id, members),
          { requestId, speakerId: character.id }
        ), ctx);

        // Build prompt with System Rules + active world-book entries from loaded lore packs.
        const promptSettings = await settingsWithRoomWorldBook(room, character, members, settings, ctx, history);
        const promptMessages = buildRoomReplyMessages({ ...room, messages: history }, character, members, promptSettings);

        send("context", {
          roomId: room.id,
          requestId,
          speakerId: character.id,
          renderContext: renderContextFor(room, members, settings, character.id)
        });

        // Try streaming first, fall back to non-streaming
        let rawReply;
        try {
          rawReply = await streamModelAPI(promptMessages, settings, {
            onDelta: (text) => send("delta", { text })
          });
        } catch {
          // Fallback: non-streaming
          rawReply = await callModelAPI(promptMessages, settings);
          send("delta", { text: rawReply });
        }

        // Apply Regex to get cleanedText
        const cleanedText = applyRegexRules(settings.regexRules, rawReply, "ai");

        // Persist to room
        let persistedRoom;
        let targetIdx = -1;
        if (isRegen && targetMessageId) {
          const updated = await replaceRoomMessage(room, targetMessageId, {
            content: cleanedText,
            speakerId: character.id,
            speakerName: character.name
          }, ctx);
          targetIdx = updated.messages.findIndex((m) => m.id === targetMessageId);
          persistedRoom = updated;
        } else {
          const result = await appendRoomMessage(room, "assistant", cleanedText, ctx, {
            speakerId: character.id,
            speakerName: character.name
          });
          persistedRoom = result.room;
        }

        // ── Speaker advancement ──
        // regenerate 不推进 round_robin，保持原 current/next speaker
        let finalRoom;
        if (isRegen) {
          finalRoom = await writeRoom(releaseRoomGeneration(persistedRoom, requestId), ctx);
        } else {
          finalRoom = advanceRoomTurnAfterAssistant(persistedRoom, character.id, members);
          finalRoom = await writeRoom(releaseRoomGeneration(finalRoom, requestId), ctx);
          queueAutoSummaryRoom(finalRoom, members, settings, ctx);
        }

        // 更新 state.nextSpeakerId
        const nextState = {
          ...state,
          ...setSessionUpdate({ type: "room", id: room.id }),
          nextSpeakerId: finalRoom.mode === "round_robin" ? (finalRoom.nextSpeakerId ?? null) : null
        };
        await writeState(nextState, ctx);

        // 最终消息
        const finalMessage = isRegen && targetIdx >= 0
          ? persistedRoom.messages[targetIdx]
          : (persistedRoom.messages || []).slice(-1)[0];

        const data = {
          roomId: finalRoom.id,
          requestId,
          message: enrichMessage(finalMessage, settings),
          messageIndex: targetIdx >= 0 ? targetIdx : (persistedRoom.messages || []).length - 1,
          renderContext: renderContextFor(finalRoom, members, settings, isRegen ? (room.currentSpeakerId || "") : (finalRoom.currentSpeakerId || ""))
        };

        send("final", { ...data, cleanedText });

      } catch (error) {
        try {
          const roomId = resolveRoomIdForStream(body, await readState(ctx).catch(() => ({})));
          const requestId = String(field(body, "requestId") || "");
          if (roomId && requestId) await clearRoomGenerationLock(roomId, requestId, ctx);
        } catch { /* ignore lock cleanup errors */ }
        send("error", { error: error?.message || String(error), roomId: String(field(body, "roomId") || ""), requestId: String(field(body, "requestId") || "") });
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

export { streamRoomReplyResponse };
