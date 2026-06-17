import { buildSystemPrompt } from "./llm.js";
import { buildDialogueRulesPrompt } from "./rules.js";
import { formatGroupHistory } from "./group-chat.js";
import { selectRecentMessages, settingsWithContextMemory } from "./context-memory.js";
import * as worldBook from "./world-book.js";

function buildWorldBookPromptSafe(activeEntries, options = {}) {
  return typeof worldBook.buildWorldBookPrompt === "function"
    ? worldBook.buildWorldBookPrompt(activeEntries, options)
    : "";
}

function text(value) {
  return String(value || "").trim();
}

function roomDisplayName(room = {}, fallback = "群聊") {
  return text(room.name || room.title || room.characterName || fallback) || fallback;
}

function roomModeLabel(mode = "") {
  switch (mode) {
    case "round_robin": return "轮流模式";
    case "called": return "点名模式";
    case "free": return "自由模式";
    default: return mode ? String(mode) : "自由模式";
  }
}

function memberName(member = {}) {
  return text(member.name || member.title || member.id || "未知成员");
}

function roomMemberLines(members = [], targetCharacter = {}, room = {}) {
  const muted = new Set((room.mutedMemberIds || []).map(String));
  return (members || []).map((member) => {
    const id = String(member?.id || "");
    const tags = [];
    if (id && id === String(targetCharacter?.id || "")) tags.push("当前发言人");
    if (id && muted.has(id)) tags.push("暂不参与发言");
    return `- ${memberName(member)}${tags.length ? `（${tags.join("，")}）` : ""}`;
  }).join("\n");
}

function otherMemberLines(members = [], targetCharacter = {}) {
  const targetId = String(targetCharacter?.id || "");
  const lines = (members || [])
    .filter((member) => String(member?.id || "") !== targetId)
    .map((member) => `- ${memberName(member)}`);
  return lines.join("\n") || "（无其他成员）";
}

function targetCharacterMemory(targetCharacter = {}, settings = {}) {
  const id = String(targetCharacter?.id || "");
  const memories = settings.characterMemories && typeof settings.characterMemories === "object"
    ? settings.characterMemories
    : {};
  return id ? text(memories[id]) : "";
}

function roomSpeakerConstraint(targetCharacter = {}) {
  const name = memberName(targetCharacter) || "当前发言人";
  return [
    "房间发言约束",
    `- 本次只扮演“${name}”。`,
    `- 只输出“${name}”自己的下一条回复正文。`,
    "- 不要替其他房间成员发言，不要模拟整间房间的多人对话。",
    "- 不要添加说话人前缀、旁白标签或 Markdown 标题。"
  ].join("\n");
}

export function buildRoomReplyMessages(room, targetCharacter, members = [], settings = {}) {
  const promptSettings = settingsWithContextMemory(settings, room?.contextMemory);
  return buildRoomReplyMessagesFromHistory(room?.messages || [], targetCharacter, members, promptSettings, {
    room,
    roomName: roomDisplayName(room, targetCharacter?.scenario || "群聊")
  });
}

export function buildRoomReplyMessagesFromHistory(history, targetCharacter, members = [], settings = {}, options = {}) {
  const promptSettings = settings;
  const room = options.room || {};
  const roomName = roomDisplayName({ ...room, name: options.roomName || room.name }, targetCharacter?.scenario || "群聊");
  const recentMessages = selectRecentMessages(history, promptSettings);
  const historyText = formatGroupHistory(recentMessages, members, promptSettings);
  const currentSpeakerName = memberName(targetCharacter) || "当前发言人";
  const storySummary = text(promptSettings.storySummary);
  const characterMemory = targetCharacterMemory(targetCharacter, promptSettings);
  const worldBookPrompt = promptSettings.worldBookPrompt || buildWorldBookPromptSafe(promptSettings.activeWorldBookEntries, { books: promptSettings.worldBookBooks });
  const rolePromptSettings = {
    ...promptSettings,
    storySummary: "",
    characterMemories: {
      ...(promptSettings.characterMemories || {}),
      [String(targetCharacter?.id || "")]: ""
    }
  };

  const systemParts = [
    buildDialogueRulesPrompt(promptSettings.dialogueRules),
    [
      "房间运行上下文",
      `当前房间: ${roomName}`,
      `当前发言人: ${currentSpeakerName}`,
      `房间模式: ${roomModeLabel(room.mode)}`
    ].join("\n"),
    roomMemberLines(members, targetCharacter, room) ? `房间成员\n${roomMemberLines(members, targetCharacter, room)}` : "",
    `其他成员\n${otherMemberLines(members, targetCharacter)}`,
    `房间 contextMemory.storySummary\n${storySummary || "（无）"}`,
    `当前发言人的 characterMemory\n${characterMemory || "（无）"}`,
    worldBookPrompt,
    `当前发言人的角色卡 / 行为设定\n${buildSystemPrompt(targetCharacter, rolePromptSettings)}`,
    promptSettings.userPersona ? `用户设定\n名称: ${promptSettings.userName || "用户"}\n基础设定: ${promptSettings.userPersona}` : "",
    roomSpeakerConstraint(targetCharacter)
  ].filter(Boolean);

  const prompt = [
    "最近房间消息（格式：发言人: \"内容\"）",
    historyText || "（暂无消息，请当前发言人开场）",
    "",
    `请继续生成“${currentSpeakerName}”的下一条回复。`,
    `${currentSpeakerName}:`
  ].join("\n");

  return [
    { role: "system", content: systemParts.join("\n\n") },
    { role: "user", content: prompt }
  ];
}
