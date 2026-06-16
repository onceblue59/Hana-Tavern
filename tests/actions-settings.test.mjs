// Actions: settings-related handlers
// Covers: save-settings preserves omitted fields,
//        save-user-profile, save-url-key

import assert from "node:assert/strict";
import { createTestCtx, readJson } from "./helpers.mjs";
import { handleAction, field } from "../routes/actions/index.js";
import { ensureStore, paths, readSettings, writeSettings, writeState } from "../lib/store.js";
import { createCharacter } from "../lib/characters.js";
import { createChat, getChat } from "../lib/chats.js";

// ── save-settings: omitted fields preserved ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);

  // First save with all fields
  const body1 = {
    action: "save-settings",
    baseUrl: "https://api.test.com/v1/",
    apiKey: "sk-test-123",
    model: "test-model-v1",
    temperature: "0.7",
    maxTokens: "2048",
    streamEnabled: "1",
    systemLanguage: "zh-CN"
  };
  const r1 = await handleAction(body1, ctx);
  assert.equal(r1?.type, "ok");

  const settings1 = await readSettings(ctx);
  assert.equal(settings1.baseUrl, "https://api.test.com/v1/");
  assert.equal(settings1.apiKey, "sk-test-123");
  assert.equal(settings1.temperature, 0.7);

  // Second save with only a few fields — omitted ones must survive
  const body2 = {
    action: "save-settings",
    baseUrl: "https://api.updated.com/v1/",
    apiKey: "sk-updated-456",
    model: "test-model-v2",
    // temperature, maxTokens, streamEnabled, systemLanguage NOT sent
  };
  const r2 = await handleAction(body2, ctx);
  assert.equal(r2?.type, "ok");

  const settings2 = await readSettings(ctx);
  assert.equal(settings2.baseUrl, "https://api.updated.com/v1/");
  assert.equal(settings2.apiKey, "sk-updated-456");
  assert.equal(settings2.model, "test-model-v2");
  assert.equal(settings2.temperature, 0.7, "temperature should preserve old value when not submitted");
  assert.equal(settings2.maxTokens, 2048);
  assert.equal(settings2.streamEnabled, true);

  console.log("  save-settings preserves omitted fields: ok");
}

// ── save-settings: apiKey empty keeps existing ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  await writeSettings({
    baseUrl: "https://api.test.com/",
    apiKey: "sk-existing"
  }, ctx);

  // Save with empty apiKey field — should keep existing
  const body = {
    action: "save-settings",
    baseUrl: "https://api.new.com/",
    apiKey: ""  // form field exists but empty
  };
  await handleAction(body, ctx);
  const settings = await readSettings(ctx);
  assert.equal(settings.apiKey, "sk-existing", "empty apiKey should not overwrite existing");
  assert.equal(settings.baseUrl, "https://api.new.com/", "baseUrl should update");

  console.log("  save-settings empty apiKey keeps existing: ok");
}


// ── save-context-memory: story summary is scoped to active chat ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "记忆角色", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id, activeMode: "single", currentSession: { type: "single", id: character.id } }, ctx);

  await handleAction({
    action: "save-context-memory",
    storySummary: "当前聊天专属概要",
    globalMemory: "全局世界规则",
    characterId: character.id,
    characterMemory: "当前聊天中的角色关系"
  }, ctx);

  const savedChat = await getChat(chat.id, ctx);
  const settings = await readSettings(ctx);
  assert.equal(savedChat.contextMemory.storySummary, "当前聊天专属概要");
  assert.equal(savedChat.contextMemory.characterMemories[character.id], "当前聊天中的角色关系");
  assert.equal(settings.globalMemory, "全局世界规则");
  assert.equal(settings.storySummary, "", "story summary should not be stored globally");

  console.log("  save-context-memory scopes summary to active chat: ok");
}

// ── save-user-profile ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);

  const body = {
    action: "save-user-profile",
    userName: "测试用户",
    userPersona: "某测试环境中的虚拟用户"
  };
  const r = await handleAction(body, ctx);
  assert.equal(r?.type, "ok");
  const settings = await readSettings(ctx);
  assert.equal(settings.userName, "测试用户");
  assert.ok(settings.userPersona.includes("测试环境"));

  console.log("  save-user-profile: ok");
}

// ── save-url-key ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  await writeSettings({ baseUrl: "", apiKey: "" }, ctx);

  const body = {
    action: "save-url-key",
    baseUrl: "https://api.test.com/",
    apiKey: "sk-test-urlkey"
  };
  const r = await handleAction(body, ctx);
  assert.equal(r?.type, "ok");
  const settings = await readSettings(ctx);
  assert.equal(settings.baseUrl, "https://api.test.com/");
  assert.equal(settings.apiKey, "sk-test-urlkey");

  console.log("  save-url-key: ok");
}

console.log("actions-settings tests ok");
