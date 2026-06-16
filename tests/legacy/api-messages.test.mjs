// API route tests �?message endpoints
// Covers: DELETE /api/messages/:id, POST /api/messages/:id/edit,
//         POST /api/messages, POST /api/messages/generate-reply,
//         POST /api/messages/generate-reply-stream, POST /api/messages/regenerate-last,
//         POST /api/messages/switch-version, and error-path tests

import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import { paths, readJson, readState, writeState } from "../../lib/store.js";
import { createChat, getChat, listChatsForCharacter, writeChat } from "../../lib/chats.js";
import { listCharacters } from "../../lib/characters.js";
import { createTestApp, withMockFetch, setupCharacterAndChat, withTempSettings } from "./helpers.mjs";

const { app, ctx } = await createTestApp();

async function readResponseText(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return text;
}

// Setup: create a character via API so listCharacters() returns something
{
  const setupRes = await app.request("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "消息测试角色" }).toString()
  });
  const setupBody = await setupRes.json();
  assert.ok(setupBody.ok, "setup: character created");
  console.log("  Setup: test character created");
}

// ── DELETE /api/messages/:id : delete message returns ok ──

{
  let { chat } = await setupCharacterAndChat(ctx);
  chat.messages = [
    { id: "msg-to-delete", role: "user", content: "hello", createdAt: new Date().toISOString() },
    { id: "msg-to-keep", role: "assistant", content: "world", createdAt: new Date().toISOString() }
  ];
  await writeChat(chat, ctx);

  const res = await app.request("/api/messages/msg-to-delete?chatId=" + encodeURIComponent(chat.id), {
    method: "DELETE"
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.equal(body.data.chatId, chat.id);

  // Verify message was removed
  chat = await readJson(path.join(paths(ctx).chats, chat.id + ".json"), null);
  assert.equal(chat.messages.length, 1);
  assert.equal(chat.messages[0].id, "msg-to-keep");

  console.log("  DELETE /api/messages/:id: ok");
}

// ── DELETE /api/messages/:id : missing chatId or messageId returns 400 ──

{
  const res = await app.request("/api/messages/some-msg?chatId=", {
    method: "DELETE"
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("参数不完�?));

  console.log("  DELETE /api/messages/:id (missing chatId): ok");
}

// ── DELETE /api/messages/:id : chat not found returns 404 ──

{
  const res = await app.request("/api/messages/nonexistent-msg?chatId=nonexistent-chat", {
    method: "DELETE"
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("聊天不存�?));

  console.log("  DELETE /api/messages/:id (chat not found): ok");
}

// ── DELETE /api/messages/:id : message not found returns 404 ──

{
  const { chat } = await setupCharacterAndChat(ctx);
  chat.messages = [
    { id: "keep-msg", role: "user", content: "stay", createdAt: new Date().toISOString() }
  ];
  await writeChat(chat, ctx);

  const res = await app.request("/api/messages/ghost-msg?chatId=" + encodeURIComponent(chat.id), {
    method: "DELETE"
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("消息不存�?));

  console.log("  DELETE /api/messages/:id (message not found): ok");
}

// ── POST /api/messages/:id/edit : edit message returns updated message ──

{
  const chars = await listCharacters(ctx);
  const character = chars[0];
  // Use the chat created during POST /api/characters (always present)
  const chats = await listChatsForCharacter(character.id, ctx);
  const chat = chats.find(c => c.messages.length === 0 || c.messages.every(m => m.id !== "msg-to-edit")) || chats[0];
  chat.messages.push({
    id: "msg-to-edit",
    role: "assistant",
    content: "original content",
    createdAt: new Date().toISOString()
  });
  await writeChat(chat, ctx);

  const res = await app.request("/api/messages/msg-to-edit/edit", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ chatId: chat.id, content: "edited content" }).toString()
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.equal(body.data.chatId, chat.id);
  assert.equal(body.data.message.id, "msg-to-edit");
  assert.equal(body.data.message.content, "edited content");
  assert.ok(body.data.renderContext, "response includes renderContext");

  console.log("  POST /api/messages/:id/edit: ok");
}

// ── POST /api/messages/:id/edit : missing chatId returns 400 ──

{
  const res = await app.request("/api/messages/ghost-msg/edit", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ chatId: "", content: "test" }).toString()
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("参数不完�?));

  console.log("  POST /api/messages/:id/edit (missing chatId): ok");
}

// ── POST /api/messages/:id/edit : chat not found returns 404 ──

{
  const res = await app.request("/api/messages/some-msg/edit", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ chatId: "ghost-chat", content: "test" }).toString()
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("聊天不存�?));

  console.log("  POST /api/messages/:id/edit (chat not found): ok");
}

// ── POST /api/messages/:id/edit : message not found returns 404 ──

{
  const chars = await listCharacters(ctx);
  const character = chars[0];
  const chats = await listChatsForCharacter(character.id, ctx);
  const chat = chats[0];

  const res = await app.request("/api/messages/ghost-msg/edit", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ chatId: chat.id, content: "test" }).toString()
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("消息不存�?));

  console.log("  POST /api/messages/:id/edit (message not found): ok");
}

// ── POST /api/messages : send message via standard API ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  const res = await app.request("/api/messages", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ message: "standard api hello" }).toString()
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.equal(body.data.chatId, chat.id);
  assert.equal(body.data.message.role, "user");
  assert.equal(body.data.message.content, "standard api hello");
  assert.ok(body.data.renderContext, "response includes renderContext");

  const updated = await getChat(chat.id, ctx);
  assert.equal(updated.messages.at(-1).content, "standard api hello");

  console.log("  POST /api/messages (send): ok");
}

// ── POST /api/messages : empty message returns error ──

{
  const res = await app.request("/api/messages", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ message: "" }).toString()
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  POST /api/messages (empty): ok");
}

// ── POST /api/messages : no active character returns 422 ──

{
  await writeState({ activeCharacterId: null, activeChatId: null }, ctx);

  const res = await app.request("/api/messages", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ message: "test message" }).toString()
  });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  POST /api/messages (no character �?422): ok");
}

// ── POST /api/messages/generate-reply : missing chatId �?400 ──

{
  const res = await app.request("/api/messages/generate-reply", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({}).toString()
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  POST /api/messages/generate-reply (missing chatId �?400): ok");
}

// ── POST /api/messages/generate-reply : no active character �?422 ──

{
  await writeState({ activeCharacterId: null, activeChatId: null }, ctx);

  const res = await app.request("/api/messages/generate-reply", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ chatId: "some-chat" }).toString()
  });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  POST /api/messages/generate-reply (no character �?422): ok");
}

// ── POST /api/messages/generate-reply : ghost chatId �?404 ──

{
  const chars = await listCharacters(ctx);
  const character = chars[0];
  await writeState({ activeCharacterId: character.id, activeChatId: null }, ctx);

  const res = await app.request("/api/messages/generate-reply", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ chatId: "ghost-chat-for-generate" }).toString()
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  POST /api/messages/generate-reply (ghost chatId �?404): ok");
}

// ── POST /api/messages/generate-reply : direct service success via standard API ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  chat.messages.push({
    id: "generate-direct-user",
    role: "user",
    content: "please reply directly",
    createdAt: new Date().toISOString()
  });
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  let requestPayload = null;
  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-direct" }, async () => {
    await withMockFetch(async (_url, init) => {
      requestPayload = JSON.parse(init.body);
      return new Response(JSON.stringify({
        choices: [{ message: { content: "Direct reply" } }]
      }), { status: 200, headers: { "content-type": "application/json" } });
    }, async () => {
      const res = await app.request("/api/messages/generate-reply", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ chatId: chat.id }).toString()
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.ok(body.ok);
      assert.equal(body.data.chatId, chat.id);
      assert.equal(body.data.message.role, "assistant");
      assert.equal(body.data.message.content, "Direct reply");
      assert.ok(body.data.renderContext, "response includes renderContext");
      assert.equal(requestPayload.stream, false, "standard generate endpoint uses non-streaming model call");

      const updated = await getChat(chat.id, ctx);
      assert.equal(updated.messages.at(-1).role, "assistant");
      assert.equal(updated.messages.at(-1).content, "Direct reply");
    });
  });

  console.log("  POST /api/messages/generate-reply (direct success): ok");
}

