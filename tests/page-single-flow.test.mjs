// page-single-flow.test.mjs
// POST /page single-chat end-to-end flow: send → generate SSE → regenerate SSE → v2-state
// Requires mock fetch to replace live API calls.

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";

import registerPageRoutes from "../routes/page-routes.js";
import { ensureStore, paths, resetPaths, readState, writeState, readSettings, writeSettings } from "../lib/store.js";
import { createCharacter, getCharacter } from "../lib/characters.js";
import { createChat, getChat } from "../lib/chats.js";
import { setSessionUpdate } from "../lib/store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginDir = path.resolve(__dirname, "..");

// ── Helpers ──

async function createCtx() {
  resetPaths();
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "hana-tavern-page-flow-"));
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

// Parse SSE text into event objects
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

const MOCK_REPLY_TEXT = "这是流式生成的测试回复。";

function createMockStreamResponse(chunks) {
  const encoder = new TextEncoder();
  let i = 0;
  const stream = new ReadableStream({
    async pull(controller) {
      if (i < chunks.length) {
        const packet = `data: {"choices":[{"delta":{"content":"${chunks[i]}"}}]}\n\n`;
        controller.enqueue(encoder.encode(packet));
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

function installMockFetch() {
  globalThis.fetch = async (url, options) => {
    const bodyStr = typeof options?.body === "string" ? options.body : "{}";
    const reqBody = JSON.parse(bodyStr);
    if (reqBody.stream) {
      return createMockStreamResponse(MOCK_REPLY_TEXT.split(""));
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: "非流式回复。" }, finish_reason: "stop" }]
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

let ctx, app, character, chat;

{
  ctx = await createCtx();
  await ensureStore(ctx);

  // Create character and chat
  character = await createCharacter({ name: "流程测试", prompt: "你是一个测试助手。" }, ctx);
  chat = await createChat(character, ctx);

  // Set initial state
  await writeState({
    ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id }),
    activeCharacterId: character.id,
    activeChatId: chat.id,
    activeMode: "single"
  }, ctx);

  // Set settings so reply-service has API config
  const existingSettings = await readSettings(ctx);
  await writeSettings({
    ...existingSettings,
    baseUrl: "https://mock-api.example.com/v1/",
    apiKey: "sk-test-mock",
    model: "test-model",
    temperature: 0.7,
    maxTokens: 900,
    streamEnabled: true
  }, ctx);

  app = await createApp(ctx);

  installMockFetch();

  console.log("  Setup: ok");
}

// ── Test 1: send-message ──

{
  const fd = formData({ action: "send-message", ajax: "1", message: "你好，测试一下回复流程。" });
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200, "send-message status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "send-message ok");
  assert.ok(json.data?.actionData?.chatId, "send-message returns chatId");

  const chatId = json.data.actionData.chatId;
  assert.ok(chatId, "chatId is set");

  // Verify user message was written
  const updatedChat = await getChat(chatId, ctx);
  const lastMsg = updatedChat.messages[updatedChat.messages.length - 1];
  assert.equal(lastMsg.role, "user", "last message is user");
  assert.ok(lastMsg.content.includes("你好"), "user message content preserved");

  chat = updatedChat;

  console.log("  POST /page send-message: ok");
}

// ── Test 2: generate-reply-stream (SSE) ──

{
  const fd = formData({ action: "generate-reply-stream", chatId: chat.id });
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200, "generate-reply-stream status 200");
  const sseText = await res.text();
  assert.ok(sseText.length > 0, "SSE body not empty");

  const events = parseSSE(sseText);
  const eventTypes = events.map((e) => e.event);

  assert.ok(eventTypes.includes("context"), "SSE has context event");
  assert.ok(eventTypes.includes("delta"), "SSE has delta events");
  if (eventTypes.includes("context")) {
    const ctxEvent = events.find((e) => e.event === "context");
    assert.equal(ctxEvent.data.chatId, chat.id, "context chatId matches");
  }

  const finalEvent = events.find((e) => e.event === "final");
  if (finalEvent) {
    assert.equal(finalEvent.data.chatId, chat.id, "final chatId matches");
    assert.equal(finalEvent.data.message.role, "assistant", "final message is assistant");
    assert.ok(finalEvent.data.message.content.length > 0, "final message has content");
  }

  // Verify assistant message was appended to chat
  const updatedChat = await getChat(chat.id, ctx);
  assert.equal(updatedChat.messages.length, 2, "chat has 2 messages (user + assistant)");
  const aiMsg = updatedChat.messages[updatedChat.messages.length - 1];
  assert.equal(aiMsg.role, "assistant", "second message is assistant");
  assert.ok(aiMsg.content.includes("流式生成"), "assistant message contains streamed content");

  chat = updatedChat;

  console.log("  POST /page generate-reply-stream: ok");
}

// ── Test 3: regenerate-reply-stream (SSE in-place) ──

{
  const aiMsg = chat.messages[chat.messages.length - 1];
  const originalMsgId = aiMsg.id;
  const originalContent = aiMsg.content;

  // Change mock reply so regenerated content differs
  globalThis.fetch = async (url, options) => {
    const bodyStr = typeof options?.body === "string" ? options.body : "{}";
    const reqBody = JSON.parse(bodyStr);
    if (reqBody.stream) {
      return createMockStreamResponse("这是重新生成的回复内容。请确认已替换。".split(""));
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: "非流式回复。" }, finish_reason: "stop" }]
    }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  const fd = formData({ action: "regenerate-reply-stream", chatId: chat.id, messageId: originalMsgId });
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200, "regenerate-reply-stream status 200");
  const sseText = await res.text();
  assert.ok(sseText.length > 0, "regenerate SSE body not empty");

  const events = parseSSE(sseText);
  const eventTypes = events.map((e) => e.event);

  assert.ok(eventTypes.includes("delta"), "regenerate SSE has delta events");

  const finalEvent = events.find((e) => e.event === "final");
  if (finalEvent) {
    assert.equal(finalEvent.data.message.id, originalMsgId, "regenerate preserves message id");
  }

  // Verify: message count unchanged (no new bubble), content changed
  const updatedChat = await getChat(chat.id, ctx);
  assert.equal(updatedChat.messages.length, 2, "regenerate does NOT add new message (still 2)");
  const regeneratedMsg = updatedChat.messages.find((m) => m.id === originalMsgId);
  assert.ok(regeneratedMsg, "original message still exists");
  assert.notEqual(regeneratedMsg.content, originalContent, "regenerated content differs from original");
  assert.ok(regeneratedMsg.content.includes("重新生成"), "regenerated content is from mock");

  // Verify version tracking
  assert.ok(Array.isArray(regeneratedMsg.allVersions), "regenerated message has allVersions");
  assert.ok(regeneratedMsg.allVersions.length >= 2, "allVersions has at least 2 entries");
  assert.equal(regeneratedMsg.allVersions[regeneratedMsg.allVersions.length - 1], regeneratedMsg.content, "latest version matches content");

  chat = updatedChat;

  console.log("  POST /page regenerate-reply-stream: ok");
}

// ── Test 4: v2-state preserves session ──

{
  const fd = formData({ action: "v2-state", ajax: "1" });
  const res = await app.request("http://localhost/page", { method: "POST", body: fd });
  assert.equal(res.status, 200, "v2-state status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "v2-state ok");
  assert.equal(json.data.session.type, "single", "session type is single");
  assert.equal(json.data.session.id, character.id, "session id is correct character");
  assert.ok(json.data.activeChat, "activeChat exists");
  assert.equal(json.data.activeChat.messages.length, 2, "activeChat has 2 messages");

  console.log("  POST /page v2-state session preserved: ok");
}

// ── Test 5: No /api/* dependency ──

{
  const appJs = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  assert.ok(!appJs.includes('"/api/'), "client JS no /api/* string literals");
  assert.ok(!appJs.includes("'/api/"), "client JS no /api/* string literals");

  console.log("  No /api/* dependency: ok");
}

// ── Cleanup ──

restoreFetch();
console.log("page-single-flow tests ok");
