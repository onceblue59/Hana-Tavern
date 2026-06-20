// reply-service.js — extracted from routes/ui.js and lib/llm.js
// Single entry point for reply generation. Unifies the two code paths:
//   1. callModelAPI (direct HTTP API)
//   2. generateReply + sampleText (Hana built-in)
// All reply-generating actions (send-message, regenerate-last, edit-message, etc.)
// go through this module.

import { buildSystemPrompt } from "./llm.js";
import { appendMessage, writeChat } from "./chats.js";
import { readSettings, readState, writeState, setSessionUpdate } from "./store.js";
import { ApiError } from "./errors.js";
import { applyRegexRules, buildDialogueRulesPrompt } from "./rules.js";
import { buildRoomReplyMessagesFromHistory } from "./room-prompt.js";
import { selectRecentMessages, settingsWithContextMemory } from "./context-memory.js";
import { buildWorldBookPrompt, resolveWorldBookActivationForPrompt } from "./world-book.js";

// ── Direct HTTP API call ──

export async function callModelAPI(messages, settings) {
  if (!settings.baseUrl || !settings.model) {
    throw new ApiError("Model is not configured. Please set Base URL and Model.", 422);
  }
  const url = new URL("chat/completions", settings.baseUrl.replace(/\/?$/, "/"));
  const headers = { "content-type": "application/json" };
  if (settings.apiKey) {
    headers.authorization = `Bearer ${settings.apiKey}`;
  }
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: settings.model,
        messages,
        temperature: settings.temperature ?? 0.85,
        top_p: settings.topP ?? 0.9,
        frequency_penalty: settings.frequencyPenalty ?? 0.2,
        max_tokens: settings.maxTokens ?? 900,
        stream: false
      })
    });
  } catch (error) {
    throw new ApiError(error?.message || String(error), 502);
  }
  const text = await response.text();
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
  if (!response.ok) {
    const detail = payload?.error?.message || payload?.message || text || response.statusText;
    throw new ApiError(`模型请求失败 ${response.status}: ${detail}`, 502);
  }
  const content = payload?.choices?.[0]?.message?.content || payload?.choices?.[0]?.text;
  const finishReason = payload?.choices?.[0]?.finish_reason;
  if (!content || !String(content).trim()) {
    const reason = finishReason === "content_filter" ? "内容被安全过滤(content_filter)" : "模型返回为空";
    throw new ApiError(reason, 502);
  }
  return String(content).trim();
}

export async function streamModelAPI(messages, settings, { onDelta, signal } = {}) {
  if (!settings.baseUrl || !settings.model) {
    throw new ApiError("Model is not configured. Please set Base URL and Model.", 422);
  }
  const url = new URL("chat/completions", settings.baseUrl.replace(/\/?$/, "/"));
  const headers = { "content-type": "application/json" };
  if (settings.apiKey) {
    headers.authorization = `Bearer ${settings.apiKey}`;
  }
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      signal,
      body: JSON.stringify({
        model: settings.model,
        messages,
        temperature: settings.temperature ?? 0.85,
        top_p: settings.topP ?? 0.9,
        frequency_penalty: settings.frequencyPenalty ?? 0.2,
        max_tokens: settings.maxTokens ?? 900,
        stream: true
      })
    });
  } catch (error) {
    throw new ApiError(error?.message || String(error), 502);
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new ApiError(`模型请求失败 ${response.status}: ${detail.slice(0, 500)}`, 502);
  }
  if (!response.body) {
    throw new ApiError("Streaming response body is not readable.", 502);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";

  const handlePacket = (packet) => {
    const lines = packet.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let payload = null;
      try { payload = JSON.parse(data); } catch { continue; }
      const choice = payload?.choices?.[0] || {};
      const delta = choice.delta?.content ?? choice.message?.content ?? choice.text ?? "";
      if (!delta) continue;
      full += delta;
      onDelta?.(String(delta));
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const packets = buffer.split(/\r?\n\r?\n/);
    buffer = packets.pop() || "";
    for (const packet of packets) handlePacket(packet);
  }
  buffer += decoder.decode();
  if (buffer.trim()) handlePacket(buffer);

  const text = full.trim();
  if (!text) throw new ApiError("Model returned empty content.", 502);
  return text;
}

