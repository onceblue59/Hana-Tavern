// routes/actions/room-actions.js — Room actions via POST /page
// All room operations go through page actions.

import { field } from "./utils.js";
import { ensureStore, readSettings, readState, writeState, setSessionUpdate, createId, nowIso } from "../../lib/store.js";
import { getCharacter } from "../../lib/characters.js";
import { getChat } from "../../lib/chats.js";
import {
  createRoom, getRoom, getRoomMembers, deleteRoom, writeRoom,
  appendRoomMessage, replaceRoomMessage, findLastAssistantMessage
} from "../../lib/rooms.js";
import { createRenderContext } from "../../lib/render-context.js";
import { buildDialogueRulesPrompt, applyRegexRules } from "../../lib/rules.js";
import { formatGroupHistory } from "../../lib/group-chat.js";
import { enrichMessage } from "../../lib/message-renderer.js";
import {
  resolveRoomSpeaker,
  advanceRoomTurnAfterAssistant,
  claimRoomGeneration,
  releaseRoomGeneration
} from "../../lib/room-runtime.js";
import { selectRecentMessages, settingsWithContextMemory } from "../../lib/context-memory.js";

export const actions = new Set([
  "create-room",
  "select-room",
  "delete-room",
  "rename-room",
  "send-room-message",
  "generate-room-reply",
  "regenerate-room-reply",
  "update-room-mode",
  "set-room-current-speaker",
  "set-room-next-speaker",
  "toggle-room-member-muted",
  "add-room-member",
  "remove-room-member",
  "new-room-chat",
  "select-room-chat",
  "import-room-messages"
]);

function parseMemberIds(body) {
  const raw = field(body, "memberIds");
  if (Array.isArray(raw)) return [...new Set(raw.map(String).filter(Boolean))];
  const text = String(raw || "").trim();
  if (!text) return [];
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return [...new Set(parsed.map(String).filter(Boolean))];
    } catch { /* fall through */ }
  }
  return [...new Set(text.split(/[,，\s]+/).filter(Boolean))];
}


function queueAutoSummaryRoom(room, members, settings, ctx) {
  import("../../lib/context-summary.js")
    .then(({ runAutoSummaryInBackground, maybeAutoSummarizeRoom }) => {
      runAutoSummaryInBackground(() => maybeAutoSummarizeRoom(room, members, settings, ctx));
    })
    .catch((error) => {
      console.warn("[hana] auto summary helper unavailable:", error?.message || String(error));
    });
}

function renderContextForRoom(room, members, settings = {}, state = {}, extra = {}) {
  return createRenderContext({
    session: { type: "room", id: room.id },
    settings,
    room,
    members,
    activeSpeakerId: extra.activeSpeakerId || room.currentSpeakerId || room.activeSpeakerId || state.nextSpeakerId || "",
    nextSpeakerId: extra.nextSpeakerId || room.nextSpeakerId || state.nextSpeakerId || ""
  });
}

function activeMemberIdsForRoom(room = {}, memberIdsOverride) {
  const memberIds = Array.isArray(memberIdsOverride) ? memberIdsOverride : (room.memberIds || []);
  const muted = new Set((room.mutedMemberIds || []).map(String));
  const active = memberIds.map(String).filter((id) => !muted.has(id));
  return active.length ? active : memberIds.map(String);
}

function nextActiveMemberId(room, currentId, memberIdsOverride) {
  return getNextMemberId(activeMemberIdsForRoom(room, memberIdsOverride), currentId);
}

function cleanMutedMemberIds(room = {}, memberIdsOverride) {
  const memberIds = new Set((memberIdsOverride || room.memberIds || []).map(String));
  return [...new Set((room.mutedMemberIds || []).map(String).filter((id) => memberIds.has(id)))];
}

function explicitRoomId(body = {}) {
  return String(field(body, "roomId") || field(body, "targetRoomId") || "").trim();
}

function resolveRoomIdForAction(body = {}, state = {}) {
  return explicitRoomId(body)
    || state.activeRoomId
    || (state.currentSession?.type === "room" ? state.currentSession.id : "");
}

async function clearRoomGenerationLock(roomId, requestId, ctx = {}) {
  const latest = await getRoom(roomId, ctx);
  if (!latest) return null;
  return writeRoom(releaseRoomGeneration(latest, requestId), ctx);
}


function roomChatSessions(room = {}) {
  return (Array.isArray(room.chatSessions) ? room.chatSessions : [])
    .filter((session) => session && session.id);
}

function roomChatHasContent(room = {}) {
  const messages = Array.isArray(room.messages) ? room.messages : [];
  const memory = room.contextMemory || {};
  return messages.length > 0 ||
    !!String(memory.storySummary || "").trim() ||
    !!Object.keys(memory.characterMemories || {}).length;
}

function roomChatPreview(messages = []) {
  const last = Array.isArray(messages) && messages.length ? messages[messages.length - 1] : null;
  if (!last?.content) return "";
  const text = String(last.content).replace(/\s+/g, " ").trim();
  return text.length > 80 ? `${text.slice(0, 80)}...` : text;
}

