// page-room-flow.test.mjs
// POST /page room end-to-end flow: create-room → send-room-message → generate-room-reply-stream → regenerate-room-reply-stream → v2-state
// Uses mock fetch in place of live API calls.

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";

import registerPageRoutes from "../routes/page-routes.js";
import { ensureStore, resetPaths, readState, readSettings, writeSettings } from "../lib/store.js";
import { createCharacter } from "../lib/characters.js";
import { getRoom } from "../lib/rooms.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginDir = path.resolve(__dirname, "..");

// ── Helpers ──

async function createCtx() {
  resetPaths();
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "hana-tavern-room-flow-"));
  return { dataDir, pluginDir, log: { info() {}, warn() {}, error() {} } };
}

async function createApp(ctx) {
  const app = new Hono();
  registerPageRoutes(app, ctx);
  return app;
}

function formData(entries) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    fd.set(k, String(v));
  }
  return fd;
}

function parseSSE(text) {
  const events = [];
  const blocks = text.split("\n\n");
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    let event = "";
    let data = null;
    for (const line of lines) {
      if (line.startsWith("event: ")) event = line.slice(7).trim();
      if (line.startsWith("data: ")) {
        try { data = JSON.parse(line.slice(6)); } catch { data = line.slice(6); }
      }
    }
    if (event) events.push({ event, data });
  }
  return events;
}

// ── Mock streaming fetch ──

const MOCK_TEXT = "这是房间流式回复。";
const MOCK_REGEN_TEXT = "这是重新生成的房间回复。";

function createMockStream(text) {
  const encoder = new TextEncoder();
  const chars = [...text];
  let i = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      if (i < chars.length) {
        controller.enqueue(encoder.encode(`data: {"choices":[{"delta":{"content":"${chars[i]}"}}]}\n\n`));
        i++;
      } else {
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    }
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "text/event-stream" }
  });
}

const originalFetch = globalThis.fetch;

function installMockFetch(replyText) {
  globalThis.fetch = async (url, options) => {
    const bodyStr = typeof options?.body === "string" ? options.body : "{}";
    const reqBody = JSON.parse(bodyStr);
    if (reqBody.stream) {
      return createMockStream(replyText);
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: replyText }, finish_reason: "stop" }]
    }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };
}

function restoreFetch() {
  globalThis.fetch = originalFetch;
}

// ── Tests ──

let ctx, app, characterA, characterB, roomId;

{
  ctx = await createCtx();
  await ensureStore(ctx);

  characterA = await createCharacter({ name: "房间角色A", prompt: "房间测试角色A。" }, ctx);
  characterB = await createCharacter({ name: "房间角色B", prompt: "房间测试角色B。" }, ctx);

  const existingSettings = await readSettings(ctx);
  await writeSettings({
    ...existingSettings,
    baseUrl: "https://mock-room-api.local/v1/",
    apiKey: "sk-room-mock",
    model: "test-room-model",
    temperature: 0.7,
    maxTokens: 900,
    streamEnabled: true
  }, ctx);

  app = await createApp(ctx);
  installMockFetch(MOCK_TEXT);

  console.log("  Setup: ok");
}

// ── Test 1: create-room ──

{
  const fd = formData({
    action: "create-room",
    ajax: "1",
    memberIds: JSON.stringify([characterA.id, characterB.id]),
    title: "房间闭环测试"
  });
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200, "create-room status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "create-room ok");
  assert.ok(json.data.actionData?.room, "actionData.room exists");
  assert.ok(json.data.actionData.room.id, "room has id");

  roomId = json.data.actionData.room.id;

  // Session switches to room
  const state = json.data.state;
  assert.equal(state.session.type, "room", "session type is room");
  assert.equal(state.session.id, roomId, "session id is room id");

  // activeRoom in boot data
  assert.ok(state.activeRoom, "activeRoom exists in boot data");
  assert.equal(state.activeRoom.id, roomId, "activeRoom.id matches");

  // Room members
  assert.equal(json.data.actionData.members.length, 2, "room has 2 members");

  console.log("  POST /page create-room: ok");
}

