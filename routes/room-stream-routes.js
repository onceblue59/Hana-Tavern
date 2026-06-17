// room-stream-routes.js — SSE streaming for room replies
// Streams room reply generation, applies Regex on done, returns cleanedText.

import { ensureStore, readState, readSettings, writeState, setSessionUpdate } from "../lib/store.js";
import { getRoom, getRoomMembers, appendRoomMessage, replaceRoomMessage, findLastAssistantMessage, writeRoom } from "../lib/rooms.js";
import { field } from "./actions/utils.js";
import { enrichMessage } from "../lib/message-renderer.js";
import { createRenderContext } from "../lib/render-context.js";
import { applyRegexRules } from "../lib/rules.js";
import { resolveRoomSpeaker, claimRoomGeneration, releaseRoomGeneration } from "../lib/room-runtime.js";
import {
  buildRoomReplyMessages,
  advanceRoundRobin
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

        // ── 生成路径校验：与 room-actions.js generate-room-reply 一致 ──
        if (!isRegen) {
          const currentSpeakerId = room.currentSpeakerId || room.activeSpeakerId || "";
          if (!currentSpeakerId) {
            throw new Error("未选择当前发言人，请先在右侧中控台设置。");
          }
          if (!room.memberIds?.includes(currentSpeakerId)) {
            throw new Error("当前发言人不是房间成员。");
          }
        }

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
          targetSpeakerId = target.message.speakerId;
          targetMessageId = target.message.id;
          history = (room.messages || []).slice(0, target.index);
        } else {
          // Generate path: 用 room.currentSpeakerId 而非 state.nextSpeakerId
          const currentSpeakerId = room.currentSpeakerId || room.activeSpeakerId || "";
          targetSpeakerId = resolveRoomSpeaker({
            room,
            members,
            actionType: "generate",
            explicitSpeakerId: field(body, "targetSpeakerId") || field(body, "speakerId") || currentSpeakerId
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
        room = await writeRoom(claimRoomGeneration(room, { requestId, speakerId: character.id }), ctx);

        // Build prompt with System Rules
        const promptMessages = buildRoomReplyMessages({ ...room, messages: history }, character, members, settings);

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
          const updated = await replaceRoomMessage(room, targetMessageId, { content: cleanedText }, ctx);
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
          finalRoom = await advanceRoundRobin(persistedRoom, ctx, members);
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