function defaultRoomChatTitle(room = {}, messages = []) {
  const firstTime = messages.find((message) => message?.createdAt)?.createdAt;
  const label = String(firstTime || room.updatedAt || nowIso()).replace("T", " ").slice(0, 16);
  return `房间聊天 ${label}`;
}

function buildRoomChatSession(room = {}, options = {}) {
  const messages = Array.isArray(room.messages) ? room.messages : [];
  const now = nowIso();
  return {
    id: options.id || createId("room-chat"),
    title: String(options.title || defaultRoomChatTitle(room, messages)).trim() || "房间聊天",
    messages,
    contextMemory: room.contextMemory || {},
    mode: room.mode || "free",
    currentSpeakerId: room.currentSpeakerId || room.activeSpeakerId || "",
    nextSpeakerId: room.nextSpeakerId || "",
    messageCount: messages.length,
    lastMessagePreview: roomChatPreview(messages),
    createdAt: messages.find((message) => message?.createdAt)?.createdAt || room.createdAt || now,
    updatedAt: room.updatedAt || now
  };
}

function roomWithCurrentChatArchived(room = {}, options = {}) {
  const sessions = roomChatSessions(room);
  if (!roomChatHasContent(room)) return { room: { ...room, chatSessions: sessions }, archived: null };
  const archived = buildRoomChatSession(room, options);
  return {
    room: { ...room, chatSessions: [archived, ...sessions] },
    archived
  };
}

function normalizeImportedRoomMessages(messages = [], members = [], settings = {}) {
  const memberIds = new Set((members || []).map((member) => String(member.id)));
  return (Array.isArray(messages) ? messages : [])
    .filter((message) => message && message.content != null)
    .map((message) => {
      const narration = message.kind === "narration" || message.messageKind === "narration" || message.speakerId === "__narration";
      const assistant = message.role === "assistant";
      const speakerId = narration
        ? "__narration"
        : (assistant && memberIds.has(String(message.speakerId || "")) ? String(message.speakerId) : (assistant ? "" : "__user"));
      return {
        id: message.id || createId(message.role || "message"),
        role: assistant ? "assistant" : "user",
        content: String(message.content || ""),
        speakerId,
        speakerName: narration ? "旁白" : (message.speakerName || (assistant ? "" : (settings.userName || "你"))),
        kind: narration ? "narration" : (message.kind || message.messageKind || undefined),
        createdAt: message.createdAt || nowIso(),
        ...(message.error ? { error: true } : {})
      };
    });
}

