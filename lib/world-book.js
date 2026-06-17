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
