// API route tests �?character CRUD endpoints
// Covers: GET/POST /api/characters, GET /api/characters/:id, POST /api/characters/:id,
//         POST /api/characters/:id/select, POST /api/characters/import, DELETE /api/characters/:id,
//         avatar/background upload, PNG card import, missing/malformed cases

import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import { paths, readState } from "../../lib/store.js";
import { getCharacter, listCharacters } from "../../lib/characters.js";
import { createTestApp } from "./helpers.mjs";

const { app, ctx } = await createTestApp();

// ── GET /api/characters : initial empty list ──

{
  const res = await app.request("/api/characters");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.ok(Array.isArray(body.data.characters));
  assert.equal(body.data.characters.length, 0);

  console.log("  GET /api/characters (empty): ok");
}

// ── POST /api/characters : create character ──

{
  const res = await app.request("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "测试角色A" }).toString()
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.ok(body.message.includes("已创�?) || body.message.includes("已保�?));
  assert.ok(body.data.character, "response includes character");
  assert.equal(body.data.character.name, "测试角色A");
  assert.ok(body.data.activeCharacterId, "activeCharacterId set");

  console.log("  POST /api/characters (create): ok");
}

// ── GET /api/characters : populated list ──

{
  const res = await app.request("/api/characters");
  const body = await res.json();
  assert.ok(body.ok);
  assert.equal(body.data.characters.length, 1);
  assert.equal(body.data.characters[0].name, "测试角色A");
  assert.ok(body.data.activeCharacterId);

  console.log("  GET /api/characters (populated): ok");
}

// ── GET /api/characters/:id : existing character ──

{
  const chars = await listCharacters(ctx);
  const charId = chars[0].id;

  const res = await app.request(`/api/characters/${charId}`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.ok(body.data.character);
  assert.equal(body.data.character.name, "测试角色A");
  assert.ok(Array.isArray(body.data.chats));
  assert.equal(body.data.isActive, true);

  console.log("  GET /api/characters/:id (existing): ok");
}

// ── GET /api/characters/:id : missing character returns 404 ──

{
  const res = await app.request("/api/characters/nonexistent-id-12345");
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  GET /api/characters/:id (missing 404): ok");
}

// ── POST /api/characters/:id : save/update character ──

{
  const chars = await listCharacters(ctx);
  const charId = chars[0].id;

  const res = await app.request(`/api/characters/${charId}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "测试角色A-编辑", prompt: "编辑后的设定" }).toString()
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.equal(body.data.activeCharacterId, charId);
  assert.ok(body.data.activeChatId, "save response includes active chat id");

  const updated = await getCharacter(charId, ctx);
  assert.equal(updated.name, "测试角色A-编辑");
  assert.ok(updated.prompt.includes("编辑后的设定"));

  const state = await readState(ctx);
  assert.equal(state.activeCharacterId, charId);
  assert.equal(state.activeChatId, body.data.activeChatId);

  console.log("  POST /api/characters/:id (save): ok");
}

// ── POST /api/characters/:id : save missing character returns 404 ──

{
  const ghostId = "ghost-save-char-id";
  const stateBefore = await readState(ctx);
  const res = await app.request(`/api/characters/${ghostId}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "Ghost Save" }).toString()
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("角色不存�?));

  const character = await getCharacter(ghostId, ctx);
  assert.equal(character, null, "save missing id must not create a character");

  const stateAfter = await readState(ctx);
  assert.equal(stateAfter.activeCharacterId, stateBefore.activeCharacterId);
  assert.equal(stateAfter.activeChatId, stateBefore.activeChatId);

  console.log("  POST /api/characters/:id (save missing): ok");
}

// ── POST /api/characters/:id/select : switch active character ──

{
  // Create a second character first
  const createRes = await app.request("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "测试角色B" }).toString()
  });
  const createBody = await createRes.json();
  const charBId = createBody.data.activeCharacterId;

  // Create a third character
  await app.request("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "测试角色C" }).toString()
  });

  // Select character B
  const selectRes = await app.request(`/api/characters/${charBId}/select`, {
    method: "POST"
  });
  assert.equal(selectRes.status, 200);
  const selectBody = await selectRes.json();
  assert.ok(selectBody.ok);
  assert.ok(Array.isArray(selectBody.data.chats), "select payload includes chats");
  assert.ok(selectBody.data.chats.length >= 1, "selected character has a chat list");
  assert.ok(selectBody.data.chats.every(chat => chat.characterId === charBId), "selected chat list belongs to selected character");

  const state = await readState(ctx);
  assert.equal(state.activeCharacterId, charBId);

  console.log("  POST /api/characters/:id/select: ok");
}

