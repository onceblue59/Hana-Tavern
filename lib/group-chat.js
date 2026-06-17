import { roomEligibleMemberIds, resolveRoomSpeaker } from "./room-runtime.js";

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
  return roomEligibleMemberIds(room, members);
}

export function selectTargetSpeaker({ requestedSpeakerId, state = {}, room = {}, members = [] } = {}) {
  return resolveRoomSpeaker({
    room: { ...room, nextSpeakerId: state.nextSpeakerId || room.nextSpeakerId },
    members,
    explicitSpeakerId: requestedSpeakerId,
    actionType: "generate"
  });
}

/**
 * Dispatcher: select speaker for room reply based on action type.
 *
 * actionType = "generate" | "continue" | "regenerate"
 */
export function selectSpeakerForRoomReply({ room, actionType, explicitTargetSpeakerId, messageToRegenerate, members = [] } = {}) {
  return resolveRoomSpeaker({
    room,
    members,
    actionType: actionType === "regenerate" ? "regenerate" : "generate",
    explicitSpeakerId: explicitTargetSpeakerId,
    messageToRegenerate
  });
}
