// Actions: character-related handlers
// Covers: save-character, select-character, import-character

import assert from "node:assert/strict";
import { createTestCtx } from "./helpers.mjs";
import { handleAction } from "../routes/actions/index.js";
import { ensureStore, readState } from "../lib/store.js";
import { createCharacter, getCharacter, listCharacters } from "../lib/characters.js";

// ── save-character ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);

  const character = await createCharacter({ name: "需编辑", prompt: "" }, ctx);
  const charId = character.id;

  // Edit
  const body = {
    action: "save-character",
    id: charId,
    name: "已编辑角色",
    prompt: "这是编辑后的设定。",
    greeting: "你好，我是编辑后的角色。"
  };
  const r = await handleAction(body, ctx);
  assert.equal(r?.type, "ok");

  const updated = await getCharacter(charId, ctx);
  assert.equal(updated.name, "已编辑角色");
  assert.equal(updated.prompt, "这是编辑后的设定。");

  console.log("  save-character: ok");
}

// ── select-character ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);

  const character = await createCharacter({ name: "选择测试", prompt: "" }, ctx);
  const charId = character.id;

  const body = { action: "select-character", characterId: charId };
  const r = await handleAction(body, ctx);
  assert.equal(r, null, "select-character returns null on success");

  const state = await readState(ctx);
  assert.equal(state.activeCharacterId, charId);

  console.log("  select-character: ok");
}

// ── import-character (JSON text) ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);

  const cardText = JSON.stringify({
    spec: "chara_card_v2",
    data: {
      name: "导入测试",
      description: "从 JSON 导入",
      first_mes: "初次见面。",
      tags: ["test"]
    }
  });

  const body = { action: "import-character", cardText };
  const r = await handleAction(body, ctx);
  assert.equal(r?.type, "ok");

  const chars = await listCharacters(ctx);
  const imported = chars.find(c => c.name === "导入测试");
  assert.ok(imported, "imported character should exist");
  assert.equal(imported.greeting, "初次见面。");

  console.log("  import-character JSON: ok");
}

// ── export-character ──

{
  const ctx = await createTestCtx();
  await ensureStore(ctx);

  const character = await createCharacter({
    name: "导出测试",
    userIdentity: "学长",
    prompt: "导出设定。",
    greeting: "导出开场白。",
    scenario: "导出场景。",
    exampleDialogue: "导出示例。",
    creatorNotes: "导出备注。",
    tags: ["export", "test"]
  }, ctx);

  const r = await handleAction({ action: "export-character", ajax: "1", characterId: character.id }, ctx);
  assert.equal(r?.type, "ajax-ok");
  assert.equal(r.data.character.name, "导出测试");
  assert.equal(r.data.character.userIdentity, "学长");
  assert.deepEqual(r.data.character.tags, ["export", "test"]);
  assert.match(r.data.fileName, /导出测试\.json$/);

  console.log("  export-character: ok");
}

console.log("actions-character tests ok");
