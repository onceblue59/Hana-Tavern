import assert from "node:assert/strict";
import { createTestCtx, withMockFetch } from "./helpers.mjs";
import { ensureStore, writeSettings, writeState, setSessionUpdate } from "../lib/store.js";
import { createCharacter } from "../lib/characters.js";
import { createChat, getChat, writeChat } from "../lib/chats.js";
import { createRoom, getRoom, writeRoom } from "../lib/rooms.js";
import { settingsWithContextMemory, selectRecentMessages } from "../lib/context-memory.js";
import { handleAction } from "../routes/actions/index.js";

function makeMessages(count, prefix = "旧消息") {
  return Array.from({ length: count }, (_, index) => ({
    id: `m${index + 1}`,
    role: index % 2 ? "assistant" : "user",
    content: `${prefix}${index + 1}`,
    speakerId: index % 2 ? "char-a" : "__user",
    speakerName: index % 2 ? "角色A" : "你",
    createdAt: `2026-06-17T00:00:${String(index).padStart(2, "0")}Z`
  }));
}

// ── advance-act: single chat summarizes previous act, appends divider, preserves history ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "琉璃川", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  const settings = await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4
  }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "旧概要：二人在酒馆相遇。" },
    messages: makeMessages(8, "单聊前幕")
  }, ctx);
  await writeState({ ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id }) }, ctx);

  await withMockFetch(async (url, options) => {
    assert.equal(String(url), "https://api.test/v1/chat/completions");
    const payload = JSON.parse(options.body);
    const prompt = payload.messages[1].content;
    assert.ok(prompt.includes("旧概要：二人在酒馆相遇。"));
    assert.ok(prompt.includes("单聊前幕1"));
    assert.ok(prompt.includes("单聊前幕8"));
    return new Response(JSON.stringify({ choices: [{ message: { content: "新概要：第一幕酒馆风波已经结束。" } }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "advance-act", ajax: "1", actTitle: "第一幕：酒馆风波", chatId: chat.id }, ctx);
    assert.equal(result.type, "ajax-ok");
    assert.equal(result.data.summarized, true);
  });

  const saved = await getChat(chat.id, ctx);
  assert.equal(saved.messages.length, 9, "history plus one divider should be preserved");
  assert.equal(saved.messages.at(-1).kind, "act-divider");
  assert.equal(saved.messages.at(-1).content, "—— 以上为第一幕：酒馆风波 ——");
  assert.equal(saved.contextMemory.storySummary, "新概要：第一幕酒馆风波已经结束。");
  assert.equal(saved.contextMemory.summarizedMessageCount, 8);
  const recent = selectRecentMessages(saved.messages, settingsWithContextMemory(settings, saved.contextMemory));
  assert.deepEqual(recent.map((message) => message.content), ["—— 以上为第一幕：酒馆风波 ——"], "previous act should not remain in the recent prompt window");
  console.log("  advance-act single boundary: ok");
}

// ── advance-act: room uses room scoped summary and keeps room messages in room file ──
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
    userName: "星殇"
  }, ctx);
  await writeRoom({
    ...room,
    contextMemory: { storySummary: "旧房间概要：众人在黑猫酒馆。" },
    messages: makeMessages(6, "房间前幕").map((msg, index) => ({
      ...msg,
      speakerId: index % 2 ? charA.id : "__user",
      speakerName: index % 2 ? "琉璃川" : "星殇"
    }))
  }, ctx);
  await writeState({ ...setSessionUpdate({ type: "room", id: room.id }) }, ctx);

  await withMockFetch(async (url, options) => {
    const payload = JSON.parse(options.body);
    const prompt = payload.messages[1].content;
    assert.ok(prompt.includes("房间“黑猫酒馆”"));
    assert.ok(prompt.includes("旧房间概要：众人在黑猫酒馆。"));
    assert.ok(prompt.includes("房间前幕6"));
    return new Response(JSON.stringify({ choices: [{ message: { content: "房间新概要：黑猫酒馆第一幕已收束。" } }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "advance-act", ajax: "1", actTitle: "第一幕：酒馆风波" }, ctx);
    assert.equal(result.type, "ajax-ok");
    assert.equal(result.data.summarizedMessageCount, 6);
  });

  const saved = await getRoom(room.id, ctx);
  assert.equal(saved.messages.length, 7);
  assert.equal(saved.messages.at(-1).kind, "act-divider");
  assert.equal(saved.contextMemory.storySummary, "房间新概要：黑猫酒馆第一幕已收束。");
  assert.equal(saved.contextMemory.summarizedMessageCount, 6);
  const recent = selectRecentMessages(saved.messages, settingsWithContextMemory(settings, saved.contextMemory));
  assert.equal(recent.length, 1);
  assert.equal(recent[0].kind, "act-divider");
  console.log("  advance-act room boundary: ok");
}

// ── advance-act: visible room wins over stale currentSession ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const singleChar = await createCharacter({ name: "单聊角色", prompt: "测试" }, ctx);
  const chat = await createChat(singleChar, ctx);
  const charA = await createCharacter({ name: "琉璃川", prompt: "测试" }, ctx);
  const charB = await createCharacter({ name: "莫宁", prompt: "测试" }, ctx);
  const room = await createRoom({ title: "黑猫酒馆", memberIds: [charA.id, charB.id] }, ctx);
  await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4,
    userName: "星殇"
  }, ctx);
  await writeRoom({
    ...room,
    contextMemory: { storySummary: "旧房间概要。" },
    messages: makeMessages(3, "可见房间前幕").map((msg, index) => ({
      ...msg,
      speakerId: index % 2 ? charA.id : "__user",
      speakerName: index % 2 ? "琉璃川" : "星殇"
    }))
  }, ctx);
  await writeState({
    ...setSessionUpdate({ type: "single", id: singleChar.id }, { chatId: chat.id }),
    activeMode: "group",
    activeRoomId: room.id
  }, ctx);

  await withMockFetch(async () => {
    return new Response(JSON.stringify({ choices: [{ message: { content: "房间新概要：可见房间已收束。" } }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "advance-act", ajax: "1", actTitle: "第一幕：房间优先" }, ctx);
    assert.equal(result.type, "ajax-ok");
  });

  const savedRoom = await getRoom(room.id, ctx);
  const savedChat = await getChat(chat.id, ctx);
  assert.equal(savedRoom.messages.at(-1).kind, "act-divider", "advance-act should update the visible room");
  assert.equal(savedRoom.messages.at(-1).content, "—— 以上为第一幕：房间优先 ——");
  assert.equal(savedRoom.contextMemory.storySummary, "房间新概要：可见房间已收束。");
  assert.equal((savedChat.messages || []).length, 0, "stale single currentSession must not receive the divider");
  console.log("  advance-act visible room over stale currentSession: ok");
}

// ── advance-act: empty summary response still appends divider and advances boundary ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "Alpha", prompt: "test" }, ctx);
  const chat = await createChat(character, ctx);
  await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4
  }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "old single summary" },
    messages: makeMessages(3, "single-empty-summary-")
  }, ctx);
  await writeState({ ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id }) }, ctx);

  await withMockFetch(async () => {
    return new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "stop" }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "advance-act", ajax: "1", actTitle: "Act Zero", chatId: chat.id }, ctx);
    assert.equal(result.type, "ajax-ok");
    assert.equal(result.data.summarized, false);
    assert.ok(result.data.summaryError, "empty summary error should be reported without failing the action");
  });

  const saved = await getChat(chat.id, ctx);
  assert.equal(saved.messages.length, 4);
  assert.equal(saved.messages.at(-1).kind, "act-divider");
  assert.ok(saved.messages.at(-1).content.includes("Act Zero"));
  assert.equal(saved.contextMemory.storySummary, "old single summary");
  assert.equal(saved.contextMemory.summarizedMessageCount, 3);
  console.log("  advance-act empty single summary still appends divider: ok");
}

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "Room A", prompt: "test" }, ctx);
  const charB = await createCharacter({ name: "Room B", prompt: "test" }, ctx);
  const room = await createRoom({ title: "Room Empty Summary", memberIds: [charA.id, charB.id] }, ctx);
  await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4
  }, ctx);
  await writeRoom({
    ...room,
    contextMemory: { storySummary: "old room summary" },
    messages: makeMessages(2, "room-empty-summary-").map((msg, index) => ({
      ...msg,
      speakerId: index % 2 ? charA.id : "__user",
      speakerName: index % 2 ? "Room A" : "User"
    }))
  }, ctx);
  await writeState({ ...setSessionUpdate({ type: "room", id: room.id }) }, ctx);

  await withMockFetch(async () => {
    return new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "stop" }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "advance-act", ajax: "1", actTitle: "Room Act Zero", roomId: room.id }, ctx);
    assert.equal(result.type, "ajax-ok");
    assert.equal(result.data.summarized, false);
    assert.ok(result.data.summaryError, "empty room summary error should be reported without failing the action");
  });

  const saved = await getRoom(room.id, ctx);
  assert.equal(saved.messages.length, 3);
  assert.equal(saved.messages.at(-1).kind, "act-divider");
  assert.ok(saved.messages.at(-1).content.includes("Room Act Zero"));
  assert.equal(saved.contextMemory.storySummary, "old room summary");
  assert.equal(saved.contextMemory.summarizedMessageCount, 2);
  console.log("  advance-act empty room summary still appends divider: ok");
}

