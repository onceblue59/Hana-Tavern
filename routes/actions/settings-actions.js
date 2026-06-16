const { ensureStore, readSettings, writeSettings } = await import("../../lib/store.js");
const { field, hasField } = await import("./utils.js");

export const actions = new Set([
  "save-settings",
  "save-user-profile",
  "save-url-key",
  "test-model",
  "refresh-models",
  "save-context-memory"
]);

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

  if (action === "save-settings") {
    const existing = await readSettings(ctx);
    const newApiKey = field(body, "apiKey");
    const streamField = body.streamEnabled;
    await writeSettings({
      ...existing,
      provider: "openai-compatible",
      baseUrl: hasField(body, "baseUrl") ? field(body, "baseUrl") : existing.baseUrl,
      apiKey: newApiKey || existing.apiKey || "",
      model: hasField(body, "model") ? field(body, "model") : existing.model,
      modePreset: field(body, "modePreset") || existing.modePreset || "balanced",
      temperature: hasField(body, "temperature") ? field(body, "temperature") : existing.temperature,
      topP: hasField(body, "topP") ? field(body, "topP") : existing.topP,
      frequencyPenalty: hasField(body, "frequencyPenalty") ? field(body, "frequencyPenalty") : existing.frequencyPenalty,
      maxTokens: hasField(body, "maxTokens") ? field(body, "maxTokens") : existing.maxTokens,
      memoryLength: field(body, "memoryLength") || existing.memoryLength,
      streamEnabled: hasField(body, "streamEnabled")
        ? (Array.isArray(streamField) ? streamField.includes("1") : streamField === "1")
        : existing.streamEnabled,
      chatFontSize: field(body, "chatFontSize") || existing.chatFontSize,
      chatFontFamily: field(body, "chatFontFamily") || existing.chatFontFamily,
      systemLanguage: hasField(body, "systemLanguage") ? (field(body, "systemLanguage") || "zh-CN") : existing.systemLanguage,
      uiDensity: field(body, "uiDensity") || existing.uiDensity || "auto",
      storySummary: hasField(body, "storySummary") ? field(body, "storySummary") : existing.storySummary,
      globalMemory: hasField(body, "globalMemory") ? field(body, "globalMemory") : existing.globalMemory,
      characterMemories: existing.characterMemories || {},
      availableModels: existing.availableModels || []
    }, ctx);
    return { type: "ok", text: "模型设置已保存。" };
  }

  if (action === "save-context-memory") {
    const existing = await readSettings(ctx);
    const characterId = String(field(body, "characterId") || "");
    const characterMemories = { ...(existing.characterMemories || {}) };
    if (characterId) {
      const memory = field(body, "characterMemory");
      if (memory) characterMemories[characterId] = memory;
      else delete characterMemories[characterId];
    }
    await writeSettings({
      ...existing,
      storySummary: field(body, "storySummary"),
      globalMemory: field(body, "globalMemory"),
      characterMemories
    }, ctx);
    return { type: "ok", text: "上下文记忆已保存。" };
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