export async function handleRoomAction(action, body, ctx = {}) {
  await ensureStore(ctx);

  // ── create-room ──
  if (action === "create-room") {
    const memberIds = parseMemberIds(body);
    if (memberIds.length < 2) throw new Error("开房间至少需要两个角色。");

    const members = [];
    for (const id of memberIds) {
      const character = await getCharacter(id, ctx);
      if (!character) throw new Error(`角色不存在：${id}`);
      members.push(character);
    }

    const title = String(field(body, "title") || "").trim() || members.map((m) => m.name).join("、");
    const room = await createRoom({ title, memberIds }, ctx);

    const state = await readState(ctx);
    const nextState = { ...state, ...setSessionUpdate({ type: "room", id: room.id }) };
    await writeState(nextState, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const settings = await readSettings(ctx);
      return {
        type: "ajax-ok",
        data: {
          room,
          members: members.map((m) => ({ id: m.id, name: m.name, avatarPath: m.avatarPath, avatarUpdatedAt: m.avatarUpdatedAt, updatedAt: m.updatedAt })),
          messages: [],
          chatId: null,
          activeRoomId: room.id,
          activeChatId: null,
          renderContext: renderContextForRoom(room, members, settings, nextState)
        }
      };
    }
    return { type: "ok", text: `房间"${room.name}"已创建。` };
  }

  // ── select-room ──
  if (action === "select-room") {
    const roomId = field(body, "roomId");
    if (!roomId) throw new Error("参数不完整：roomId。");

    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    const members = await getRoomMembers(room, ctx);

    const state = await readState(ctx);
    const nextState = { ...state, ...setSessionUpdate({ type: "room", id: room.id }) };
    await writeState(nextState, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const settings = await readSettings(ctx);
      return {
        type: "ajax-ok",
        data: {
          room,
          members: members.map((m) => ({ id: m.id, name: m.name, avatarPath: m.avatarPath, avatarUpdatedAt: m.avatarUpdatedAt, updatedAt: m.updatedAt })),
          messages: room.messages || [],
          chatId: null,
          activeRoomId: room.id,
          activeChatId: null,
          renderContext: renderContextForRoom(room, members, settings, nextState)
        }
      };
    }
    return { type: "ok", text: `已进入房间"${room.name}"。` };
  }

  // ── delete-room ──
  if (action === "delete-room") {
    const roomId = field(body, "roomId");
    if (!roomId) throw new Error("参数不完整：roomId。");

    const state = await readState(ctx);
    const wasActive = state.activeRoomId === roomId;

    await deleteRoom(roomId, ctx);

    const nextState = { ...state };
    if (wasActive) {
      Object.assign(nextState, setSessionUpdate(null));
    }
    await writeState(nextState, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      return {
        type: "ajax-ok",
        data: {
          deletedRoomId: roomId,
          wasActive,
          currentSession: nextState.currentSession,
          activeCharacterId: nextState.activeCharacterId,
          activeChatId: nextState.activeChatId
        }
      };
    }
    return { type: "ok", text: "房间已删除。" };
  }

  // ── rename-room ──
  if (action === "rename-room") {
    const roomId = field(body, "roomId");
    if (!roomId) throw new Error("参数不完整：roomId。");

    const name = String(field(body, "name") || field(body, "title") || "").trim();
    if (!name) throw new Error("房间名称不能为空。");

    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    const updated = await writeRoom({
      ...room,
      name
    }, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const [state, settings, members] = await Promise.all([
        readState(ctx),
        readSettings(ctx),
        getRoomMembers(updated, ctx)
      ]);
      return {
        type: "ajax-ok",
        data: {
          room: updated,
          activeRoomId: updated.id,
          renderContext: renderContextForRoom(updated, members, settings, state)
        }
      };
    }
    return { type: "ok", text: `房间已重命名为"${updated.name}"。` };
  }

  // ── send-room-message ──
  if (action === "send-room-message") {
    const content = field(body, "message");
    if (!content) throw new Error("消息不能为空。");

    const state = await readState(ctx);
    const roomId = resolveRoomIdForAction(body, state);
    if (!roomId) throw new Error("参数不完整：roomId。");
    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    // Validate currentSpeakerId
    const currentSpeakerId = room.currentSpeakerId || room.activeSpeakerId || "";
    if (!currentSpeakerId) {
      throw new Error("未选择当前发言人，请先在右侧中控台设置。");
    }
    if (!room.memberIds?.includes(currentSpeakerId)) {
      throw new Error("当前发言人不是房间成员。");
    }

    const settings = await readSettings(ctx);
    const messageKind = field(body, "messageKind") === "narration" ? "narration" : "character";
    const cleaned = applyRegexRules(settings.regexRules, content, "user");
    const { room: updated, message } = await appendRoomMessage(room, "user", cleaned, ctx, messageKind === "narration" ? {
      speakerId: "__narration",
      speakerName: "旁白",
      kind: "narration"
    } : {
      speakerId: "__user",
      speakerName: settings.userName || "你"
    });

    const members = await getRoomMembers(updated, ctx);
    const nextState = { ...state, ...setSessionUpdate({ type: "room", id: room.id }) };
    await writeState(nextState, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      return {
        type: "ajax-ok",
        data: {
          chatId: null,
          roomId: room.id,
          message: enrichMessage(message, settings),
          renderContext: renderContextForRoom(updated, members, settings, nextState, { activeSpeakerId: currentSpeakerId })
        }
      };
    }
    return { type: "pending-reply", text: room.id };
  }

  // ── generate-room-reply ──
  if (action === "generate-room-reply") {
    const state = await readState(ctx);
    const roomId = resolveRoomIdForAction(body, state);
    if (!roomId) throw new Error("参数不完整：roomId。");
    let room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    // Validate currentSpeakerId for room reply generation
    const currentSpeakerId = room.currentSpeakerId || room.activeSpeakerId || "";
    if (!currentSpeakerId) {
      throw new Error("未选择当前发言人，请先在右侧中控台设置。");
    }
    if (!room.memberIds?.includes(currentSpeakerId)) {
      throw new Error("当前发言人不是房间成员。");
    }

    if (!room.messages?.length && !field(body, "forceContinue")) {
      throw new Error("房间没有消息。点击 Continue 让第一位成员开场。");
    }

    const members = await getRoomMembers(room, ctx);

    const targetSpeakerId = resolveRoomSpeaker({
      room,
      members,
      actionType: "generate",
      explicitSpeakerId: field(body, "targetSpeakerId") || field(body, "speakerId") || currentSpeakerId
    });

    const character = members.find((m) => m.id === targetSpeakerId);
    if (!character) throw new Error("指定发言的角色未找到。");

    const settings = await readSettings(ctx);
    const requestId = String(field(body, "requestId") || createId("room-gen"));

    room = await writeRoom(claimRoomGeneration(room, { requestId, speakerId: character.id }), ctx);

    try {
      // Build prompt
      const promptMessages = buildRoomReplyMessages(room, character, members, settings);
      const rawReply = await callModelAPI(promptMessages, settings);
      const reply = applyRegexRules(settings.regexRules, rawReply, "ai");

      const { room: updated, message } = await appendRoomMessage(room, "assistant", reply, ctx, {
        speakerId: character.id,
        speakerName: character.name
      });

      // ── Round-robin speaker advancement ──
      // 通过共享 helper 推进，流式/非流式保持一致。
      const advancedRoom = await advanceRoundRobin(updated, ctx, members);
      const finalRoom = await writeRoom(releaseRoomGeneration(advancedRoom, requestId), ctx);
      queueAutoSummaryRoom(finalRoom, members, settings, ctx);

      const nextState = {
        ...state,
        ...setSessionUpdate({ type: "room", id: finalRoom.id }),
        nextSpeakerId: finalRoom.mode === "round_robin" ? (finalRoom.nextSpeakerId ?? null) : null
      };
      await writeState(nextState, ctx);

      const isAjax = field(body, "ajax") === "1";
      if (isAjax) {
        return {
          type: "ajax-ok",
          data: {
            roomId: finalRoom.id,
            requestId,
            message: enrichMessage(message, settings),
            renderContext: renderContextForRoom(finalRoom, members, settings, nextState, {
              activeSpeakerId: finalRoom.currentSpeakerId || ""
            })
          }
        };
      }
      return { type: "ok", text: "回复已生成。" };
    } catch (error) {
      await clearRoomGenerationLock(room.id, requestId, ctx).catch(() => null);
      throw error;
    }
  }

  // ── regenerate-room-reply ──
  if (action === "regenerate-room-reply") {
    const state = await readState(ctx);
    const roomId = resolveRoomIdForAction(body, state);
    if (!roomId) throw new Error("参数不完整：roomId。");
    let room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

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

    if (!target) throw new Error("没有可重新生成的消息。");

    const members = await getRoomMembers(room, ctx);
    const targetSpeakerId = resolveRoomSpeaker({
      room,
      members,
      actionType: "regenerate",
      messageToRegenerate: target.message
    });
    const character = members.find((m) => m.id === targetSpeakerId);
    if (!character) throw new Error("原始发言人角色未找到。");

    const settings = await readSettings(ctx);
    const requestId = String(field(body, "requestId") || createId("room-regen"));
    room = await writeRoom(claimRoomGeneration(room, { requestId, speakerId: character.id }), ctx);

    try {
      // Build history up to (but not including) the target message
      const historySlice = (room.messages || []).slice(0, target.index);
      const promptMessages = buildRoomReplyMessages({ ...room, messages: historySlice }, character, members, settings);

      const rawReply = await callModelAPI(promptMessages, settings);
      const reply = applyRegexRules(settings.regexRules, rawReply, "ai");

      const updated = await replaceRoomMessage(room, target.message.id, { content: reply }, ctx);
      const finalRoom = await writeRoom(releaseRoomGeneration(updated, requestId), ctx);

      const nextState = {
        ...state,
        ...setSessionUpdate({ type: "room", id: finalRoom.id }),
        nextSpeakerId: finalRoom.mode === "round_robin" ? (finalRoom.nextSpeakerId ?? null) : null
      };
      await writeState(nextState, ctx);

      const isAjax = field(body, "ajax") === "1";
      if (isAjax) {
        const lastMsg = finalRoom.messages[target.index];
        return {
          type: "ajax-ok",
          data: {
            roomId: finalRoom.id,
            requestId,
            messageIndex: target.index,
            message: enrichMessage(lastMsg, settings),
            renderContext: renderContextForRoom(finalRoom, members, settings, nextState, { activeSpeakerId: character.id })
          }
        };
      }
      return { type: "ok", text: "消息已重新生成。" };
    } catch (error) {
      await clearRoomGenerationLock(room.id, requestId, ctx).catch(() => null);
      throw error;
    }
  }

  // ── update-room-mode ──
  if (action === "update-room-mode") {
    const roomId = field(body, "roomId");
    if (!roomId) throw new Error("参数不完整：roomId。");
    const mode = field(body, "mode");
    if (!["free", "round_robin", "called"].includes(mode)) {
      throw new Error("mode 必须是 free / round_robin / called 之一。");
    }

    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    const memberIds = room.memberIds || [];
    const queueIds = activeMemberIdsForRoom(room, memberIds);
    const currentSpeakerId = room.currentSpeakerId || room.activeSpeakerId || "";

    let newCurrentSpeakerId = currentSpeakerId;
    let newNextSpeakerId = null;

    if (mode === "free" || mode === "called") {
      newNextSpeakerId = null;
    } else if (mode === "round_robin") {
      if (currentSpeakerId && queueIds.includes(currentSpeakerId)) {
        newNextSpeakerId = getNextMemberId(queueIds, currentSpeakerId);
      } else {
        newCurrentSpeakerId = queueIds[0] || memberIds[0] || null;
        newNextSpeakerId = newCurrentSpeakerId ? getNextMemberId(queueIds, newCurrentSpeakerId) : null;
      }
    }

    const updated = await writeRoom({
      ...room,
      mode,
      currentSpeakerId: newCurrentSpeakerId,
      nextSpeakerId: newNextSpeakerId
    }, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const settings = await readSettings(ctx);
      return {
        type: "ajax-ok",
        data: {
          room: updated,
          renderContext: renderContextForRoom(updated, await getRoomMembers(updated, ctx), settings, await readState(ctx))
        }
      };
    }
    return { type: "ok", text: `房间模式已切换为 ${mode}。` };
  }

  // ── set-room-current-speaker ──
  if (action === "set-room-current-speaker") {
    const roomId = field(body, "roomId");
    if (!roomId) throw new Error("参数不完整：roomId。");
    let speakerId = field(body, "speakerId");
    if (!speakerId) throw new Error("参数不完整：speakerId。");
    speakerId = String(speakerId);

    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    const memberIds = room.memberIds || [];
    if (!memberIds.includes(speakerId)) throw new Error("speakerId 不属于房间成员。");

    const mode = room.mode || "free";
    const mutedMemberIds = cleanMutedMemberIds({ ...room, mutedMemberIds: (room.mutedMemberIds || []).filter((id) => String(id) !== speakerId) });
    const queueIds = activeMemberIdsForRoom({ ...room, mutedMemberIds }, memberIds);
    let newNextSpeakerId = room.nextSpeakerId || null;

    if (mode === "free" || mode === "called") {
      newNextSpeakerId = null;
    } else if (mode === "round_robin") {
      newNextSpeakerId = getNextMemberId(queueIds, speakerId);
    }

    const updated = await writeRoom({
      ...room,
      mutedMemberIds,
      currentSpeakerId: speakerId,
      nextSpeakerId: newNextSpeakerId
    }, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const settings = await readSettings(ctx);
      return {
        type: "ajax-ok",
        data: {
          room: updated,
          renderContext: renderContextForRoom(updated, await getRoomMembers(updated, ctx), settings, await readState(ctx))
        }
      };
    }
    return { type: "ok", text: "当前发言人已更新。" };
  }

  // ── set-room-next-speaker ──
  if (action === "set-room-next-speaker") {
    const roomId = field(body, "roomId");
    if (!roomId) throw new Error("参数不完整：roomId。");
    let speakerId = field(body, "speakerId");

    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    const memberIds = room.memberIds || [];
    if (speakerId) {
      speakerId = String(speakerId);
      if (!memberIds.includes(speakerId)) throw new Error("speakerId 不属于房间成员。");
    } else {
      speakerId = null;
    }

    const mutedMemberIds = speakerId
      ? cleanMutedMemberIds({ ...room, mutedMemberIds: (room.mutedMemberIds || []).filter((id) => String(id) !== speakerId) })
      : cleanMutedMemberIds(room);

    const updated = await writeRoom({
      ...room,
      mutedMemberIds,
      nextSpeakerId: speakerId
    }, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const settings = await readSettings(ctx);
      return {
        type: "ajax-ok",
        data: {
          room: updated,
          renderContext: renderContextForRoom(updated, await getRoomMembers(updated, ctx), settings, await readState(ctx))
        }
      };
    }
    return { type: "ok", text: speakerId ? "下一位发言人已设置。" : "下一位发言人已清空。" };
  }

  // ── toggle-room-member-muted ──
  if (action === "toggle-room-member-muted") {
    const roomId = field(body, "roomId");
    if (!roomId) throw new Error("参数不完整：roomId。");
    const characterId = String(field(body, "characterId") || "");
    if (!characterId) throw new Error("参数不完整：characterId。");

    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    const memberIds = room.memberIds || [];
    if (!memberIds.includes(characterId)) throw new Error("characterId 不属于房间成员。");

    const mutedSet = new Set(cleanMutedMemberIds(room));
    if (mutedSet.has(characterId)) mutedSet.delete(characterId);
    else mutedSet.add(characterId);

    const mutedMemberIds = [...mutedSet].filter((id) => memberIds.includes(id));
    const queueIds = activeMemberIdsForRoom({ ...room, mutedMemberIds }, memberIds);
    const mode = room.mode || "free";
    let newCurrentSpeakerId = room.currentSpeakerId || room.activeSpeakerId || "";
    let newNextSpeakerId = mode === "round_robin" ? room.nextSpeakerId || null : null;

    if (!newCurrentSpeakerId || !memberIds.includes(newCurrentSpeakerId) || !queueIds.includes(newCurrentSpeakerId)) {
      newCurrentSpeakerId = queueIds[0] || memberIds[0] || null;
    }
    if (mode === "round_robin") {
      newNextSpeakerId = newCurrentSpeakerId ? getNextMemberId(queueIds, newCurrentSpeakerId) : null;
    } else if (newNextSpeakerId && !queueIds.includes(newNextSpeakerId)) {
      newNextSpeakerId = null;
    }

    const updated = await writeRoom({
      ...room,
      mutedMemberIds,
      currentSpeakerId: newCurrentSpeakerId,
      nextSpeakerId: newNextSpeakerId
    }, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const settings = await readSettings(ctx);
      return {
        type: "ajax-ok",
        data: {
          room: updated,
          renderContext: renderContextForRoom(updated, await getRoomMembers(updated, ctx), settings, await readState(ctx))
        }
      };
    }
    return { type: "ok", text: mutedSet.has(characterId) ? "成员已闭麦。" : "成员已恢复发言。" };
  }


  // ── new-room-chat: keep room/members, archive current window, then clear active messages ──
  if (action === "new-room-chat") {
    const state = await readState(ctx);
    const roomId = resolveRoomIdForAction(body, state);
    if (!roomId) throw new Error("参数不完整：roomId。");
    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    const archived = roomWithCurrentChatArchived(room);
    const updated = await writeRoom({
      ...archived.room,
      messages: [],
      contextMemory: {},
      currentSpeakerId: room.currentSpeakerId || room.activeSpeakerId || room.memberIds?.[0] || "",
      nextSpeakerId: room.nextSpeakerId || ""
    }, ctx);
    const nextState = { ...state, ...setSessionUpdate({ type: "room", id: updated.id }) };
    await writeState(nextState, ctx);
    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const settings = await readSettings(ctx);
      const members = await getRoomMembers(updated, ctx);
      return {
        type: "ajax-ok",
        data: {
          room: updated,
          archivedRoomChat: archived.archived,
          activeRoomId: updated.id,
          chatId: null,
          activeChatId: null,
          renderContext: renderContextForRoom(updated, members, settings, nextState)
        }
      };
    }
    return { type: "ok", text: archived.archived ? "已归档当前房间聊天，并开启新的房间聊天。" : "已开启新的房间聊天。" };
  }

  // ── select-room-chat: restore an archived room chat window into the active room ──
  if (action === "select-room-chat") {
    const state = await readState(ctx);
    const roomId = resolveRoomIdForAction(body, state);
    const roomChatId = field(body, "roomChatId") || field(body, "sessionId");
    if (!roomId) throw new Error("参数不完整：roomId。");
    if (!roomChatId) throw new Error("参数不完整：roomChatId。");

    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    if (roomChatId === "__current") {
      const nextState = { ...state, ...setSessionUpdate({ type: "room", id: room.id }) };
      await writeState(nextState, ctx);
      const isAjax = field(body, "ajax") === "1";
      if (isAjax) {
        const settings = await readSettings(ctx);
        const members = await getRoomMembers(room, ctx);
        return {
          type: "ajax-ok",
          data: {
            room,
            activeRoomId: room.id,
            chatId: null,
            activeChatId: null,
            renderContext: renderContextForRoom(room, members, settings, nextState)
          }
        };
      }
      return { type: "ok", text: "已停留在当前房间聊天。" };
    }

    const sessions = roomChatSessions(room);
    const target = sessions.find((session) => String(session.id) === String(roomChatId));
    if (!target) throw new Error("房间聊天记录不存在。");

    const remainingSessions = sessions.filter((session) => String(session.id) !== String(roomChatId));
    const currentSession = roomChatHasContent(room) ? buildRoomChatSession(room) : null;
    const nextSessions = currentSession ? [currentSession, ...remainingSessions] : remainingSessions;
    const updated = await writeRoom({
      ...room,
      messages: Array.isArray(target.messages) ? target.messages : [],
      contextMemory: target.contextMemory || {},
      mode: target.mode || room.mode || "free",
      currentSpeakerId: target.currentSpeakerId || room.currentSpeakerId || room.activeSpeakerId || room.memberIds?.[0] || "",
      nextSpeakerId: target.nextSpeakerId || "",
      chatSessions: nextSessions
    }, ctx);
    const nextState = { ...state, ...setSessionUpdate({ type: "room", id: updated.id }) };
    await writeState(nextState, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const settings = await readSettings(ctx);
      const members = await getRoomMembers(updated, ctx);
      return {
        type: "ajax-ok",
        data: {
          room: updated,
          activeRoomId: updated.id,
          selectedRoomChatId: roomChatId,
          chatId: null,
          activeChatId: null,
          renderContext: renderContextForRoom(updated, members, settings, nextState)
        }
      };
    }
    return { type: "ok", text: "已切换房间聊天记录。" };
  }

  // ── import-room-messages ──
  if (action === "import-room-messages") {
    const state = await readState(ctx);
    const roomId = resolveRoomIdForAction(body, state);
    if (!roomId) throw new Error("参数不完整：roomId。");
    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");
    const raw = field(body, "roomJson");
    if (!raw) throw new Error("导入内容为空。");
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw new Error("房间记录 JSON 格式无效。"); }
    const settings = await readSettings(ctx);
    const members = await getRoomMembers(room, ctx);
    const messages = normalizeImportedRoomMessages(parsed?.messages || parsed?.room?.messages || [], members, settings);
    const importedContextMemory = parsed?.contextMemory || parsed?.room?.contextMemory || room.contextMemory || {};
    const updated = await writeRoom({ ...room, messages, contextMemory: importedContextMemory }, ctx);
    const nextState = { ...state, ...setSessionUpdate({ type: "room", id: updated.id }) };
    await writeState(nextState, ctx);
    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      return {
        type: "ajax-ok",
        data: {
          room: updated,
          activeRoomId: updated.id,
          chatId: null,
          activeChatId: null,
          renderContext: renderContextForRoom(updated, members, settings, nextState)
        }
      };
    }
    return { type: "ok", text: "房间记录已导入。" };
  }

  // ── add-room-member ──
  if (action === "add-room-member") {
    const roomId = field(body, "roomId");
    if (!roomId) throw new Error("参数不完整：roomId。");
    const characterId = field(body, "characterId");
    if (!characterId) throw new Error("参数不完整：characterId。");

    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    const character = await getCharacter(characterId, ctx);
    if (!character) throw new Error("角色不存在。");

    const memberIds = [...(room.memberIds || [])];
    const wasEmpty = memberIds.length === 0;

    // 幂等：已在成员中则直接返回成功
    if (!memberIds.includes(characterId)) {
      memberIds.push(characterId);
    }

    let newCurrentSpeakerId = room.currentSpeakerId || room.activeSpeakerId || "";
    let newNextSpeakerId = room.nextSpeakerId || null;
    const mode = room.mode || "free";

    if (wasEmpty) {
      // 空房间添加第一个成员
      newCurrentSpeakerId = characterId;
      if (mode === "round_robin") {
        newNextSpeakerId = nextActiveMemberId({ ...room, mutedMemberIds: cleanMutedMemberIds(room, memberIds) }, characterId, memberIds);
      } else {
        newNextSpeakerId = null;
      }
    } else {
      // 非空房间：不改变 currentSpeakerId
      // round_robin 下如果 nextSpeakerId 为空或非法，按 currentSpeakerId 重算
      if (mode === "round_robin") {
        if (!newNextSpeakerId || !memberIds.includes(newNextSpeakerId)) {
          if (newCurrentSpeakerId && memberIds.includes(newCurrentSpeakerId)) {
            newNextSpeakerId = nextActiveMemberId({ ...room, mutedMemberIds: cleanMutedMemberIds(room, memberIds) }, newCurrentSpeakerId, memberIds);
          } else {
            newNextSpeakerId = null;
          }
        }
      } else {
        newNextSpeakerId = null;
      }
    }

    const updated = await writeRoom({
      ...room,
      memberIds,
      mutedMemberIds: cleanMutedMemberIds(room, memberIds),
      currentSpeakerId: newCurrentSpeakerId,
      nextSpeakerId: newNextSpeakerId
    }, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const settings = await readSettings(ctx);
      return {
        type: "ajax-ok",
        data: {
          room: updated,
          renderContext: renderContextForRoom(updated, await getRoomMembers(updated, ctx), settings, await readState(ctx))
        }
      };
    }
    return { type: "ok", text: `已添加角色「${character.name}」。` };
  }

  // ── remove-room-member ──
  if (action === "remove-room-member") {
    const roomId = field(body, "roomId");
    if (!roomId) throw new Error("参数不完整：roomId。");
    const characterId = field(body, "characterId");
    if (!characterId) throw new Error("参数不完整：characterId。");

    const room = await getRoom(roomId, ctx);
    if (!room) throw new Error("房间不存在。");

    const memberIds = [...(room.memberIds || [])];
    const idx = memberIds.indexOf(characterId);

    // 幂等：不在成员中则直接返回成功
    if (idx < 0) {
      const isAjax = field(body, "ajax") === "1";
      if (isAjax) {
        const settings = await readSettings(ctx);
        return {
          type: "ajax-ok",
          data: {
            room: room,
            renderContext: renderContextForRoom(room, await getRoomMembers(room, ctx), settings, await readState(ctx))
          }
        };
      }
      return { type: "ok", text: "该成员不在房间中。" };
    }

    memberIds.splice(idx, 1);
    const mutedMemberIds = cleanMutedMemberIds(room, memberIds);

    const oldCurrent = room.currentSpeakerId || room.activeSpeakerId || "";
    const oldNext = room.nextSpeakerId || null;
    const wasCurrent = oldCurrent === characterId;
    const wasNext = oldNext === characterId;
    const mode = room.mode || "free";

    let newCurrentSpeakerId = oldCurrent;
    let newNextSpeakerId = null;

    if (memberIds.length === 0) {
      // 移除最后一个成员后房间自动删除
      await deleteRoom(roomId, ctx);
      const state = await readState(ctx);
      const wasActive = state.activeRoomId === roomId;
      const nextState = { ...state };
      if (wasActive) Object.assign(nextState, setSessionUpdate(null));
      await writeState(nextState, ctx);
      const isAjax = field(body, "ajax") === "1";
      return isAjax
        ? { type: "ajax-ok", data: { deletedRoomId: roomId, autoDeleted: true, wasActive, currentSession: nextState.currentSession } }
        : { type: "ok", text: "房间已自动删除（无成员）。" };
    } else {
      // 移除的是 currentSpeakerId
      if (wasCurrent) {
        // 优先用 oldNext（如果仍是成员），否则用第一个成员
        if (oldNext && memberIds.includes(oldNext)) {
          newCurrentSpeakerId = oldNext;
        } else {
          newCurrentSpeakerId = memberIds[0] || null;
        }
      }

      if (mode === "round_robin") {
        // round_robin 下始终重算 nextSpeakerId
        if (newCurrentSpeakerId && memberIds.includes(newCurrentSpeakerId)) {
          newNextSpeakerId = nextActiveMemberId({ ...room, mutedMemberIds }, newCurrentSpeakerId, memberIds);
        } else {
          newNextSpeakerId = null;
        }
      } else {
        // free/called 下 nextSpeakerId = null
        newNextSpeakerId = null;
      }
    }

    const updated = await writeRoom({
      ...room,
      memberIds,
      mutedMemberIds,
      currentSpeakerId: newCurrentSpeakerId,
      nextSpeakerId: newNextSpeakerId
    }, ctx);

    const isAjax = field(body, "ajax") === "1";
    if (isAjax) {
      const settings = await readSettings(ctx);
      return {
        type: "ajax-ok",
        data: {
          room: updated,
          renderContext: renderContextForRoom(updated, await getRoomMembers(updated, ctx), settings, await readState(ctx))
        }
      };
    }
    return { type: "ok", text: "成员已移除。" };
  }

  return null;
}

