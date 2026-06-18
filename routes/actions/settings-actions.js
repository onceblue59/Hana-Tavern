const { ensureStore, readSettings, writeSettings, readState, resolveSession } = await import("../../lib/store.js");
const { field, hasField } = await import("./utils.js");
const { getChat, writeChat, listChatsForCharacter } = await import("../../lib/chats.js");
const { getRoom, writeRoom, getRoomMembers } = await import("../../lib/rooms.js");
const { buildContextMemoryPatch, normalizeContextMemory, recentMessageLimit } = await import("../../lib/context-memory.js");
const { summarizeCandidateMessages, summarizeMessagesSafely, summaryStatusForMessages, advanceChatAct, advanceRoomAct } = await import("../../lib/context-summary.js");

const MODEL_MODE_PRESETS = {
  strict: { temperature: 0.5, topP: 0.75, frequencyPenalty: 0.1, maxTokens: 700 },
  balanced: { temperature: 0.85, topP: 0.9, frequencyPenalty: 0.2, maxTokens: 900 },
  creative: { temperature: 1.15, topP: 0.95, frequencyPenalty: 0.35, maxTokens: 1200 }
};


function normalizeUiTheme(value, fallback = "amethyst") {
  const normalized = String(value || fallback || "amethyst").trim();
  return ["amethyst", "iceblue", "deepgreen", "ember", "obsidian"].includes(normalized) ? normalized : fallback || "amethyst";
}

function normalizeModePreset(value, fallback = "balanced") {
  const normalized = String(value || fallback || "balanced").trim();
  if (normalized === "wild") return "creative";
  if (["strict", "balanced", "creative", "custom"].includes(normalized)) return normalized;
  return fallback || "balanced";
}

export const actions = new Set([
  "save-settings",
  "save-ui-theme",
  "save-user-profile",
  "save-url-key",
  "test-model",
  "refresh-models",
  "save-context-memory",
  "summarize-context",
  "advance-act"
]);

function resolveContextActionSession(body, state = {}) {
  const explicitRoomId = String(field(body, "roomId") || "").trim();
  if (explicitRoomId) return { type: "room", id: explicitRoomId };

  // In the V2 app shell some older UI paths can leave currentSession stale while
  // the legacy fields already point at the visible room. Context actions must
  // affect the room the user is currently viewing, not a stale previous single chat.
  if (state.activeMode === "group" && state.activeRoomId) {
    return { type: "room", id: state.activeRoomId };
  }

  const explicitChatId = String(field(body, "chatId") || "").trim();
  const session = resolveSession(state);
  if (explicitChatId) {
    return { type: "single", id: state.activeCharacterId || session?.id || "", chatId: explicitChatId };
  }
  return session;
}

async function resolveSingleChatForSummary(body, state, session, ctx) {
  const requestedChatId = String(field(body, "chatId") || session?.chatId || state.activeChatId || "").trim();
  let chat = requestedChatId ? await getChat(requestedChatId, ctx) : null;
  if (!chat && session?.id) {
    chat = (await listChatsForCharacter(session.id, ctx))[0] || null;
  }
  if (!chat || chat.mode === "group") throw new Error("当前聊天不存在，无法生成上下文概要。");
  if (session?.id && chat.characterId && String(chat.characterId) !== String(session.id)) {
    throw new Error("当前聊天与 currentSession 不一致，无法生成上下文概要。");
  }
  return chat;
}

function resolveSubmittedSummaryBoundary(body, baseMemory = {}, splitIndex = 0) {
  const maxBoundary = Math.max(0, Math.floor(Number(splitIndex) || 0));
  const baseBoundary = Math.max(0, Math.min(Math.floor(Number(baseMemory.summarizedMessageCount) || 0), maxBoundary));

  // New V2 UI submits the exact boundary returned by summarize-context. This
  // avoids marking messages that arrived after generation as already summarized.
  // Older clients omit the field, so keep the previous behavior and treat the
  // current old-message split as summarized when the user manually saves.
  if (!hasField(body, "summarizedMessageCount")) {
    return Math.max(baseBoundary, maxBoundary);
  }

  const submitted = Math.floor(Number(field(body, "summarizedMessageCount")) || 0);
  const submittedBoundary = Math.max(0, Math.min(submitted, maxBoundary));
  return Math.max(baseBoundary, submittedBoundary);
}