// ── POST /api/messages/generate-reply : error via standard API ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  chat.messages.push({
    id: "generate-user",
    role: "user",
    content: "please reply",
    createdAt: new Date().toISOString()
  });
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);
  const originalCount = chat.messages.length;

  const res = await app.request("/api/messages/generate-reply", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ chatId: chat.id }).toString()
  });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.ok, false, "missing model config returns API error");
  assert.ok(body.error);

  const updated = await getChat(chat.id, ctx);
  assert.equal(updated.messages.length, originalCount + 1, "error reply is appended");
  assert.equal(updated.messages.at(-1).role, "assistant");
  assert.equal(updated.messages.at(-1).error, true);

  console.log("  POST /api/messages/generate-reply (model not configured �?422): ok");
}

// ── POST /api/messages/generate-reply : upstream 502 �?502 ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  chat.messages.push({
    id: "generate-upstream-502",
    role: "user",
    content: "please reply",
    createdAt: new Date().toISOString()
  });
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  await withTempSettings(ctx, { baseUrl: "https://test.example/v1/", model: "test-model" }, async () => {
    await withMockFetch(async () => new Response("Bad Gateway", { status: 502, statusText: "Bad Gateway" }), async () => {
      const res = await app.request("/api/messages/generate-reply", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ chatId: chat.id }).toString()
      });
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.equal(body.ok, false);
      assert.ok(body.error);

      console.log("  POST /api/messages/generate-reply (upstream 502 �?502): ok");
    });
  });
}