// ── Utility: getNextMemberId ──

export function getNextMemberId(memberIds, currentId) {
  if (!memberIds?.length || !currentId) return null;
  const index = memberIds.indexOf(currentId);
  if (index < 0) return null;
  return memberIds[(index + 1) % memberIds.length] ?? null;
}

// ── Shared: round-robin speaker advancement ──
// 流式/非流式共用：成功追加 AI 回复后推进发言轮次。
// 仅 room.mode === "round_robin" 时生效，free/called 原样返回。

export async function advanceRoundRobin(room, ctx = {}, members = []) {
  if (room.mode !== "round_robin") return room;
  const nextRoom = advanceRoomTurnAfterAssistant(room, members);
  if (nextRoom === room) return room;
  return writeRoom(nextRoom, ctx);
}

// ── Room prompt building ──

export function buildRoomReplyMessages(room, targetCharacter, members, settings = {}) {
  const promptSettings = settingsWithContextMemory(settings, room?.contextMemory);
  const roomName = String(room?.name || room?.title || room?.characterName || "").trim();
  return buildRoomReplyMessagesFromHistory(room?.messages || [], targetCharacter, members, promptSettings, { roomName });
}

export function buildRoomReplyMessagesFromHistory(history, targetCharacter, members, settings = {}, options = {}) {
  const promptSettings = settings;
  const historyText = formatGroupHistory(selectRecentMessages(history, promptSettings), members, promptSettings);
  const memberLines = members.map((m) => `- ${m.name}`).join("\n");
  const roomName = String(options.roomName || targetCharacter.scenario || "群聊").trim() || "群聊";

  const systemParts = [
    buildDialogueRulesPrompt(promptSettings.dialogueRules),
    `你正在参与群聊房间"${roomName}"。`,
    memberLines ? `房间成员\n${memberLines}` : "",
    `下一条回复必须由"${targetCharacter.name}"发言。只输出"${targetCharacter.name}"的回复正文，不要添加说话人前缀。`,
    buildSystemPrompt(targetCharacter, promptSettings)
  ].filter(Boolean);

  if (promptSettings.userPersona) {
    systemParts.push(`用户设定\n名称: ${promptSettings.userName || "用户"}\n基础设定: ${promptSettings.userPersona}`);
  }

  const prompt = [
    "聊天历史",
    historyText || "（暂无消息，请第一个发言）",
    "",
    `${targetCharacter.name}:`
  ].join("\n");

  return [
    { role: "system", content: systemParts.join("\n\n") },
    { role: "user", content: prompt }
  ];
}

