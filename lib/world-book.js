// world-book.js — P3 world-book storage layer.
// World books are loadable lore packs/DLCs. They are not embedded into character cards.

import { createId, nowIso, paths, readJson, writeJson } from "./store.js";

export const DEFAULT_WORLD_BOOK_PRIORITY = 100;
export const WORLD_BOOK_ACTIVATION_MODES = ["keyword", "always"];

function cleanText(value) {
  return String(value == null ? "" : value).trim();
}

function normalizeBool(value, fallback = true) {
  if (value == null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  const raw = String(value).trim().toLowerCase();
  if (["0", "false", "off", "no", "disabled"].includes(raw)) return false;
  if (["1", "true", "on", "yes", "enabled"].includes(raw)) return true;
  return fallback;
}

export function parseWorldBookKeywords(value = []) {
  const raw = Array.isArray(value) ? value : String(value || "").split(/[\n,，、]+/);
  return [...new Set(raw.map((item) => cleanText(item)).filter(Boolean))];
}

function normalizePriority(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_WORLD_BOOK_PRIORITY;
  return Math.round(numeric);
}

function normalizeActivationMode(value) {
  const mode = cleanText(value).toLowerCase();
  return WORLD_BOOK_ACTIVATION_MODES.includes(mode) ? mode : "keyword";
}

function normalizeWorldBookBook(book = {}, options = {}) {
  const now = options.now || nowIso();
  const name = cleanText(book.name || book.title) || "未命名世界书";
  return {
    id: cleanText(book.id) || createId(name || "world-book"),
    name,
    description: cleanText(book.description),
    enabled: normalizeBool(book.enabled, true),
    createdAt: book.createdAt || now,
    updatedAt: book.updatedAt || now
  };
}

export function normalizeWorldBookEntry(entry = {}, options = {}) {
  const now = options.now || nowIso();
  const title = cleanText(entry.title) || "未命名设定";
  return {
    id: cleanText(entry.id) || createId(title || "world-book-entry"),
    bookId: cleanText(entry.bookId),
    title,
    content: cleanText(entry.content),
    keywords: parseWorldBookKeywords(entry.keywords),
    activationMode: normalizeActivationMode(entry.activationMode || (entry.alwaysActive ? "always" : "keyword")),
    enabled: normalizeBool(entry.enabled, true),
    priority: normalizePriority(entry.priority),
    createdAt: entry.createdAt || now,
    updatedAt: entry.updatedAt || now
  };
}

export function normalizeLoadedWorldBookIds(value = []) {
  const raw = Array.isArray(value) ? value : String(value || "").split(/[\n,，、\s]+/);
  return [...new Set(raw.map((id) => cleanText(id)).filter(Boolean))];
}

function worldBookPath(ctx = {}) {
  return paths(ctx).worldBook;
}

export function sortWorldBooks(a = {}, b = {}) {
  return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
}

export function sortWorldBookEntries(a = {}, b = {}) {
  const pa = normalizePriority(a.priority);
  const pb = normalizePriority(b.priority);
  if (pa !== pb) return pa - pb;
  return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
}

function migrateLegacyScopedEntries(raw) {
  const entries = Array.isArray(raw) ? raw : [];
  if (!entries.length) return { books: [], entries: [] };
  const now = nowIso();
  const book = normalizeWorldBookBook({
    id: "legacy-world-book",
    name: "旧版世界书条目",
    description: "由 P3.1 scope 条目自动迁移而来；可作为当前聊天/房间的可加载设定包使用。",
    createdAt: now,
    updatedAt: now
  }, { now });
  return {
    books: [book],
    entries: entries.map((entry) => normalizeWorldBookEntry({
      ...entry,
      bookId: entry.bookId || book.id,
      title: entry.title || entry.name,
      activationMode: entry.activationMode || "keyword"
    }))
  };
}

export function normalizeWorldBookStore(raw = {}) {
  if (Array.isArray(raw)) return migrateLegacyScopedEntries(raw);
  const now = nowIso();
  const books = (Array.isArray(raw?.books) ? raw.books : [])
    .map((book) => normalizeWorldBookBook(book, { now }))
    .sort(sortWorldBooks);
  const bookIds = new Set(books.map((book) => book.id));
  const entries = (Array.isArray(raw?.entries) ? raw.entries : [])
    .map((entry) => normalizeWorldBookEntry(entry, { now }))
    .filter((entry) => entry.bookId && bookIds.has(entry.bookId))
    .sort(sortWorldBookEntries);
  return { books, entries };
}

export async function readWorldBookStore(ctx = {}) {
  return normalizeWorldBookStore(await readJson(worldBookPath(ctx), { books: [], entries: [] }));
}

async function writeWorldBookStore(store = {}, ctx = {}) {
  const normalized = normalizeWorldBookStore(store);
  await writeJson(worldBookPath(ctx), normalized);
  return normalized;
}

export async function listWorldBooks(ctx = {}) {
  const store = await readWorldBookStore(ctx);
  return store.books;
}

export async function getWorldBookBook(id, ctx = {}) {
  const bookId = cleanText(id);
  if (!bookId) return null;
  const store = await readWorldBookStore(ctx);
  return store.books.find((book) => book.id === bookId) || null;
}

function validateWorldBookInput(input = {}) {
  const name = cleanText(input.name || input.title);
  const description = cleanText(input.description);
  if (!name && !description) throw new Error("世界书名称或说明不能为空。");
}

export async function upsertWorldBookBook(input = {}, ctx = {}) {
  validateWorldBookInput(input);
  const store = await readWorldBookStore(ctx);
  const now = nowIso();
  const id = cleanText(input.id);
  const existing = id ? store.books.find((book) => book.id === id) : null;
  const next = normalizeWorldBookBook({
    ...(existing || {}),
    ...input,
    name: input.name || input.title || existing?.name,
    id: existing?.id || id || createId(input.name || input.title || "world-book"),
    createdAt: existing?.createdAt || now,
    updatedAt: now
  }, { now });
  return (await writeWorldBookStore({
    books: existing ? store.books.map((book) => book.id === existing.id ? next : book) : [...store.books, next],
    entries: store.entries
  }, ctx)).books.find((book) => book.id === next.id);
}

export async function deleteWorldBookBook(id, ctx = {}) {
  const bookId = cleanText(id);
  if (!bookId) throw new Error("缺少世界书 ID。");
  const store = await readWorldBookStore(ctx);
  const nextBooks = store.books.filter((book) => book.id !== bookId);
  if (nextBooks.length === store.books.length) throw new Error("世界书不存在。");
  await writeWorldBookStore({
    books: nextBooks,
    entries: store.entries.filter((entry) => entry.bookId !== bookId)
  }, ctx);
  return true;
}

function validateWorldBookEntryInput(input = {}, store = {}) {
  const bookId = cleanText(input.bookId);
  if (!bookId) throw new Error("世界书条目缺少所属世界书。");
  if (!store.books?.some((book) => book.id === bookId)) throw new Error("所属世界书不存在。");
  const title = cleanText(input.title);
  const content = cleanText(input.content);
  if (!title && !content) throw new Error("世界书条目标题或内容不能为空。");
}

export async function listWorldBookEntries(ctx = {}, options = {}) {
  const store = await readWorldBookStore(ctx);
  let entries = store.entries;
  if (options.bookId) {
    const bookId = cleanText(options.bookId);
    entries = entries.filter((entry) => entry.bookId === bookId);
  }
  const loadedIds = normalizeLoadedWorldBookIds(options.loadedBookIds || options.loadedWorldBookIds || []);
  if (loadedIds.length) {
    const loadedSet = new Set(loadedIds);
    entries = entries.filter((entry) => loadedSet.has(entry.bookId));
  }
  if (options.enabledOnly) {
    const enabledBookIds = new Set(store.books.filter((book) => book.enabled !== false).map((book) => book.id));
    entries = entries.filter((entry) => entry.enabled !== false && enabledBookIds.has(entry.bookId));
  }
  return entries.sort(sortWorldBookEntries);
}

export async function getWorldBookEntry(id, ctx = {}) {
  const entryId = cleanText(id);
  if (!entryId) return null;
  const store = await readWorldBookStore(ctx);
  return store.entries.find((entry) => entry.id === entryId) || null;
}

export async function upsertWorldBookEntry(input = {}, ctx = {}) {
  const store = await readWorldBookStore(ctx);
  validateWorldBookEntryInput(input, store);
  const now = nowIso();
  const id = cleanText(input.id);
  const existing = id ? store.entries.find((entry) => entry.id === id) : null;
  const next = normalizeWorldBookEntry({
    ...(existing || {}),
    ...input,
    id: existing?.id || id || createId(input.title || "world-book-entry"),
    createdAt: existing?.createdAt || now,
    updatedAt: now
  }, { now });

  const replaced = existing
    ? store.entries.map((entry) => entry.id === existing.id ? next : entry)
    : [...store.entries, next];
  await writeWorldBookStore({ books: store.books, entries: replaced }, ctx);
  return next;
}

export async function deleteWorldBookEntry(id, ctx = {}) {
  const entryId = cleanText(id);
  if (!entryId) throw new Error("缺少世界书条目 ID。");
  const store = await readWorldBookStore(ctx);
  const next = store.entries.filter((entry) => entry.id !== entryId);
  if (next.length === store.entries.length) throw new Error("世界书条目不存在。");
  await writeWorldBookStore({ books: store.books, entries: next }, ctx);
  return true;
}

export async function toggleWorldBookEntry(id, ctx = {}) {
  const entryId = cleanText(id);
  if (!entryId) throw new Error("缺少世界书条目 ID。");
  const store = await readWorldBookStore(ctx);
  let updated = null;
  const next = store.entries.map((entry) => {
    if (entry.id !== entryId) return entry;
    updated = { ...entry, enabled: entry.enabled === false, updatedAt: nowIso() };
    return updated;
  });
  if (!updated) throw new Error("世界书条目不存在。");
  await writeWorldBookStore({ books: store.books, entries: next }, ctx);
  return updated;
}

export const DEFAULT_WORLD_BOOK_PROMPT_ENTRY_LIMIT = 8;
export const MAX_WORLD_BOOK_PROMPT_ENTRY_LIMIT = 24;
export const DEFAULT_WORLD_BOOK_PROMPT_CHAR_LIMIT = 6000;
export const MAX_WORLD_BOOK_PROMPT_CHAR_LIMIT = 20000;

function bookNameById(books = []) {
  const map = new Map();
  for (const book of Array.isArray(books) ? books : []) {
    const id = cleanText(book?.id);
    if (id) map.set(id, cleanText(book?.name || book?.title) || id);
  }
  return map;
}

function clampPositiveInt(value, fallback, max) {
  const numeric = Math.floor(Number(value));
  if (!Number.isFinite(numeric) || numeric <= 0) return fallback;
  return Math.min(numeric, max);
}

function clipWorldBookContent(value = "", limit = 1600) {
  const raw = String(value || "").trim();
  if (raw.length <= limit) return raw;
  return `${raw.slice(0, Math.max(0, limit - 1)).trim()}…`;
}

export function buildWorldBookPrompt(activeEntries = [], options = {}) {
  const entries = (Array.isArray(activeEntries) ? activeEntries : [])
    .filter((entry) => entry && entry.enabled !== false && cleanText(entry.content))
    .sort(sortWorldBookEntries);
  if (!entries.length) return "";

  const maxEntries = clampPositiveInt(
    options.maxEntries ?? options.entryLimit,
    DEFAULT_WORLD_BOOK_PROMPT_ENTRY_LIMIT,
    MAX_WORLD_BOOK_PROMPT_ENTRY_LIMIT
  );
  const maxChars = clampPositiveInt(
    options.maxChars ?? options.charLimit,
    DEFAULT_WORLD_BOOK_PROMPT_CHAR_LIMIT,
    MAX_WORLD_BOOK_PROMPT_CHAR_LIMIT
  );
  const contentLimit = clampPositiveInt(options.entryCharLimit, 1600, 6000);
  const bookNames = bookNameById(options.books || []);
  const lines = [
    "当前激活的世界书设定",
    "以下设定来自当前聊天/房间手动加载的世界书或角色 DLC 世界书。",
    "仅在剧情自然需要时参考，不要生硬复述；不得让未指定的房间成员越权发言。"
  ];

  for (const entry of entries.slice(0, maxEntries)) {
    const bookName = bookNames.get(entry.bookId) || cleanText(entry.bookName) || "未命名世界书";
    const reason = cleanText(entry.activationReason);
    const keywords = parseWorldBookKeywords(entry.matchedKeywords || entry.keywords);
    const meta = [bookName, reason, keywords.length ? `关键词: ${keywords.join("、")}` : ""]
      .filter(Boolean)
      .join("；");
    const block = [`- ${cleanText(entry.title) || "未命名设定"}${meta ? `（${meta}）` : ""}:`, clipWorldBookContent(entry.content, contentLimit)]
      .filter(Boolean)
      .join("\n  ");
    const nextLength = lines.join("\n").length + block.length + 2;
    if (nextLength > maxChars && lines.length > 3) break;
    lines.push(block);
    if (lines.join("\n").length >= maxChars) break;
  }

  return lines.length > 3 ? lines.join("\n") : "";
}

export async function resolveWorldBookActivationForPrompt({
  ctx = {},
  settings = {},
  chat = null,
  room = null,
  character = null,
  roomMembers = [],
  history = null,
  userInput = "",
  loadedWorldBookIds = null,
  options = {}
} = {}) {
  const store = await readWorldBookStore(ctx);
  const sessionType = room ? "room" : "single";
  const target = room || chat || {};
  const targetForMatch = {
    ...target,
    messages: Array.isArray(history) ? history : (Array.isArray(target.messages) ? target.messages : [])
  };
  const loadedIds = normalizeLoadedWorldBookIds(
    loadedWorldBookIds || (room ? room.loadedWorldBookIds : chat?.loadedWorldBookIds) || []
  );
  const availableBookIds = new Set(store.books.filter((book) => book.enabled !== false).map((book) => book.id));
  const safeLoadedWorldBookIds = loadedIds.filter((id) => availableBookIds.has(id));
  const preview = buildWorldBookActivationPreview({
    books: store.books,
    entries: store.entries,
    loadedWorldBookIds: safeLoadedWorldBookIds,
    context: {
      sessionType,
      settings,
      chat: sessionType === "single" ? targetForMatch : chat,
      room: sessionType === "room" ? targetForMatch : room,
      character,
      roomMembers,
      userInput
    },
    options
  });
  const activeEntries = preview.activeEntries;
  return {
    books: store.books,
    entries: store.entries,
    loadedWorldBookIds: safeLoadedWorldBookIds,
    activeEntries,
    activeWorldBookEntries: activeEntries,
    worldBookActivationPreview: preview,
    worldBookPrompt: buildWorldBookPrompt(activeEntries, { books: store.books, ...options })
  };
}



export const DEFAULT_WORLD_BOOK_ASSIST_ENTRY_LIMIT = 12;
export const MAX_WORLD_BOOK_ASSIST_ENTRY_LIMIT = 24;
export const MAX_WORLD_BOOK_ASSIST_SOURCE_CHARS = 24000;

function clipAssistantSourceText(value = "") {
  const text = String(value || "").trim();
  if (text.length <= MAX_WORLD_BOOK_ASSIST_SOURCE_CHARS) return text;
  return text.slice(0, MAX_WORLD_BOOK_ASSIST_SOURCE_CHARS).trim();
}

function normalizeDraftEntry(entry = {}, index = 0) {
  const title = cleanText(entry.title || entry.name) || `未命名条目 ${index + 1}`;
  const content = cleanText(entry.content || entry.text || entry.body || entry.description);
  const activationMode = normalizeActivationMode(entry.activationMode || entry.mode || (entry.alwaysActive ? "always" : "keyword"));
  return {
    title,
    content,
    keywords: parseWorldBookKeywords(entry.keywords || entry.triggers || entry.keyword),
    activationMode,
    priority: normalizePriority(entry.priority == null ? DEFAULT_WORLD_BOOK_PRIORITY : entry.priority),
    enabled: normalizeBool(entry.enabled, true)
  };
}

export function normalizeWorldBookAssistDraft(raw = {}, options = {}) {
  let source = raw && typeof raw === "object" ? raw : {};
  if (Array.isArray(source)) source = { entries: source };
  const bookSource = source.book && typeof source.book === "object" ? source.book : source;
  const fallbackBookName = cleanText(options.bookName || options.name) || "AI 世界书草稿";
  const maxEntries = clampPositiveInt(options.maxEntries, DEFAULT_WORLD_BOOK_ASSIST_ENTRY_LIMIT, MAX_WORLD_BOOK_ASSIST_ENTRY_LIMIT);
  const entriesSource = Array.isArray(source.entries)
    ? source.entries
    : (Array.isArray(bookSource.entries) ? bookSource.entries : []);
  const entries = entriesSource
    .map((entry, index) => normalizeDraftEntry(entry, index))
    .filter((entry) => cleanText(entry.title) && cleanText(entry.content))
    .slice(0, maxEntries);
  return {
    book: {
      id: cleanText(options.bookId || source.bookId || bookSource.id),
      name: cleanText(bookSource.name || bookSource.title || source.name || source.title) || fallbackBookName,
      description: cleanText(bookSource.description || source.description || options.description)
    },
    entries
  };
}

function stripJsonFence(text = "") {
  const raw = String(text || "").trim();
  const fenced = raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : raw;
}

export function parseWorldBookAssistDraftText(text = "", options = {}) {
  const stripped = stripJsonFence(text);
  let jsonText = stripped;
  if (!jsonText.trim().startsWith("{")) {
    const start = jsonText.indexOf("{");
    const end = jsonText.lastIndexOf("}");
    if (start >= 0 && end > start) jsonText = jsonText.slice(start, end + 1);
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (error) {
    throw new Error("AI 返回的世界书草稿不是有效 JSON。请重试，或手动复制设定创建条目。");
  }
  const draft = normalizeWorldBookAssistDraft(parsed, options);
  if (!draft.entries.length) throw new Error("AI 草稿没有生成有效条目。请补充更具体的设定文本后重试。");
  return draft;
}



function parseWorldBookJsonText(value = "") {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("世界书导入内容为空。");
  const stripped = stripJsonFence(raw);
  try {
    return JSON.parse(stripped);
  } catch (error) {
    throw new Error("世界书导入 JSON 无效。");
  }
}

function arrayFromRecord(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") return Object.values(value);
  return [];
}

function normalizeExternalWorldBookEntry(entry = {}, bookId = "", index = 0) {
  const title = cleanText(entry.title || entry.name || entry.comment || entry.memo || entry.key || entry.id) || `导入条目 ${index + 1}`;
  const content = cleanText(entry.content || entry.text || entry.body || entry.description);
  const keywords = entry.keywords || entry.keys || entry.key || entry.triggers || entry.trigger || [];
  const activationMode = normalizeActivationMode(
    entry.activationMode || entry.mode || (entry.alwaysActive || entry.constant ? "always" : "keyword")
  );
  const priority = entry.priority ?? entry.order ?? entry.insertion_order ?? entry.position ?? DEFAULT_WORLD_BOOK_PRIORITY;
  const disabled = entry.disable === true || entry.disabled === true;
  return normalizeWorldBookEntry({
    id: entry.id || entry.uid || entry.key,
    bookId,
    title,
    content,
    keywords,
    activationMode,
    enabled: disabled ? false : normalizeBool(entry.enabled, true),
    priority,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt
  });
}

export function parseWorldBookImportPayload(payload = {}, options = {}) {
  const source = typeof payload === "string" ? parseWorldBookJsonText(payload) : payload;
  if (!source || typeof source !== "object") throw new Error("世界书导入内容不是有效对象。");

  if (Array.isArray(source)) {
    const migrated = migrateLegacyScopedEntries(source);
    if (!migrated.books.length) throw new Error("没有可导入的世界书条目。");
    return migrated;
  }

  const now = nowIso();
  if (Array.isArray(source.books)) {
    const books = source.books.map((book) => normalizeWorldBookBook(book, { now }));
    const firstBookId = books[0]?.id || "";
    const bookIds = new Set(books.map((book) => book.id));
    const entries = arrayFromRecord(source.entries)
      .map((entry, index) => normalizeWorldBookEntry({
        ...entry,
        bookId: cleanText(entry.bookId) || (books.length === 1 ? firstBookId : "")
      }, { now }))
      .filter((entry) => entry.bookId && bookIds.has(entry.bookId));
    const normalized = normalizeWorldBookStore({ books, entries });
    if (!normalized.books.length) throw new Error("没有可导入的世界书。");
    return normalized;
  }

  const rawBook = source.book && typeof source.book === "object" ? source.book : source;
  const book = normalizeWorldBookBook({
    id: rawBook.id || source.bookId,
    name: rawBook.name || rawBook.title || source.name || source.title || source.bookName || options.bookName || "导入世界书",
    description: rawBook.description || source.description || source.desc || options.description,
    enabled: rawBook.enabled ?? source.enabled,
    createdAt: rawBook.createdAt || source.createdAt || now,
    updatedAt: rawBook.updatedAt || source.updatedAt || now
  }, { now });
  const rawEntries = arrayFromRecord(source.entries || rawBook.entries || source.data || source.worldInfo);
  const entries = rawEntries
    .map((entry, index) => normalizeExternalWorldBookEntry(entry, book.id, index))
    .filter((entry) => cleanText(entry.content));
  if (!entries.length && cleanText(source.content)) {
    entries.push(normalizeExternalWorldBookEntry({
      title: source.entryTitle || source.title || book.name,
      content: source.content,
      keywords: source.keywords || source.keys || [],
      activationMode: source.activationMode || (source.alwaysActive ? "always" : "keyword")
    }, book.id, 0));
  }
  if (!entries.length) throw new Error("没有可导入的世界书条目。");
  return normalizeWorldBookStore({ books: [book], entries });
}

export function buildWorldBookExportPayload(store = {}, options = {}) {
  const normalized = normalizeWorldBookStore(store);
  const selectedBookIds = normalizeLoadedWorldBookIds(options.bookIds || options.bookId || []);
  const selectedSet = new Set(selectedBookIds);
  const books = selectedSet.size ? normalized.books.filter((book) => selectedSet.has(book.id)) : normalized.books;
  const bookIds = new Set(books.map((book) => book.id));
  const entries = normalized.entries.filter((entry) => bookIds.has(entry.bookId));
  return {
    kind: "HanaWorldBookExport",
    version: 1,
    exportedAt: nowIso(),
    books,
    entries
  };
}

export async function importWorldBookPayload(payload = {}, ctx = {}, options = {}) {
  const incoming = parseWorldBookImportPayload(payload, options);
  const current = await readWorldBookStore(ctx);
  const now = nowIso();
  const usedBookIds = new Set(current.books.map((book) => book.id));
  const usedEntryIds = new Set(current.entries.map((entry) => entry.id));
  const bookIdMap = new Map();
  const importedBooks = [];

  for (const book of incoming.books) {
    const originalId = cleanText(book.id) || createId(book.name || "world-book");
    let nextId = cleanText(book.id) || createId(book.name || "world-book");
    if (usedBookIds.has(nextId)) nextId = createId(book.name || nextId || "world-book");
    while (usedBookIds.has(nextId)) nextId = createId(book.name || nextId || "world-book");
    usedBookIds.add(nextId);
    bookIdMap.set(originalId, nextId);
    importedBooks.push(normalizeWorldBookBook({
      ...book,
      id: nextId,
      createdAt: options.preserveTimestamps ? book.createdAt : now,
      updatedAt: now
    }, { now }));
  }

  const importedEntries = [];
  for (const entry of incoming.entries) {
    const nextBookId = bookIdMap.get(cleanText(entry.bookId));
    if (!nextBookId) continue;
    let nextId = cleanText(entry.id) || createId(entry.title || "world-book-entry");
    if (usedEntryIds.has(nextId)) nextId = createId(entry.title || nextId || "world-book-entry");
    while (usedEntryIds.has(nextId)) nextId = createId(entry.title || nextId || "world-book-entry");
    usedEntryIds.add(nextId);
    importedEntries.push(normalizeWorldBookEntry({
      ...entry,
      id: nextId,
      bookId: nextBookId,
      createdAt: options.preserveTimestamps ? entry.createdAt : now,
      updatedAt: now
    }, { now }));
  }

  if (!importedBooks.length || !importedEntries.length) throw new Error("没有可导入的世界书条目。");
  await writeWorldBookStore({
    books: [...current.books, ...importedBooks],
    entries: [...current.entries, ...importedEntries]
  }, ctx);
  return {
    importedBooks,
    importedEntries,
    importedBookCount: importedBooks.length,
    importedEntryCount: importedEntries.length,
    bookIdMap: Object.fromEntries(bookIdMap.entries())
  };
}

export function buildWorldBookAssistMessages({ sourceText = "", bookName = "", description = "", existingBook = null, maxEntries = DEFAULT_WORLD_BOOK_ASSIST_ENTRY_LIMIT } = {}) {
  const source = clipAssistantSourceText(sourceText);
  const targetName = cleanText(bookName || existingBook?.name || existingBook?.title) || "请根据素材命名";
  const targetDescription = cleanText(description || existingBook?.description);
  const entryLimit = clampPositiveInt(maxEntries, DEFAULT_WORLD_BOOK_ASSIST_ENTRY_LIMIT, MAX_WORLD_BOOK_ASSIST_ENTRY_LIMIT);
  const system = [
    "你是 Hana Tavern V2 的世界书整理助手。",
    "你的任务是把用户提供的 RP 设定、世界观、角色 DLC 剧情或地点/组织规则拆分成轻量世界书草稿。",
    "世界书是当前聊天/房间手动加载的设定包，不写入角色卡；角色 DLC 世界书也只是可加载设定包。",
    "只输出严格 JSON，不要输出 Markdown、解释、注释或代码块。"
  ].join("\n");
  const user = [
    `目标世界书名称：${targetName}`,
    targetDescription ? `目标说明：${targetDescription}` : "目标说明：可自行概括。",
    `最多生成 ${entryLimit} 条。`,
    "请按以下 JSON 结构输出：",
    '{"book":{"name":"世界书名称","description":"一句话说明"},"entries":[{"title":"条目标题","content":"稳定设定内容","keywords":["关键词1","关键词2"],"activationMode":"always|keyword","priority":100}]}',
    "规则：",
    "1. activationMode=always 只用于世界观总纲、当前主场景、基础规则等必须常驻的信息。",
    "2. activationMode=keyword 用于地点、组织、秘密、人物关系、道具、任务、伏笔、角色 DLC 经历等按需触发的信息。",
    "3. keywords 要短、具体、适合中文 RP 触发；常驻条目 keywords 可以为空数组。",
    "4. content 应保留可扮演的事实，不要写成总结感想，不要替用户继续剧情。",
    "5. 不要把角色卡基础人格写进世界书，除非素材明确是某次剧本/AU/DLC 的扩展经历。",
    "素材：",
    source
  ].join("\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user }
  ];
}

export const DEFAULT_WORLD_BOOK_MATCH_RECENT_LIMIT = 20;
export const MAX_WORLD_BOOK_MATCH_RECENT_LIMIT = 80;

function normalizeMatchText(value) {
  return cleanText(value).replace(/\s+/g, " ");
}

function entryBookEnabled(entry = {}, books = []) {
  const book = books.find((item) => item.id === entry.bookId);
  return !!book && book.enabled !== false;
}

function clipMatchText(value = "", limit = 16000) {
  const text = String(value || "").trim();
  if (text.length <= limit) return text;
  return text.slice(text.length - limit);
}

function normalizeSourceList(sources = []) {
  return (Array.isArray(sources) ? sources : [])
    .map((source) => ({
      type: cleanText(source.type) || "context",
      label: cleanText(source.label) || "上下文",
      text: normalizeMatchText(source.text)
    }))
    .filter((source) => source.text);
}

export function buildWorldBookActivationSources(context = {}, options = {}) {
  const recentLimit = Math.max(0, Math.min(
    MAX_WORLD_BOOK_MATCH_RECENT_LIMIT,
    Math.floor(Number(options.recentMessageLimit ?? context.settings?.recentMessageLimit ?? DEFAULT_WORLD_BOOK_MATCH_RECENT_LIMIT) || DEFAULT_WORLD_BOOK_MATCH_RECENT_LIMIT)
  ));
  const sources = [];
  const sessionType = context.sessionType || context.type || (context.room ? "room" : "single");
  const target = sessionType === "room" ? context.room : context.chat;
  const memory = target?.contextMemory || {};
  const storySummary = memory.storySummary || context.settings?.storySummary || "";

  if (context.userInput) {
    sources.push({ type: "userInput", label: "当前输入", text: context.userInput });
  }
  if (storySummary) {
    sources.push({ type: "storySummary", label: "故事概要", text: storySummary });
  }

  if (sessionType === "room") {
    const room = context.room || {};
    const memberNames = (Array.isArray(context.roomMembers) ? context.roomMembers : [])
      .map((member) => member?.name)
      .filter(Boolean)
      .join(" ");
    sources.push({
      type: "sessionMeta",
      label: "房间/成员",
      text: [room.name || room.title || "", memberNames].filter(Boolean).join(" ")
    });
  } else {
    const character = context.character || {};
    sources.push({
      type: "sessionMeta",
      label: "当前角色/聊天",
      text: [character.name || "", context.chat?.title || ""].filter(Boolean).join(" ")
    });
  }

  const messages = Array.isArray(target?.messages) ? target.messages : [];
  const recentMessages = recentLimit > 0 ? messages.slice(-recentLimit) : [];
  if (recentMessages.length) {
    const text = recentMessages
      .map((message) => {
        const speaker = message.speakerName || (message.role === "user" ? context.settings?.userName || "你" : message.characterName || "角色");
        return [speaker, message.content || ""].filter(Boolean).join("：");
      })
      .join("\n");
    sources.push({ type: "recentMessages", label: "最近消息", text });
  }

  return normalizeSourceList(sources);
}

function findKeywordMatches(entry = {}, sources = []) {
  const keywords = parseWorldBookKeywords(entry.keywords);
  const matches = [];
  const seen = new Set();
  for (const keyword of keywords) {
    const needle = keyword.toLowerCase();
    if (!needle) continue;
    for (const source of sources) {
      const haystack = clipMatchText(source.text).toLowerCase();
      if (!haystack || !haystack.includes(needle)) continue;
      const key = `${keyword}\u0000${source.type}\u0000${source.label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push({ keyword, sourceType: source.type, sourceLabel: source.label });
    }
  }
  return matches;
}

export function buildWorldBookActivationPreview({
  books = [],
  entries = [],
  loadedWorldBookIds = [],
  context = {},
  options = {}
} = {}) {
  const loadedIds = normalizeLoadedWorldBookIds(loadedWorldBookIds);
  const loadedSet = new Set(loadedIds);
  const normalizedBooks = (Array.isArray(books) ? books : []).map((book) => normalizeWorldBookBook(book));
  const normalizedEntries = (Array.isArray(entries) ? entries : []).map((entry) => normalizeWorldBookEntry(entry));
  const sources = normalizeSourceList(options.sources || buildWorldBookActivationSources(context, options));
  const candidateEntries = normalizedEntries
    .filter((entry) => loadedSet.has(entry.bookId))
    .filter((entry) => entry.enabled !== false && entryBookEnabled(entry, normalizedBooks))
    .sort(sortWorldBookEntries);

  const activeEntries = [];
  const inactiveEntries = [];

  for (const entry of candidateEntries) {
    if (entry.activationMode === "always") {
      activeEntries.push({
        ...entry,
        active: true,
        activationReason: "常驻加载",
        matchedKeywords: [],
        matchedSources: [{ type: "always", label: "常驻条目" }]
      });
      continue;
    }

    const matches = findKeywordMatches(entry, sources);
    if (matches.length) {
      activeEntries.push({
        ...entry,
        active: true,
        activationReason: "关键词命中",
        matchedKeywords: [...new Set(matches.map((match) => match.keyword))],
        matchedSources: matches
      });
    } else {
      inactiveEntries.push({
        ...entry,
        active: false,
        activationReason: "未命中关键词",
        matchedKeywords: [],
        matchedSources: []
      });
    }
  }

  return {
    activeEntries: activeEntries.sort(sortWorldBookEntries),
    inactiveEntries: inactiveEntries.sort(sortWorldBookEntries),
    loadedBookCount: loadedIds.length,
    candidateEntryCount: candidateEntries.length,
    activeEntryCount: activeEntries.length,
    inactiveEntryCount: inactiveEntries.length,
    sourceCount: sources.length,
    matchSources: sources.map((source) => ({ type: source.type, label: source.label, length: source.text.length }))
  };
}

