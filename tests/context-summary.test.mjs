import assert from "node:assert/strict";
import { createTestCtx, withMockFetch } from "./helpers.mjs";
import { ensureStore, writeSettings, readSettings } from "../lib/store.js";
import { createCharacter } from "../lib/characters.js";
import { createChat, getChat, writeChat } from "../lib/chats.js";
import { createRoom, getRoomMembers, getRoom, writeRoom } from "../lib/rooms.js";
import { autoSummaryPlan, buildSummaryPrompt, maybeAutoSummarizeChat, maybeAutoSummarizeRoom } from "../lib/context-summary.js";

function makeMessages(count, prefix = "消息") {
  return Array.from({ length: count }, (_, index) => ({
    id: `m${index + 1}`,
    role: index % 2 ? "assistant" : "user",
    content: `${prefix}${index + 1}`,
    speakerId: index % 2 ? "char-a" : "__user",
    speakerName: index % 2 ? "角色A" : "你"
  }));
}


// ── buildSummaryPrompt: uses Tavern-oriented state-record guidance and preserves speaker names ──
{
  const prompt = buildSummaryPrompt({
    existingSummary: "旧概要：星殇和琉璃川在黑猫酒馆调查失踪信件。",
    oldMessages: [
      { id: "p1", role: "user", speakerId: "__user", speakerName: "星殇", content: "我答应帮你找那封信。" },
      { id: "p2", role: "assistant", speakerId: "char-a", speakerName: "琉璃川", content: "琉璃川把铜钥匙交给星殇，提醒他不要告诉莫宁。" },
      { id: "p3", role: "assistant", speakerId: "char-b", speakerName: "莫宁", content: "莫宁怀疑两人在隐瞒什么。" },
      { id: "p4", role: "user", speakerId: "__narration", speakerName: "旁白", kind: "act-divider", content: "—— 以上为夜半调查 ——" }
    ],
    nameMap: { "char-a": "琉璃川", "char-b": "莫宁" },
    settings: { userName: "星殇" },
    scopeLabel: "房间“黑猫酒馆”",
    startIndex: 12
  });

  assert.ok(prompt.includes("剧情状态记录"));
  assert.ok(prompt.includes("当前局势"));
  assert.ok(prompt.includes("场景锚点"));
  assert.ok(prompt.includes("未完成事项"));
  assert.ok(prompt.includes("情绪张力"));
  assert.ok(prompt.includes("房间/多人上下文：保留 speakerName"));
  assert.ok(prompt.includes("不要猜测最近消息"));
  assert.ok(prompt.includes("旧 storySummary"));
  assert.ok(prompt.includes("旧概要：星殇和琉璃川在黑猫酒馆调查失踪信件。"));
  assert.ok(prompt.includes("#13 [user] 星殇"));
  assert.ok(prompt.includes("#14 [assistant] 琉璃川"));
  assert.ok(prompt.includes("#15 [assistant] 莫宁"));
  assert.ok(prompt.includes("#16 [narration] 旁白（高优先级事实）"));
  console.log("  buildSummaryPrompt quality guidance and speaker preservation: ok");
}

// ── autoSummaryPlan: first run triggers at threshold and excludes recent window ──
{
  const settings = { recentMessageLimit: 4, autoSummaryMessageThreshold: 20 };
  const plan = autoSummaryPlan(makeMessages(20), {}, settings);
  assert.equal(plan.shouldSummarize, true);
  assert.equal(plan.splitIndex, 16, "recent window should be excluded");
  assert.equal(plan.oldMessages.length, 16);
  assert.equal(plan.oldMessages.at(-1).content, "消息16");
  console.log("  autoSummaryPlan first threshold: ok");
}

