const { ensureStore, readSettings, readState } = await import("../../lib/store.js");
const { getChat, listChats, writeChat } = await import("../../lib/chats.js");
const { getCharacter } = await import("../../lib/characters.js");
const { getRoom, getRoomMembers, listRooms, writeRoom } = await import("../../lib/rooms.js");
const {
  buildWorldBookActivationPreview,
  buildWorldBookAssistMessages,
  deleteWorldBookBook,
  deleteWorldBookEntry,
  getWorldBookBook,
  importWorldBookPayload,
  listWorldBookEntries,
  listWorldBooks,
  normalizeLoadedWorldBookIds,
  normalizeWorldBookAssistDraft,
  parseWorldBookAssistDraftText,
  toggleWorldBookEntry,
  upsertWorldBookBook,
  upsertWorldBookEntry
} = await import("../../lib/world-book.js");
const { field } = await import("./utils.js");

export const actions = new Set([
  "list-world-book",
  "save-world-book-book",
  "delete-world-book-book",
  "draft-world-book-from-text",
  "save-world-book-draft",
  "import-world-book",
  "toggle-loaded-world-book",
  "save-world-book-entry",
  "toggle-world-book-entry",
  "delete-world-book-entry"
]);


function buildWorldBookUsageStats(books = [], chats = [], rooms = []) {
  const stats = {};
  for (const book of books || []) {
    if (!book?.id) continue;
    stats[book.id] = { single: 0, room: 0, total: 0 };
  }
  const bump = (bookId, key) => {
    const id = String(bookId || "");
    if (!id || !stats[id]) return;
    stats[id][key] += 1;
    stats[id].total += 1;
  };
  for (const chat of chats || []) {
    if (!chat || chat.mode === "group") continue;
    for (const id of normalizeLoadedWorldBookIds(chat.loadedWorldBookIds || [])) bump(id, "single");
  }
  for (const room of rooms || []) {
    if (!room) continue;
    for (const id of normalizeLoadedWorldBookIds(room.loadedWorldBookIds || [])) bump(id, "room");
  }
  return stats;
}

function enabledFromBody(body) {
  const raw = field(body, "enabled");
  if (!raw) return true;
  return raw !== "0" && raw !== "false" && raw !== "off";
}


function parseJsonField(value, fallback = null) {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { throw new Error("世界书草稿 JSON 无效。"); }
}

async function callWorldBookAssistant(messages = [], settings = {}, ctx = {}) {
  if (typeof ctx.sampleText === "function") {
    const prompt = messages.map((message) => `${message.role === "system" ? "System" : "User"}:\n${message.content}`).join("\n\n");
    return String(await ctx.sampleText(prompt, {
      model: settings.model || undefined,
      temperature: Math.min(0.7, Number(settings.temperature) || 0.35),
      topP: settings.topP ?? 0.9,
      frequencyPenalty: settings.frequencyPenalty ?? 0.1,
      maxTokens: Math.max(1200, Math.min(3000, Number(settings.maxTokens) || 1800))
    }) || "").trim();
  }
  const { callModelAPI } = await import("../../lib/reply-service.js");
  return callModelAPI(messages, {
    ...settings,
    temperature: Math.min(0.7, Number(settings.temperature) || 0.35),
    maxTokens: Math.max(1200, Math.min(3000, Number(settings.maxTokens) || 1800))
  });
}

async function buildAssistantDraft(body, ctx = {}) {
  const sourceText = field(body, "sourceText") || field(body, "worldBookSource") || field(body, "text");
  if (!String(sourceText || "").trim()) throw new Error("请先输入要拆分的世界观 / 剧情 / 设定文本。");
  const settings = await readSettings(ctx);
  const bookId = field(body, "bookId") || "";
  const existingBook = bookId ? await getWorldBookBook(bookId, ctx) : null;
  if (bookId && !existingBook) throw new Error("目标世界书不存在。");
  const bookName = field(body, "bookName") || field(body, "name") || existingBook?.name || "";
  const description = field(body, "description") || existingBook?.description || "";
  const maxEntries = field(body, "maxEntries") || 12;
  const messages = buildWorldBookAssistMessages({ sourceText, bookName, description, existingBook, maxEntries });
  const raw = await callWorldBookAssistant(messages, settings, ctx);
  if (!raw) throw new Error("AI 没有返回世界书草稿。");
  const draft = parseWorldBookAssistDraftText(raw, { bookId: existingBook?.id || "", bookName, description, maxEntries });
  if (existingBook?.id) {
    draft.book.id = existingBook.id;
    draft.book.name = draft.book.name || existingBook.name;
    draft.book.description = draft.book.description || existingBook.description || "";
  }
  return { draft, raw };
}

