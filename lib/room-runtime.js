// lib/room-runtime.js — deterministic room turn/runtime helpers
// Shared by room page actions and room SSE. No endpoint assumptions here.

export const ROOM_GENERATION_LOCK_TTL_MS = 5 * 60 * 1000;

export const ROOM_MODES = new Set(["free", "round_robin", "called"]);

export function normalizeId(value) {
  return String(value || "").trim();
}

export function normalizeRoomMode(mode) {
  const normalized = normalizeId(mode || "free");
  return ROOM_MODES.has(normalized) ? normalized : "free";
}

function orderedMemberIds(room = {}, members = []) {
  const declared = (room.memberIds || []).map(normalizeId).filter(Boolean);
  const declaredSet = new Set(declared);
  const memberOrder = (members || [])
    .map((member) => normalizeId(member?.id || member))
    .filter((id) => declaredSet.has(id));
  return memberOrder.length ? memberOrder : declared;
}

function lastAssistantSpeakerId(messages = []) {
  for (let i = (messages || []).length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message?.role === "assistant") {
      const speakerId = normalizeId(message.speakerId);
      if (speakerId) return speakerId;
    }
  }
  return "";
}

function coerceResolveArgs(roomOrArgs = {}, options = {}) {
  // Backward-compatible shape used by the first hardening pass:
  // resolveRoomSpeaker({ room, members, actionType, explicitSpeakerId, messageToRegenerate })
  if (arguments.length === 1 && (roomOrArgs.room || roomOrArgs.members || roomOrArgs.explicitSpeakerId || roomOrArgs.actionType)) {
    const legacy = roomOrArgs;
    return {
      room: legacy.room || {},
      members: legacy.members || [],
      actionType: legacy.actionType || "generate",
      requestedSpeakerId: legacy.requestedSpeakerId || legacy.explicitSpeakerId || "",
      messageToRegenerate: legacy.messageToRegenerate || null,
      mode: legacy.mode,
      lastSpeakerId: legacy.lastSpeakerId,
      nextSpeakerId: legacy.nextSpeakerId,
      currentSpeakerId: legacy.currentSpeakerId
    };
  }

  return {
    room: roomOrArgs || {},
    members: options.members || [],
    actionType: options.actionType || "generate",
    requestedSpeakerId: options.requestedSpeakerId || options.explicitSpeakerId || "",
    messageToRegenerate: options.messageToRegenerate || null,
    mode: options.mode,
    lastSpeakerId: options.lastSpeakerId,
    nextSpeakerId: options.nextSpeakerId,
    currentSpeakerId: options.currentSpeakerId
  };
}

export function roomMemberIds(room = {}, members = []) {
  return orderedMemberIds(room, members);
}

export function cleanRoomMutedMemberIds(room = {}, members = []) {
  const memberIds = new Set(roomMemberIds(room, members));
  return [...new Set((room.mutedMemberIds || []).map(normalizeId).filter((id) => id && memberIds.has(id)))];
}

