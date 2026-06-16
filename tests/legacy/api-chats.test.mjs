// API route tests �?chat CRUD endpoints
// Covers: POST /api/chats, POST /api/chats/:id/select, DELETE /api/chats/:id,
//         missing/invalid chat cases

import assert from "node:assert/strict";
import { readState, writeState } from "../../lib/store.js";
import { listCharacters } from "../../lib/characters.js";
import { getChat, listChatsForCharacter } from "../../lib/chats.js";
import { createTestApp, setupCharacterAndChat } from "./helpers.mjs";

const { app, ctx } = await createTestApp();

// Setup: create a character via API so listCharacters() returns something
{
  const setupRes = await app.request("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "聊天测试角色" }).toString()
  });
  const setupBody = await setupRes.json();
  assert.ok(setupBody.ok, "setup: character created");
  console.log("  Setup: test character created");
}

// ── POST /api/chats : create new chat ──

{
  const chars = await listCharacters(ctx);
  const character = chars[0];

  const res = await app.request("/api/chats", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ characterId: character.id }).toString()
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.ok(body.data.chat, "response includes chat");
  assert.ok(body.data.character, "response includes character context");
  assert.equal(body.data.character.id, character.id);
  assert.ok(Array.isArray(body.data.messages), "response includes renderable messages");
  assert.equal(body.data.activeCharacterId, character.id);
  assert.ok(body.data.activeChatId, "activeChatId set");

  const state = await readState(ctx);
  assert.equal(state.activeChatId, body.data.activeChatId);

  console.log("  POST /api/chats (create): ok");
}

// ── POST /api/chats : missing characterId returns error ──

{
  const res = await app.request("/api/chats", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({}).toString()
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("参数不完�?));

  console.log("  POST /api/chats (missing characterId): ok");
}

// ── POST /api/chats : nonexistent characterId returns error ──

{
  const res = await app.request("/api/chats", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ characterId: "ghost-char-for-chat" }).toString()
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("角色不存�?));

  console.log("  POST /api/chats (nonexistent characterId): ok");
}

// ── POST /api/chats/:id/select : select chat ──

{
  const chars = await listCharacters(ctx);
  const character = chars[0];
  const allChats = await listChatsForCharacter(character.id, ctx);
  const targetChat = allChats[0];

  const res = await app.request("/api/chats/" + encodeURIComponent(targetChat.id) + "/select", {
    method: "POST"
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.equal(body.data.chatId, targetChat.id);
  assert.ok(Array.isArray(body.data.messages), "select payload includes messages");
  assert.ok(body.data.renderContext, "select payload includes renderContext");

  const state = await readState(ctx);
  assert.equal(state.activeChatId, targetChat.id);

  console.log("  POST /api/chats/:id/select: ok");
}

// ── POST /api/chats/:id/select : missing chat returns 404 ──

{
  const res = await app.request("/api/chats/ghost-chat-id/select", {
    method: "POST"
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("聊天不存�?));

  console.log("  POST /api/chats/:id/select (missing): ok");
}

// ── DELETE /api/chats/:id : delete chat ──

{
  const chars = await listCharacters(ctx);
  const character = chars[0];
  const allChats = await listChatsForCharacter(character.id, ctx);
  const targetChat = allChats[allChats.length - 1];

  const res = await app.request("/api/chats/" + encodeURIComponent(targetChat.id), {
    method: "DELETE"
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);

  // Verify deleted
  const deleted = await getChat(targetChat.id, ctx);
  assert.equal(deleted, null, "chat file removed");

  console.log("  DELETE /api/chats/:id: ok");
}

// ── DELETE /api/chats/:id : deleting active chat clears activeChatId ──

{
  const { character, chat: activeChat } = await setupCharacterAndChat(ctx);
  await writeState({ activeCharacterId: character.id, activeChatId: activeChat.id }, ctx);

  const res = await app.request("/api/chats/" + encodeURIComponent(activeChat.id), {
    method: "DELETE"
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.equal(body.data.activeCharacterId, character.id);
  assert.equal(body.data.activeChatId, null);
  assert.ok(Array.isArray(body.data.chats), "response includes remaining chats list");
  assert.ok(body.data.character, "response keeps active character context");

  const deleted = await getChat(activeChat.id, ctx);
  assert.equal(deleted, null, "active chat file removed");

  const state = await readState(ctx);
  assert.equal(state.activeCharacterId, character.id);
  assert.equal(state.activeChatId, null);

  console.log("  DELETE /api/chats/:id (active): ok");
}

// ── DELETE /api/chats/:id : on missing chat �?404 ──

{
  const res = await app.request("/api/chats/ghost-chat-does-not-exist", {
    method: "DELETE"
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  DELETE /api/chats/:id (missing): ok");
}

console.log("api-chats tests ok");
