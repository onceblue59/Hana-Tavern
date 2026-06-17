const { ensureStore, readState } = await import("../../lib/store.js");
const {
  deleteWorldBookEntry,
  listWorldBookEntries,
  toggleWorldBookEntry,
  upsertWorldBookEntry
} = await import("../../lib/world-book.js");
const { getRoom, getRoomMembers } = await import("../../lib/rooms.js");
const { field } = await import("./utils.js");

export const actions = new Set([
  "list-world-book",
  "save-world-book-entry",
  "toggle-world-book-entry",
  "delete-world-book-entry"
]);

function enabledFromBody(body) {
  const raw = field(body, "enabled");
  if (!raw) return true;
  return raw !== "0" && raw !== "false" && raw !== "off";
}

async function worldBookContext(ctx = {}) {
  const state = await readState(ctx);
  const session = state.currentSession || (state.activeMode === "group" && state.activeRoomId
    ? { type: "room", id: state.activeRoomId }
    : (state.activeCharacterId ? { type: "single", id: state.activeCharacterId } : null));

  if (session?.type === "room") {
    const room = await getRoom(session.id, ctx);
    const members = room ? await getRoomMembers(room, ctx) : [];
    return {
      contextOnly: true,
      roomId: room?.id || state.activeRoomId || "",
      characterIds: members.map((member) => member.id).filter(Boolean)
    };
  }

  return {
    contextOnly: true,
    characterId: session?.id || state.activeCharacterId || "",
    characterIds: [session?.id || state.activeCharacterId || ""].filter(Boolean)
  };
}

async function actionPayload(ctx = {}) {
  const context = await worldBookContext(ctx);
  const [entries, allEntries] = await Promise.all([
    listWorldBookEntries(ctx, context),
    listWorldBookEntries(ctx)
  ]);
  return {
    entries,
    totalCount: allEntries.length,
    context
  };
}

export async function handleWorldBookAction(action, body, ctx = {}) {
  await ensureStore(ctx);

  if (action === "list-world-book") {
    return { type: "ajax-ok", data: await actionPayload(ctx) };
  }

  if (action === "save-world-book-entry") {
    await upsertWorldBookEntry({
      id: field(body, "id"),
      title: field(body, "title"),
      content: field(body, "content"),
      keywords: field(body, "keywords"),
      enabled: enabledFromBody(body),
      scope: field(body, "scope") || "global",
      characterId: field(body, "characterId"),
      roomId: field(body, "roomId"),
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
