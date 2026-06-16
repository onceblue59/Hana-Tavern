// Shared utilities and data loading for page rendering

export function scriptJson(value) {
  return JSON.stringify(value ?? {})
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export function chatFontStyle(settings = {}) {
  // escapeAttr imported lazily to avoid static/dynamic import mixing issues
  const size = Math.max(14, Math.min(22, Number(settings.chatFontSize) || 16));
  const family = settings.chatFontFamily === "serif"
    ? `Georgia, "Times New Roman", "Noto Serif SC", serif`
    : `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  return `--chat-font-size:${size}px;--chat-font-family:${family};`;
}

export function lastLine(chat) {
  const message = chat?.messages?.at(-1);
  return message?.content || "";
}

export async function readAvatarDataUri(filePath) {
  const { readFile } = await import("node:fs/promises");
  try {
    const buf = await readFile(filePath);
    const mime = imageContentType(filePath);
    const b64 = buf.toString("base64");
    return `data:${mime};base64,${b64}`;
  } catch { return ""; }
}

export function imageContentType(filePath) {
  const ext = String(filePath || "").toLowerCase();
  if (ext.endsWith(".jpg") || ext.endsWith(".jpeg")) return "image/jpeg";
  if (ext.endsWith(".webp")) return "image/webp";
  if (ext.endsWith(".gif")) return "image/gif";
  return "image/png";
}

export async function loadPageState(ctx) {
  const t0 = performance.now();
  const { ensureStore, readState, readSettings } = await import("../lib/store.js");
  const { listCharacters, getCharacter } = await import("../lib/characters.js");
  const { getChat, listChatsForCharacter } = await import("../lib/chats.js");
  const { getRoom, getRoomMembers, listRoomSummaries } = await import("../lib/rooms.js");
  const { emptyCharacter } = await import("../lib/defaults.js");

  await ensureStore(ctx);
  const state = await readState(ctx);
  const t1 = performance.now();
  const [characters, settings] = await Promise.all([
    listCharacters(ctx),
    readSettings(ctx)
  ]);
  const t2 = performance.now();

  const activeCharacter = state.activeCharacterId ? await getCharacter(state.activeCharacterId, ctx) : null;
  const activeChat = state.activeChatId ? await getChat(state.activeChatId, ctx) : null;
  const activeRoom = state.activeRoomId ? await getRoom(state.activeRoomId, ctx) : null;
  const roomMembers = activeRoom ? await getRoomMembers(activeRoom, ctx) : [];
  const t3 = performance.now();
  const chats = activeCharacter ? await listChatsForCharacter(activeCharacter.id, ctx) : [];
  const t4 = performance.now();
  const editorCharacter = activeCharacter || emptyCharacter();
  const rooms = await listRoomSummaries(ctx);
  const t5 = performance.now();

  ctx.log?.info?.(`[tavern] loadPageState timing: imports+state=${(t1-t0).toFixed(1)}ms listChars+settings=${(t2-t1).toFixed(1)}ms (${characters.length} chars) getActive=${(t3-t2).toFixed(1)}ms listChats=${(t4-t3).toFixed(1)}ms (${chats.length} chats) rooms=${(t5-t4).toFixed(1)}ms (${rooms.length} rooms) total=${(t5-t0).toFixed(1)}ms`);

  return { state, characters, settings, activeCharacter, activeChat, activeRoom, roomMembers, chats, editorCharacter, rooms };
}

export async function inlineAvatarDataUris(characters, activeCharacter, settings, ctx) {
  const { paths } = await import("../lib/store.js");
  const { basename, join } = await import("node:path");

  const at0 = performance.now();
  const characterAvatarUri = activeCharacter?.avatarPath
    ? await readAvatarDataUri(join(paths(ctx).assets, "characters", activeCharacter.id, basename(activeCharacter.avatarPath)))
    : "";
  const userAvatarUri = settings.userAvatarPath
    ? await readAvatarDataUri(join(paths(ctx).assets, settings.userAvatarPath))
    : "";
  if (activeCharacter && characterAvatarUri) activeCharacter._avatarDataUri = characterAvatarUri;
  if (userAvatarUri) settings._avatarDataUri = userAvatarUri;
  let avatarCount = 0;
  for (const ch of characters) {
    if (ch.avatarPath && ch.id) {
      ch._avatarDataUri = await readAvatarDataUri(join(paths(ctx).assets, "characters", ch.id, basename(ch.avatarPath)));
      avatarCount++;
    }
  }
  const at1 = performance.now();
  ctx.log?.info?.(`[tavern] inlineAvatarDataUris: ${avatarCount} avatars processed in ${(at1-at0).toFixed(1)}ms`);
}
