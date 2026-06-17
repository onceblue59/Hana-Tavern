import assert from "node:assert/strict";

import { createTestCtx } from "./helpers.mjs";
import { ensureStore, paths, readJson, setSessionUpdate, writeState } from "../lib/store.js";
import { createCharacter } from "../lib/characters.js";
import { createRoom } from "../lib/rooms.js";
import {
  deleteWorldBookEntry,
  listWorldBookEntries,
  parseWorldBookKeywords,
  toggleWorldBookEntry,
  upsertWorldBookEntry
} from "../lib/world-book.js";
import { handleAction } from "../routes/actions/index.js";
import { buildV2BootData } from "../routes/page-routes.js";

const ctx = await createTestCtx();
await ensureStore(ctx);

const character = await createCharacter({ name: "琉璃川", prompt: "酒馆常客" }, ctx);
const other = await createCharacter({ name: "莫宁", prompt: "旁观者" }, ctx);
const room = await createRoom({ name: "黑猫酒馆", memberIds: [character.id, other.id] }, ctx);

assert.deepEqual(parseWorldBookKeywords("酒馆，黑猫\n秘密、酒馆"), ["酒馆", "黑猫", "秘密"]);

const globalEntry = await upsertWorldBookEntry({
  title: "王都背景",
  content: "王都实行夜禁。",
  keywords: "王都,夜禁",
  scope: "global"
}, ctx);
const characterEntry = await upsertWorldBookEntry({
  title: "琉璃川的秘密",
  content: "琉璃川随身携带银钥匙。",
  keywords: ["银钥匙"],
  scope: "character",
  characterId: character.id,
  priority: 30
}, ctx);
const roomEntry = await upsertWorldBookEntry({
  title: "黑猫酒馆",
  content: "黑猫酒馆地下室不能随意进入。",
  keywords: "地下室",
  scope: "room",
  roomId: room.id
}, ctx);

const singleEntries = await listWorldBookEntries(ctx, {
  contextOnly: true,
  characterId: character.id,
  characterIds: [character.id]
});
assert.deepEqual(singleEntries.map((entry) => entry.id).sort(), [globalEntry.id, characterEntry.id].sort());

const roomEntries = await listWorldBookEntries(ctx, {
  contextOnly: true,
  roomId: room.id,
  characterIds: [character.id, other.id]
});
assert.deepEqual(roomEntries.map((entry) => entry.id).sort(), [globalEntry.id, characterEntry.id, roomEntry.id].sort());

const toggled = await toggleWorldBookEntry(characterEntry.id, ctx);
assert.equal(toggled.enabled, false);

await deleteWorldBookEntry(roomEntry.id, ctx);
const afterDelete = await listWorldBookEntries(ctx);
assert.equal(afterDelete.some((entry) => entry.id === roomEntry.id), false);

await writeState({ ...setSessionUpdate({ type: "single", id: character.id }) }, ctx);
const actionResult = await handleAction({
  action: "save-world-book-entry",
  ajax: "1",
  title: "角色新条目",
  content: "单聊上下文新增角色条目。",
  keywords: "单聊",
  scope: "character",
  characterId: character.id,
  enabled: "1",
  priority: "80"
}, ctx);
assert.equal(actionResult.type, "ajax-ok");
assert.equal(actionResult.data.entries.some((entry) => entry.title === "角色新条目"), true);

const bootSingle = await buildV2BootData(ctx);
assert.equal(bootSingle.worldBookEntries.some((entry) => entry.title === "角色新条目"), true);
assert.equal(bootSingle.worldBookEntries.some((entry) => entry.title === "黑猫酒馆"), false, "single context must not include unrelated room entries");
assert.equal(Number.isInteger(bootSingle.worldBookTotalCount), true);

await writeState({ ...setSessionUpdate({ type: "room", id: room.id }, { roomId: room.id }) }, ctx);
const bootRoom = await buildV2BootData(ctx);
assert.equal(bootRoom.worldBookEntries.some((entry) => entry.title === "角色新条目"), true, "room context includes member character entries");
assert.equal(bootRoom.worldBookContext.roomId, room.id);

const savedFile = await readJson(paths(ctx).worldBook, []);
assert.equal(Array.isArray(savedFile), true);

console.log("world-book storage/actions/boot data: ok");