// ── POST /api/messages/generate-reply : fetch TypeError �?502 ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  chat.messages.push({
    id: "generate-typeerror",
    role: "user",
    content: "please reply",
    createdAt: new Date().toISOString()
  });
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  await withTempSettings(ctx, { baseUrl: "https://test.example/v1/", model: "test-model" }, async () => {
    await withMockFetch(async () => { throw new TypeError("fetch failed"); }, async () => {
      const res = await app.request("/api/messages/generate-reply", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ chatId: chat.id }).toString()
      });
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.equal(body.ok, false);
      assert.ok(body.error);

      console.log("  POST /api/messages/generate-reply (fetch TypeError �?502): ok");
    });
  });
}

// ── POST /api/messages/generate-reply : empty response �?502 ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  chat.messages.push({
    id: "generate-empty",
    role: "user",
    content: "please reply",
    createdAt: new Date().toISOString()
  });
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  await withTempSettings(ctx, { baseUrl: "https://test.example/v1/", model: "test-model" }, async () => {
    await withMockFetch(async () => new Response(
      JSON.stringify({ choices: [{ message: { content: "" } }] }),
      { status: 200, headers: { "content-type": "application/json" } }
    ), async () => {
      const res = await app.request("/api/messages/generate-reply", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ chatId: chat.id }).toString()
      });
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.equal(body.ok, false);
      assert.ok(body.error);

      console.log("  POST /api/messages/generate-reply (empty response �?502): ok");
    });
  });
}

// ── POST /api/messages/generate-reply-stream : stream via standard API ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  chat.messages.push({
    id: "stream-user",
    role: "user",
    content: "please stream",
    createdAt: new Date().toISOString()
  });
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  const encoder = new TextEncoder();
  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-stream" }, async () => {
    await withMockFetch(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n'));
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":" stream"}}]}\n\n'));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }
    }), { status: 200, headers: { "content-type": "text/event-stream" } }), async () => {
      const res = await app.request("/api/messages/generate-reply-stream", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ chatId: chat.id }).toString()
      });
      assert.equal(res.status, 200);
      assert.ok(res.headers.get("Content-Type").includes("text/event-stream"));

      const text = await readResponseText(res);
      assert.ok(text.includes("event: context"), "stream includes context event");
      assert.ok(text.includes("event: delta"), "stream includes delta event");
      assert.ok(text.includes("event: final"), "stream includes final event");
      assert.ok(text.includes("Hello"));
      assert.ok(text.includes("stream"));

      const updated = await getChat(chat.id, ctx);
      assert.equal(updated.messages.at(-1).role, "assistant");
      assert.equal(updated.messages.at(-1).content, "Hello stream");
    });
  });

  console.log("  POST /api/messages/generate-reply-stream: ok");
}

// ── POST /api/messages/generate-reply-stream : streams error event ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  chat.messages.push({
    id: "stream-error-user",
    role: "user",
    content: "please fail",
    createdAt: new Date().toISOString()
  });
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  await withTempSettings(ctx, { baseUrl: "", apiKey: "", model: "" }, async () => {
    const res = await app.request("/api/messages/generate-reply-stream", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ chatId: chat.id }).toString()
    });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get("Content-Type").includes("text/event-stream"));

    const text = await readResponseText(res);
    assert.ok(text.includes("event: context"), "stream includes context before error");
    assert.ok(text.includes("event: error"), "stream includes error event");

    const updated = await getChat(chat.id, ctx);
    assert.equal(updated.messages.at(-1).role, "assistant");
    assert.equal(updated.messages.at(-1).error, true);
  });

  console.log("  POST /api/messages/generate-reply-stream (error): ok");
}

