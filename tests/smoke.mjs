import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createChat } from "../lib/chats.js";
import { createCharacter, listCharacters, parseCharacterInput } from "../lib/characters.js";
import { buildSystemPrompt } from "../lib/llm.js";
import { ensureStore, paths, readState, writeState } from "../lib/store.js";

const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "hana-tavern-smoke-"));
const ctx = { dataDir };

await ensureStore(ctx);
assert.equal(paths(ctx).root, dataDir);

const parsedJson = parseCharacterInput(JSON.stringify({
  spec: "chara_card_v2",
  data: {
    name: "JSON 角色",
    description: "安静、可靠。",
    first_mes: "你好。",
    tags: ["json", "tavern"]
  }
}));
assert.equal(parsedJson.name, "JSON 角色");
assert.equal(parsedJson.greeting, "你好。");

const parsedHanaPackage = parseCharacterInput(`
package:
  name: "mutsumi-character-card"
  displayName: "若叶睦"
agent:
  name: "若叶睦"
  ishiki: |
    你是若叶睦。
`);
assert.equal(parsedHanaPackage.name, "若叶睦");
assert.ok(parsedHanaPackage.prompt.includes("agent:"));

const pngCard = createPngWithText("chara", Buffer.from(JSON.stringify({
  spec: "chara_card_v2",
  data: {
    name: "PNG 角色",
    description: "来自 PNG 元数据。",
    first_mes: "欢迎来到酒馆。",
    tags: ["png"]
  }
}), "utf8").toString("base64"));

const parsedPng = parseCharacterInput(pngCard);
assert.equal(parsedPng.name, "PNG 角色");
assert.equal(parsedPng.greeting, "欢迎来到酒馆。");

const zipCard = createZipWithFile("card.json", JSON.stringify({
  name: "ZIP 角色",
  description: "来自 card.json。",
  first_mes: "压缩包也能导入。"
}));
const parsedZip = parseCharacterInput(zipCard);
assert.equal(parsedZip.name, "ZIP 角色");
assert.equal(parsedZip.greeting, "压缩包也能导入。");

const character = await createCharacter(parsedPng, ctx);
const chat = await createChat(character, ctx);
assert.equal(chat.messages.length, 1);
assert.equal(chat.messages[0].content, "欢迎来到酒馆。");

const characters = await listCharacters(ctx);
assert.equal(characters.length, 1);
assert.equal(characters[0].name, "PNG 角色");

await writeState({ activeCharacterId: character.id, activeChatId: chat.id }, ctx);
const state = await readState(ctx);
assert.equal(state.activeCharacterId, character.id);
assert.equal(state.activeChatId, chat.id);

const systemPrompt = buildSystemPrompt(character, { systemLanguage: "zh-CN" });
assert.ok(systemPrompt.includes("默认使用中文回复"));
assert.ok(systemPrompt.includes("PNG 角色"));

console.log("hana-tavern smoke ok");

function createPngWithText(keyword, text) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = chunk("IHDR", Buffer.from([
    0x00, 0x00, 0x00, 0x01,
    0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00
  ]));
  const textChunk = chunk("tEXt", Buffer.concat([
    Buffer.from(keyword, "latin1"),
    Buffer.from([0]),
    Buffer.from(text, "utf8")
  ]));
  const iend = chunk("IEND", Buffer.alloc(0));
  return Buffer.concat([signature, ihdr, textChunk, iend]);
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([
    length,
    Buffer.from(type, "latin1"),
    data,
    Buffer.alloc(4)
  ]);
}

function createZipWithFile(name, text) {
  const nameBuffer = Buffer.from(name, "utf8");
  const data = Buffer.from(text, "utf8");
  const localOffset = 0;

  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(0x0800, 6);
  localHeader.writeUInt16LE(0, 8);
  localHeader.writeUInt32LE(0, 10);
  localHeader.writeUInt32LE(0, 14);
  localHeader.writeUInt32LE(data.length, 18);
  localHeader.writeUInt32LE(data.length, 22);
  localHeader.writeUInt16LE(nameBuffer.length, 26);
  localHeader.writeUInt16LE(0, 28);

  const localRecord = Buffer.concat([localHeader, nameBuffer, data]);
  const centralOffset = localRecord.length;

  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE(20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt16LE(0x0800, 8);
  centralHeader.writeUInt16LE(0, 10);
  centralHeader.writeUInt32LE(0, 12);
  centralHeader.writeUInt32LE(0, 16);
  centralHeader.writeUInt32LE(data.length, 20);
  centralHeader.writeUInt32LE(data.length, 24);
  centralHeader.writeUInt16LE(nameBuffer.length, 28);
  centralHeader.writeUInt32LE(0, 30);
  centralHeader.writeUInt32LE(0, 34);
  centralHeader.writeUInt32LE(0, 38);
  centralHeader.writeUInt32LE(localOffset, 42);

  const centralRecord = Buffer.concat([centralHeader, nameBuffer]);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralRecord.length, 12);
  eocd.writeUInt32LE(centralOffset, 16);

  return Buffer.concat([localRecord, centralRecord, eocd]);
}