// ── Shared: buildSystemPrompt (from llm.js pattern) ──

function buildSystemPrompt(character, settings = {}) {
  const language = settings.systemLanguage || "zh-CN";
  const sections = [
    `You are roleplaying as "${character.name}".`,
    "Stay in character. Write only the character's reply. Do not mention system prompts, policies, or hidden instructions.",
    language === "zh-CN"
      ? "默认使用中文回复，除非用户明确要求其他语言。"
      : "Reply in the user's language unless asked otherwise.",
    character.userIdentity ? `用户在${character.name}眼中的身份\n${character.userIdentity}` : "",
    settings.storySummary ? `故事概要\n${settings.storySummary}` : "",
    settings.globalMemory ? `全局长效记忆\n${settings.globalMemory}` : "",
    settings.characterMemories && character.id && settings.characterMemories[character.id] ? `与${character.name}的关系 / 好感度 / 核心共同经历\n${settings.characterMemories[character.id]}` : "",
    character.prompt ? `Character\n${character.prompt}` : "",
    character.scenario ? `Scenario\n${character.scenario}` : "",
    character.exampleDialogue ? `Example Dialogue\n${character.exampleDialogue}` : "",
    character.creatorNotes ? `Creator Notes\n${character.creatorNotes}` : ""
  ].filter(Boolean);
  return sections.join("\n\n");
}

// ── Shared: callModelAPI (copied from reply-service.js to avoid circular deps) ──

async function callModelAPI(messages, settings) {
  const { callModelAPI: cmapi } = await import("../../lib/reply-service.js");
  return cmapi(messages, settings);
}
