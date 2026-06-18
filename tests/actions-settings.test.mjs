// Actions: settings-related handlers
// Covers: save-settings preserves omitted fields,
//        save-user-profile, save-url-key

import assert from "node:assert/strict";
import { createTestCtx, readJson, withMockFetch } from "./helpers.mjs";
import { handleAction, field } from "../routes/actions/index.js";
import { ensureStore, paths, readSettings, writeSettings, writeState } from "../lib/store.js";
import { createRoom, getRoom, writeRoom } from "../lib/rooms.js";
import { createCharacter } from "../lib/characters.js";
import { createChat, getChat, writeChat } from "../lib/chats.js";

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

// ── save-settings: model presets apply distinct sampling values and custom preserves edits ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);

  await handleAction({
    action: "save-settings",
    modePreset: "creative",
    temperature: "0.1",
    topP: "0.1",
    frequencyPenalty: "0",
    maxTokens: "100"
  }, ctx);
  const creative = await readSettings(ctx);
  assert.equal(creative.modePreset, "creative");
  assert.equal(creative.temperature, 1.15);
  assert.equal(creative.topP, 0.95);
  assert.equal(creative.frequencyPenalty, 0.35);
  assert.equal(creative.maxTokens, 1200);

  await handleAction({
    action: "save-settings",
    modePreset: "custom",
    temperature: "0.66",
    topP: "0.88",
    frequencyPenalty: "0.12",
    maxTokens: "777"
  }, ctx);
  const custom = await readSettings(ctx);
  assert.equal(custom.modePreset, "custom");
  assert.equal(custom.temperature, 0.66);
  assert.equal(custom.topP, 0.88);
  assert.equal(custom.frequencyPenalty, 0.12);
  assert.equal(custom.maxTokens, 777);

  console.log("  save-settings model presets/custom: ok");
}


// ── save-ui-theme: dedicated theme action persists without touching other settings ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  await writeSettings({
    baseUrl: "https://api.theme-test.com/",
    apiKey: "sk-theme-existing",
    model: "theme-model",
    uiTheme: "amethyst"
  }, ctx);

  const result = await handleAction({ action: "save-ui-theme", uiTheme: "iceblue" }, ctx);
  assert.equal(result?.type, "ajax-ok");
  assert.equal(result?.data?.uiTheme, "iceblue");

  const settings = await readSettings(ctx);
  assert.equal(settings.uiTheme, "iceblue");
  assert.equal(settings.apiKey, "sk-theme-existing", "theme action must not clear existing api key");
  assert.equal(settings.model, "theme-model", "theme action must not rewrite model settings");

  console.log("  save-ui-theme persists only theme: ok");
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
    characterId: character.id,
    characterMemory: "当前聊天中的角色关系"
  }, ctx);

  const savedChat = await getChat(chat.id, ctx);
  const settings = await readSettings(ctx);
  assert.equal(savedChat.contextMemory.storySummary, "当前聊天专属概要");
  assert.equal(savedChat.contextMemory.characterMemories[character.id], "当前聊天中的角色关系");
  assert.equal(settings.globalMemory, "", "global long-term memory should no longer be updated from context UI");
  assert.equal(settings.storySummary, "", "story summary should not be stored globally");

  console.log("  save-context-memory scopes summary to active chat: ok");
}


// ── save-context-memory: generated summary boundary is preserved when messages grow ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  await writeSettings({ recentMessageLimit: 4 }, ctx);
  const character = await createCharacter({ name: "边界保存角色", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "旧概要", summarizedMessageCount: 1 },
    messages: [
      { id: "s1", role: "user", content: "已压缩一" },
      { id: "s2", role: "assistant", content: "生成时纳入一" },
      { id: "s3", role: "user", content: "生成时纳入二" },
      { id: "s4", role: "assistant", content: "生成后的新增旧消息，不应被误标" },
      { id: "s5", role: "user", content: "最近一" },
      { id: "s6", role: "assistant", content: "最近二" },
      { id: "s7", role: "user", content: "最近三" },
      { id: "s8", role: "assistant", content: "最近四" }
    ]
  }, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id, activeMode: "single", currentSession: { type: "single", id: character.id } }, ctx);

  await handleAction({
    action: "save-context-memory",
    chatId: chat.id,
    storySummary: "新概要：只覆盖生成时的旧消息",
    summarizedMessageCount: "3"
  }, ctx);

  const savedChat = await getChat(chat.id, ctx);
  assert.equal(savedChat.contextMemory.storySummary, "新概要：只覆盖生成时的旧消息");
  assert.equal(savedChat.contextMemory.summarizedMessageCount, 3, "save must not advance beyond summarize-context splitIndex submitted by the UI");

  console.log("  save-context-memory preserves submitted summary boundary: ok");
}