// ── autoSummaryPlan: after previous summary waits for a new threshold batch ──
{
  const settings = { recentMessageLimit: 4, autoSummaryMessageThreshold: 20 };
  const plan = autoSummaryPlan(makeMessages(35), { summarizedMessageCount: 16, storySummary: "已有概要" }, settings);
  assert.equal(plan.shouldSummarize, false);
  assert.equal(plan.reason, "below-threshold");

  const plan2 = autoSummaryPlan(makeMessages(40), { summarizedMessageCount: 16, storySummary: "已有概要" }, settings);
  assert.equal(plan2.shouldSummarize, true);
  assert.equal(plan2.startIndex, 16);
  assert.equal(plan2.splitIndex, 36);
  assert.equal(plan2.oldMessages[0].content, "消息17");
  assert.equal(plan2.oldMessages.at(-1).content, "消息36");
  console.log("  autoSummaryPlan incremental threshold: ok");
}

// ── maybeAutoSummarizeChat: writes summary metadata, keeps full history ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "自动概要角色", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  const settings = await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4,
    autoSummaryMessageThreshold: 20
  }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "旧概要：角色和用户在酒馆。" },
    messages: makeMessages(20, "单聊旧消息")
  }, ctx);
  const current = await getChat(chat.id, ctx);

  await withMockFetch(async (url, options) => {
    assert.equal(String(url), "https://api.test/v1/chat/completions");
    const payload = JSON.parse(options.body);
    const prompt = payload.messages[1].content;
    assert.ok(prompt.includes("旧概要：角色和用户在酒馆。"));
    assert.ok(prompt.includes("单聊旧消息1"));
    assert.ok(prompt.includes("单聊旧消息16"));
    assert.ok(!prompt.includes("单聊旧消息17"), "recent messages must not be compressed");
    return new Response(JSON.stringify({ choices: [{ message: { content: "自动概要：已压缩到第16条。" } }] }), { status: 200 });
  }, async () => {
    const result = await maybeAutoSummarizeChat(current, settings, ctx);
    assert.equal(result.skipped, false);
  });

  const saved = await getChat(chat.id, ctx);
  assert.equal(saved.contextMemory.storySummary, "自动概要：已压缩到第16条。");
  assert.equal(saved.contextMemory.summarizedMessageCount, 16);
  assert.equal(saved.messages.length, 20, "auto summary must not delete history");
  console.log("  maybeAutoSummarizeChat writes scoped summary: ok");
}

// ── maybeAutoSummarizeRoom: uses room scoped memory and member names ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "琉璃川", prompt: "测试" }, ctx);
  const charB = await createCharacter({ name: "莫宁", prompt: "测试" }, ctx);
  const room = await createRoom({ title: "黑猫酒馆", memberIds: [charA.id, charB.id] }, ctx);
  const settings = await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4,
    autoSummaryMessageThreshold: 20,
    userName: "星殇"
  }, ctx);
  await writeRoom({
    ...room,
    contextMemory: { storySummary: "旧房间概要：众人在黑猫酒馆。" },
    messages: makeMessages(20, "房间旧消息").map((msg, index) => ({
      ...msg,
      speakerId: index % 2 ? charA.id : "__user",
      speakerName: index % 2 ? "琉璃川" : "星殇"
    }))
  }, ctx);
  const current = await getRoom(room.id, ctx);
  const members = await getRoomMembers(current, ctx);

  await withMockFetch(async (url, options) => {
    const payload = JSON.parse(options.body);
    const prompt = payload.messages[1].content;
    assert.ok(prompt.includes("房间“黑猫酒馆”"));
    assert.ok(prompt.includes("旧房间概要：众人在黑猫酒馆。"));
    assert.ok(prompt.includes("琉璃川"));
    assert.ok(prompt.includes("房间旧消息16"));
    assert.ok(!prompt.includes("房间旧消息17"));
    return new Response(JSON.stringify({ choices: [{ message: { content: "房间自动概要：已压缩早期酒馆剧情。" } }] }), { status: 200 });
  }, async () => {
    const result = await maybeAutoSummarizeRoom(current, members, settings, ctx);
    assert.equal(result.skipped, false);
  });

  const saved = await getRoom(room.id, ctx);
  assert.equal(saved.contextMemory.storySummary, "房间自动概要：已压缩早期酒馆剧情。");
  assert.equal(saved.contextMemory.summarizedMessageCount, 16);
  assert.equal(saved.messages.length, 20, "room history must remain intact");
  console.log("  maybeAutoSummarizeRoom writes room summary: ok");
}



