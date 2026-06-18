import { callModelAPI } from "./reply-service.js";
import {
  normalizeContextMemory,
  recentMessageLimit,
  autoSummaryMessageThreshold
} from "./context-memory.js";
import { getChat, writeChat } from "./chats.js";
import { getRoom, writeRoom } from "./rooms.js";

const autoSummaryLocks = new Set();

export function isActDividerMessage(message = {}) {
  return message.kind === "act-divider" || message.messageKind === "act-divider";
}

export function isNarrationMessage(message = {}) {
  return isActDividerMessage(message) || message.kind === "narration" || message.messageKind === "narration" || message.speakerId === "__narration";
}


export function normalizeActTitle(value = "") {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function buildActDividerContent(title = "") {
  const normalized = normalizeActTitle(title);
  return normalized ? `—— 以上为${normalized} ——` : "—— 时光流转，新的篇章开始 ——";
}

export function createActDividerMessage(title = "", extra = {}) {
  return {
    id: extra.id || `act-divider-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    role: "user",
    content: buildActDividerContent(title),
    speakerId: "__narration",
    speakerName: "旁白",
    kind: "act-divider",
    createdAt: extra.createdAt || new Date().toISOString()
  };
}

export function summarizeCandidateMessages(messages = [], settings = {}, options = {}) {
  const limit = recentMessageLimit(settings);
  const splitIndex = Math.max(0, messages.length - limit);
  const startIndex = Math.max(0, Math.min(Number(options.startIndex) || 0, splitIndex));
  const oldMessages = messages.slice(startIndex, splitIndex).filter((message) =>
    message && message.content && !message.error && (message.role === "user" || message.role === "assistant")
  );
  return { oldMessages, recentLimit: limit, totalMessages: messages.length, splitIndex, startIndex };
}

export function summaryStatusForMessages(messages = [], contextMemory = {}, settings = {}, options = {}) {
  const memory = normalizeContextMemory(contextMemory);
  const boundary = options.summarizedMessageCount == null
    ? memory.summarizedMessageCount
    : options.summarizedMessageCount;
  const { oldMessages, recentLimit, totalMessages, splitIndex, startIndex } = summarizeCandidateMessages(messages, settings, {
    startIndex: boundary
  });
  return {
    totalMessages,
    recentMessageLimit: recentLimit,
    splitIndex,
    summarizedMessageCount: startIndex,
    unsummarizedOldCount: Math.max(0, splitIndex - startIndex),
    updateMessageCount: oldMessages.length,
    canSummarize: oldMessages.length > 0
  };
}

export function formatMessageForSummary(message = {}, index, nameMap = {}, settings = {}, options = {}) {
  const narration = isNarrationMessage(message);
  const speakerName = narration
    ? "旁白（高优先级事实）"
    : (message.speakerName || nameMap[message.speakerId] || (message.role === "assistant" ? "AI角色" : (settings.userName || "用户")));
  const role = narration ? "narration" : (message.role || "message");
  const absoluteIndex = Number.isFinite(options.absoluteIndex) ? options.absoluteIndex : index;
  const time = message.createdAt ? ` @ ${message.createdAt}` : "";
  return `#${absoluteIndex + 1} [${role}] ${speakerName}${time}\n${String(message.content || "").trim()}`;
}

function summaryOutputGuide(scopeLabel = "当前上下文") {
  return [
    "输出应像一份可继续注入 prompt 的【剧情状态记录】，不是普通聊天摘要。",
    "推荐按短段落或条目组织；没有出现的信息可以省略，但不要把明确事实写丢：",
    "- 当前局势：正在发生什么，故事停在什么状态。",
    "- 场景锚点：时间、地点、环境、行动位置的变化。",
    "- 角色关系：用户与角色、角色之间的关系变化、称呼、身份、信任/好感/冲突。",
    "- 未完成事项：承诺、任务、约定、伏笔、悬念、下一步行动。",
    "- 情绪张力：主要角色的情绪、态度、误会、压力和欲望。",
    "- 关键事实：重要道具、秘密、伤势、能力、限制、规则、已确认设定。",
    "- 房间/多人上下文：保留 speakerName 与各角色立场，不要把多人发言揉成‘大家/AI角色’。",
    `- 作用域：只总结${scopeLabel}，不要写入其他聊天或其他房间的事实。`
  ].join("\n");
}

export function buildSummaryPrompt({ existingSummary, oldMessages, nameMap, settings, scopeLabel, startIndex = 0 }) {
  const history = oldMessages.map((message, index) => formatMessageForSummary(message, index, nameMap, settings, {
    absoluteIndex: startIndex + index
  })).join("\n\n---\n\n");
  return [
    `你是 Hana Tavern 的故事上下文压缩器。请为${scopeLabel}生成可继续注入 prompt 的 storySummary。`,
    "任务：把待压缩旧消息与旧 storySummary 合并为一个新的 storySummary。",
    "注意：待压缩旧消息已经排除了最近消息窗口；不要猜测最近消息里可能发生了什么。",
    "",
    "质量要求：",
    summaryOutputGuide(scopeLabel),
    "- 旧 storySummary 中仍然有效的长期事实必须保留；被旧消息明确推翻的内容要更新。",
    "- 旁白消息是高优先级事实，必须优先保留，不要当作普通闲聊忽略。",
    "- 不要生成聊天气泡格式，不要添加角色名冒号对话。",
    "- 不要写“以下是总结”“故事概要如下”等开场废话。",
    "- 不要编造旧消息中没有出现的新设定。",
    "- 控制长度：优先保留会影响后续扮演的事实，删去寒暄、重复措辞和无后续影响的细节。",
    "",
    "旧 storySummary：",
    String(existingSummary || "").trim() || "（无）",
    "",
    "待压缩旧消息：",
    history
  ].join("\n");
}

const CONTEXT_SUMMARY_MAX_TOKENS = 30000;
const CONTEXT_SUMMARY_RETRY_MAX_TOKENS = 50000;

function contextSummaryMaxTokens(settings = {}, attempt = 0) {
  const configured = attempt > 0 ? Number(settings.contextSummaryRetryMaxTokens) : Number(settings.contextSummaryMaxTokens);
  const fallback = attempt > 0 ? CONTEXT_SUMMARY_RETRY_MAX_TOKENS : CONTEXT_SUMMARY_MAX_TOKENS;
  const value = Number.isFinite(configured) && configured > 0 ? configured : fallback;
  const min = attempt > 0 ? CONTEXT_SUMMARY_MAX_TOKENS : 12000;
  const max = attempt > 0 ? CONTEXT_SUMMARY_RETRY_MAX_TOKENS : CONTEXT_SUMMARY_MAX_TOKENS;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function contextSummaryAssistantSettings(settings = {}, attempt = 0) {
  return {
    ...settings,
    temperature: Math.min(0.35, Number(settings.temperature) || 0.25),
    topP: Math.min(0.9, Number(settings.topP) || 0.85),
    frequencyPenalty: Math.min(0.1, Number(settings.frequencyPenalty) || 0),
    maxTokens: contextSummaryMaxTokens(settings, attempt)
  };
}

function isEmptySummaryModelError(error) {
  return /模型返回为空|returned empty|empty content|没有返回|empty response/i.test(error?.message || String(error || ""));
}

function withSummaryRetryInstruction(messages = []) {
  return [
    ...messages,
    {
      role: "user",
      content: [
        "上一次没有收到可保存的 storySummary 正文。请立刻重新输出最终故事概要正文。",
        "不要输出推理过程、思考、解释、Markdown 标题或代码块。",
        "只输出可直接保存进 storySummary 的中文剧情状态记录正文。"
      ].join("\n")
    }
  ];
}

function summaryMessagesToSamplePrompt(messages = []) {
  return messages.map((message) => `${message.role === "system" ? "System" : "User"}:\n${message.content}`).join("\n\n");
}

async function getModuleSampleText() {
  try {
    const indexMod = await import("../index.js");
    return typeof indexMod.sampleText === "function" ? indexMod.sampleText : null;
  } catch (_) {
    return null;
  }
}

async function callContextSummaryAssistantOnce(messages = [], settings = {}, ctx = {}, attempt = 0) {
  const assistantSettings = contextSummaryAssistantSettings(settings, attempt);
  let hanaSampleText = typeof ctx.sampleText === "function" ? ctx.sampleText : null;
  if (!hanaSampleText) hanaSampleText = await getModuleSampleText();

  let result = "";
  if (typeof hanaSampleText === "function") {
    result = String(await hanaSampleText(summaryMessagesToSamplePrompt(messages), {
      model: assistantSettings.model || undefined,
      temperature: assistantSettings.temperature,
      topP: assistantSettings.topP,
      frequencyPenalty: assistantSettings.frequencyPenalty,
      maxTokens: assistantSettings.maxTokens
    }) || "").trim();
  } else {
    result = await callModelAPI(messages, assistantSettings);
  }
  if (!String(result || "").trim()) throw new Error("模型返回为空");
  return String(result).trim();
}

async function callContextSummaryAssistant(messages = [], settings = {}, ctx = {}) {
  try {
    return await callContextSummaryAssistantOnce(messages, settings, ctx, 0);
  } catch (error) {
    if (!isEmptySummaryModelError(error)) throw error;
    return callContextSummaryAssistantOnce(withSummaryRetryInstruction(messages), settings, ctx, 1);
  }
}

export async function summarizeMessages({ existingSummary, oldMessages, nameMap, settings, scopeLabel, startIndex = 0, ctx = {} }) {
  const messages = [
    {
      role: "system",
      content: "你只负责压缩 Hana Tavern 聊天上下文，输出可直接保存的 storySummary 正文；不要输出解释、标题前言或对用户的回复。"
    },
    {
      role: "user",
      content: buildSummaryPrompt({ existingSummary, oldMessages, nameMap, settings, scopeLabel, startIndex })
    }
  ];
  return callContextSummaryAssistant(messages, settings, ctx);
}

export function autoSummaryPlan(messages = [], contextMemory = {}, settings = {}) {
  const threshold = autoSummaryMessageThreshold(settings);
  if (!threshold) return { shouldSummarize: false, reason: "disabled", threshold };

  const memory = normalizeContextMemory(contextMemory);
  const { recentLimit, totalMessages, splitIndex } = summarizeCandidateMessages(messages, settings);
  if (splitIndex <= 0) {
    return { shouldSummarize: false, reason: "inside-recent-window", threshold, recentLimit, totalMessages, splitIndex };
  }

  const summarizedMessageCount = Math.max(0, Math.min(Number(memory.summarizedMessageCount) || 0, splitIndex));
  const firstRun = summarizedMessageCount <= 0;
  const enoughMessages = firstRun
    ? totalMessages >= threshold
    : (splitIndex - summarizedMessageCount) >= threshold;
  if (!enoughMessages) {
    return {
      shouldSummarize: false,
      reason: "below-threshold",
      threshold,
      recentLimit,
      totalMessages,
      splitIndex,
      summarizedMessageCount
    };
  }

  const { oldMessages, startIndex } = summarizeCandidateMessages(messages, settings, { startIndex: summarizedMessageCount });
  if (!oldMessages.length) {
    return {
      shouldSummarize: false,
      reason: "no-candidate-messages",
      threshold,
      recentLimit,
      totalMessages,
      splitIndex,
      summarizedMessageCount
    };
  }

  return {
    shouldSummarize: true,
    threshold,
    recentLimit,
    totalMessages,
    splitIndex,
    startIndex,
    summarizedMessageCount,
    oldMessages
  };
}

function withUpdatedStorySummary(contextMemory = {}, storySummary = "", summarizedMessageCount = 0) {
  return {
    ...normalizeContextMemory(contextMemory),
    storySummary: String(storySummary || "").trim(),
    summarizedMessageCount: Math.max(0, Math.floor(Number(summarizedMessageCount) || 0)),
    lastAutoSummaryAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function filterSummaryMessages(messages = []) {
  return (Array.isArray(messages) ? messages : []).filter((message) =>
    message && message.content && !message.error && (message.role === "user" || message.role === "assistant")
  );
}

function summaryErrorText(error) {
  return error?.message || String(error || "") || "summary failed";
}

function canApplyAutoSummary(latestMemory = {}, baseMemory = {}, plan = {}) {
  const latest = normalizeContextMemory(latestMemory);
  const base = normalizeContextMemory(baseMemory);
  const latestBoundary = Math.max(0, Math.floor(Number(latest.summarizedMessageCount) || 0));
  const baseBoundary = Math.max(0, Math.floor(Number(base.summarizedMessageCount) || 0));
  const planStart = Math.max(0, Math.floor(Number(plan.startIndex) || 0));

  if (latest.storySummary !== base.storySummary || latestBoundary !== baseBoundary) {
    return { ok: false, reason: "stale-context-memory" };
  }
  if (latestBoundary > planStart) {
    return { ok: false, reason: "already-advanced" };
  }
  return { ok: true };
}

function applyAutoSummaryMemory(latestMemory = {}, storySummary = "", splitIndex = 0) {
  const latest = normalizeContextMemory(latestMemory);
  const latestBoundary = Math.max(0, Math.floor(Number(latest.summarizedMessageCount) || 0));
  const nextBoundary = Math.max(latestBoundary, Math.max(0, Math.floor(Number(splitIndex) || 0)));
  return withUpdatedStorySummary(latest, storySummary, nextBoundary);
}

function canApplyActSummary(latestMemory = {}, baseMemory = {}) {
  const latest = normalizeContextMemory(latestMemory);
  const base = normalizeContextMemory(baseMemory);
  const latestBoundary = Math.max(0, Math.floor(Number(latest.summarizedMessageCount) || 0));
  const baseBoundary = Math.max(0, Math.floor(Number(base.summarizedMessageCount) || 0));

  if (latest.storySummary !== base.storySummary || latestBoundary !== baseBoundary) {
    return { ok: false, reason: "stale-context-memory" };
  }
  return { ok: true };
}

function appendActSummaryWarning(summaryError = "") {
  const warning = "上下文概要在开启新篇章期间已被更新，已保留最新概要并只追加篇章分割线。";
  return [summaryError, warning].filter(Boolean).join(" ");
}

export async function summarizeMessagesSafely(options = {}, fallbackSummary = "") {
  const fallback = String(fallbackSummary || options.existingSummary || "").trim();
  try {
    const storySummary = await summarizeMessages(options);
    return { storySummary, summarized: true, summaryError: "" };
  } catch (error) {
    return { storySummary: fallback, summarized: false, summaryError: summaryErrorText(error) };
  }
}

export async function advanceChatAct(chat, settings = {}, ctx = {}, options = {}) {
  if (!chat || chat.mode === "group") return { skipped: true, reason: "not-single-chat" };
  const messages = Array.isArray(chat.messages) ? chat.messages : [];
  const splitIndex = messages.length;
  const memory = normalizeContextMemory(chat.contextMemory);
  const startIndex = Math.max(0, Math.min(Number(memory.summarizedMessageCount) || 0, splitIndex));
  const oldMessages = filterSummaryMessages(messages.slice(startIndex, splitIndex));
  let storySummary = memory.storySummary || "";
  let summarized = false;
  let summaryError = "";

  if (oldMessages.length) {
    const summary = await summarizeMessagesSafely({
      existingSummary: memory.storySummary,
      oldMessages,
      nameMap: {},
      settings,
      scopeLabel: `单聊“${chat.title || chat.characterName || "当前聊天"}”`,
      startIndex,
      ctx
    }, memory.storySummary);
    storySummary = summary.storySummary;
    summarized = summary.summarized;
    summaryError = summary.summaryError;
  }

  const divider = createActDividerMessage(options.title);
  const latestChat = await getChat(chat.id, ctx);
  if (!latestChat) throw new Error("当前聊天不存在，无法写入新篇章分割线。");
  const latestMessages = Array.isArray(latestChat.messages) ? latestChat.messages : [];
  const latestMemory = normalizeContextMemory(latestChat.contextMemory);
  const guard = canApplyActSummary(latestMemory, memory);
  const contextMemory = guard.ok
    ? withUpdatedStorySummary(latestMemory, storySummary, splitIndex)
    : latestMemory;
  const finalSummaryError = guard.ok ? summaryError : appendActSummaryWarning(summaryError);
  const updatedChat = {
    ...latestChat,
    messages: [...latestMessages, divider],
    contextMemory
  };
  await writeChat(updatedChat, ctx);
  return {
    skipped: false,
    summarized: guard.ok ? summarized : false,
    summaryError: finalSummaryError,
    storySummary: contextMemory.storySummary || "",
    splitIndex: Math.max(0, Math.floor(Number(contextMemory.summarizedMessageCount) || 0)),
    divider
  };
}

export async function advanceRoomAct(room, members = [], settings = {}, ctx = {}, options = {}) {
  if (!room) return { skipped: true, reason: "not-room" };
  const messages = Array.isArray(room.messages) ? room.messages : [];
  const splitIndex = messages.length;
  const memory = normalizeContextMemory(room.contextMemory);
  const startIndex = Math.max(0, Math.min(Number(memory.summarizedMessageCount) || 0, splitIndex));
  const oldMessages = filterSummaryMessages(messages.slice(startIndex, splitIndex));
  let storySummary = memory.storySummary || "";
  let summarized = false;
  let summaryError = "";

  if (oldMessages.length) {
    const nameMap = Object.fromEntries((members || []).map((member) => [member.id, member.name]));
    const summary = await summarizeMessagesSafely({
      existingSummary: memory.storySummary,
      oldMessages,
      nameMap,
      settings,
      scopeLabel: `房间“${room.name || room.title || "群聊房间"}”`,
      startIndex,
      ctx
    }, memory.storySummary);
    storySummary = summary.storySummary;
    summarized = summary.summarized;
    summaryError = summary.summaryError;
  }

  const divider = createActDividerMessage(options.title);
  const latestRoom = await getRoom(room.id, ctx);
  if (!latestRoom) throw new Error("当前房间不存在，无法写入新篇章分割线。");
  const latestMessages = Array.isArray(latestRoom.messages) ? latestRoom.messages : [];
  const latestMemory = normalizeContextMemory(latestRoom.contextMemory);
  const guard = canApplyActSummary(latestMemory, memory);
  const contextMemory = guard.ok
    ? withUpdatedStorySummary(latestMemory, storySummary, splitIndex)
    : latestMemory;
  const finalSummaryError = guard.ok ? summaryError : appendActSummaryWarning(summaryError);
  const updatedRoom = await writeRoom({
    ...latestRoom,
    messages: [...latestMessages, divider],
    contextMemory
  }, ctx);
  return {
    skipped: false,
    summarized: guard.ok ? summarized : false,
    summaryError: finalSummaryError,
    storySummary: contextMemory.storySummary || "",
    splitIndex: Math.max(0, Math.floor(Number(contextMemory.summarizedMessageCount) || 0)),
    divider,
    room: updatedRoom
  };
}

async function withAutoSummaryLock(key, task) {
  if (autoSummaryLocks.has(key)) return { skipped: true, reason: "in-progress" };
  autoSummaryLocks.add(key);
  try {
    return await task();
  } finally {
    autoSummaryLocks.delete(key);
  }
}

export async function maybeAutoSummarizeChat(chat, settings = {}, ctx = {}) {
  if (!chat || chat.mode === "group") return { skipped: true, reason: "not-single-chat" };
  return withAutoSummaryLock(`chat:${chat.id || "unknown"}`, async () => {
    const memory = normalizeContextMemory(chat.contextMemory);
    const plan = autoSummaryPlan(chat.messages || [], memory, settings);
    if (!plan.shouldSummarize) return { skipped: true, reason: plan.reason, plan };
    const summary = await summarizeMessagesSafely({
      existingSummary: memory.storySummary,
      oldMessages: plan.oldMessages,
      nameMap: {},
      settings,
      scopeLabel: `单聊“${chat.title || chat.characterName || "当前聊天"}”`,
      startIndex: plan.startIndex,
      ctx
    }, memory.storySummary);
    if (!summary.summarized) {
      return { skipped: true, reason: "summary-error", summaryError: summary.summaryError, storySummary: summary.storySummary, plan };
    }
    const latestChat = await getChat(chat.id, ctx);
    if (!latestChat) return { skipped: true, reason: "missing-chat", storySummary: summary.storySummary, plan };
    const latestMemory = normalizeContextMemory(latestChat.contextMemory);
    const guard = canApplyAutoSummary(latestMemory, memory, plan);
    if (!guard.ok) {
      return { skipped: true, reason: guard.reason, storySummary: summary.storySummary, plan };
    }
    const updatedChat = await writeChat({
      ...latestChat,
      contextMemory: applyAutoSummaryMemory(latestMemory, summary.storySummary, plan.splitIndex)
    }, ctx);
    return { skipped: false, storySummary: summary.storySummary, chat: updatedChat, plan };
  });
}

export async function maybeAutoSummarizeRoom(room, members = [], settings = {}, ctx = {}) {
  if (!room) return { skipped: true, reason: "not-room" };
  return withAutoSummaryLock(`room:${room.id || "unknown"}`, async () => {
    const memory = normalizeContextMemory(room.contextMemory);
    const plan = autoSummaryPlan(room.messages || [], memory, settings);
    if (!plan.shouldSummarize) return { skipped: true, reason: plan.reason, plan };
    const nameMap = Object.fromEntries((members || []).map((member) => [member.id, member.name]));
    const summary = await summarizeMessagesSafely({
      existingSummary: memory.storySummary,
      oldMessages: plan.oldMessages,
      nameMap,
      settings,
      scopeLabel: `房间“${room.name || room.title || "群聊房间"}”`,
      startIndex: plan.startIndex,
      ctx
    }, memory.storySummary);
    if (!summary.summarized) {
      return { skipped: true, reason: "summary-error", summaryError: summary.summaryError, storySummary: summary.storySummary, plan };
    }
    const latestRoom = await getRoom(room.id, ctx);
    if (!latestRoom) return { skipped: true, reason: "missing-room", storySummary: summary.storySummary, plan };
    const latestMemory = normalizeContextMemory(latestRoom.contextMemory);
    const guard = canApplyAutoSummary(latestMemory, memory, plan);
    if (!guard.ok) {
      return { skipped: true, reason: guard.reason, storySummary: summary.storySummary, plan };
    }
    const updatedRoom = await writeRoom({
      ...latestRoom,
      contextMemory: applyAutoSummaryMemory(latestMemory, summary.storySummary, plan.splitIndex)
    }, ctx);
    return { skipped: false, storySummary: summary.storySummary, room: updatedRoom, plan };
  });
}

export function runAutoSummaryInBackground(task) {
  Promise.resolve()
    .then(task)
    .catch((error) => {
      console.warn("[hana] auto summary skipped:", error?.message || String(error));
    });
}