// ── System prompt building (pure) ──

export function buildReplyMessages(character, chat, settings = {}, options = {}) {
  if (chat?.mode === "group") return buildGroupReplyMessages(character, chat, settings, options);
  const promptSettings = settingsWithContextMemory(settings, chat?.contextMemory);
  const userName = promptSettings.userName || "用户";
  const worldBookPrompt = promptSettings.worldBookPrompt || buildWorldBookPrompt(promptSettings.activeWorldBookEntries, { books: promptSettings.worldBookBooks });
  const dialogueRulesPrompt = buildDialogueRulesPrompt(promptSettings.dialogueRules);
  const systemParts = [
    dialogueRulesPrompt,
    buildSystemPrompt(character, promptSettings),
    worldBookPrompt,
    dialogueRulesPrompt
  ].filter(Boolean);
  if (promptSettings.userPersona) {
    systemParts.push(`用户设定\n名称: ${userName}\n基础设定: ${promptSettings.userPersona}`);
  }
  const messages = [{ role: "system", content: systemParts.join("\n\n") }];
  for (const msg of recentChatMessages(chat.messages || [], promptSettings)) {
    messages.push({ role: msg.role, content: msg.content });
  }
  return messages;
}

// Build messages up to (but not including) a given index — used by regenerate-last
export function buildReplyMessagesUpTo(character, chat, settings = {}, upToIndex) {
  if (chat?.mode === "group") {
    return buildGroupReplyMessages(character, { ...chat, messages: (chat.messages || []).slice(0, upToIndex) }, settings, {});
  }
  const promptSettings = settingsWithContextMemory(settings, chat?.contextMemory);
  const userName = promptSettings.userName || "用户";
  const worldBookPrompt = promptSettings.worldBookPrompt || buildWorldBookPrompt(promptSettings.activeWorldBookEntries, { books: promptSettings.worldBookBooks });
  const dialogueRulesPrompt = buildDialogueRulesPrompt(promptSettings.dialogueRules);
  const systemParts = [
    dialogueRulesPrompt,
    buildSystemPrompt(character, promptSettings),
    worldBookPrompt,
    dialogueRulesPrompt
  ].filter(Boolean);
  if (promptSettings.userPersona) {
    systemParts.push(`用户设定\n名称: ${userName}\n基础设定: ${promptSettings.userPersona}`);
  }
  const messages = [{ role: "system", content: systemParts.join("\n\n") }];
  for (const msg of recentChatMessages(chat.messages || [], promptSettings, upToIndex)) {
    messages.push({ role: msg.role, content: msg.content });
  }
  return messages;
}

// ── Main reply pipeline (stateful — appends + saves) ──

function queueAutoSummaryChat(chat, settings, ctx) {
  import("./context-summary.js")
    .then(({ runAutoSummaryInBackground, maybeAutoSummarizeChat }) => {
      runAutoSummaryInBackground(() => maybeAutoSummarizeChat(chat, settings, ctx));
    })
    .catch((error) => {
      console.warn("[hana] auto summary helper unavailable:", error?.message || String(error));
    });
}