// ── advance-act: single chat refetches latest before appending divider ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const character = await createCharacter({ name: "并发单聊角色", prompt: "测试" }, ctx);
  const chat = await createChat(character, ctx);
  const settings = await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4
  }, ctx);
  await writeChat({
    ...chat,
    contextMemory: { storySummary: "旧概要：准备开启下一幕。" },
    messages: makeMessages(8, "并发单聊前幕")
  }, ctx);
  await writeState({ ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id }) }, ctx);

  await withMockFetch(async () => {
    const latest = await getChat(chat.id, ctx);
    await writeChat({
      ...latest,
      messages: [
        ...(latest.messages || []),
        { id: "late-single-before-act", role: "user", content: "模型总结期间新增的单聊消息" }
      ]
    }, ctx);
    return new Response(JSON.stringify({ choices: [{ message: { content: "并发新概要：只收束点击新篇章前的 8 条消息。" } }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "advance-act", ajax: "1", actTitle: "并发测试幕", chatId: chat.id }, ctx);
    assert.equal(result.type, "ajax-ok");
    assert.equal(result.data.summarized, true);
    assert.equal(result.data.summarizedMessageCount, 8);
  });

  const saved = await getChat(chat.id, ctx);
  assert.equal(saved.messages.length, 10, "advance-act must append to latest messages instead of overwriting concurrent messages");
  assert.equal(saved.messages.at(-2).id, "late-single-before-act");
  assert.equal(saved.messages.at(-1).kind, "act-divider");
  assert.equal(saved.contextMemory.storySummary, "并发新概要：只收束点击新篇章前的 8 条消息。");
  assert.equal(saved.contextMemory.summarizedMessageCount, 8, "late messages must remain outside the summarized boundary");
  const recent = selectRecentMessages(saved.messages, settingsWithContextMemory(settings, saved.contextMemory));
  assert.deepEqual(recent.map((message) => message.content), ["模型总结期间新增的单聊消息", "—— 以上为并发测试幕 ——"]);
  console.log("  advance-act single preserves concurrent messages: ok");
}

// ── advance-act: room refetches latest before appending divider and preserves turn state ──
{
  const ctx = await createTestCtx();
  await ensureStore(ctx);
  const charA = await createCharacter({ name: "并发房间A", prompt: "测试" }, ctx);
  const charB = await createCharacter({ name: "并发房间B", prompt: "测试" }, ctx);
  const room = await createRoom({ title: "并发新篇章房间", memberIds: [charA.id, charB.id] }, ctx);
  await writeSettings({
    baseUrl: "https://api.test/v1/",
    model: "summary-model",
    recentMessageLimit: 4,
    userName: "星殇"
  }, ctx);
  await writeRoom({
    ...room,
    mode: "round_robin",
    nextSpeakerId: charB.id,
    contextMemory: { storySummary: "旧房间概要：准备换幕。" },
    messages: makeMessages(6, "并发房间前幕").map((msg, index) => ({
      ...msg,
      speakerId: index % 2 ? charA.id : "__user",
      speakerName: index % 2 ? "并发房间A" : "星殇"
    }))
  }, ctx);
  await writeState({ ...setSessionUpdate({ type: "room", id: room.id }) }, ctx);

  await withMockFetch(async () => {
    const latest = await getRoom(room.id, ctx);
    await writeRoom({
      ...latest,
      mode: "called",
      nextSpeakerId: charA.id,
      messages: [
        ...(latest.messages || []),
        { id: "late-room-before-act", role: "user", speakerId: "__user", speakerName: "星殇", content: "模型总结期间新增的房间消息" }
      ]
    }, ctx);
    return new Response(JSON.stringify({ choices: [{ message: { content: "房间并发新概要：只收束点击新篇章前的 6 条消息。" } }] }), { status: 200 });
  }, async () => {
    const result = await handleAction({ action: "advance-act", ajax: "1", actTitle: "房间并发幕", roomId: room.id }, ctx);
    assert.equal(result.type, "ajax-ok");
    assert.equal(result.data.summarized, true);
    assert.equal(result.data.summarizedMessageCount, 6);
  });

  const saved = await getRoom(room.id, ctx);
  assert.equal(saved.messages.length, 8, "room advance-act must not overwrite concurrent messages");
  assert.equal(saved.messages.at(-2).id, "late-room-before-act");
  assert.equal(saved.messages.at(-1).kind, "act-divider");
  assert.equal(saved.mode, "called", "room advance-act must preserve room state changed while summary was running");
  assert.equal(saved.nextSpeakerId, charA.id);
  assert.equal(saved.contextMemory.storySummary, "房间并发新概要：只收束点击新篇章前的 6 条消息。");
  assert.equal(saved.contextMemory.summarizedMessageCount, 6, "late room messages must remain outside the summarized boundary");
  console.log("  advance-act room preserves concurrent messages and state: ok");
}

console.log("act-boundary tests ok");