// ── maybeAutoSummarizeChat: refetches latest file before writing contextMemory ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "并发概要角色", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  const settings = await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4,
    autoSummaryMessageThreshold: 20
  }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "旧概要：并发测试。" },
    messages: makeMessages(20, "并发单聊")
  }, ctx);
  const staleSnapshot = await getChat(chat.id, ctx);

  await withMockFetch(async () => {
    const latest = await getChat(chat.id, ctx);
    await writeChat({
      ...latest,
      messages: [
        ...(latest.messages || []),
        { id: "late-user", role: "user", content: "模型生成期间新增的单聊消息" }
      ]
    }, ctx);
    return new Response(JSON.stringify({ choices: [{ message: { content: "并发自动概要：只压缩到第16条。" } }] }), { status: 200 });
  }, async () => {
    const result = await maybeAutoSummarizeChat(staleSnapshot, settings, ctx);
    assert.equal(result.skipped, false);
  });

  const saved = await getChat(chat.id, ctx);
  assert.equal(saved.contextMemory.storySummary, "并发自动概要：只压缩到第16条。");
  assert.equal(saved.contextMemory.summarizedMessageCount, 16);
  assert.equal(saved.messages.length, 21, "auto summary must not overwrite messages appended while the model was running");
  assert.equal(saved.messages.at(-1).content, "模型生成期间新增的单聊消息");
  console.log("  maybeAutoSummarizeChat preserves concurrent messages: ok");
}

// ── maybeAutoSummarizeRoom: refetches latest room before writing contextMemory ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "并发房间A", prompt: "测试" }, ctx);
  const charB = await createCharacter({ name: "并发房间B", prompt: "测试" }, ctx);
  const room = await createRoom({ title: "并发概要房间", memberIds: [charA.id, charB.id] }, ctx);
  const settings = await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4,
    autoSummaryMessageThreshold: 20
  }, ctx);
  await writeRoom({
    ...room,
    mode: "round_robin",
    nextSpeakerId: charB.id,
    contextMemory: { storySummary: "旧房间概要：并发测试。" },
    messages: makeMessages(20, "并发房间")
  }, ctx);
  const staleSnapshot = await getRoom(room.id, ctx);
  const members = await getRoomMembers(staleSnapshot, ctx);

  await withMockFetch(async () => {
    const latest = await getRoom(room.id, ctx);
    await writeRoom({
      ...latest,
      mode: "called",
      nextSpeakerId: charA.id,
      messages: [
        ...(latest.messages || []),
        { id: "late-room", role: "user", speakerId: "__user", speakerName: "你", content: "模型生成期间新增的房间消息" }
      ]
    }, ctx);
    return new Response(JSON.stringify({ choices: [{ message: { content: "房间并发自动概要：只压缩到第16条。" } }] }), { status: 200 });
  }, async () => {
    const result = await maybeAutoSummarizeRoom(staleSnapshot, members, settings, ctx);
    assert.equal(result.skipped, false);
  });

  const saved = await getRoom(room.id, ctx);
  assert.equal(saved.contextMemory.storySummary, "房间并发自动概要：只压缩到第16条。");
  assert.equal(saved.contextMemory.summarizedMessageCount, 16);
  assert.equal(saved.messages.length, 21, "room auto summary must not overwrite messages appended while the model was running");
  assert.equal(saved.messages.at(-1).content, "模型生成期间新增的房间消息");
  assert.equal(saved.mode, "called", "room state changed during summary must be preserved");
  assert.equal(saved.nextSpeakerId, charA.id);
  console.log("  maybeAutoSummarizeRoom preserves concurrent room state: ok");
}