async function settingsWithActiveWorldBookEntries({ character, chat, settings = {}, ctx = {}, room = null, members = [], history = null } = {}) {
  if (!ctx || !ctx.dataDir && !ctx.pluginDir) return settings;
  const activation = await resolveWorldBookActivationForPrompt({
    ctx,
    settings,
    chat,
    room,
    character,
    roomMembers: members,
    history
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


export async function generateReply({ character, chat, settings, ctx, sampleText, room, members }) {
  const promptSettings = await settingsWithActiveWorldBookEntries({ character, chat, settings, ctx, room, members });
  // Route A: sampleText (Hana built-in model)
  if (sampleText) {
    const { buildSystemPrompt: _bsp } = await import("./llm.js");
    const prompt = chat?.mode === "group"
      ? buildGroupFallbackPrompt(character, chat, promptSettings, { room, members })
      : buildFallbackPrompt(character, chat, promptSettings);
    const reply = await sampleText(prompt, {
      model: promptSettings.model || undefined,
      temperature: promptSettings.temperature,
      topP: promptSettings.topP,
      frequencyPenalty: promptSettings.frequencyPenalty,
      maxTokens: promptSettings.maxTokens
    });
    const text = String(reply || "").trim();
    if (!text) throw new ApiError("Model returned empty content.", 502);
    return text;
  }

  // Route B: direct HTTP API call
  const messages = buildReplyMessages(character, chat, promptSettings, { room, members });
  return callModelAPI(messages, settings);
}

export async function generateAndAppendReply({ character, chat, settings, ctx, sampleText, room, members }) {
  try {
    const rawReply = await generateReply({ character, chat, settings, ctx, sampleText, room, members });
    const reply = applyRegexRules(settings.regexRules, rawReply, "ai");
    const extra = chat?.mode === "group" ? { speakerId: character.id, speakerName: character.name } : {};
    const updatedChat = await appendMessage(chat, "assistant", reply, ctx, extra);
    queueAutoSummaryChat(updatedChat, settings, ctx);

    const state = await readState(ctx);
    const isGroupChat = chat?.mode === "group" && chat.roomId;
    await writeState({
      ...state,
      ...setSessionUpdate(
        isGroupChat ? { type: "room", id: chat.roomId } : { type: "single", id: character.id },
        { chatId: updatedChat.id }
      ),
      nextSpeakerId: null
    }, ctx);

    return { chat: updatedChat, reply, error: null };
  } catch (error) {
    const errText = error?.message || String(error);
    const errStatus = error?.status;
    const extra = chat?.mode === "group" ? { speakerId: character.id, speakerName: character.name, error: true } : { error: true };
    const updatedChat = await appendMessage(chat, "assistant", errText, ctx, extra);

    const state = await readState(ctx);
    const isGroupChat = chat?.mode === "group" && chat.roomId;
    await writeState({
      ...state,
      ...setSessionUpdate(
        isGroupChat ? { type: "room", id: chat.roomId } : { type: "single", id: character.id },
        { chatId: updatedChat.id }
      ),
      nextSpeakerId: null
    }, ctx);

    return { chat: updatedChat, reply: errText, error: errText, errorStatus: errStatus };
  }
}

export async function streamAndAppendReply({ character, chat, settings, ctx, onDelta, signal, room, members }) {
  try {
    const promptSettings = await settingsWithActiveWorldBookEntries({ character, chat, settings, ctx, room, members });
    const messages = buildReplyMessages(character, chat, promptSettings, { room, members });
    const rawReply = await streamModelAPI(messages, settings, { onDelta, signal });
    const reply = applyRegexRules(settings.regexRules, rawReply, "ai");
    const extra = chat?.mode === "group" ? { speakerId: character.id, speakerName: character.name } : {};
    const updatedChat = await appendMessage(chat, "assistant", reply, ctx, extra);
    queueAutoSummaryChat(updatedChat, settings, ctx);

    const state = await readState(ctx);
    const isGroupChat = chat?.mode === "group" && chat.roomId;
    await writeState({
      ...state,
      ...setSessionUpdate(
        isGroupChat ? { type: "room", id: chat.roomId } : { type: "single", id: character.id },
        { chatId: updatedChat.id }
      ),
      nextSpeakerId: null
    }, ctx);

    const lastMsg = updatedChat.messages[updatedChat.messages.length - 1];
    return { chat: updatedChat, reply, lastMsg, error: null };
  } catch (error) {
    const errText = error?.message || String(error);
    const errStatus = error?.status;
    const extra = chat?.mode === "group" ? { speakerId: character.id, speakerName: character.name, error: true } : { error: true };
    const updatedChat = await appendMessage(chat, "assistant", errText, ctx, extra);

    const state = await readState(ctx);
    const isGroupChat = chat?.mode === "group" && chat.roomId;
    await writeState({
      ...state,
      ...setSessionUpdate(
        isGroupChat ? { type: "room", id: chat.roomId } : { type: "single", id: character.id },
        { chatId: updatedChat.id }
      ),
      nextSpeakerId: null
    }, ctx);

    const lastMsg = updatedChat.messages[updatedChat.messages.length - 1];
    return { chat: updatedChat, reply: errText, lastMsg, error: errText, errorStatus: errStatus };
  }
}

// Regenerate: replaces the last assistant message in-place
export async function regenerateLastReply({ character, chat, settings, ctx, sampleText }) {
  const messages = [...(chat.messages || [])];
  let lastIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "assistant") { lastIdx = i; break; }
  }
  if (lastIdx < 0) throw new ApiError("没有可重新生成的回复。", 422);

  const lastMsg = messages[lastIdx];
  // Migrate old format
  if (!lastMsg.allVersions || !Array.isArray(lastMsg.allVersions)) {
    lastMsg.allVersions = [...(lastMsg.versions || []), lastMsg.content];
    lastMsg.currentVersion = lastMsg.allVersions.length - 1;
  }
  delete lastMsg.error;

  try {
    const promptSettings = await settingsWithActiveWorldBookEntries({
      character,
      chat,
      settings,
      ctx,
      history: (chat.messages || []).slice(0, lastIdx)
    });
    const apiMessages = buildReplyMessagesUpTo(character, chat, promptSettings, lastIdx);
    const rawReply = await callModelAPI(apiMessages, settings);
    const reply = applyRegexRules(settings.regexRules, rawReply, "ai");
    lastMsg.content = reply;
    lastMsg.allVersions.push(reply);
    lastMsg.currentVersion = lastMsg.allVersions.length - 1;
    lastMsg.updatedAt = new Date().toISOString();
    chat.messages = messages;
    await writeChat(chat, ctx);

    const state = await readState(ctx);
    await writeState({
      ...state,
      ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id })
    }, ctx);

    return { chat, reply, lastMsg, error: null };
  } catch (error) {
    const errContent = error?.message || String(error);
    const errStatus = error?.status;
    lastMsg.content = errContent;
    lastMsg.error = true;
    lastMsg.updatedAt = new Date().toISOString();
    chat.messages = messages;
    await writeChat(chat, ctx);

    const state = await readState(ctx);
    await writeState({
      ...state,
      ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id })
    }, ctx);

    return { chat, reply: errContent, lastMsg, error: errContent, errorStatus: errStatus };
  }
}