// ── save-context-memory: explicit roomId wins over stale single currentSession ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  await writeSettings({ recentMessageLimit: 4 }, ctx);
  const singleCharacter = await createCharacter({ name: "单聊角色", prompt: "测试" }, ctx);
  const roomCharacter = await createCharacter({ name: "房间角色", prompt: "测试" }, ctx);
  const chat = await createChat(singleCharacter, ctx);
  const room = await createRoom({ name: "边界房间", memberIds: [roomCharacter.id] }, ctx);
  await writeRoom({
    ...room,
    contextMemory: { storySummary: "旧房间概要", summarizedMessageCount: 0 },
    messages: [
      { id: "r1", role: "user", speakerId: "__user", speakerName: "你", content: "房间旧消息一" },
      { id: "r2", role: "assistant", speakerId: roomCharacter.id, speakerName: roomCharacter.name, content: "房间旧回复二" },
      { id: "r3", role: "user", speakerId: "__user", speakerName: "你", content: "房间最近一" },
      { id: "r4", role: "assistant", speakerId: roomCharacter.id, speakerName: roomCharacter.name, content: "房间最近二" },
      { id: "r5", role: "user", speakerId: "__user", speakerName: "你", content: "房间最近三" },
      { id: "r6", role: "assistant", speakerId: roomCharacter.id, speakerName: roomCharacter.name, content: "房间最近四" }
    ]
  }, ctx);
  await writeState({
    activeCharacterId: singleCharacter.id,
    activeChatId: chat.id,
    activeMode: "single",
    currentSession: { type: "single", id: singleCharacter.id }
  }, ctx);

  await handleAction({
    action: "save-context-memory",
    roomId: room.id,
    storySummary: "新房间概要：显式 roomId 生效",
    summarizedMessageCount: "2"
  }, ctx);

  const savedRoom = await getRoom(room.id, ctx);
  const savedChat = await getChat(chat.id, ctx);
  assert.equal(savedRoom.contextMemory.storySummary, "新房间概要：显式 roomId 生效");
  assert.equal(savedRoom.contextMemory.summarizedMessageCount, 2);
  assert.notEqual(savedChat.contextMemory?.storySummary, "新房间概要：显式 roomId 生效", "stale single session must not receive room memory");

  console.log("  save-context-memory explicit roomId beats stale single session: ok");
}


// ── summarize-context: skipped when there are no old messages outside the recent window ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "概要角色", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  await writeSettings({ recentMessageLimit: 20, baseUrl: "https://api.test/v1/", model: "summary-model" }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "已有概要" },
    messages: [
      { id: "m1", role: "user", content: "刚开始的消息" },
      { id: "m2", role: "assistant", content: "刚开始的回复" }
    ]
  }, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id, activeMode: "single", currentSession: { type: "single", id: character.id } }, ctx);

  const result = await handleAction({ action: "summarize-context", chatId: chat.id, ajax: "1" }, ctx);
  assert.equal(result?.type, "ajax-ok");
  assert.equal(result.data.storySummary, "已有概要");
  assert.equal(result.data.skipped, true);
  assert.ok(result.data.reason.includes("最近消息窗口"));
  assert.equal(result.data.summaryStatus.canSummarize, false);
  assert.equal(result.data.summaryStatus.totalMessages, 2);

  console.log("  summarize-context skips when no old messages: ok");
}