// ── POST /api/characters/:id/select : missing character ──

{
  const res = await app.request("/api/characters/ghost-character-id/select", {
    method: "POST"
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("角色不存�?));

  console.log("  POST /api/characters/:id/select (missing): ok");
}

// ── POST /api/characters/import : import from cardText ──

{
  const cardText = JSON.stringify({
    spec: "chara_card_v2",
    data: {
      name: "导入测试角色",
      description: "�?API 导入的测试角�?,
      first_mes: "你好，我是导入的角色�?
    }
  });

  const res = await app.request("/api/characters/import", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ cardText }).toString()
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);

  const chars = await listCharacters(ctx);
  const imported = chars.find(c => c.name === "导入测试角色");
  assert.ok(imported, "imported character exists");
  assert.equal(imported.greeting, "你好，我是导入的角色�?);

  console.log("  POST /api/characters/import: ok");
}

// ── POST /api/characters/import : malformed cardText creates named character ──
// �?Current behavior: bad JSON falls through to plaintext import. extractNameFromText
//    picks up "{bad json" as the name (first line, under 80 chars, not generic).
//    Falls back to "Imported Character" only when extractNameFromText returns empty.

{
  const res = await app.request("/api/characters/import", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ cardText: "{bad json" }).toString()
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok, "malformed input returns ok");

  const chars = await listCharacters(ctx);
  const created = chars.find(c => c.name === "{bad json");
  assert.ok(created, "character was created with name extracted from text");
  assert.ok(created.prompt.includes("{bad json"), "prompt preserves raw input");

  console.log("  POST /api/characters/import (malformed): ok");
}

// ── POST /api/characters/import : empty input returns 400 ──

{
  const res = await app.request("/api/characters/import", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({}).toString()
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  POST /api/characters/import (empty): ok");
}

// ── POST /api/characters/import : empty cardText returns 400 ──

{
  const res = await app.request("/api/characters/import", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ cardText: "" }).toString()
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error);

  console.log("  POST /api/characters/import (empty cardText): ok");
}

// ── DELETE /api/characters/:id : delete character ──

