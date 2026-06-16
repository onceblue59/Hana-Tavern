// page-character-delete-flow.test.mjs
// POST /page character deletion coverage for the active single-chat session.

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";

import registerPageRoutes from "../routes/page-routes.js";
import { ensureStore, paths, readState, resetPaths, writeState, setSessionUpdate } from "../lib/store.js";
import { createCharacter, getCharacter } from "../lib/characters.js";
import { createChat, getChat } from "../lib/chats.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginDir = path.resolve(__dirname, "..");

async function createCtx() {
  resetPaths();
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "hana-tavern-delete-flow-"));
  return { dataDir, pluginDir, log: { info() {}, warn() {}, error() {} } };
}

function createApp(ctx) {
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

async function postAction(app, entries) {
  return await app.request("http://localhost/page", {
    method: "POST",
    body: formData({ ajax: "1", ...entries })
  });
}

let ctx, app, character, chat;

{
  ctx = await createCtx();
  await ensureStore(ctx);
  app = createApp(ctx);

  character = await createCharacter({
    name: "Delete Flow Character",
    prompt: "Delete flow prompt."
  }, ctx);
  chat = await createChat(character, ctx);

  await writeState({
    ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id })
  }, ctx);

  console.log("  Setup: ok");
}

{
  const beforeCharacter = await getCharacter(character.id, ctx);
  const beforeChat = await getChat(chat.id, ctx);
  assert.ok(beforeCharacter, "character exists before delete");
  assert.ok(beforeChat, "chat exists before delete");

  const res = await postAction(app, {
    action: "delete-character",
    characterId: character.id
  });
  assert.equal(res.status, 200, "delete-character status 200");

  const json = await res.json();
  assert.equal(json.ok, true, "delete-character ok");
  assert.ok(json.data?.state, "delete-character returns refreshed V2 state");
  assert.equal(json.data.state.session, null, "response state session is cleared");
  assert.equal(json.data.state.activeCharacter, null, "response activeCharacter is cleared");
  assert.equal(json.data.state.activeChat, null, "response activeChat is cleared");
  assert.ok(
    !json.data.state.characters.some((item) => item.id === character.id),
    "response character list no longer contains deleted character"
  );

  console.log("  POST /page delete-character: ok");
}

{
  const deletedCharacter = await getCharacter(character.id, ctx);
  const deletedChat = await getChat(chat.id, ctx);
  assert.equal(deletedCharacter, null, "character file removed");
  assert.equal(deletedChat, null, "single chat file removed");

  const state = await readState(ctx);
  assert.equal(state.currentSession, null, "currentSession cleared");
  assert.equal(state.activeCharacterId, null, "activeCharacterId cleared");
  assert.equal(state.activeChatId, null, "activeChatId cleared");
  assert.equal(state.activeMode, "single", "activeMode reset to single");

  console.log("  Character and single chat removed: ok");
}

{
  const stateRes = await postAction(app, { action: "v2-state" });
  assert.equal(stateRes.status, 200, "v2-state status 200");
  const stateJson = await stateRes.json();
  assert.equal(stateJson.ok, true, "v2-state ok");
  assert.equal(stateJson.data.session, null, "v2-state session remains cleared");
  assert.equal(stateJson.data.activeCharacter, null, "v2-state activeCharacter remains null");
  assert.equal(stateJson.data.activeChat, null, "v2-state activeChat remains null");
  assert.ok(
    !stateJson.data.characters.some((item) => item.id === character.id),
    "v2-state character list excludes deleted character"
  );

  console.log("  POST /page v2-state after delete: ok");
}

{
  const missingRes = await postAction(app, {
    action: "delete-character",
    characterId: character.id
  });
  assert.equal(missingRes.status, 400, "missing character delete returns 400");
  const missingJson = await missingRes.json();
  assert.equal(missingJson.ok, false, "missing character delete returns ok:false");
  assert.ok(missingJson.error, "missing character delete returns error");

  console.log("  Missing character delete rejected: ok");
}

{
  const appJs = await fs.readFile(path.join(pluginDir, "assets", "v2-app.js"), "utf8");
  assert.ok(!appJs.includes('"/api/'), "client JS no /api/* string literals");
  assert.ok(!appJs.includes("'/api/"), "client JS no /api/* string literals");

  console.log("  No /api/* dependency: ok");
}

console.log("page-character-delete-flow tests ok");