// ── Fallback prompt builder (for sampleText path) ──

function buildFallbackPrompt(character, chat, settings = {}) {
  const promptSettings = settingsWithContextMemory(settings, chat?.contextMemory);
  const worldBookPrompt = promptSettings.worldBookPrompt || buildWorldBookPrompt(promptSettings.activeWorldBookEntries, { books: promptSettings.worldBookBooks });
  const userName = promptSettings.userName || "用户";
  const dialogueRulesPrompt = buildDialogueRulesPrompt(promptSettings.dialogueRules);
  const parts = [
    dialogueRulesPrompt,
    buildSystemPrompt(character, promptSettings),
    worldBookPrompt,
    dialogueRulesPrompt,
    promptSettings.userPersona ? `用户设定\n名称: ${userName}\n基础设定: ${promptSettings.userPersona}` : ""
  ].filter(Boolean);
  for (const msg of recentChatMessages(chat.messages || [], promptSettings)) {
    const speaker = msg.role === "user" ? userName : character.name;
    parts.push(`${speaker}: ${msg.content}`);
  }
  parts.push(`${character.name}:`);
  return parts.join("\n\n");
}

function buildGroupReplyMessages(character, chat, settings = {}, options = {}) {
  const room = options.room || {};
  const promptSettings = settingsWithContextMemory(settings, chat?.contextMemory || room.contextMemory);
  const roomForPrompt = {
    ...room,
    name: room.name || room.title || chat.characterName || "群聊"
  };
  return buildRoomReplyMessagesFromHistory(chat.messages || [], character, options.members || [], promptSettings, {
    room: roomForPrompt,
    roomName: roomForPrompt.name
  });
}

function buildGroupFallbackPrompt(character, chat, settings = {}, options = {}) {
  const messages = buildGroupReplyMessages(character, chat, settings, options);
  return messages.map((message) => message.content).join("\n\n");
}

function recentChatMessages(messages = [], settings = {}, endIndex = messages.length) {
  return selectRecentMessages(messages, settings, endIndex);
}
