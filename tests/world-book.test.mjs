import assert from "node:assert/strict";

import { createTestCtx } from "./helpers.mjs";
import { ensureStore, paths, readJson, setSessionUpdate, writeJson, writeState } from "../lib/store.js";
import { createCharacter, getCharacter } from "../lib/characters.js";
import { createChat, getChat } from "../lib/chats.js";
import { createRoom, getRoom } from "../lib/rooms.js";
import {
  deleteWorldBookBook,
  deleteWorldBookEntry,
  listWorldBookEntries,
  listWorldBooks,
  normalizeWorldBookStore,
  parseWorldBookKeywords,
  toggleWorldBookEntry,
  upsertWorldBookBook,
  upsertWorldBookEntry
} from "../lib/world-book.js";
import { handleAction } from "../routes/actions/index.js";
import { buildV2BootData } from "../routes/page-routes.js";

const ctx = await createTestCtx();
await ensureStore(ctx);

const character = await createCharacter({ name: "琉璃川", prompt: "酒馆常客" }, ctx);
const other = await createCharacter({ name: "莫宁", prompt: "旁观者" }, ctx);
const chat = await createChat(character, ctx);
const room = await createRoom({ name: "黑猫酒馆", memberIds: [character.id, other.id] }, ctx);

assert.deepEqual(parseWorldBookKeywords("酒馆，黑猫\n秘密、酒馆"), ["酒馆", "黑猫", "秘密"]);

const migrated = normalizeWorldBookStore([
  { title: "旧全局条目", content: "旧版 scope 数据", scope: "global", keywords: "旧版" }
]);
assert.equal(migrated.books.length, 1, "legacy flat entries migrate into one loadable book");
assert.equal(migrated.entries[0].bookId, migrated.books[0].id);

const tavernBook = await upsertWorldBookBook({
  name: "黑猫酒馆世界书",
  description: "当前房间主世界观"
}, ctx);
const dlcBook = await upsertWorldBookBook({
  name: "琉璃川·黑猫酒馆篇",
  description: "角色 DLC 世界书，但不绑定角色卡"
}, ctx);

const alwaysEntry = await upsertWorldBookEntry({
  bookId: tavernBook.id,
  title: "酒馆基础",
  content: "黑猫酒馆一楼营业，地下室禁止普通客人进入。",
  activationMode: "always",
  priority: 20
}, ctx);
const keywordEntry = await upsertWorldBookEntry({
  bookId: tavernBook.id,
  title: "地下室规则",
  content: "地下室入口藏在吧台后方。",
  keywords: "地下室,吧台",
  activationMode: "keyword",
  priority: 40
}, ctx);
const dlcEntry = await upsertWorldBookEntry({
  bookId: dlcBook.id,
  title: "她来到酒馆的原因",
  content: "琉璃川因为一封匿名信来到黑猫酒馆。",
  keywords: "匿名信",
  activationMode: "keyword"
}, ctx);

assert.equal((await listWorldBooks(ctx)).length, 2);
assert.deepEqual((await listWorldBookEntries(ctx, { bookId: tavernBook.id })).map((entry) => entry.id).sort(), [alwaysEntry.id, keywordEntry.id].sort());
assert.deepEqual((await listWorldBookEntries(ctx, { loadedWorldBookIds: [dlcBook.id] })).map((entry) => entry.id), [dlcEntry.id]);

const toggled = await toggleWorldBookEntry(keywordEntry.id, ctx);
assert.equal(toggled.enabled, false);

await writeState({ ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id }) }, ctx);
let bootSingle = await buildV2BootData(ctx);
assert.deepEqual(bootSingle.loadedWorldBookIds, []);
assert.deepEqual(bootSingle.loadedWorldBookEntries, []);

let actionResult = await handleAction({
  action: "toggle-loaded-world-book",
  ajax: "1",
  bookId: dlcBook.id
}, ctx);
assert.equal(actionResult.type, "ajax-ok");
assert.deepEqual(actionResult.data.loadedWorldBookIds, [dlcBook.id]);
assert.equal(actionResult.data.loadedWorldBookEntries.some((entry) => entry.id === dlcEntry.id), true);

const updatedChat = await getChat(chat.id, ctx);
assert.deepEqual(updatedChat.loadedWorldBookIds, [dlcBook.id], "single chat stores loaded world books");
const freshCharacter = await getCharacter(character.id, ctx);
assert.equal("worldBookIds" in freshCharacter, false, "character card must not receive worldBookIds");

bootSingle = await buildV2BootData(ctx);
assert.deepEqual(bootSingle.loadedWorldBookIds, [dlcBook.id]);
assert.equal(bootSingle.loadedWorldBookEntries.some((entry) => entry.title === "她来到酒馆的原因"), true);
assert.equal(bootSingle.worldBookEntries.length >= 3, true, "boot still exposes full world-book library for management");

await writeState({ ...setSessionUpdate({ type: "room", id: room.id }, { roomId: room.id }) }, ctx);
actionResult = await handleAction({
  action: "toggle-loaded-world-book",
  ajax: "1",
  bookId: tavernBook.id
}, ctx);
assert.equal(actionResult.type, "ajax-ok");
assert.deepEqual(actionResult.data.loadedWorldBookIds, [tavernBook.id]);
assert.equal(actionResult.data.loadedWorldBookEntries.some((entry) => entry.title === "酒馆基础"), true);

const updatedRoom = await getRoom(room.id, ctx);
assert.deepEqual(updatedRoom.loadedWorldBookIds, [tavernBook.id], "room stores loaded world books");

await deleteWorldBookEntry(keywordEntry.id, ctx);
assert.equal((await listWorldBookEntries(ctx)).some((entry) => entry.id === keywordEntry.id), false);
await deleteWorldBookBook(dlcBook.id, ctx);
assert.equal((await listWorldBooks(ctx)).some((book) => book.id === dlcBook.id), false);
assert.equal((await listWorldBookEntries(ctx)).some((entry) => entry.id === dlcEntry.id), false, "deleting a book removes its entries");

const savedFile = await readJson(paths(ctx).worldBook, {});
assert.equal(Array.isArray(savedFile.books), true);
assert.equal(Array.isArray(savedFile.entries), true);

// Ensure store reader accepts already persisted object shape.
await writeJson(paths(ctx).worldBook, savedFile);
assert.equal((await listWorldBooks(ctx)).length, 1);

console.log("world-book books/entries/session-loaded DLC tests ok");
