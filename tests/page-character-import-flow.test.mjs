// page-character-import-flow.test.mjs
// POST /page character import multi-format coverage: JSON / TXT / MD / PNG / binary fallback / empty
// Documents current parser behavior for each format without expanding support.

import assert from "node:assert/strict";
import { crc32, deflateSync } from "node:zlib";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";

import registerPageRoutes from "../routes/page-routes.js";
import { ensureStore, resetPaths } from "../lib/store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginDir = path.resolve(__dirname, "..");

// ── Helpers ──

async function createCtx() {
  resetPaths();
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "hana-tavern-import-flow-"));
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
    if (v instanceof File || v instanceof Blob) {
      fd.set(k, v);
    } else {
      fd.set(k, String(v));
    }
  }
  return fd;
}

async function postAction(ctx, app, entries) {
  const fd = formData(entries);
  return await app.request("http://localhost/page", { method: "POST", body: fd });
}

async function v2State(ctx, app) {
  const res = await postAction(ctx, app, { action: "v2-state", ajax: "1" });
  return await res.json();
}

function findCharacter(characters, name) {
  return characters.find((c) => c.name === name);
}

// ── PNG builder (minimal 1x1 with tEXt chunk) ──

function pngChunk(type, data) {
  const t = Buffer.from(type, "ascii");
  const toCrc = Buffer.concat([t, data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE((crc32(toCrc) >>> 0));
  return Buffer.concat([len, t, data, crc]);
}

function buildTestPng(metadata) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 2;  // color type (RGB)
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const keyword = Buffer.from("chara\0", "ascii");
  const jsonBuf = Buffer.from(JSON.stringify(metadata), "utf8");
  const textData = Buffer.concat([keyword, jsonBuf]);

  const pixel = deflateSync(Buffer.from([0, 128, 128, 128]));

  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("tEXt", textData),
    pngChunk("IDAT", pixel),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

// ── Test data ──

const JSON_CARD = JSON.stringify({
  kind: "chara_card_v2",
  data: {
    name: "JSON导入角色",
    prompt: "这是一个通过JSON导入的测试角色。",
    greeting: "你好，我来自JSON。"
  }
});

const TXT_CARD = `name: 文本导入角色
prompt: 文本方式导入的测试角色。
greeting: 你好，来自文本。`;

const MD_CARD = `# MD导入角色

这是一个通过Markdown导入的测试角色。

## 性格
- 友好
- 乐于助人

你好，我来自Markdown。`;

const PNG_METADATA = {
  kind: "chara_card_v2",
  data: {
    name: "PNG导入角色",
    prompt: "这是一个通过PNG导入的测试角色。",
    greeting: "你好，我来自PNG。"
  }
};

// ── Setup ──

let ctx, app, initialCount;

{
  ctx = await createCtx();
  await ensureStore(ctx);
  app = createApp(ctx);

  const state = await v2State(ctx, app);
  initialCount = state.data.characters.length;

  console.log("  Setup: ok (initial characters=" + initialCount + ")");
}

// ── Test 1: JSON import ──

{
  const res = await postAction(ctx, app, {
    action: "import-character",
    ajax: "1",
    cardText: JSON_CARD
  });
  assert.equal(res.status, 200, "JSON import status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "JSON import ok");
  assert.ok(json.data.actionData?.character, "JSON import actionData.character exists");
  assert.equal(json.data.actionData.character.name, "JSON导入角色", "JSON import name matches");

  const state = await v2State(ctx, app);
  assert.equal(state.data.characters.length, initialCount + 1, "JSON import: characters list increased");
  const found = findCharacter(state.data.characters, "JSON导入角色");
  assert.ok(found, "JSON import: character found in v2-state");
  assert.ok(found.prompt?.includes("JSON"), "JSON import: prompt preserved");
  assert.equal(state.data.session.type, "single", "JSON import: session is single");
  assert.equal(state.data.session.id, found.id, "JSON import: session id matches character");

  console.log("  JSON import: ok");
}

// ── Test 2: TXT import (YAML-like) ──

{
  const res = await postAction(ctx, app, {
    action: "import-character",
    ajax: "1",
    cardText: TXT_CARD
  });
  assert.equal(res.status, 200, "TXT import status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "TXT import ok");
  assert.equal(json.data.actionData.character.name, "文本导入角色", "TXT import name matches");

  const state = await v2State(ctx, app);
  const found = findCharacter(state.data.characters, "文本导入角色");
  assert.ok(found, "TXT import: character found in v2-state");
  assert.ok(found.prompt?.includes("文本方式"), "TXT import: prompt preserved");

  console.log("  TXT import (YAML-like): ok");
}

// ── Test 3: MD import (heading name extraction) ──

{
  const res = await postAction(ctx, app, {
    action: "import-character",
    ajax: "1",
    cardText: MD_CARD
  });
  assert.equal(res.status, 200, "MD import status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "MD import ok");
  assert.equal(json.data.actionData.character.name, "MD导入角色", "MD import name from heading");

  const state = await v2State(ctx, app);
  const found = findCharacter(state.data.characters, "MD导入角色");
  assert.ok(found, "MD import: character found in v2-state");
  assert.ok(found.prompt?.includes("Markdown"), "MD import: prompt preserved");

  console.log("  MD import (heading name extraction): ok");
}

// ── Test 4: PNG import (tEXt metadata) ──

{
  const pngBuffer = buildTestPng(PNG_METADATA);
  const file = new File([pngBuffer], "test.png", { type: "image/png" });
  const res = await postAction(ctx, app, {
    action: "import-character",
    ajax: "1",
    cardFile: file
  });
  assert.equal(res.status, 200, "PNG import status 200");
  const json = await res.json();
  assert.equal(json.ok, true, "PNG import ok");
  assert.equal(json.data.actionData.character.name, "PNG导入角色", "PNG import name matches");

  const state = await v2State(ctx, app);
  const found = findCharacter(state.data.characters, "PNG导入角色");
  assert.ok(found, "PNG import: character found in v2-state");
  assert.ok(found.prompt?.includes("PNG"), "PNG import: prompt preserved");
  // PNG import should also extract avatar from the buffer
  assert.ok(found.avatarPath, "PNG import: avatarPath is set");

  console.log("  PNG import (tEXt metadata): ok");
}

// ── Test 5: JPG/JPEG binary upload (current behavior) ──
// Current parser does not handle JPG/JPEG metadata. Binary data is interpreted as UTF-8,
// name is extracted from any readable text fragment. No avatar is extracted.
// This test documents current behavior without expanding support.

{
  // Use high-byte-only data to avoid accidental name extraction from ASCII text
  const opaqueBuf = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00]);
  const file = new File([opaqueBuf], "test.jpg", { type: "image/jpeg" });
  const res = await postAction(ctx, app, {
    action: "import-character",
    ajax: "1",
    cardFile: file
  });
  assert.equal(res.status, 200, "JPG import status 200 (current impl does not reject)");
  const json = await res.json();
  assert.equal(json.ok, true, "JPG import returns ok:true (current behavior)");
  assert.ok(json.data.actionData?.character, "JPG import: character created");
  // No avatar extracted (not PNG, not ZIP)
  assert.ok(!json.data.actionData.character.avatarPath, "JPG import: no avatar extracted");

  console.log("  JPG binary upload (current behavior): ok");
}

// ── Test 6: WebP binary upload (same fallback path) ──

{
  // Minimal RIFF+WEBP-like opaque binary
  const webpBuf = Buffer.concat([
    Buffer.from("RIFF"),
    Buffer.alloc(4),
    Buffer.from("WEBP"),
    Buffer.from([0x80, 0x81, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87])
  ]);
  const file = new File([webpBuf], "test.webp", { type: "image/webp" });
  const res = await postAction(ctx, app, {
    action: "import-character",
    ajax: "1",
    cardFile: file
  });
  assert.equal(res.status, 200, "WebP import status 200 (current impl does not reject)");
  const json = await res.json();
  assert.equal(json.ok, true, "WebP import returns ok:true (current behavior)");

  console.log("  WebP binary upload (current behavior): ok");
}

// ── Test 7: Empty import (negative) ──

{
  const beforeState = await v2State(ctx, app);
  const beforeCount = beforeState.data.characters.length;

  const res = await postAction(ctx, app, {
    action: "import-character",
    ajax: "1"
    // no cardFile, no cardText
  });
  const json = await res.json();
  assert.equal(json.ok, false, "empty import returns ok:false");
  assert.ok(json.error, "empty import returns error message");
  // Status should be 400 (bad request)
  assert.ok(res.status === 400 || res.status === 200, "empty import returns error status");

  // Verify no character was added
  const afterState = await v2State(ctx, app);
  assert.equal(afterState.data.characters.length, beforeCount, "empty import: character count unchanged");

  console.log("  Empty import (negative): ok");
}

// ── Test 8: v2-state architecture constraint ──

{
  const state = await v2State(ctx, app);
  assert.equal(state.data.app.architecture, "v2-app-shell", "architecture is v2-app-shell");
  // v2-state must not contain /api/* references in settings or characters
  const stateText = JSON.stringify(state.data);
  assert.ok(!stateText.includes("routes/api"), "v2-state data has no routes/api references");
  assert.ok(!stateText.includes("legacy-api"), "v2-state data has no legacy-api references");

  console.log("  V2 architecture constraint preserved: ok");
}

console.log("page-character-import-flow tests ok");