// ── Test 2: send-room-message ──

{
  const fd = formData({
    action: "send-room-message",
    ajax: "1",
    message: "大家好，我是用户。"
  });
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200, "send-room-message status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "send-room-message ok");

  // Verify message written to room
  const room = await getRoom(roomId, ctx);
  assert.ok(room.messages.length >= 1, "room has at least 1 message");
  const lastMsg = room.messages[room.messages.length - 1];
  assert.equal(lastMsg.role, "user", "last message is user");
  assert.equal(lastMsg.speakerId, "__user", "user message speakerId is __user");
  assert.ok(lastMsg.content.includes("大家好"), "user message content preserved");

  // Room should have currentSpeakerId set (from createRoom => memberIds[0])
  assert.ok(room.currentSpeakerId, "room has currentSpeakerId");

  console.log("  POST /page send-room-message: ok");
}

// ── Test 3: generate-room-reply-stream (SSE) ──

{
  const fd = formData({ action: "generate-room-reply-stream" });
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200, "generate-room-reply-stream status 200");
  const sseText = await res.text();
  assert.ok(sseText.length > 0, "SSE body not empty");

  const events = parseSSE(sseText);
  const eventTypes = events.map((e) => e.event);
  assert.ok(eventTypes.includes("context"), "SSE has context event");
  assert.ok(eventTypes.includes("delta"), "SSE has delta events");
  assert.ok(eventTypes.includes("final"), "SSE has final event");

  const ctxEvent = events.find((e) => e.event === "context");
  assert.equal(ctxEvent.data.roomId, roomId, "context roomId matches");

  const finalEvent = events.find((e) => e.event === "final");
  assert.ok(finalEvent.data.message, "final event has message");
  assert.equal(finalEvent.data.message.role, "assistant", "final message is assistant");
  assert.ok(finalEvent.data.message.content.includes("房间"), "final message contains room text");
  assert.ok(finalEvent.data.message.speakerId, "final message has speakerId");

  // Verify assistant message appended to room.messages (not chat.messages)
  const room = await getRoom(roomId, ctx);
  assert.equal(room.messages.length, 2, "room has 2 messages (user + assistant)");
  const aiMsg = room.messages[room.messages.length - 1];
  assert.equal(aiMsg.role, "assistant", "second message is assistant");
  assert.ok(aiMsg.content.includes("房间"), "assistant content is from mock");
  assert.equal(aiMsg.speakerId, room.currentSpeakerId, "assistant speakerId matches currentSpeaker");

  console.log("  POST /page generate-room-reply-stream: ok");
}

// ── Test 4: regenerate-room-reply-stream (SSE in-place) ──

{
  const room = await getRoom(roomId, ctx);
  const aiMsg = room.messages[room.messages.length - 1];
  const originalMsgId = aiMsg.id;
  const originalContent = aiMsg.content;
  assert.equal(aiMsg.role, "assistant", "target message is assistant");

  // Switch mock to return different text for regenerate
  installMockFetch(MOCK_REGEN_TEXT);

  const fd = formData({
    action: "regenerate-room-reply-stream",
    messageId: originalMsgId
  });
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200, "regenerate-room-reply-stream status 200");
  const sseText = await res.text();
  assert.ok(sseText.length > 0, "regenerate SSE body not empty");

  const events = parseSSE(sseText);
  const eventTypes = events.map((e) => e.event);
  assert.ok(eventTypes.includes("delta"), "regenerate SSE has delta events");

  // Verify: message count unchanged, content replaced
  const updatedRoom = await getRoom(roomId, ctx);
  assert.equal(updatedRoom.messages.length, 2, "regenerate did NOT add new message (still 2)");
  const regeneratedMsg = updatedRoom.messages.find((m) => m.id === originalMsgId);
  assert.ok(regeneratedMsg, "original message still exists");
  assert.notEqual(regeneratedMsg.content, originalContent, "regenerated content differs from original");
  assert.ok(regeneratedMsg.content.includes("重新生成"), "regenerated content is from mock");

  // Verify version tracking for room regenerate
  assert.ok(Array.isArray(regeneratedMsg.allVersions), "regenerated room message has allVersions");
  assert.ok(regeneratedMsg.allVersions.length >= 2, "room allVersions has at least 2 entries");
  assert.equal(regeneratedMsg.allVersions[regeneratedMsg.allVersions.length - 1], regeneratedMsg.content, "latest room version matches content");

  // speakerId preserved from original
  assert.equal(regeneratedMsg.speakerId, aiMsg.speakerId, "speakerId preserved after regenerate");

  console.log("  POST /page regenerate-room-reply-stream: ok");
}