export async function handleSettingsAction(action, body, ctx = {}) {
  await ensureStore(ctx);


  if (action === "test-model") {
    const settings = await readSettings(ctx);
    const baseUrl = field(body, "baseUrl") || settings.baseUrl;
    const apiKey = field(body, "apiKey") || settings.apiKey;
    if (!baseUrl) throw new Error("请先填写 Base URL 并点击「保存Key」。");
    const testUrl = new URL("models", baseUrl.replace(/\/?$/, "/"));
    const headers = { "content-type": "application/json" };
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;
    const res = await fetch(testUrl, { method: "GET", headers });
    if (!res.ok) {
      const detail = await res.text().catch(() => res.statusText);
      throw new Error(`连接失败 ${res.status}: ${detail.slice(0, 120)}`);
    }
    return { type: "ajax-ok", data: { message: "连接成功。" } };
  }

  if (action === "refresh-models") {
    const settings = await readSettings(ctx);
    const baseUrl = field(body, "baseUrl") || settings.baseUrl;
    const apiKey = field(body, "apiKey") || settings.apiKey;
    if (!baseUrl) throw new Error("请先填写 Base URL 并点击「保存Key」。");
    const listUrl = new URL("models", baseUrl.replace(/\/?$/, "/"));
    const headers = { "content-type": "application/json" };
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;
    const res = await fetch(listUrl, { method: "GET", headers });
    if (!res.ok) {
      const detail = await res.text().catch(() => res.statusText);
      throw new Error(`获取模型列表失败 ${res.status}: ${detail.slice(0, 120)}`);
    }
    const data = await res.json();
    const models = (data.data || data.models || []).map(m => ({
      id: m.id || m.name || String(m),
      name: m.name || m.id || String(m)
    }));
    await writeSettings({
      ...settings,
      baseUrl,
      apiKey: apiKey || settings.apiKey,
      availableModels: models
    }, ctx);
    return { type: "ajax-ok", data: { models, text: `已获取 ${models.length} 个模型。` } };
  }


  if (action === "save-ui-theme") {
    const existing = await readSettings(ctx);
    const uiTheme = normalizeUiTheme(field(body, "uiTheme"), existing.uiTheme || "amethyst");
    await writeSettings({
      ...existing,
      uiTheme
    }, ctx);
    return { type: "ajax-ok", data: { uiTheme, text: "主题设置已保存。" } };
  }

  if (action === "save-settings") {
    const existing = await readSettings(ctx);
    const newApiKey = field(body, "apiKey");
    const streamField = body.streamEnabled;
    const modePreset = hasField(body, "modePreset")
      ? normalizeModePreset(field(body, "modePreset"), existing.modePreset || "balanced")
      : normalizeModePreset(existing.modePreset || "balanced");
    const presetValues = hasField(body, "modePreset") && modePreset !== "custom" ? MODEL_MODE_PRESETS[modePreset] : null;
    await writeSettings({
      ...existing,
      provider: "openai-compatible",
      baseUrl: hasField(body, "baseUrl") ? field(body, "baseUrl") : existing.baseUrl,
      apiKey: newApiKey || existing.apiKey || "",
      model: hasField(body, "model") ? field(body, "model") : existing.model,
      modePreset,
      temperature: presetValues ? presetValues.temperature : (hasField(body, "temperature") ? field(body, "temperature") : existing.temperature),
      topP: presetValues ? presetValues.topP : (hasField(body, "topP") ? field(body, "topP") : existing.topP),
      frequencyPenalty: presetValues ? presetValues.frequencyPenalty : (hasField(body, "frequencyPenalty") ? field(body, "frequencyPenalty") : existing.frequencyPenalty),
      maxTokens: presetValues ? presetValues.maxTokens : (hasField(body, "maxTokens") ? field(body, "maxTokens") : existing.maxTokens),
      memoryLength: field(body, "memoryLength") || existing.memoryLength,
      recentMessageLimit: hasField(body, "recentMessageLimit") ? field(body, "recentMessageLimit") : existing.recentMessageLimit,
      autoSummaryMessageThreshold: hasField(body, "autoSummaryMessageThreshold") ? field(body, "autoSummaryMessageThreshold") : existing.autoSummaryMessageThreshold,
      streamEnabled: hasField(body, "streamEnabled")
        ? (Array.isArray(streamField) ? streamField.includes("1") : streamField === "1")
        : existing.streamEnabled,
      chatFontSize: field(body, "chatFontSize") || existing.chatFontSize,
      chatFontFamily: field(body, "chatFontFamily") || existing.chatFontFamily,
      systemLanguage: hasField(body, "systemLanguage") ? (field(body, "systemLanguage") || "zh-CN") : existing.systemLanguage,
      uiDensity: hasField(body, "uiDensity") ? (field(body, "uiDensity") || existing.uiDensity || "auto") : (existing.uiDensity || "auto"),
      uiTheme: hasField(body, "uiTheme") ? normalizeUiTheme(field(body, "uiTheme"), existing.uiTheme || "amethyst") : (existing.uiTheme || "amethyst"),
      storySummary: hasField(body, "storySummary") ? field(body, "storySummary") : existing.storySummary,
      globalMemory: hasField(body, "globalMemory") ? field(body, "globalMemory") : existing.globalMemory,
      characterMemories: existing.characterMemories || {},
      availableModels: existing.availableModels || []
    }, ctx);
    return { type: "ok", text: "模型设置已保存。" };
  }

  if (action === "save-context-memory") {
    const existing = await readSettings(ctx);
    const state = await readState(ctx);
    const storySummary = field(body, "storySummary");
    const characterId = String(field(body, "characterId") || "").trim();
    const characterMemory = field(body, "characterMemory");
    const session = resolveContextActionSession(body, state);
    if (!session?.type || !session.id) throw new Error("当前会话不存在，无法保存上下文概要。");

    if (session.type === "room") {
      const room = await getRoom(session.id, ctx);
      if (!room) throw new Error("当前房间不存在，无法保存上下文概要。");
      const splitIndex = Math.max(0, (room.messages || []).length - recentMessageLimit(existing));
      const baseMemory = normalizeContextMemory(room.contextMemory);
      const contextMemory = {
        ...buildContextMemoryPatch({ storySummary, characterId, characterMemory }, baseMemory),
        summarizedMessageCount: resolveSubmittedSummaryBoundary(body, baseMemory, splitIndex)
      };
      await writeRoom({ ...room, contextMemory }, ctx);
      return { type: "ok", text: "当前房间上下文概要已保存。" };
    }

    if (session.type === "single") {
      const chat = await resolveSingleChatForSummary(body, state, session, ctx);
      const splitIndex = Math.max(0, (chat.messages || []).length - recentMessageLimit(existing));
      const baseMemory = normalizeContextMemory(chat.contextMemory);
      const contextMemory = {
        ...buildContextMemoryPatch({ storySummary, characterId, characterMemory }, baseMemory),
        summarizedMessageCount: resolveSubmittedSummaryBoundary(body, baseMemory, splitIndex)
      };
      await writeChat({ ...chat, contextMemory }, ctx);
      return { type: "ok", text: "当前聊天上下文概要已保存。" };
    }

    throw new Error("未知会话类型，无法保存上下文概要。");
  }


  if (action === "summarize-context") {
    const settings = await readSettings(ctx);
    const state = await readState(ctx);
    const session = resolveContextActionSession(body, state);
    if (!session?.type || !session.id) throw new Error("当前会话不存在，无法生成上下文概要。");

    if (session.type === "room") {
      const room = await getRoom(session.id, ctx);
      if (!room) throw new Error("当前房间不存在，无法生成上下文概要。");
      const contextMemory = normalizeContextMemory(room.contextMemory);
      const messages = room.messages || [];
      const { oldMessages, recentLimit, totalMessages, splitIndex, startIndex } = summarizeCandidateMessages(messages, settings, {
        startIndex: contextMemory.summarizedMessageCount
      });
      const summaryStatus = summaryStatusForMessages(messages, contextMemory, settings);
      if (!oldMessages.length) {
        return {
          type: "ajax-ok",
          data: {
            storySummary: contextMemory.storySummary || "",
            skipped: true,
            reason: totalMessages <= recentLimit
              ? "当前房间消息数量未超过最近消息窗口，无需压缩。"
              : (startIndex >= splitIndex ? "早期房间消息已经纳入现有故事概要，暂无新的旧消息需要压缩。" : "没有可压缩的旧房间消息。"),
            summaryStatus
          }
        };
      }
      const members = await getRoomMembers(room, ctx);
      const nameMap = Object.fromEntries((members || []).map((member) => [member.id, member.name]));
      const summary = await summarizeMessagesSafely({
        existingSummary: contextMemory.storySummary,
        oldMessages,
        nameMap,
        settings,
        scopeLabel: `房间“${room.name || room.title || "群聊房间"}”`,
        startIndex,
        ctx
      }, contextMemory.storySummary);
      if (!summary.summarized) {
        return {
          type: "ajax-ok",
          data: {
            storySummary: contextMemory.storySummary || "",
            skipped: true,
            reason: `概要生成失败：${summary.summaryError || "模型未返回有效概要"}。已保留原概要。`,
            summaryError: summary.summaryError || "",
            summaryStatus
          }
        };
      }
      return {
        type: "ajax-ok",
        data: {
          storySummary: summary.storySummary,
          startIndex,
          splitIndex,
          summaryStatus: summaryStatusForMessages(messages, contextMemory, settings, { summarizedMessageCount: splitIndex })
        }
      };
    }

    if (session.type === "single") {
      const chat = await resolveSingleChatForSummary(body, state, session, ctx);
      const contextMemory = normalizeContextMemory(chat.contextMemory);
      const messages = chat.messages || [];
      const { oldMessages, recentLimit, totalMessages, splitIndex, startIndex } = summarizeCandidateMessages(messages, settings, {
        startIndex: contextMemory.summarizedMessageCount
      });
      const summaryStatus = summaryStatusForMessages(messages, contextMemory, settings);
      if (!oldMessages.length) {
        return {
          type: "ajax-ok",
          data: {
            storySummary: contextMemory.storySummary || "",
            skipped: true,
            reason: totalMessages <= recentLimit
              ? "当前聊天消息数量未超过最近消息窗口，无需压缩。"
              : (startIndex >= splitIndex ? "早期聊天消息已经纳入现有故事概要，暂无新的旧消息需要压缩。" : "没有可压缩的旧聊天消息。"),
            summaryStatus
          }
        };
      }
      const summary = await summarizeMessagesSafely({
        existingSummary: contextMemory.storySummary,
        oldMessages,
        nameMap: {},
        settings,
        scopeLabel: `单聊“${chat.title || chat.characterName || "当前聊天"}”`,
        startIndex,
        ctx
      }, contextMemory.storySummary);
      if (!summary.summarized) {
        return {
          type: "ajax-ok",
          data: {
            storySummary: contextMemory.storySummary || "",
            skipped: true,
            reason: `概要生成失败：${summary.summaryError || "模型未返回有效概要"}。已保留原概要。`,
            summaryError: summary.summaryError || "",
            summaryStatus
          }
        };
      }
      return {
        type: "ajax-ok",
        data: {
          storySummary: summary.storySummary,
          startIndex,
          splitIndex,
          summaryStatus: summaryStatusForMessages(messages, contextMemory, settings, { summarizedMessageCount: splitIndex })
        }
      };
    }

    throw new Error("未知会话类型，无法生成上下文概要。");
  }


  if (action === "advance-act") {
    const settings = await readSettings(ctx);
    const state = await readState(ctx);
    const session = resolveContextActionSession(body, state);
    if (!session?.type || !session.id) throw new Error("当前会话不存在，无法开启新篇章。");

    const title = field(body, "actTitle") || field(body, "title") || "";

    if (session.type === "room") {
      const room = await getRoom(session.id, ctx);
      if (!room) throw new Error("当前房间不存在，无法开启新篇章。");
      const members = await getRoomMembers(room, ctx);
      const result = await advanceRoomAct(room, members, settings, ctx, { title });
      return {
        type: "ajax-ok",
        data: {
          storySummary: result.storySummary || "",
          summarized: !!result.summarized,
          summaryError: result.summaryError || "",
          summarizedMessageCount: result.splitIndex || 0,
          divider: result.divider || null
        }
      };
    }

    if (session.type === "single") {
      const chat = await resolveSingleChatForSummary(body, state, session, ctx);
      const result = await advanceChatAct(chat, settings, ctx, { title });
      return {
        type: "ajax-ok",
        data: {
          storySummary: result.storySummary || "",
          summarized: !!result.summarized,
          summaryError: result.summaryError || "",
          summarizedMessageCount: result.splitIndex || 0,
          divider: result.divider || null
        }
      };
    }

    throw new Error("未知会话类型，无法开启新篇章。");
  }

  if (action === "save-user-profile") {
    const { paths } = await import("../../lib/store.js");
    const { join } = await import("node:path");
    const { saveAvatarFile } = await import("./utils.js");

    const existing = await readSettings(ctx);
    let next = {
      ...existing,
      userName: field(body, "userName") || "你",
      userPersona: field(body, "userPersona")
    };

    const avatarFile = body.userAvatarFile;
    if (avatarFile && typeof avatarFile.arrayBuffer === "function" && avatarFile.size > 0) {
      const saved = await saveAvatarFile({
        file: avatarFile,
        dir: join(paths(ctx).assets, "user"),
        fallbackName: "avatar.png"
      });
      next = {
        ...next,
        userAvatarPath: `user/${saved.fileName}`,
        userAvatarUpdatedAt: new Date().toISOString()
      };
    }

    await writeSettings(next, ctx);
    return { type: "ok", text: "用户设定已保存。" };
  }

  if (action === "save-url-key") {
    const settings = await readSettings(ctx);
    const newApiKey = field(body, "apiKey");
    await writeSettings({
      ...settings,
      baseUrl: field(body, "baseUrl") || settings.baseUrl,
      apiKey: newApiKey || settings.apiKey
    }, ctx);
    return { type: "ok", text: "URL/Key 已保存。" };
  }

  return null;
}
