// world-book.js — minimal P3.1 World Book storage layer.
// Stores stable background entries outside character cards and story summaries.

import { createId, nowIso, paths, readJson, writeJson } from "./store.js";

export const WORLD_BOOK_SCOPES = ["global", "character", "room"];
export const DEFAULT_WORLD_BOOK_PRIORITY = 100;

function cleanText(value) {
  return String(value == null ? "" : value).trim();
}

function normalizeScope(value) {
  const scope = cleanText(value).toLowerCase();
  return WORLD_BOOK_SCOPES.includes(scope) ? scope : "global";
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

export function normalizeWorldBookEntry(entry = {}, options = {}) {
  const now = options.now || nowIso();
  const scope = normalizeScope(entry.scope);
  const id = cleanText(entry.id) || createId(entry.title || "world-book");
  const title = cleanText(entry.title) || "未命名设定";
  const characterId = cleanText(entry.characterId);
  const roomId = cleanText(entry.roomId);

  return {
    id,
    title,
    content: cleanText(entry.content),
    keywords: parseWorldBookKeywords(entry.keywords),
    enabled: entry.enabled !== false,
    scope,
    ...(scope === "character" && characterId ? { characterId } : {}),
    ...(scope === "room" && roomId ? { roomId } : {}),
    priority: normalizePriority(entry.priority),
    createdAt: entry.createdAt || now,
    updatedAt: entry.updatedAt || now
  };
}

function worldBookPath(ctx = {}) {
  return paths(ctx).worldBook;
}

export async function readWorldBookEntries(ctx = {}) {
  const raw = await readJson(worldBookPath(ctx), []);
  const list = Array.isArray(raw) ? raw : raw?.entries;
  return (Array.isArray(list) ? list : [])
    .map((entry) => normalizeWorldBookEntry(entry))
    .sort(sortWorldBookEntries);
}

async function writeWorldBookEntries(entries = [], ctx = {}) {
  const normalized = (Array.isArray(entries) ? entries : [])
    .map((entry) => normalizeWorldBookEntry(entry))
    .sort(sortWorldBookEntries);
  await writeJson(worldBookPath(ctx), normalized);
  return normalized;
}

export function sortWorldBookEntries(a = {}, b = {}) {
  const pa = normalizePriority(a.priority);
  const pb = normalizePriority(b.priority);
  if (pa !== pb) return pa - pb;
  return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
}

export function worldBookEntryMatchesContext(entry = {}, context = {}) {
  const normalized = normalizeWorldBookEntry(entry);
  if (normalized.scope === "global") return true;
  if (normalized.scope === "room") {
    return !!normalized.roomId && !!context.roomId && String(normalized.roomId) === String(context.roomId);
  }
  if (normalized.scope === "character") {
    const ids = new Set([
      context.characterId,
      ...(Array.isArray(context.characterIds) ? context.characterIds : [])
    ].map((id) => cleanText(id)).filter(Boolean));
    return !!normalized.characterId && ids.has(normalized.characterId);
  }
  return false;
}

export async function listWorldBookEntries(ctx = {}, options = {}) {
  const entries = await readWorldBookEntries(ctx);
  if (!options.contextOnly) return entries;
  return entries.filter((entry) => worldBookEntryMatchesContext(entry, options));
}

export async function getWorldBookEntry(id, ctx = {}) {
  const entryId = cleanText(id);
  if (!entryId) return null;
  const entries = await readWorldBookEntries(ctx);
  return entries.find((entry) => entry.id === entryId) || null;
}

function validateWorldBookInput(input = {}) {
  const scope = normalizeScope(input.scope);
  const title = cleanText(input.title);
  const content = cleanText(input.content);
  if (!title && !content) throw new Error("世界书标题或内容不能为空。");
  if (scope === "character" && !cleanText(input.characterId)) throw new Error("角色专属世界书缺少角色 ID。");
  if (scope === "room" && !cleanText(input.roomId)) throw new Error("房间专属世界书缺少房间 ID。");
}

export async function upsertWorldBookEntry(input = {}, ctx = {}) {
  validateWorldBookInput(input);
  const entries = await readWorldBookEntries(ctx);
  const now = nowIso();
  const id = cleanText(input.id);
  const existing = id ? entries.find((entry) => entry.id === id) : null;
  const next = normalizeWorldBookEntry({
    ...(existing || {}),
    ...input,
    id: existing?.id || id || createId(input.title || "world-book"),
    createdAt: existing?.createdAt || now,
    updatedAt: now
  }, { now });

  const replaced = existing
    ? entries.map((entry) => entry.id === existing.id ? next : entry)
    : [...entries, next];
  await writeWorldBookEntries(replaced, ctx);
  return next;
}

export async function deleteWorldBookEntry(id, ctx = {}) {
  const entryId = cleanText(id);
  if (!entryId) throw new Error("缺少世界书条目 ID。");
  const entries = await readWorldBookEntries(ctx);
  const next = entries.filter((entry) => entry.id !== entryId);
  if (next.length === entries.length) throw new Error("世界书条目不存在。");
  await writeWorldBookEntries(next, ctx);
  return true;
}

export async function toggleWorldBookEntry(id, ctx = {}) {
  const entryId = cleanText(id);
  if (!entryId) throw new Error("缺少世界书条目 ID。");
  const entries = await readWorldBookEntries(ctx);
  let updated = null;
  const next = entries.map((entry) => {
    if (entry.id !== entryId) return entry;
    updated = { ...entry, enabled: entry.enabled === false, updatedAt: nowIso() };
    return updated;
  });
  if (!updated) throw new Error("世界书条目不存在。");
  await writeWorldBookEntries(next, ctx);
  return updated;
}