export function roomEligibleMemberIds(room = {}, members = []) {
  const ordered = orderedMemberIds(room, members);
  const muted = new Set(cleanRoomMutedMemberIds(room, members));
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

function validMemberResolver(room = {}, members = []) {
  const memberIds = roomMemberIds(room, members);
  const eligibleIds = roomEligibleMemberIds(room, members);
  return {
    memberIds,
    eligibleIds,
    isMember: (id) => memberIds.includes(normalizeId(id)),
    isEligible: (id) => eligibleIds.includes(normalizeId(id)),
    fallback: eligibleIds[0] || memberIds[0] || ""
  };
}

/**
 * Resolve exactly one room speaker.
 *
 * Rules:
 * - called: requested speaker wins; otherwise current/next/fallback.
 * - round_robin: current turn speaker wins; invalid current falls back to next/fallback.
 * - free: requested speaker wins; otherwise next/current/recent/fallback.
 * - regenerate: original message speaker wins if still valid; otherwise fallback.
 */
export function resolveRoomSpeaker(roomOrArgs = {}, options = {}) {
  const { room, members, actionType, requestedSpeakerId, messageToRegenerate, mode, lastSpeakerId, nextSpeakerId, currentSpeakerId } = coerceResolveArgs(...arguments);
  const runtimeRoom = room || {};
  const normalizedMode = normalizeRoomMode(mode || runtimeRoom.mode);
  const { isMember, isEligible, fallback } = validMemberResolver(runtimeRoom, members);
  if (!fallback) return "";

  if (actionType === "regenerate") {
    const originalSpeakerId = normalizeId(messageToRegenerate?.speakerId);
    if (isMember(originalSpeakerId)) return originalSpeakerId;
    return fallback;
  }

  const requested = normalizeId(requestedSpeakerId);
  const current = normalizeId(currentSpeakerId || runtimeRoom.currentSpeakerId || runtimeRoom.activeSpeakerId);
  const next = normalizeId(nextSpeakerId || runtimeRoom.nextSpeakerId);
  const recent = normalizeId(lastSpeakerId || lastAssistantSpeakerId(runtimeRoom.messages));

  if (normalizedMode === "round_robin") {
    if (isEligible(current)) return current;
    if (isEligible(next)) return next;
    if (isEligible(recent)) return recent;
    return fallback;
  }

  if (normalizedMode === "called") {
    if (requested && isMember(requested)) return requested;
    if (isEligible(current)) return current;
    if (isEligible(next)) return next;
    return fallback;
  }

  // free: user-clicked speaker is explicit control; otherwise use deterministic hints.
  if (requested && isMember(requested)) return requested;
  if (isEligible(next)) return next;
  if (isEligible(current)) return current;
  if (isEligible(recent)) return recent;
  return fallback;
}

export function resolveRoomTurnState(room = {}, members = [], options = {}) {
  const mode = normalizeRoomMode(options.mode || room.mode);
  const baseRoom = { ...room, mode };
  const mutedMemberIds = cleanRoomMutedMemberIds(baseRoom, members);
  const stateRoom = { ...baseRoom, mutedMemberIds };
  const { memberIds, eligibleIds, isEligible } = validMemberResolver(stateRoom, members);

  if (!memberIds.length) {
    return {
      ...stateRoom,
      currentSpeakerId: "",
      nextSpeakerId: null
    };
  }

  let currentSpeakerId = normalizeId(options.currentSpeakerId || stateRoom.currentSpeakerId || stateRoom.activeSpeakerId);
  if (!isEligible(currentSpeakerId)) {
    currentSpeakerId = eligibleIds[0] || memberIds[0] || "";
  }

  let nextSpeakerId = null;
  if (mode === "round_robin") {
    nextSpeakerId = currentSpeakerId ? getNextRoomMemberId(stateRoom, currentSpeakerId, members) : null;
  } else if (options.preserveNextSpeaker) {
    const candidateNext = normalizeId(options.nextSpeakerId ?? stateRoom.nextSpeakerId);
    nextSpeakerId = isEligible(candidateNext) ? candidateNext : null;
  }

  return {
    ...stateRoom,
    currentSpeakerId,
    nextSpeakerId
  };
}

export function setRoomModeTurnState(room = {}, mode = "free", members = []) {
  return resolveRoomTurnState({ ...room, mode: normalizeRoomMode(mode), nextSpeakerId: normalizeRoomMode(mode) === "round_robin" ? room.nextSpeakerId : null }, members, {
    mode,
    preserveNextSpeaker: false
  });
}

export function setRoomCurrentSpeakerTurnState(room = {}, speakerId = "", members = []) {
  const target = normalizeId(speakerId);
  const memberIds = roomMemberIds(room, members);
  if (!target || !memberIds.includes(target)) {
    throw new Error("speakerId 不属于房间成员。");
  }

  const mutedMemberIds = cleanRoomMutedMemberIds({
    ...room,
    mutedMemberIds: (room.mutedMemberIds || []).filter((id) => normalizeId(id) !== target)
  }, members);

  return resolveRoomTurnState({
    ...room,
    mutedMemberIds,
    currentSpeakerId: target,
    nextSpeakerId: normalizeRoomMode(room.mode) === "round_robin" ? room.nextSpeakerId : null
  }, members, {
    currentSpeakerId: target,
    preserveNextSpeaker: false
  });
}

export function setRoomNextSpeakerTurnState(room = {}, speakerId = "", members = []) {
  const target = normalizeId(speakerId);
  const memberIds = roomMemberIds(room, members);
  if (target && !memberIds.includes(target)) {
    throw new Error("speakerId 不属于房间成员。");
  }

  const mutedMemberIds = target
    ? cleanRoomMutedMemberIds({
        ...room,
        mutedMemberIds: (room.mutedMemberIds || []).filter((id) => normalizeId(id) !== target)
      }, members)
    : cleanRoomMutedMemberIds(room, members);

  return {
    ...room,
    mode: normalizeRoomMode(room.mode),
    mutedMemberIds,
    nextSpeakerId: target || null
  };
}

export function toggleRoomMemberMutedTurnState(room = {}, memberId = "", members = []) {
  const target = normalizeId(memberId);
  const memberIds = roomMemberIds(room, members);
  if (!target || !memberIds.includes(target)) {
    throw new Error("characterId 不属于房间成员。");
  }

  const mutedSet = new Set(cleanRoomMutedMemberIds(room, members));
  if (mutedSet.has(target)) mutedSet.delete(target);
  else mutedSet.add(target);

  return resolveRoomTurnState({
    ...room,
    mutedMemberIds: [...mutedSet],
    nextSpeakerId: normalizeRoomMode(room.mode) === "round_robin" ? room.nextSpeakerId : null
  }, members, { preserveNextSpeaker: false });
}

export function reconcileRoomMembersTurnState(room = {}, memberIds = [], members = []) {
  const normalizedMemberIds = [...new Set((memberIds || []).map(normalizeId).filter(Boolean))];
  return resolveRoomTurnState({
    ...room,
    memberIds: normalizedMemberIds,
    mutedMemberIds: cleanRoomMutedMemberIds({ ...room, memberIds: normalizedMemberIds }, members),
    nextSpeakerId: normalizeRoomMode(room.mode) === "round_robin" ? room.nextSpeakerId : null
  }, members, { preserveNextSpeaker: false });
}

export function advanceRoomTurnAfterAssistant(room = {}, speakerIdOrMembers = "", maybeMembers = []) {
  const legacyCall = Array.isArray(speakerIdOrMembers) && maybeMembers.length === 0;
  const members = legacyCall ? speakerIdOrMembers : maybeMembers;
  const speakerId = legacyCall
    ? normalizeId(room.currentSpeakerId || room.activeSpeakerId)
    : normalizeId(speakerIdOrMembers);

  if (normalizeRoomMode(room.mode) !== "round_robin") return room;

  const normalized = resolveRoomTurnState(room, members, { preserveNextSpeaker: false });
  const { eligibleIds, isEligible, fallback } = validMemberResolver(normalized, members);
  if (!eligibleIds.length) return normalized;

  const actualSpeakerId = isEligible(speakerId)
    ? speakerId
    : (isEligible(normalized.currentSpeakerId) ? normalized.currentSpeakerId : fallback);

  const nextCurrent = getNextRoomMemberId(normalized, actualSpeakerId, members) || fallback;
  const nextNext = nextCurrent ? getNextRoomMemberId(normalized, nextCurrent, members) : null;

  return {
    ...normalized,
    currentSpeakerId: nextCurrent || "",
    nextSpeakerId: nextNext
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