// ── POST /api/messages/regenerate-last : direct service success via standard API ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  chat.messages = [
    { id: "regen-direct-user", role: "user", content: "hello", createdAt: new Date().toISOString() },
    { id: "regen-direct-assistant", role: "assistant", content: "old reply", createdAt: new Date().toISOString() }
  ];
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  let requestPayload = null;
  await withTempSettings(ctx, { baseUrl: "https://example.test/v1/", apiKey: "", model: "demo-regen" }, async () => {
    await withMockFetch(async (_url, init) => {
      requestPayload = JSON.parse(init.body);
      return new Response(JSON.stringify({
        choices: [{ message: { content: "new regenerated reply" } }]
      }), { status: 200, headers: { "content-type": "application/json" } });
    }, async () => {
      const res = await app.request("/api/messages/regenerate-last", {
        method: "POST"
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.ok(body.ok);
      assert.equal(body.data.chatId, chat.id);
      assert.equal(body.data.message.id, "regen-direct-assistant");
      assert.equal(body.data.message.content, "new regenerated reply");
      assert.ok(body.data.renderContext, "response includes renderContext");
      assert.equal(requestPayload.stream, false, "regenerate endpoint uses non-streaming model call");

      const updated = await getChat(chat.id, ctx);
      assert.equal(updated.messages.length, 2, "regenerate replaces instead of appending");
      assert.equal(updated.messages.at(-1).id, "regen-direct-assistant");
      assert.equal(updated.messages.at(-1).content, "new regenerated reply");
      assert.deepEqual(updated.messages.at(-1).allVersions, ["old reply", "new regenerated reply"]);
      assert.equal(updated.messages.at(-1).currentVersion, 1);
    });
  });

  console.log("  POST /api/messages/regenerate-last (direct success): ok");
}

// ── POST /api/messages/regenerate-last : error via standard API ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  chat.messages = [
    { id: "regen-user", role: "user", content: "hello", createdAt: new Date().toISOString() },
    { id: "regen-assistant", role: "assistant", content: "old reply", createdAt: new Date().toISOString() }
  ];
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  const res = await app.request("/api/messages/regenerate-last", {
    method: "POST"
  });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.ok, false, "missing model config returns API error");
  assert.ok(body.error);

  const updated = await getChat(chat.id, ctx);
  assert.equal(updated.messages.length, 2, "regenerate does not duplicate assistant message");
  assert.equal(updated.messages.at(-1).id, "regen-assistant");
  assert.equal(updated.messages.at(-1).error, true);

  console.log("  POST /api/messages/regenerate-last (model not configured �?422): ok");
}

// ── POST /api/messages/regenerate-last : upstream 502 �?502 ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  chat.messages = [
    { id: "regen-upstream-user", role: "user", content: "hello", createdAt: new Date().toISOString() },
    { id: "regen-upstream-asst", role: "assistant", content: "old reply", createdAt: new Date().toISOString() }
  ];
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  await withTempSettings(ctx, { baseUrl: "https://test.example/v1/", model: "test-model" }, async () => {
    await withMockFetch(async () => new Response("Bad Gateway", { status: 502, statusText: "Bad Gateway" }), async () => {
      const res = await app.request("/api/messages/regenerate-last", {
        method: "POST"
      });
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.equal(body.ok, false);
      assert.ok(body.error);

      console.log("  POST /api/messages/regenerate-last (upstream 502 �?502): ok");
    });
  });
}

// ── POST /api/messages/regenerate-last : activeChatId not exist �?404 ──

{
  const chars = await listCharacters(ctx);
  const character = chars[0];
  await writeState({ activeCharacterId: character.id, activeChatId: "ghost-chat-for-regen" }, ctx);

  const res = await app.request("/api/messages/regenerate-last", {
    method: "POST"
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  POST /api/messages/regenerate-last (activeChatId not exist �?404): ok");
}

// ── POST /api/messages/regenerate-last : no active character �?422 ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  // Set a valid activeChatId but no activeCharacterId so the character lookup fails
  await writeState({ activeCharacterId: null, activeChatId: chat.id }, ctx);

  const res = await app.request("/api/messages/regenerate-last", {
    method: "POST"
  });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  POST /api/messages/regenerate-last (no character �?422): ok");
}

// ── POST /api/messages/regenerate-last : no assistant message �?422 ──

{
  const { character, chat } = await setupCharacterAndChat(ctx);
  // Only a user message, no assistant message to regenerate
  chat.messages = [
    { id: "regen-no-asst-user", role: "user", content: "hello", createdAt: new Date().toISOString() }
  ];
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);

  const res = await app.request("/api/messages/regenerate-last", {
    method: "POST"
  });
  assert.equal(res.status, 422);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  POST /api/messages/regenerate-last (no assistant message �?422): ok");
}

// ── POST /api/messages/switch-version ──