// ── summarize-context: single chat summarizes only messages outside recentMessageLimit ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "单聊角色", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  await writeSettings({
    recentMessageLimit: 4,
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    apiKey: "sk-test"
  }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "旧概要：两人正在调查酒馆。" },
    messages: [
      { id: "m1", role: "user", content: "旧消息：用户发现地下室钥匙。" },
      { id: "m2", role: "user", speakerId: "__narration", speakerName: "旁白", kind: "narration", content: "旁白：钥匙其实藏着血迹。" },
      { id: "m3", role: "assistant", content: "旧回复：角色答应保密。" },
      { id: "m4", role: "user", content: "最近消息：不要进入概要。" },
      { id: "m5", role: "assistant", content: "最近回复：也不要进入概要。" },
      { id: "m6", role: "user", content: "最近消息二：不要进入概要。" },
      { id: "m7", role: "assistant", content: "最近回复二：不要进入概要。" }
    ]
  }, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id, activeMode: "single", currentSession: { type: "single", id: character.id } }, ctx);

  await withMockFetch(async (url, options) => {
    assert.equal(String(url), "https://api.test/v1/chat/completions");
    const body = JSON.parse(options.body);
    const prompt = body.messages[1].content;
    assert.ok(prompt.includes("旧概要：两人正在调查酒馆。"));
    assert.ok(prompt.includes("旧消息：用户发现地下室钥匙。"));
    assert.ok(prompt.includes("旁白"));
    assert.ok(prompt.includes("高优先级"));
    assert.ok(prompt.includes("钥匙其实藏着血迹"));
    assert.ok(!prompt.includes("最近消息：不要进入概要。"));
    assert.ok(!prompt.includes("最近回复：也不要进入概要。"));
    return new Response(JSON.stringify({ choices: [{ message: { content: "新概要：用户发现带血钥匙，角色答应保密。" } }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "summarize-context", chatId: chat.id, ajax: "1" }, ctx);
    assert.equal(result?.type, "ajax-ok");
    assert.equal(result.data.storySummary, "新概要：用户发现带血钥匙，角色答应保密。");
    assert.equal(result.data.summaryStatus.summarizedMessageCount, 3);
    assert.equal(result.data.summaryStatus.updateMessageCount, 0);
    assert.equal(result.data.summaryStatus.canSummarize, false);
  });

  const savedChat = await getChat(chat.id, ctx);
  assert.equal(savedChat.contextMemory.storySummary, "旧概要：两人正在调查酒馆。", "summarize-context should not auto-save");

  console.log("  summarize-context single chat uses old messages only: ok");
}


// ── summarize-context: single chat starts after already summarized boundary ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "边界角色", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  await writeSettings({
    recentMessageLimit: 4,
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    apiKey: "sk-test"
  }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "已有概要：前两条已经压缩。", summarizedMessageCount: 2 },
    messages: [
      { id: "b1", role: "user", content: "已压缩旧消息：不要再次进入概要。" },
      { id: "b2", role: "assistant", content: "已压缩旧回复：不要再次进入概要。" },
      { id: "b3", role: "user", content: "新增旧消息：这次应该进入概要。" },
      { id: "b4", role: "assistant", content: "最近一：不要进入概要。" },
      { id: "b5", role: "user", content: "最近二：不要进入概要。" },
      { id: "b6", role: "assistant", content: "最近三：不要进入概要。" },
      { id: "b7", role: "user", content: "最近四：不要进入概要。" }
    ]
  }, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id, activeMode: "single", currentSession: { type: "single", id: character.id } }, ctx);

  await withMockFetch(async (url, options) => {
    const body = JSON.parse(options.body);
    const prompt = body.messages[1].content;
    assert.ok(prompt.includes("已有概要：前两条已经压缩。"));
    assert.ok(prompt.includes("新增旧消息：这次应该进入概要。"));
    assert.ok(!prompt.includes("已压缩旧消息：不要再次进入概要。"));
    assert.ok(!prompt.includes("已压缩旧回复：不要再次进入概要。"));
    assert.ok(!prompt.includes("最近一：不要进入概要。"));
    return new Response(JSON.stringify({ choices: [{ message: { content: "新概要：只合并新增旧消息。" } }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "summarize-context", chatId: chat.id, ajax: "1" }, ctx);
    assert.equal(result?.type, "ajax-ok");
    assert.equal(result.data.storySummary, "新概要：只合并新增旧消息。");
    assert.equal(result.data.startIndex, 2);
    assert.equal(result.data.splitIndex, 3);
    assert.equal(result.data.summaryStatus.summarizedMessageCount, 3);
    assert.equal(result.data.summaryStatus.updateMessageCount, 0);
  });

  console.log("  summarize-context single chat skips already summarized messages: ok");
}


// ── summarize-context: empty model response returns ajax-ok and keeps existing summary ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "空概要单聊", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  await writeSettings({ recentMessageLimit: 4, baseUrl: "https://api.test/v1/", model: "summary-model" }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "已有概要：不要被清空。" },
    messages: [
      { id: "e1", role: "user", content: "旧消息一" },
      { id: "e2", role: "assistant", content: "旧回复一" },
      { id: "e3", role: "user", content: "最近一" },
      { id: "e4", role: "assistant", content: "最近二" },
      { id: "e5", role: "user", content: "最近三" },
      { id: "e6", role: "assistant", content: "最近四" }
    ]
  }, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id, activeMode: "single", currentSession: { type: "single", id: character.id } }, ctx);

  await withMockFetch(async () => {
    return new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "stop" }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "summarize-context", chatId: chat.id, ajax: "1" }, ctx);
    assert.equal(result?.type, "ajax-ok");
    assert.equal(result.data.storySummary, "已有概要：不要被清空。");
    assert.equal(result.data.skipped, true);
    assert.ok(result.data.summaryError.includes("模型返回为空"));
    assert.ok(result.data.reason.includes("已保留原概要"));
  });

  const savedChat = await getChat(chat.id, ctx);
  assert.equal(savedChat.contextMemory.storySummary, "已有概要：不要被清空。", "summarize-context failure must not auto-save");
  console.log("  summarize-context empty single summary keeps existing text: ok");
}