// ── Test 5: v2-state preserves room session ──

{
  const fd = formData({ action: "v2-state", ajax: "1" });
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200, "v2-state status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "v2-state ok");
  assert.equal(json.data.session.type, "room", "session type is room");
  assert.equal(json.data.session.id, roomId, "session id is room id");
  assert.ok(json.data.activeRoom, "activeRoom exists");
  assert.equal(json.data.activeRoom.id, roomId, "activeRoom.id matches");
  assert.equal(json.data.activeRoom.messages.length, 2, "activeRoom has 2 messages");
  assert.equal(json.data.roomMembers.length, 2, "roomMembers count is 2");

  console.log("  POST /page v2-state room session preserved: ok");
}

// ── Test 6: room chat history windows are visible and restorable through /page ──

{
  const archiveFd = formData({
    action: "new-room-chat",
    ajax: "1",
    roomId
  });
  const archiveRes = await app.request("http://localhost/page", { method: "POST", body: archiveFd });
  assert.equal(archiveRes.status, 200, "new-room-chat status 200");
  const archiveJson = await archiveRes.json();
  assert.equal(archiveJson.ok, true, "new-room-chat ok");
  assert.ok(archiveJson.data.actionData.archivedRoomChat, "archived room chat returned");
  assert.equal(archiveJson.data.state.activeRoom.messages.length, 0, "current room window is empty after new-room-chat");
  assert.equal(archiveJson.data.state.activeRoom.chatSessions.length, 1, "boot activeRoom exposes archived window");

  const archivedId = archiveJson.data.state.activeRoom.chatSessions[0].id;
  const currentFd = formData({
    action: "send-room-message",
    ajax: "1",
    message: "第二幕当前房间消息"
  });
  const currentRes = await app.request("http://localhost/page", { method: "POST", body: currentFd });
  assert.equal(currentRes.status, 200, "send second room message status 200");

  const restoreOldRes = await app.request("http://localhost/page", {
    method: "POST",
    body: formData({ action: "select-room-chat", ajax: "1", roomId, roomChatId: archivedId })
  });
  assert.equal(restoreOldRes.status, 200, "select old room chat status 200");
  const restoreOldJson = await restoreOldRes.json();
  assert.equal(restoreOldJson.ok, true, "select old room chat ok");
  assert.ok(restoreOldJson.data.state.activeRoom.messages[0].content.includes("大家好"), "old room window restored");
  assert.equal(restoreOldJson.data.state.activeRoom.chatSessions.length, 1, "current window archived before restoring old one");

  const currentWindowId = restoreOldJson.data.state.activeRoom.chatSessions[0].id;
  const restoreCurrentRes = await app.request("http://localhost/page", {
    method: "POST",
    body: formData({ action: "select-room-chat", ajax: "1", roomId, roomChatId: currentWindowId })
  });
  assert.equal(restoreCurrentRes.status, 200, "select new room chat status 200");
  const restoreCurrentJson = await restoreCurrentRes.json();
  assert.equal(restoreCurrentJson.ok, true, "select new room chat ok");
  assert.equal(restoreCurrentJson.data.state.activeRoom.messages[0].content, "第二幕当前房间消息", "new room window restored");

  const persisted = await getRoom(roomId, ctx);
  assert.equal(persisted.chatSessions.length, 1, "room chat sessions persist in room file");
  console.log("  POST /page room chat history windows: ok");
}

// ── Cleanup ──

restoreFetch();
console.log("page-room-flow tests ok");
