// Hana Tavern V2 Alpha — App Shell page routes.
// GET /page returns a minimal static shell; all live data/actions use POST /page.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { field, handleAction } from "./actions/index.js";
import { ensureStore, readSettings, readState } from "../lib/store.js";
import { getCharacter, listCharacters } from "../lib/characters.js";
import { getChat, listChats, listChatsForCharacter } from "../lib/chats.js";
import { getRoom, getRoomMembers, listRooms, listRoomSummaries } from "../lib/rooms.js";
import { buildWorldBookActivationPreview, listWorldBookEntries, listWorldBooks, normalizeLoadedWorldBookIds } from "../lib/world-book.js";
import { enrichMessages, escapeHtml } from "../lib/message-renderer.js";
import { scriptJson } from "./page-data.js";
import { streamReplyResponse } from "./stream-routes.js";

function noStore(c) {
  c.header("Cache-Control", "no-store, no-cache, must-revalidate");
}

function normalizeCharacterForClient(character) {
  if (!character) return null;
  return {
    id: character.id || "",
    name: character.name || "",
    userIdentity: character.userIdentity || "",
    prompt: character.prompt || "",
    greeting: character.greeting || "",
    scenario: character.scenario || "",
    exampleDialogue: character.exampleDialogue || "",
    creatorNotes: character.creatorNotes || "",
    tags: Array.isArray(character.tags) ? character.tags : [],
    avatarPath: character.avatarPath || "",
    avatarUpdatedAt: character.avatarUpdatedAt || "",
    backgroundPath: character.backgroundPath || "",
    backgroundBlur: Number(character.backgroundBlur) || 0,
    createdAt: character.createdAt || "",
    updatedAt: character.updatedAt || ""
  };
}

function normalizeChatForClient(chat, settings = {}) {
  if (!chat) return null;
  return {
    ...chat,
    messages: enrichMessages(chat.messages || [], settings)
  };
}

function normalizeRoomForClient(room, settings = {}) {
  if (!room) return null;
  return {
    ...room,
    messages: enrichMessages(room.messages || [], settings)
  };
}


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

function effectiveSession(state = {}) {
  // In V1 some actions still update legacy active* fields without rewriting currentSession.
  // V2 treats activeRoomId/activeMode as authoritative when currentSession is stale.
  if (state.activeMode === "group" && state.activeRoomId) {
    return { type: "room", id: state.activeRoomId };
  }
  if (state.activeRoomId && state.currentSession?.type === "room") {
    return { type: "room", id: state.activeRoomId };
  }
  if (state.activeCharacterId) {
    return { type: "single", id: state.activeCharacterId };
  }
  if (state.currentSession?.type === "single" && state.currentSession.id) {
    return { type: "single", id: state.currentSession.id };
  }
  return null;
}

export async function buildV2BootData(ctx = {}) {
  await ensureStore(ctx);
  const [state, settings, characters, rooms] = await Promise.all([
    readState(ctx),
    readSettings(ctx),
    listCharacters(ctx),
    listRoomSummaries(ctx)
  ]);

  const session = effectiveSession(state);
  let activeCharacter = null;
  let chats = [];
  let activeChat = null;
  let activeRoom = null;
  let roomMembers = [];

  if (session?.type === "room") {
    activeRoom = await getRoom(session.id, ctx);
    if (activeRoom) {
      roomMembers = await getRoomMembers(activeRoom, ctx);
    }
    // Keep the last single character visible in the editor/list when available.
    activeCharacter = state.activeCharacterId ? await getCharacter(state.activeCharacterId, ctx) : null;
    chats = activeCharacter ? await listChatsForCharacter(activeCharacter.id, ctx) : [];
    activeChat = state.activeChatId ? await getChat(state.activeChatId, ctx) : null;
  } else {
    const characterId = session?.id || state.activeCharacterId || "";
    activeCharacter = characterId ? await getCharacter(characterId, ctx) : null;
    chats = activeCharacter ? await listChatsForCharacter(activeCharacter.id, ctx) : [];
    activeChat = state.activeChatId ? await getChat(state.activeChatId, ctx) : null;
    if (activeChat?.mode === "group") activeChat = null;
  }

  const loadedWorldBookIds = normalizeLoadedWorldBookIds(
    session?.type === "room" ? activeRoom?.loadedWorldBookIds : activeChat?.loadedWorldBookIds
  );
  const worldBookContext = session?.type === "room"
    ? {
        type: "room",
        roomId: activeRoom?.id || ""
      }
    : {
        type: "single",
        chatId: activeChat?.id || "",
        characterId: activeCharacter?.id || ""
      };
  const [worldBookBooks, worldBookEntries, allChatsForWorldBookUsage, allRoomsForWorldBookUsage] = await Promise.all([
    listWorldBooks(ctx),
    listWorldBookEntries(ctx),
    listChats(ctx),
    listRooms(ctx)
  ]);
  const availableBookIds = new Set(worldBookBooks.map((book) => book.id));
  const safeLoadedWorldBookIds = loadedWorldBookIds.filter((id) => availableBookIds.has(id));
  const loadedWorldBookIdSet = new Set(safeLoadedWorldBookIds);
  const loadedWorldBookEntries = worldBookEntries.filter((entry) => loadedWorldBookIdSet.has(entry.bookId));
  const worldBookUsageStats = buildWorldBookUsageStats(worldBookBooks, allChatsForWorldBookUsage, allRoomsForWorldBookUsage);
  const worldBookActivationPreview = buildWorldBookActivationPreview({
    books: worldBookBooks,
    entries: worldBookEntries,
    loadedWorldBookIds: safeLoadedWorldBookIds,
    context: {
      sessionType: session?.type || "single",
      settings,
      chat: activeChat,
      room: activeRoom,
      character: activeCharacter,
      roomMembers
    }
  });

  return {
    app: {
      name: "Hana Tavern",
      version: "0.6.0-alpha.1",
      architecture: "v2-app-shell",
      constraints: {
        liveClientUses: "POST /page + POST /widget",
        apiDependency: false,
        sseEntry: "POST /page action=generate-reply-stream / generate-room-reply-stream"
      }
    },
    state,
    session,
    settings,
    characters: characters.map(normalizeCharacterForClient),
    rooms,
    activeCharacter: normalizeCharacterForClient(activeCharacter),
    chats,
    activeChat: normalizeChatForClient(activeChat, settings),
    activeRoom: normalizeRoomForClient(activeRoom, settings),
    roomMembers: roomMembers.map(normalizeCharacterForClient),
    worldBookBooks,
    worldBookEntries,
    worldBookTotalCount: worldBookEntries.length,
    loadedWorldBookIds: safeLoadedWorldBookIds,
    loadedWorldBookEntries,
    loadedWorldBookEntryCount: loadedWorldBookEntries.length,
    worldBookUsageStats,
    activeWorldBookEntries: worldBookActivationPreview.activeEntries,
    worldBookActivationPreview,
    worldBookContext
  };
}

