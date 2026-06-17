// lib/room-runtime.js — deterministic room turn/runtime helpers
// Shared by room page actions and room SSE. No endpoint assumptions here.

export const ROOM_GENERATION_LOCK_TTL_MS = 5 * 60 * 1000;

function normalizeId(value) {
  return String(value || "").trim();
}

function orderedMemberIds(room = {}, members = []) {
  const declared = (room.memberIds || []).map(normalizeId).filter(Boolean);
  const declaredSet = new Set(declared);
  const memberOrder = (members || [])
    .map((member) => normalizeId(member?.id || member))
    .filter((id) => declaredSet.has(id));
  return memberOrder.length ? memberOrder : declared;
}

export function roomMemberIds(room = {}, members = []) {
  return orderedMemberIds(room, members);
}

export function roomEligibleMemberIds(room = {}, members = []) {
  const ordered = orderedMemberIds(room, members);
  const muted = new Set((room.mutedMemberIds || []).map(normalizeId).filter(Boolean));
  const eligible = ordered.filter((id) => !muted.has(id));
  return eligible.length ? eligible : ordered;
}

export function getNextRoomMemberId(room = {}, currentId, members = []) {
  const ordered = roomEligibleMemberIds(room, members);
  const current = normalizeId(currentId);
  if (!ordered.length || !current) return null;
  const index = ordered.indexOf(current);
  if (index < 0) return null;
  return ordered[(index + 1) % ordered.length] ?? null;
}

export function resolveRoomSpeaker({ room = {}, members = [], actionType = "generate", explicitSpeakerId = "", messageToRegenerate = null } = {}) {
  const memberIds = roomMemberIds(room, members);
  const eligibleIds = roomEligibleMemberIds(room, members);
  const validMember = (id) => memberIds.includes(normalizeId(id));
  const validEligible = (id) => eligibleIds.includes(normalizeId(id));

  if (actionType === "regenerate") {
    const originalSpeakerId = normalizeId(messageToRegenerate?.speakerId);
    return validMember(originalSpeakerId) ? originalSpeakerId : "";
  }

  const explicit = normalizeId(explicitSpeakerId);
  if (explicit && validMember(explicit)) return explicit;

  const current = normalizeId(room.currentSpeakerId || room.activeSpeakerId);
  if (current && validEligible(current)) return current;

  const next = normalizeId(room.nextSpeakerId);
  if (next && validEligible(next)) return next;

  return eligibleIds[0] || memberIds[0] || "";
}

export function advanceRoomTurnAfterAssistant(room = {}, members = []) {
  if ((room.mode || "free") !== "round_robin") return room;

  const queueIds = roomEligibleMemberIds(room, members);
  if (!queueIds.length) return room;

  const oldCurrent = normalizeId(room.currentSpeakerId || room.activeSpeakerId);
  const oldNext = normalizeId(room.nextSpeakerId);

  let newCurrent = null;
  if (oldNext && queueIds.includes(oldNext)) {
    newCurrent = oldNext;
  } else if (oldCurrent && queueIds.includes(oldCurrent)) {
    newCurrent = getNextRoomMemberId(room, oldCurrent, members);
  } else {
    newCurrent = queueIds[0] || null;
  }

  const newNext = newCurrent ? getNextRoomMemberId(room, newCurrent, members) : null;

  return {
    ...room,
    currentSpeakerId: newCurrent,
    nextSpeakerId: newNext
  };
}

export function activeRoomGeneration(room = {}, nowMs = Date.now()) {
  const runtime = room.runtime || {};
  if (!runtime.generating) return null;

  const startedAt = Date.parse(runtime.generationStartedAt || "");
  if (Number.isFinite(startedAt) && nowMs - startedAt > ROOM_GENERATION_LOCK_TTL_MS) {
    return null;
  }

  return runtime;
}

export function claimRoomGeneration(room = {}, { requestId = "", speakerId = "" } = {}) {
  const active = activeRoomGeneration(room);
  const normalizedRequestId = normalizeId(requestId);
  if (active && normalizeId(active.generationRequestId) !== normalizedRequestId) {
    throw new Error("房间正在生成回复，请等待当前发言完成。");
  }

  return {
    ...room,
    runtime: {
      ...(room.runtime || {}),
      generating: true,
      generationRequestId: normalizedRequestId,
      generatingSpeakerId: normalizeId(speakerId),
      generationStartedAt: new Date().toISOString()
    }
  };
}

export function releaseRoomGeneration(room = {}, requestId = "") {
  const runtime = room.runtime || {};
  const normalizedRequestId = normalizeId(requestId);
  if (runtime.generating && normalizedRequestId && normalizeId(runtime.generationRequestId) !== normalizedRequestId) {
    return room;
  }

  const nextRuntime = { ...runtime };
  delete nextRuntime.generating;
  delete nextRuntime.generationRequestId;
  delete nextRuntime.generatingSpeakerId;
  delete nextRuntime.generationStartedAt;

  return {
    ...room,
    runtime: Object.keys(nextRuntime).length ? nextRuntime : undefined
  };
}