async function saveAssistantDraft(body, ctx = {}) {
  const explicitBookId = field(body, "bookId") || "";
  const rawDraft = parseJsonField(field(body, "draftJson"), null);
  if (!rawDraft) throw new Error("缺少要保存的世界书草稿。");
  const existingBook = explicitBookId ? await getWorldBookBook(explicitBookId, ctx) : null;
  if (explicitBookId && !existingBook) throw new Error("目标世界书不存在。");
  const draft = normalizeWorldBookAssistDraft(rawDraft, { bookId: existingBook?.id || explicitBookId || rawDraft?.book?.id || "" });
  if (!draft.entries.length) throw new Error("草稿没有可保存的条目。");

  const book = existingBook || await upsertWorldBookBook({
    id: draft.book.id,
    name: draft.book.name,
    description: draft.book.description,
    enabled: true
  }, ctx);

  const savedEntries = [];
  for (const entry of draft.entries) {
    savedEntries.push(await upsertWorldBookEntry({
      ...entry,
      bookId: book.id
    }, ctx));
  }

  const loadAfterSave = field(body, "loadAfterSave") !== "0";
  if (loadAfterSave) {
    const target = await currentWorldBookTarget(ctx);
    if (target.type === "room" ? target.room?.id : target.chat?.id) {
      const current = normalizeLoadedWorldBookIds(target.loadedWorldBookIds || []);
      if (!current.includes(book.id)) await writeLoadedWorldBookIds(target, [...current, book.id], ctx);
    }
  }

  return { book, savedEntries, loadedAfterSave: loadAfterSave };
}

function sessionFromState(state = {}) {
  if (state.activeMode === "group" && state.activeRoomId) return { type: "room", id: state.activeRoomId };
  if (state.currentSession?.type === "room" && state.currentSession.id) return { type: "room", id: state.currentSession.id };
  if (state.activeChatId) return { type: "single", id: state.activeChatId };
  if (state.currentSession?.type === "single" && state.currentSession.id) return { type: "single", characterId: state.currentSession.id, id: state.activeChatId || "" };
  return null;
}

async function currentWorldBookTarget(ctx = {}) {
  const state = await readState(ctx);
  const session = sessionFromState(state);
  if (session?.type === "room") {
    const room = await getRoom(session.id, ctx);
    return {
      type: "room",
      room,
      roomId: room?.id || session.id || "",
      loadedWorldBookIds: normalizeLoadedWorldBookIds(room?.loadedWorldBookIds || [])
    };
  }

  const chatId = session?.id || state.activeChatId || "";
  const chat = chatId ? await getChat(chatId, ctx) : null;
  return {
    type: "single",
    chat,
    chatId: chat?.id || chatId,
    characterId: chat?.characterId || state.activeCharacterId || state.currentSession?.id || "",
    loadedWorldBookIds: normalizeLoadedWorldBookIds(chat?.loadedWorldBookIds || [])
  };
}

async function writeLoadedWorldBookIds(target = {}, ids = [], ctx = {}) {
  const loadedWorldBookIds = normalizeLoadedWorldBookIds(ids);
  if (target.type === "room") {
    if (!target.room?.id) throw new Error("请先选择房间后再加载世界书。");
    await writeRoom({ ...target.room, loadedWorldBookIds }, ctx);
    return loadedWorldBookIds;
  }
  if (!target.chat?.id) throw new Error("请先选择或创建当前聊天后再加载世界书。");
  await writeChat({ ...target.chat, loadedWorldBookIds }, ctx);
  return loadedWorldBookIds;
}

async function actionPayload(ctx = {}) {
  const [books, entries, target, settings, allChatsForWorldBookUsage, allRoomsForWorldBookUsage] = await Promise.all([
    listWorldBooks(ctx),
    listWorldBookEntries(ctx),
    currentWorldBookTarget(ctx),
    readSettings(ctx),
    listChats(ctx),
    listRooms(ctx)
  ]);
  const bookIdSet = new Set(books.map((book) => book.id));
  const loadedWorldBookIds = normalizeLoadedWorldBookIds(target.loadedWorldBookIds).filter((id) => bookIdSet.has(id));
  const loadedSet = new Set(loadedWorldBookIds);
  const loadedWorldBookEntries = entries.filter((entry) => loadedSet.has(entry.bookId));
  const worldBookUsageStats = buildWorldBookUsageStats(books, allChatsForWorldBookUsage, allRoomsForWorldBookUsage);
  const character = target.type === "single" && target.characterId ? await getCharacter(target.characterId, ctx) : null;
  const roomMembers = target.type === "room" && target.room ? await getRoomMembers(target.room, ctx) : [];
  const worldBookActivationPreview = buildWorldBookActivationPreview({
    books,
    entries,
    loadedWorldBookIds,
    context: {
      sessionType: target.type,
      settings,
      chat: target.chat,
      room: target.room,
      character,
      roomMembers
    }
  });
  return {
    worldBookBooks: books,
    books,
    worldBookEntries: entries,
    entries,
    worldBookTotalCount: entries.length,
    loadedWorldBookIds,
    loadedWorldBookEntries,
    loadedWorldBookEntryCount: loadedWorldBookEntries.length,
    worldBookUsageStats,
    activeWorldBookEntries: worldBookActivationPreview.activeEntries,
    worldBookActivationPreview,
    worldBookContext: {
      type: target.type,
      chatId: target.chatId || "",
      roomId: target.roomId || "",
      characterId: target.characterId || ""
    }
  };
}

