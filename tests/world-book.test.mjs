import assert from "node:assert/strict";

import { createTestCtx } from "./helpers.mjs";
import { ensureStore, paths, readJson, setSessionUpdate, writeJson, writeState } from "../lib/store.js";
import { createCharacter, getCharacter } from "../lib/characters.js";
import { appendMessage, createChat, getChat } from "../lib/chats.js";
import { createRoom, getRoom } from "../lib/rooms.js";
import {
  buildWorldBookActivationPreview,
  buildWorldBookActivationSources,
  buildWorldBookAssistMessages,
  buildWorldBookExportPayload,
  buildWorldBookPrompt,
  deleteWorldBookBook,
  deleteWorldBookEntry,
  importWorldBookPayload,
  listWorldBookEntries,
  listWorldBooks,
  normalizeWorldBookAssistDraft,
  normalizeWorldBookStore,
  parseWorldBookImportPayload,
  parseWorldBookAssistDraftText,
  parseWorldBookKeywords,
  toggleWorldBookEntry,
  resolveWorldBookActivationForPrompt,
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


const emptyWorldBookActivation = await resolveWorldBookActivationForPrompt({
  ctx,
  chat,
  character,
  settings: { recentMessageLimit: 5 }
});
assert.deepEqual(emptyWorldBookActivation.loadedWorldBookIds, [], "unloaded world books stay empty");
assert.deepEqual(emptyWorldBookActivation.activeWorldBookEntries, [], "world books are optional when none are loaded");
assert.equal(emptyWorldBookActivation.worldBookPrompt, "", "no loaded world book should not inject prompt text");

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
const inactiveDlcEntry = await upsertWorldBookEntry({
  bookId: dlcBook.id,
  title: "未触发秘密",
  content: "只有提到银色钥匙时才会出现。",
  keywords: "银色钥匙",
  activationMode: "keyword"
}, ctx);

assert.equal((await listWorldBooks(ctx)).length, 2);
assert.deepEqual((await listWorldBookEntries(ctx, { bookId: tavernBook.id })).map((entry) => entry.id).sort(), [alwaysEntry.id, keywordEntry.id].sort());
assert.deepEqual((await listWorldBookEntries(ctx, { loadedWorldBookIds: [dlcBook.id] })).map((entry) => entry.id).sort(), [dlcEntry.id, inactiveDlcEntry.id].sort());

const directSources = buildWorldBookActivationSources({ chat: { messages: [{ role: "user", content: "我拿出了匿名信。" }] } });
assert.equal(directSources.some((source) => source.label === "最近消息"), true);
const directPreview = buildWorldBookActivationPreview({
  books: [dlcBook],
  entries: [dlcEntry, inactiveDlcEntry],
  loadedWorldBookIds: [dlcBook.id],
  options: { sources: directSources }
});
assert.deepEqual(directPreview.activeEntries.map((entry) => entry.id), [dlcEntry.id]);
assert.deepEqual(directPreview.inactiveEntries.map((entry) => entry.id), [inactiveDlcEntry.id]);
assert.deepEqual(directPreview.activeEntries[0].matchedKeywords, ["匿名信"]);



const exportPayload = buildWorldBookExportPayload({ books: [tavernBook], entries: [alwaysEntry, keywordEntry] }, { bookId: tavernBook.id });
assert.equal(exportPayload.kind, "HanaWorldBookExport", "native export payload declares Hana world-book kind");
assert.equal(exportPayload.books.length, 1, "single-book export contains selected book only");
assert.equal(exportPayload.entries.length, 2, "single-book export contains selected book entries");
const parsedExport = parseWorldBookImportPayload(exportPayload);
assert.equal(parsedExport.books[0].name, tavernBook.name, "native export can be parsed back for import");
assert.equal(parsedExport.entries.length, 2, "native export parser preserves entries");

const sillyLikeImport = parseWorldBookImportPayload({
  name: "赛博朋克夜城世界书",
  description: "兼容导入 world info / character book 形态",
  entries: {
    a: { comment: "夜城总纲", content: "夜城由巨型企业和帮派共同塑造。", keys: ["夜城"], constant: true, order: 10 },
    b: { comment: "帮派地盘", content: "提到帮派时，应考虑街区势力范围。", keys: ["帮派", "街区"], order: 80 }
  }
});
assert.equal(sillyLikeImport.books.length, 1, "world-info style import creates one book");
assert.equal(sillyLikeImport.entries.length, 2, "world-info style import accepts object entries");
assert.equal(sillyLikeImport.entries[0].activationMode, "always", "constant entries become always-active entries");

const importedDirect = await importWorldBookPayload({
  book: { name: "一次性导入测试世界书", description: "直接导入函数" },
  entries: [{ title: "导入总纲", content: "这是直接导入测试。", activationMode: "always" }]
}, ctx);
assert.equal(importedDirect.importedBookCount, 1, "direct import creates a book");
assert.equal(importedDirect.importedEntryCount, 1, "direct import creates entries");
await deleteWorldBookBook(importedDirect.importedBooks[0].id, ctx);

const promptText = buildWorldBookPrompt(directPreview.activeEntries, { books: [dlcBook] });
assert.ok(promptText.includes("当前激活的世界书设定"), "active world-book entries can be formatted for prompt injection");
assert.ok(promptText.includes("她来到酒馆的原因"), "formatted prompt includes active entry title");
assert.ok(promptText.includes("匿名信"), "formatted prompt includes active entry content/keyword");

const toggled = await toggleWorldBookEntry(keywordEntry.id, ctx);
assert.equal(toggled.enabled, false);

await appendMessage(chat, "user", "我在吧台旁拆开了那封匿名信。", ctx);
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
assert.equal(actionResult.data.activeWorldBookEntries.some((entry) => entry.id === dlcEntry.id), true, "keyword entry activates from recent chat messages");
assert.equal(actionResult.data.activeWorldBookEntries.some((entry) => entry.id === inactiveDlcEntry.id), false, "unmatched keyword entry stays inactive");
assert.equal(actionResult.data.worldBookActivationPreview.activeEntryCount, 1);

const updatedChat = await getChat(chat.id, ctx);
assert.deepEqual(updatedChat.loadedWorldBookIds, [dlcBook.id], "single chat stores loaded world books");
const freshCharacter = await getCharacter(character.id, ctx);
assert.equal("worldBookIds" in freshCharacter, false, "character card must not receive worldBookIds");

bootSingle = await buildV2BootData(ctx);
assert.deepEqual(bootSingle.loadedWorldBookIds, [dlcBook.id]);
assert.equal(bootSingle.loadedWorldBookEntries.some((entry) => entry.title === "她来到酒馆的原因"), true);
assert.equal(bootSingle.activeWorldBookEntries.some((entry) => entry.id === dlcEntry.id && entry.matchedKeywords.includes("匿名信")), true);
assert.equal(bootSingle.worldBookActivationPreview.inactiveEntryCount, 1);
assert.equal(bootSingle.worldBookEntries.length >= 4, true, "boot still exposes full world-book library for management");

const resolvedPrompt = await resolveWorldBookActivationForPrompt({
  ctx,
  settings: { recentMessageLimit: 5 },
  chat: await getChat(chat.id, ctx),
  character
});
assert.equal(resolvedPrompt.activeWorldBookEntries.some((entry) => entry.id === dlcEntry.id), true, "prompt resolver activates loaded DLC entries for single chat");
assert.ok(resolvedPrompt.worldBookPrompt.includes("当前激活的世界书设定"), "prompt resolver returns injectable world-book prompt");
assert.ok(resolvedPrompt.worldBookPrompt.includes("她来到酒馆的原因"), "prompt resolver includes matched DLC content");


const assistMessages = buildWorldBookAssistMessages({
  sourceText: "雨夜委托发生在黑猫酒馆。银色钥匙由老板娘保管，只有提到钥匙时才触发。",
  bookName: "雨夜事件世界书"
});
assert.equal(assistMessages.length, 2, "assistant draft prompt uses system/user messages");
assert.ok(assistMessages[0].content.includes("只输出严格 JSON"), "assistant draft prompt demands strict JSON");

let retrySampleCalls = 0;
const retryCtx = { ...ctx, sampleText: async (prompt, options = {}) => {
  retrySampleCalls += 1;
  assert.equal(options.maxTokens >= 3600, true, "world-book assistant uses expanded max token budget");
  return retrySampleCalls === 1 ? "" : JSON.stringify({
    book: { name: "重试世界书", description: "空响应重试" },
    entries: [{ title: "重试条目", content: "第二次模型响应返回有效 JSON。", activationMode: "always", priority: 10 }]
  });
} };
const retryDraftResult = await handleAction({
  action: "draft-world-book-from-text",
  ajax: "1",
  bookName: "重试世界书",
  sourceText: "第一次空响应后应自动重试。"
}, retryCtx);
assert.equal(retryDraftResult.type, "ajax-ok", "AI 拆分空响应会自动重试一次");
assert.equal(retrySampleCalls, 2, "empty world-book assistant response triggers one retry");
assert.equal(retryDraftResult.data.worldBookDraft.entries.length, 1, "retry response is parsed into draft entries");

const parsedDraft = parseWorldBookAssistDraftText('```json\n{"book":{"name":"雨夜事件世界书","description":"雨夜委托 DLC"},"entries":[{"title":"雨夜总纲","content":"雨夜委托发生在黑猫酒馆。","activationMode":"always","priority":30},{"title":"银色钥匙","content":"银色钥匙由老板娘保管。","keywords":["银色钥匙","钥匙"],"activationMode":"keyword"}]}\n```');
assert.equal(parsedDraft.entries.length, 2, "assistant draft parser accepts fenced JSON");
assert.equal(normalizeWorldBookAssistDraft(parsedDraft).entries[1].keywords.includes("钥匙"), true);

const bookCountBeforeAssist = (await listWorldBooks(ctx)).length;
ctx.sampleText = async () => JSON.stringify({
  book: { name: "雨夜事件世界书", description: "黑猫酒馆雨夜委托 DLC" },
  entries: [
    { title: "雨夜委托总纲", content: "雨夜委托发生在黑猫酒馆，所有人都听见窗外的雨声。", activationMode: "always", priority: 30 },
    { title: "银色钥匙", content: "银色钥匙由老板娘保管，能打开地下室侧门。", keywords: ["银色钥匙", "钥匙", "侧门"], activationMode: "keyword", priority: 80 }
  ]
});
const assistDraftResult = await handleAction({
  action: "draft-world-book-from-text",
  ajax: "1",
  bookName: "雨夜事件世界书",
  sourceText: "雨夜委托发生在黑猫酒馆。银色钥匙由老板娘保管，能打开地下室侧门。"
}, ctx);
assert.equal(assistDraftResult.type, "ajax-ok");
assert.equal(assistDraftResult.data.worldBookDraft.book.name, "雨夜事件世界书");
assert.equal(assistDraftResult.data.worldBookDraft.entries.length, 2);
assert.equal((await listWorldBooks(ctx)).length, bookCountBeforeAssist, "AI 拆分预览不应直接写入世界书库");

const assistSaveResult = await handleAction({
  action: "save-world-book-draft",
  ajax: "1",
  draftJson: JSON.stringify(assistDraftResult.data.worldBookDraft),
  loadAfterSave: "1"
}, ctx);
assert.equal(assistSaveResult.type, "ajax-ok");
const assistedBookId = assistSaveResult.data.worldBookDraftSaved.book.id;
assert.ok(assistedBookId, "saving assistant draft creates a book");
assert.equal(assistSaveResult.data.worldBookDraftSaved.savedEntries.length, 2, "saving assistant draft creates entries");
const chatAfterAssistSave = await getChat(chat.id, ctx);
assert.equal(chatAfterAssistSave.loadedWorldBookIds.includes(assistedBookId), false, "assistant-created world book is saved to library only until manually loaded");
assert.equal(assistSaveResult.data.worldBookDraftSaved.loadedAfterSave, false, "assistant draft save no longer auto-loads into current chat");
assert.equal("worldBookIds" in await getCharacter(character.id, ctx), false, "assistant-created DLC must still not mutate character card");



const importActionResult = await handleAction({
  action: "import-world-book",
  ajax: "1",
  worldBookJson: JSON.stringify({
    name: "赛博朋克夜城世界书",
    description: "用于当前聊天的穿越世界观",
    entries: [
      { comment: "夜城总纲", content: "夜城霓虹灯常年不灭，巨型企业控制城区资源。", keys: ["夜城", "霓虹"], constant: true, order: 15 },
      { comment: "企业密钥", content: "企业密钥可以打开第七区资料库。", keys: ["企业密钥", "第七区"], order: 70 }
    ]
  }),
  loadAfterImport: "1"
}, ctx);
assert.equal(importActionResult.type, "ajax-ok");
assert.equal(importActionResult.data.worldBookImportResult.importedBookCount, 1, "import action reports imported book count");
assert.equal(importActionResult.data.worldBookImportResult.importedEntryCount, 2, "import action reports imported entry count");
const importedCyberBook = importActionResult.data.worldBookImportResult.importedBooks[0];
assert.ok(importedCyberBook.id, "import action returns imported book id");
const chatAfterImportAction = await getChat(chat.id, ctx);
assert.equal(chatAfterImportAction.loadedWorldBookIds.includes(importedCyberBook.id), false, "imported world book is saved to library only until manually loaded");
assert.equal(importActionResult.data.worldBookImportResult.loadedAfterImport, false, "world-book import no longer auto-loads into current chat");
assert.equal("worldBookIds" in await getCharacter(character.id, ctx), false, "importing world books must not mutate character card");

delete ctx.sampleText;

await writeState({ ...setSessionUpdate({ type: "room", id: room.id }, { roomId: room.id }) }, ctx);
actionResult = await handleAction({
  action: "toggle-loaded-world-book",
  ajax: "1",
  bookId: tavernBook.id
}, ctx);
assert.equal(actionResult.type, "ajax-ok");
assert.deepEqual(actionResult.data.loadedWorldBookIds, [tavernBook.id]);
assert.equal(actionResult.data.loadedWorldBookEntries.some((entry) => entry.title === "酒馆基础"), true);
assert.equal(actionResult.data.activeWorldBookEntries.some((entry) => entry.id === alwaysEntry.id && entry.activationReason === "常驻加载"), true, "always entries activate once their book is loaded");
assert.equal(actionResult.data.activeWorldBookEntries.some((entry) => entry.id === keywordEntry.id), false, "disabled keyword entry is not activated");

const updatedRoom = await getRoom(room.id, ctx);
assert.deepEqual(updatedRoom.loadedWorldBookIds, [tavernBook.id], "room stores loaded world books");

await deleteWorldBookEntry(keywordEntry.id, ctx);
assert.equal((await listWorldBookEntries(ctx)).some((entry) => entry.id === keywordEntry.id), false);
await deleteWorldBookBook(dlcBook.id, ctx);
await deleteWorldBookBook(assistedBookId, ctx);
await deleteWorldBookBook(importedCyberBook.id, ctx);
assert.equal((await listWorldBooks(ctx)).some((book) => book.id === dlcBook.id), false);
assert.equal((await listWorldBooks(ctx)).some((book) => book.id === assistedBookId), false);
assert.equal((await listWorldBookEntries(ctx)).some((entry) => entry.id === dlcEntry.id), false, "deleting a book removes its entries");
assert.equal((await listWorldBookEntries(ctx)).some((entry) => entry.id === inactiveDlcEntry.id), false, "deleting a book removes all DLC entries");

const savedFile = await readJson(paths(ctx).worldBook, {});
assert.equal(Array.isArray(savedFile.books), true);
assert.equal(Array.isArray(savedFile.entries), true);

// Ensure store reader accepts already persisted object shape.
await writeJson(paths(ctx).worldBook, savedFile);
assert.equal((await listWorldBooks(ctx)).length, 1);

console.log("world-book books/entries/session-loaded prompt injection + assistant draft + import/export tests ok");