// ── summarize-context: room summary uses currentSession room and room.contextMemory ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "琉璃川", prompt: "测试" }, ctx);
  const charB = await createCharacter({ name: "莫宁", prompt: "测试" }, ctx);
  await writeSettings({ recentMessageLimit: 4, baseUrl: "https://api.test/v1/", model: "summary-model" }, ctx);
  const created = await handleAction({ action: "create-room", memberIds: JSON.stringify([charA.id, charB.id]), title: "黑猫酒馆", ajax: "1" }, ctx);
  const room = created.data.room;
  await writeRoom({
    ...room,
    contextMemory: { storySummary: "旧房间概要：众人在酒馆集合。" },
    messages: [
      { id: "r1", role: "user", speakerId: "__narration", speakerName: "旁白", kind: "narration", content: "旁白：琉璃川偷偷藏起信件。" },
      { id: "r2", role: "assistant", speakerId: charA.id, speakerName: "琉璃川", content: "最近发言：不应被压缩。" },
      { id: "r3", role: "user", speakerId: "__user", speakerName: "你", content: "最近用户发言：不应被压缩。" },
      { id: "r4", role: "assistant", speakerId: charB.id, speakerName: "莫宁", content: "最近莫宁发言：不应被压缩。" },
      { id: "r5", role: "assistant", speakerId: charA.id, speakerName: "琉璃川", content: "最近琉璃川发言：不应被压缩。" }
    ]
  }, ctx);
  await writeState({ activeMode: "group", activeRoomId: room.id, currentSession: { type: "room", id: room.id } }, ctx);

  await withMockFetch(async (url, options) => {
    const body = JSON.parse(options.body);
    const prompt = body.messages[1].content;
    assert.ok(prompt.includes("房间“黑猫酒馆”"));
    assert.ok(prompt.includes("旧房间概要：众人在酒馆集合。"));
    assert.ok(prompt.includes("旁白：琉璃川偷偷藏起信件。"));
    assert.ok(!prompt.includes("最近发言：不应被压缩。"));
    return new Response(JSON.stringify({ choices: [{ message: { content: "房间概要：琉璃川在酒馆暗中藏起信件。" } }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "summarize-context", ajax: "1" }, ctx);
    assert.equal(result?.type, "ajax-ok");
    assert.equal(result.data.storySummary, "房间概要：琉璃川在酒馆暗中藏起信件。");
    assert.equal(result.data.summaryStatus.summarizedMessageCount, 1);
    assert.equal(result.data.summaryStatus.updateMessageCount, 0);
    assert.equal(result.data.summaryStatus.canSummarize, false);
  });

  const savedRoom = await getRoom(room.id, ctx);
  assert.equal(savedRoom.contextMemory.storySummary, "旧房间概要：众人在酒馆集合。", "summarize-context should not auto-save room summary");

  console.log("  summarize-context room uses currentSession and room memory: ok");
}


// ── summarize-context: room summary starts after already summarized boundary ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "房间A", prompt: "测试" }, ctx);
  const charB = await createCharacter({ name: "房间B", prompt: "测试" }, ctx);
  await writeSettings({ recentMessageLimit: 3, baseUrl: "https://api.test/v1/", model: "summary-model" }, ctx);
  const created = await handleAction({ action: "create-room", memberIds: JSON.stringify([charA.id, charB.id]), title: "边界房间", ajax: "1" }, ctx);
  const room = created.data.room;
  await writeRoom({
    ...room,
    contextMemory: { storySummary: "房间已有概要：第一条已压缩。", summarizedMessageCount: 1 },
    messages: [
      { id: "br1", role: "assistant", speakerId: charA.id, speakerName: "房间A", content: "房间已压缩消息：不要再次进入概要。" },
      { id: "br2", role: "assistant", speakerId: charB.id, speakerName: "房间B", content: "房间新增旧消息：应该进入概要。" },
      { id: "br3", role: "user", speakerId: "__user", speakerName: "你", content: "房间新增旧用户消息：应该进入概要。" },
      { id: "br4", role: "assistant", speakerId: charA.id, speakerName: "房间A", content: "房间最近一：不要进入概要。" },
      { id: "br5", role: "assistant", speakerId: charB.id, speakerName: "房间B", content: "房间最近二：不要进入概要。" },
      { id: "br6", role: "user", speakerId: "__user", speakerName: "你", content: "房间最近三：不要进入概要。" },
      { id: "br7", role: "assistant", speakerId: charA.id, speakerName: "房间A", content: "房间最近四：不要进入概要。" }
    ]
  }, ctx);
  await writeState({ activeMode: "group", activeRoomId: room.id, currentSession: { type: "room", id: room.id } }, ctx);

  await withMockFetch(async (url, options) => {
    const body = JSON.parse(options.body);
    const prompt = body.messages[1].content;
    assert.ok(prompt.includes("房间已有概要：第一条已压缩。"));
    assert.ok(prompt.includes("房间新增旧消息：应该进入概要。"));
    assert.ok(prompt.includes("房间新增旧用户消息：应该进入概要。"));
    assert.ok(!prompt.includes("房间已压缩消息：不要再次进入概要。"));
    assert.ok(!prompt.includes("房间最近一：不要进入概要。"));
    return new Response(JSON.stringify({ choices: [{ message: { content: "房间新概要：只合并新增旧消息。" } }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "summarize-context", roomId: room.id, ajax: "1" }, ctx);
    assert.equal(result?.type, "ajax-ok");
    assert.equal(result.data.storySummary, "房间新概要：只合并新增旧消息。");
    assert.equal(result.data.startIndex, 1);
    assert.equal(result.data.splitIndex, 3);
    assert.equal(result.data.summaryStatus.summarizedMessageCount, 3);
    assert.equal(result.data.summaryStatus.updateMessageCount, 0);
  });

  console.log("  summarize-context room skips already summarized messages: ok");
}


// ── summarize-context: empty room model response returns ajax-ok and keeps existing summary ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "空房A", prompt: "测试" }, ctx);
  const charB = await createCharacter({ name: "空房B", prompt: "测试" }, ctx);
  await writeSettings({ recentMessageLimit: 4, baseUrl: "https://api.test/v1/", model: "summary-model" }, ctx);
  const created = await handleAction({ action: "create-room", memberIds: JSON.stringify([charA.id, charB.id]), title: "空概要房间", ajax: "1" }, ctx);
  const room = created.data.room;
  await writeRoom({
    ...room,
    contextMemory: { storySummary: "旧房间概要：不要被清空。" },
    messages: [
      { id: "er1", role: "user", speakerId: "__user", speakerName: "你", content: "房间旧消息一" },
      { id: "er2", role: "assistant", speakerId: charA.id, speakerName: "空房A", content: "房间旧回复一" },
      { id: "er3", role: "assistant", speakerId: charB.id, speakerName: "空房B", content: "最近一" },
      { id: "er4", role: "user", speakerId: "__user", speakerName: "你", content: "最近二" },
      { id: "er5", role: "assistant", speakerId: charA.id, speakerName: "空房A", content: "最近三" },
      { id: "er6", role: "assistant", speakerId: charB.id, speakerName: "空房B", content: "最近四" }
    ]
  }, ctx);
  await writeState({ activeMode: "group", activeRoomId: room.id, currentSession: { type: "room", id: room.id } }, ctx);

  await withMockFetch(async () => {
    return new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "stop" }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "summarize-context", roomId: room.id, ajax: "1" }, ctx);
    assert.equal(result?.type, "ajax-ok");
    assert.equal(result.data.storySummary, "旧房间概要：不要被清空。");
    assert.equal(result.data.skipped, true);
    assert.ok(result.data.summaryError.includes("模型返回为空"));
  });

  const savedRoom = await getRoom(room.id, ctx);
  assert.equal(savedRoom.contextMemory.storySummary, "旧房间概要：不要被清空。", "room summarize-context failure must not auto-save");
  console.log("  summarize-context empty room summary keeps existing text: ok");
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