function appJs(ctx = {}) {
  return readFileSync(join(ctx.pluginDir || process.cwd(), "assets", "v2-app.js"), "utf8");
}

function css(ctx = {}) {
  return readFileSync(join(ctx.pluginDir || process.cwd(), "assets", "v2-style.css"), "utf8");
}

async function renderAppShell(c, ctx = {}, { widget = false } = {}) {
  noStore(c);
  const boot = await buildV2BootData(ctx);
  const bodyClass = widget ? "v2-widget" : "v2-page";
  return c.html(`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(widget ? "Tavern" : "Hana Tavern")}</title>
  <script>try{window.parent&&window.parent.postMessage({source:"hana-plugin",type:"ready"},"*");}catch(_){}</script>
  <style>${css(ctx)}</style>
</head>
<body class="${bodyClass}">
  <div id="app" class="app-shell" aria-live="polite">
    <div class="boot-screen">
      <div class="boot-logo">Hana Tavern</div>
      <div class="boot-subtitle">V2 Alpha App Shell</div>
    </div>
  </div>
  <script>window.__HANA_TAVERN_V2__=${scriptJson(boot)};window.__HANA_TAVERN_WIDGET__=${widget ? "true" : "false"};</script>
  <script>${appJs(ctx)}\n//# sourceURL=hana-tavern-v2-app.js</script>
</body>
</html>`);
}

async function jsonError(c, error, status = 400) {
  return c.json({ ok: false, error: error?.message || String(error) }, status);
}

export async function handleV2ActionPost(c, ctx = {}) {
  noStore(c);
  let body;
  try {
    body = await c.req.parseBody();
  } catch (error) {
    return jsonError(c, error, 400);
  }

  const action = field(body, "action");

  if (action === "edit-message" || action === "delete-message") {
    ctx.log?.info?.("[hana debug body]", action, JSON.stringify(Object.fromEntries(Object.entries(body).map(([k,v]) => [k, String(v).slice(0,100)]))));
  }

  if (action === "generate-reply-stream" || action === "regenerate-reply-stream") {
    return streamReplyResponse(body, ctx);
  }

  if (action === "generate-room-reply-stream" || action === "regenerate-room-reply-stream") {
    const { streamRoomReplyResponse } = await import("./room-stream-routes.js");
    return streamRoomReplyResponse(body, ctx);
  }

  try {
    if (action === "v2-state" || action === "get-state") {
      return c.json({ ok: true, data: await buildV2BootData(ctx) });
    }

    const result = await handleAction(body, ctx);
    if (result?.type === "ajax-error") {
      return c.json({ ok: false, error: result.text || "操作失败。" }, 400);
    }

    const data = {
      result: result || null,
      state: await buildV2BootData(ctx)
    };

    if (result?.type === "ajax-ok") {
      data.actionData = result.data || {};
    }

    if (result?.type === "redirect") {
      data.redirect = result.url || "./page";
    }

    return c.json({ ok: true, data });
  } catch (error) {
    ctx.log?.error?.("[tavern-v2] POST action error:", error?.stack || error?.message || String(error));
    return jsonError(c, error, error?.status || 400);
  }
}

export default function registerPageRoutes(app, ctx = {}) {
  app.get("/page", async (c) => renderAppShell(c, ctx, { widget: false }));
  app.post("/page", async (c) => handleV2ActionPost(c, ctx));
}
