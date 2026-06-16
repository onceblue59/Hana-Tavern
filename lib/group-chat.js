export const USER_SPEAKER_ID = "__user";

export function memberMap(members = []) {
  const out = new Map();
  for (const member of members || []) {
    if (member?.id) out.set(String(member.id), member);
  }
  return out;
}

export function speakerNameForMessage(message, members = [], settings = {}) {
  if (message?.role === "user" || message?.speakerId === USER_SPEAKER_ID) {
    return message?.speakerName || settings.userName || "用户";
  }
  const byId = memberMap(members);
  return message?.speakerName
    || byId.get(String(message?.speakerId || ""))?.name
    || "角色";
}

export function quoteHistoryContent(content) {
  return String(content || "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r\n/g, "\n")
    .trim();
}

export function formatGroupHistory(messages = [], members = [], settings = {}) {
  return (messages || [])
    .filter((message) => message?.content && !message.error)
    .map((message) => `${speakerNameForMessage(message, members, settings)}: "${quoteHistoryContent(message.content)}"`)
    .join("\n");
}

export function eligibleMemberIds(room = {}, members = []) {
  const ids = new Set((room.memberIds || []).map(String));
  const muted = new Set((room.mutedMemberIds || []).map(String));
  const ordered = (members || []).map((member) => String(member.id)).filter((id) => ids.has(id));
  const base = ordered.length ? ordered : [...ids];
  const eligible = base.filter((id) => !muted.has(id));
  return eligible.length ? eligible : base;
}

export function selectTargetSpeaker({ requestedSpeakerId, state = {}, room = {}, members = [] } = {}) {
  const ids = new Set((room.memberIds || []).map(String));
  const ordered = eligibleMemberIds(room, members);
  if (requestedSpeakerId && ids.has(String(requestedSpeakerId))) return String(requestedSpeakerId);
  if (state.nextSpeakerId && ordered.includes(String(state.nextSpeakerId))) return String(state.nextSpeakerId);
  const lastAssistant = [...(room.recentMessages || [])].reverse().find((message) => message?.role === "assistant" && message.speakerId);
  if (!ordered.length) return "";
  if (!lastAssistant) return ordered[0];
  const index = ordered.indexOf(String(lastAssistant.speakerId));
  return ordered[(index + 1) % ordered.length] || ordered[0];
}

/**
 * Dispatcher: select speaker for room reply based on action type.
 *
 * actionType = "generate" | "continue" | "regenerate"
 *
 * Rules:
 * - regenerate: always uses the original message's speakerId
 * - generate/continue: explicitTargetSpeakerId → room.nextSpeakerId → round-robin
 * - never round-robin on regenerate
 */
export function selectSpeakerForRoomReply({ room, actionType, explicitTargetSpeakerId, messageToRegenerate } = {}) {
  const memberIds = room?.memberIds || [];
  const ids = new Set(memberIds.map(String));
  const ordered = eligibleMemberIds(room, (memberIds || []).map((id) => ({ id })));

  // Regenerate: always lock to original speaker
  if (actionType === "regenerate") {
    if (!messageToRegenerate?.speakerId) return "";
    return String(messageToRegenerate.speakerId);
  }

  // Generate/Continue: explicit target → nextSpeakerId → round-robin
  if (explicitTargetSpeakerId && ids.has(String(explicitTargetSpeakerId))) {
    return String(explicitTargetSpeakerId);
  }
  if (room?.nextSpeakerId && ordered.includes(String(room.nextSpeakerId))) {
    return String(room.nextSpeakerId);
  }

  const messages = room?.messages || [];
  const lastAssistant = [...messages].reverse().find((m) => m?.role === "assistant" && m.speakerId);
  if (!ordered.length) return "";
  if (!lastAssistant) return ordered[0];
  const index = ordered.indexOf(String(lastAssistant.speakerId));
  if (index >= 0) {
    return ordered[(index + 1) % ordered.length];
  }
  return ordered[0];
}
