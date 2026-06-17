const { ensureStore, readSettings, readState } = await import("../../lib/store.js");
const { getChat, writeChat } = await import("../../lib/chats.js");
const { getCharacter } = await import("../../lib/characters.js");
const { getRoom, getRoomMembers, writeRoom } = await import("../../lib/rooms.js");
const {
  buildWorldBookActivationPreview,
  deleteWorldBookBook,
  deleteWorldBookEntry,
  listWorldBookEntries,
  listWorldBooks,
  normalizeLoadedWorldBookIds,
  toggleWorldBookEntry,
  upsertWorldBookBook,
  upsertWorldBookEntry
} = await import("../../lib/world-book.js");
const { field } = await import("./utils.js");

export const actions = new Set([
  "list-world-book",
  "save-world-book-book",
  "delete-world-book-book",
  "toggle-loaded-world-book",
  "save-world-book-entry",
  "toggle-world-book-entry",
  "delete-world-book-entry"
]);

function enabledFromBody(body) {
  const raw = field(body, "enabled");
  if (!raw) return true;
  return raw !== "0" && raw !== "false" && raw !== "off";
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
  const [books, entries, target, settings] = await Promise.all([
    listWorldBooks(ctx),
    listWorldBookEntries(ctx),
    currentWorldBookTarget(ctx),
    readSettings(ctx)
  ]);
  const bookIdSet = new Set(books.map((book) => book.id));
  const loadedWorldBookIds = normalizeLoadedWorldBookIds(target.loadedWorldBookIds).filter((id) => bookIdSet.has(id));
  const loadedSet = new Set(loadedWorldBookIds);
  const loadedWorldBookEntries = entries.filter((entry) => loadedSet.has(entry.bookId));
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
