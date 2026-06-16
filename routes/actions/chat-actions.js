const { getChat, createChat, deleteChat, listChatsForCharacter } = await import("../../lib/chats.js");
const { getCharacter } = await import("../../lib/characters.js");
const { ensureStore, readSettings, readState, writeState, setSessionUpdate } = await import("../../lib/store.js");
const { field } = await import("./utils.js");
const { createRenderContext } = await import("../../lib/render-context.js");
const { enrichMessages } = await import("../../lib/message-renderer.js");

export const actions = new Set([
  "list-chats",
  "new-chat",
  "select-chat",
  "delete-chat"
]);

async function chatSelectionPayload(chat, ctx = {}) {
  const character = await getCharacter(chat.characterId, ctx);
  const settings = await readSettings(ctx);
  const chats = await listChatsForCharacter(chat.characterId, ctx);
  return {
    chatId: chat.id,
    chat,
    chats,
    activeChatId: chat.id,
    activeCharacterId: chat.characterId,
    messages: enrichMessages(chat.messages || [], settings),
    renderContext: createRenderContext(character, settings),
    character
  };
}

export async function handleChatAction(action, body, ctx = {}) {
  await ensureStore(ctx);
  const isAjax = field(body, "ajax") === "1";

  if (action === "list-chats") {
    const state = await readState(ctx);
    const characterId = field(body, "characterId") || state.activeCharacterId || "";
    return {
      type: "ajax-ok",
      data: {
        chats: characterId ? await listChatsForCharacter(characterId, ctx) : [],
        activeChatId: state.activeChatId
      }
    };
  }

  if (action === "new-chat") {
    const character = await getCharacter(field(body, "characterId"), ctx);
    if (!character) throw new Error("请先选择角色。");
    const chat = await createChat(character, ctx);
    const state = await readState(ctx);
    await writeState({
      ...state,
      ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id })
    }, ctx);
    if (isAjax) {
      const settings = await readSettings(ctx);
      const chats = await listChatsForCharacter(character.id, ctx);
      return {
        type: "ajax-ok",
        data: {
          chat: { id: chat.id, title: chat.title, characterId: chat.characterId },
          character,
          chats,
          activeChatId: chat.id,
          activeCharacterId: character.id,
          messages: enrichMessages(chat.messages || [], settings),
          renderContext: createRenderContext(character, settings)
        }
      };
    }
    return { type: "ok", text: "新聊天已开始。" };
  }

  if (action === "select-chat") {
    const chatId = field(body, "chatId");
    const chat = await getChat(chatId, ctx);
    if (!chat) throw new Error("聊天不存在。");
    const state = await readState(ctx);
    await writeState({
      ...state,
      ...setSessionUpdate({ type: "single", id: chat.characterId }, { chatId: chat.id })
    }, ctx);
    return isAjax ? { type: "ajax-ok", data: await chatSelectionPayload(chat, ctx) } : null;
  }

  if (action === "delete-chat") {
    const chatId = field(body, "chatId");
    const state = await readState(ctx);
    await deleteChat(chatId, ctx);
    const wasActive = state.activeChatId === chatId;
    await writeState({
      ...state,
      ...(wasActive ? setSessionUpdate(state.activeCharacterId ? { type: "single", id: state.activeCharacterId } : null, { chatId: null }) : {})
    }, ctx);
    const newState = await readState(ctx);
    let chats = [];
    let character = null;
    const currentCharId = wasActive ? null : state.activeCharacterId;
    if (currentCharId) {
      character = await getCharacter(currentCharId, ctx);
      chats = await listChatsForCharacter(currentCharId, ctx);
    } else if (newState.activeCharacterId) {
      chats = await listChatsForCharacter(newState.activeCharacterId, ctx);
      character = await getCharacter(newState.activeCharacterId, ctx);
    }
    if (isAjax) {
      return {
        type: "ajax-ok",
        data: {
          chats,
          activeChatId: newState.activeChatId,
          activeCharacterId: newState.activeCharacterId,
          character
        }
      };
    }
    return { type: "ok", text: "聊天已删除。" };
  }

  return null;
}