{
  const chars = await listCharacters(ctx);
  const charsCount = chars.length;

  // Delete the first character
  const targetId = chars[0].id;
  const targetName = chars[0].name;

  const res = await app.request(`/api/characters/${targetId}`, {
    method: "DELETE"
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);

  // Verify deleted
  const deleted = await getCharacter(targetId, ctx);
  assert.equal(deleted, null, "character file removed");

  const state = await readState(ctx);
  if (state.activeCharacterId === targetId) {
    assert.equal(state.activeCharacterId, null, "activeCharacterId cleared when deleted character was active");
  }

  console.log("  DELETE /api/characters/:id: ok");
}

// ── DELETE /api/characters/:id : on missing character returns 404 ──

{
  const res = await app.request("/api/characters/ghost-id-does-not-exist", {
    method: "DELETE"
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.ok(body.error.includes("角色不存�?));

  console.log("  DELETE /api/characters/:id (missing): ok");
}

// ── POST /api/characters/:id (avatar/background upload) ──

{
  const createRes = await app.request("/api/characters", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "AvatarTestChar" }).toString()
  });
  const createBody = await createRes.json();
  assert.ok(createBody.ok);
  const charId = createBody.data.character.id;

  const pngSig = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  const padding = new Uint8Array(32);

  const formData = new FormData();
  formData.append("name", "带头像背景角�?);
  formData.append("prompt", "有图片资�?);
  formData.append("avatarFile", new File([pngSig, padding], "avatar.png", { type: "image/png" }));
  formData.append("backgroundFile", new File([pngSig, padding], "background.png", { type: "image/png" }));
  formData.append("backgroundBlur", "7");

  const res = await app.request(`/api/characters/${charId}`, {
    method: "POST",
    body: formData
  });

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);

  const character = await getCharacter(charId, ctx);
  assert.equal(character.avatarPath, "avatar.png");
  assert.ok(character.avatarUpdatedAt, "avatarUpdatedAt exists");
  assert.equal(character.backgroundPath, "background.png");
  assert.equal(character.backgroundBlur, 7);

  const charAssetsDir = path.join(paths(ctx).assets, "characters", charId);
  const avatarStat = await fs.stat(path.join(charAssetsDir, "avatar.png")).catch(() => null);
  assert.ok(avatarStat, "avatar file exists on disk");
  assert.ok(avatarStat.isFile());
  const bgStat = await fs.stat(path.join(charAssetsDir, "background.png")).catch(() => null);
  assert.ok(bgStat, "background file exists on disk");
  assert.ok(bgStat.isFile());

  const state = await readState(ctx);
  assert.equal(state.activeCharacterId, charId);
  assert.ok(state.activeChatId, "activeChatId exists");

  console.log("  POST /api/characters/:id (avatar/background upload): ok");
}

// ── POST /api/characters/import (PNG card with avatar) ──

{
  function createPngWithText(keyword, text) {
    const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = createPngChunk("IHDR", Buffer.from([
      0x00, 0x00, 0x00, 0x01,
      0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00
    ]));
    const textChunk = createPngChunk("tEXt", Buffer.concat([
      Buffer.from(keyword, "latin1"),
      Buffer.from([0]),
      Buffer.from(text, "utf8")
    ]));
    const iend = createPngChunk("IEND", Buffer.alloc(0));
    return Buffer.concat([signature, ihdr, textChunk, iend]);
  }

  function createPngChunk(type, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([
      length,
      Buffer.from(type, "latin1"),
      data,
      Buffer.alloc(4)
    ]);
  }

  const cardJson = JSON.stringify({
    spec: "chara_card_v2",
    data: {
      name: "PNG-Import-Test",
      description: "Testing PNG card import.",
      first_mes: "Hello from PNG."
    }
  });

  const pngCard = createPngWithText("chara", Buffer.from(cardJson, "utf8").toString("base64"));

  const formData = new FormData();
  formData.append("cardFile", new File([pngCard], "card.png", { type: "image/png" }));

  const res = await app.request("/api/characters/import", {
    method: "POST",
    body: formData
  });

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.ok);
  assert.ok(body.data.character, "response includes character");
  assert.equal(body.data.character.name, "PNG-Import-Test");

  const importedChar = await getCharacter(body.data.character.id, ctx);
  assert.ok(importedChar);
  assert.equal(importedChar.avatarPath, "avatar.png", "PNG card sets avatarPath");
  assert.ok(importedChar.avatarUpdatedAt, "avatarUpdatedAt exists");

  const charAssetsDir = path.join(paths(ctx).assets, "characters", importedChar.id);
  const avatarStat = await fs.stat(path.join(charAssetsDir, "avatar.png")).catch(() => null);
  assert.ok(avatarStat, "avatar file exists on disk");
  assert.ok(avatarStat.isFile());

  const state = await readState(ctx);
  assert.equal(state.activeCharacterId, importedChar.id);
  assert.ok(state.activeChatId, "activeChatId exists");

  console.log("  POST /api/characters/import (PNG card): ok");
}

console.log("api-characters tests ok");