export async function handleWorldBookAction(action, body, ctx = {}) {
  await ensureStore(ctx);

  if (action === "list-world-book") {
    return { type: "ajax-ok", data: await actionPayload(ctx) };
  }

  if (action === "save-world-book-book") {
    await upsertWorldBookBook({
      id: field(body, "bookId") || field(body, "id"),
      name: field(body, "name") || field(body, "title"),
      description: field(body, "description"),
      enabled: enabledFromBody(body)
    }, ctx);
    return { type: "ajax-ok", data: await actionPayload(ctx) };
  }

  if (action === "delete-world-book-book") {
    const bookId = field(body, "bookId") || field(body, "id");
    await deleteWorldBookBook(bookId, ctx);
    const target = await currentWorldBookTarget(ctx);
    if (target.loadedWorldBookIds?.includes(bookId)) {
      await writeLoadedWorldBookIds(target, target.loadedWorldBookIds.filter((id) => id !== bookId), ctx);
    }
    return { type: "ajax-ok", data: await actionPayload(ctx) };
  }



  if (action === "draft-world-book-from-text") {
    const { draft, raw } = await buildAssistantDraft(body, ctx);
    return { type: "ajax-ok", data: { ...(await actionPayload(ctx)), worldBookDraft: draft, worldBookDraftRaw: raw } };
  }

  if (action === "save-world-book-draft") {
    const saved = await saveAssistantDraft(body, ctx);
    return { type: "ajax-ok", data: { ...(await actionPayload(ctx)), worldBookDraftSaved: saved } };
  }


  if (action === "import-world-book") {
    const rawJson = field(body, "worldBookJson") || field(body, "importJson") || field(body, "json");
    const imported = await importWorldBookPayload(rawJson, ctx);
    const loadAfterImport = field(body, "loadAfterImport") !== "0";
    if (loadAfterImport) {
      const target = await currentWorldBookTarget(ctx);
      const current = normalizeLoadedWorldBookIds(target.loadedWorldBookIds || []);
      const next = [...current];
      for (const book of imported.importedBooks || []) {
        if (book?.id && !next.includes(book.id)) next.push(book.id);
      }
      if (next.length !== current.length) await writeLoadedWorldBookIds(target, next, ctx);
    }
    return { type: "ajax-ok", data: { ...(await actionPayload(ctx)), worldBookImportResult: { ...imported, loadedAfterImport: loadAfterImport } } };
  }

  if (action === "toggle-loaded-world-book") {
    const bookId = field(body, "bookId") || field(body, "id");
    if (!bookId) throw new Error("缺少世界书 ID。");
    const books = await listWorldBooks(ctx);
    if (!books.some((book) => book.id === bookId)) throw new Error("世界书不存在。");
    const target = await currentWorldBookTarget(ctx);
    const current = normalizeLoadedWorldBookIds(target.loadedWorldBookIds || []);
    const next = current.includes(bookId) ? current.filter((id) => id !== bookId) : [...current, bookId];
    await writeLoadedWorldBookIds(target, next, ctx);
    return { type: "ajax-ok", data: await actionPayload(ctx) };
  }

  if (action === "save-world-book-entry") {
    await upsertWorldBookEntry({
      id: field(body, "id"),
      bookId: field(body, "bookId"),
      title: field(body, "title"),
      content: field(body, "content"),
      keywords: field(body, "keywords"),
      activationMode: field(body, "activationMode") || "keyword",
      enabled: enabledFromBody(body),
      priority: field(body, "priority") || 100
    }, ctx);
    return { type: "ajax-ok", data: await actionPayload(ctx) };
  }

  if (action === "toggle-world-book-entry") {
    await toggleWorldBookEntry(field(body, "entryId") || field(body, "id"), ctx);
    return { type: "ajax-ok", data: await actionPayload(ctx) };
  }

  if (action === "delete-world-book-entry") {
    await deleteWorldBookEntry(field(body, "entryId") || field(body, "id"), ctx);
    return { type: "ajax-ok", data: await actionPayload(ctx) };
  }

  return null;
}