{
  const createRes = await app.request("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "SwitchTestChar" }).toString()
  });
  const createBody = await createRes.json();
  assert.ok(createBody.ok);
  const charId = createBody.data.character.id;

  let chat = await createChat({ id: charId, name: "SwitchTestChar", greeting: "" }, ctx);
  chat.messages = [
    { id: "switch-user-msg", role: "user", content: "hello", createdAt: new Date().toISOString() },
    { id: "switch-msg", role: "assistant", content: "current reply", allVersions: ["old reply", "current reply"], currentVersion: 1, createdAt: new Date().toISOString() }
  ];
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: charId, activeChatId: chat.id }, ctx);

  const res = await app.request("/api/messages/switch-version", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ chatId: chat.id, messageId: "switch-msg", versionIdx: "0" }).toString()
  });

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.equal(body.data.chatId, chat.id);
  assert.equal(body.data.message.id, "switch-msg");
  assert.equal(body.data.message.content, "old reply");
  assert.equal(body.data.message.currentVersion, 0);
  assert.ok(body.data.renderContext, "response includes renderContext");

  const updatedChat = await getChat(chat.id, ctx);
  const updatedMsg = updatedChat.messages.find(m => m.id === "switch-msg");
  assert.ok(updatedMsg);
  assert.equal(updatedMsg.content, "old reply");
  assert.equal(updatedMsg.currentVersion, 0);

  const state = await readState(ctx);
  assert.equal(state.activeChatId, chat.id);

  console.log("  POST /api/messages/switch-version: ok");
}

// ── POST /api/messages/switch-version : invalid version index returns error ──

{
  const createRes = await app.request("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "SwitchInvalidChar" }).toString()
  });
  const createBody = await createRes.json();
  assert.ok(createBody.ok);
  const charId = createBody.data.character.id;

  let chat = await createChat({ id: charId, name: "SwitchInvalidChar", greeting: "" }, ctx);
  chat.messages = [
    { id: "switch-invalid-user", role: "user", content: "hello", createdAt: new Date().toISOString() },
    { id: "switch-invalid-msg", role: "assistant", content: "current reply", allVersions: ["old reply", "current reply"], currentVersion: 1, createdAt: new Date().toISOString() }
  ];
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: charId, activeChatId: chat.id }, ctx);

  const res = await app.request("/api/messages/switch-version", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ chatId: chat.id, messageId: "switch-invalid-msg", versionIdx: "99" }).toString()
  });

  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("版本不存�?));

  const updatedChat = await getChat(chat.id, ctx);
  const updatedMsg = updatedChat.messages.find(m => m.id === "switch-invalid-msg");
  assert.equal(updatedMsg.content, "current reply");
  assert.equal(updatedMsg.currentVersion, 1);

  const state = await readState(ctx);
  assert.equal(state.activeChatId, chat.id);

  console.log("  POST /api/messages/switch-version (invalid version): ok");
}

// ── POST /api/messages/switch-version : missing params returns error ──

{
  const res = await app.request("/api/messages/switch-version", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ chatId: "dummy", messageId: "dummy" }).toString()
    // missing versionIdx
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("参数不完�?));

  console.log("  POST /api/messages/switch-version (missing params): ok");
}

// ── POST /api/messages/switch-version : corrupted character file �?catch-all 500 ──

{
  const createRes = await app.request("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "SwitchErrorChar" }).toString()
  });
  const createBody = await createRes.json();
  assert.ok(createBody.ok);
  const charId = createBody.data.character.id;

  let chat = await createChat({ id: charId, name: "SwitchErrorChar", greeting: "" }, ctx);
  chat.messages = [
    { id: "switch-error-msg", role: "assistant", content: "test content", allVersions: ["v0", "v1"], currentVersion: 1, createdAt: new Date().toISOString() }
  ];
  await writeChat(chat, ctx);
  await writeState({ activeCharacterId: charId, activeChatId: chat.id }, ctx);

  // Corrupt the character file so getCharacter(chat.characterId) throws a SyntaxError
  // that propagates through readJson (not caught by its ENOENT guard)
  const charFilePath = path.join(paths(ctx).characters, `${charId}.json`);
  const originalCharData = await fs.readFile(charFilePath, "utf8");
  await fs.writeFile(charFilePath, "{corrupted");

  try {
    const res = await app.request("/api/messages/switch-version", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ chatId: chat.id, messageId: "switch-error-msg", versionIdx: "0" }).toString()
    });

    assert.equal(res.status, 500);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.ok(body.error);

    console.log("  POST /api/messages/switch-version (corrupted character �?500): ok");
  } finally {
    // Restore character file to avoid polluting subsequent tests
    await fs.writeFile(charFilePath, originalCharData);
  }
}

console.log("api-messages tests ok");