// ── maybeAutoSummarizeChat: empty model response skips without throwing or advancing boundary ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "空概要角色", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  const settings = await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4,
    autoSummaryMessageThreshold: 20
  }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "旧概要：不要丢。" },
    messages: makeMessages(20, "空概要单聊")
  }, ctx);
  const current = await getChat(chat.id, ctx);

  await withMockFetch(async () => {
    return new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "stop" }] }), { status: 200 });
  }, async () => {
    const result = await maybeAutoSummarizeChat(current, settings, ctx);
    assert.equal(result.skipped, true);
    assert.equal(result.reason, "summary-error");
    assert.ok(result.summaryError.includes("模型返回为空"));
  });

  const saved = await getChat(chat.id, ctx);
  assert.equal(saved.contextMemory.storySummary, "旧概要：不要丢。");
  assert.equal(saved.contextMemory.summarizedMessageCount, undefined, "failed auto summary must not advance boundary");
  console.log("  maybeAutoSummarizeChat empty response skips quietly: ok");
}

// ── maybeAutoSummarizeRoom: empty model response skips without throwing or advancing boundary ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "空房间A", prompt: "测试" }, ctx);
  const charB = await createCharacter({ name: "空房间B", prompt: "测试" }, ctx);
  const room = await createRoom({ title: "空概要房间", memberIds: [charA.id, charB.id] }, ctx);
  const settings = await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4,
    autoSummaryMessageThreshold: 20
  }, ctx);
  await writeRoom({
    ...room,
    contextMemory: { storySummary: "旧房间概要：不要丢。" },
    messages: makeMessages(20, "空概要房间")
  }, ctx);
  const current = await getRoom(room.id, ctx);
  const members = await getRoomMembers(current, ctx);

  await withMockFetch(async () => {
    return new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "stop" }] }), { status: 200 });
  }, async () => {
    const result = await maybeAutoSummarizeRoom(current, members, settings, ctx);
    assert.equal(result.skipped, true);
    assert.equal(result.reason, "summary-error");
    assert.ok(result.summaryError.includes("模型返回为空"));
  });

  const saved = await getRoom(room.id, ctx);
  assert.equal(saved.contextMemory.storySummary, "旧房间概要：不要丢。");
  assert.equal(saved.contextMemory.summarizedMessageCount, undefined, "failed room auto summary must not advance boundary");
  console.log("  maybeAutoSummarizeRoom empty response skips quietly: ok");
}


// ── context summary sampler: uses Hana sampleText route with dedicated token budget and retry ──
{
  const baseCtx = await createTestCtx();
  const sampleCalls = [];
  const ctx = {
    ...baseCtx,
    sampleText: async (prompt, options) => {
      sampleCalls.push({ prompt, options });
      return sampleCalls.length === 1 ? "" : "采样概要：第二次成功。";
    }
  };
  await ensureStore(ctx);
  const character = await createCharacter({ name: "采样概要角色", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  const settings = await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    maxTokens: 123,
    recentMessageLimit: 4,
    autoSummaryMessageThreshold: 20
  }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "旧概要：采样路径测试。" },
    messages: makeMessages(20, "采样路径")
  }, ctx);
  const current = await getChat(chat.id, ctx);
  const result = await maybeAutoSummarizeChat(current, settings, ctx);
  assert.equal(result.skipped, false);
  assert.equal(sampleCalls.length, 2, "empty sampleText response should retry once");
  assert.equal(sampleCalls[0].options.maxTokens, 30000, "summary must not reuse chat maxTokens");
  assert.equal(sampleCalls[1].options.maxTokens, 50000, "summary retry uses larger dedicated budget");
  const saved = await getChat(chat.id, ctx);
  assert.equal(saved.contextMemory.storySummary, "采样概要：第二次成功。");
  console.log("  context summary sampleText route + dedicated token budget: ok");
}

// ── writeSettings: 0 disables automatic summary ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  await writeSettings({ autoSummaryMessageThreshold: 0 }, ctx);
  const settings = await readSettings(ctx);
  assert.equal(settings.autoSummaryMessageThreshold, 0);
  const plan = autoSummaryPlan(makeMessages(200), {}, settings);
  assert.equal(plan.shouldSummarize, false);
  assert.equal(plan.reason, "disabled");
  console.log("  auto summary threshold 0 disables: ok");
}

console.log("context-summary tests ok");
