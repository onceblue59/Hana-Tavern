const { getChat, createChat, deleteChat, listChatsForCharacter, writeChat } = await import("../../lib/chats.js");
const { getCharacter } = await import("../../lib/characters.js");
const { ensureStore, readSettings, readState, writeState, setSessionUpdate, createId, nowIso } = await import("../../lib/store.js");
const { field } = await import("./utils.js");
const { createRenderContext } = await import("../../lib/render-context.js");
const { enrichMessages } = await import("../../lib/message-renderer.js");

export const actions = new Set([
  "list-chats",
  "new-chat",
  "select-chat",
  "delete-chat",
  "import-chat"
]);


function normalizeImportedMessages(messages = []) {
  return (Array.isArray(messages) ? messages : [])
    .filter((message) => message && message.content != null)
    .map((message) => ({
      id: message.id || createId(message.role || "message"),
      role: message.role === "assistant" ? "assistant" : "user",
      content: String(message.content || ""),
      speakerId: message.speakerId || (message.kind === "narration" || message.messageKind === "narration" ? "__narration" : (message.role === "assistant" ? undefined : "__user")),
      speakerName: message.speakerName || (message.kind === "narration" || message.messageKind === "narration" ? "旁白" : undefined),
      kind: message.kind || message.messageKind || undefined,
      createdAt: message.createdAt || nowIso(),
      ...(message.error ? { error: true } : {})
    }));
}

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


  if (action === "import-chat") {
    const state = await readState(ctx);
    const defaultCharId = field(body, "characterId") || state.activeCharacterId;
    const raw = field(body, "chatJson");
    if (!raw) throw new Error("导入内容为空。");
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw new Error("聊天记录 JSON 格式无效。"); }
    const sources = Array.isArray(parsed?.chats) ? parsed.chats : (parsed?.chat ? [parsed.chat] : [parsed]);
    const importedChats = [];
    for (let i = 0; i < sources.length; i++) {
      const source = sources[i];
      try {
        if (!source || typeof source !== "object") continue;
        const sourceCharId = String(source.characterId || "").trim();
        const fallbackCharId = String(defaultCharId || "").trim();
        let character = sourceCharId ? await getCharacter(sourceCharId, ctx) : null;
        if (!character && fallbackCharId && sourceCharId !== fallbackCharId) {
          character = await getCharacter(fallbackCharId, ctx);
        }
        if (!character) {
          ctx.log?.info?.("[tavern] import-chat skip: character not found", sourceCharId || fallbackCharId || source?.id);
          continue;
        }
        const rawMessages = Array.isArray(source?.messages) ? source.messages : [];
        const messages = normalizeImportedMessages(rawMessages);
        const hasChatShape = rawMessages.length > 0 || source?.id || source?.title || source?.createdAt || source?.updatedAt;
        if (!hasChatShape) { ctx.log?.info?.("[tavern] import-chat skip: invalid source", source?.id); continue; }
        const stamp = nowIso();
        const imported = {
          id: createId(`${character.name}-import-chat-${i + 1}`),
          characterId: character.id,
          characterName: character.name,
          title: String(source?.title || `${character.name} / 导入 ${new Date().toLocaleString("zh-CN", { hour12: false })}`),
          contextMemory: source?.contextMemory && typeof source.contextMemory === "object" ? source.contextMemory : {},
          loadedWorldBookIds: Array.isArray(source?.loadedWorldBookIds) ? source.loadedWorldBookIds : [],
          messages,
          createdAt: source?.createdAt || stamp,
          updatedAt: stamp
        };
        await writeChat(imported, ctx);
        importedChats.push(imported);
      } catch (e) {
        ctx.log?.error?.("[tavern] import-chat item error:", source?.id, String(e?.message || e));
      }
    }
    if (!importedChats.length) throw new Error("未找到可导入的聊天记录。");
    const currentCharacterId = defaultCharId || importedChats[0]?.characterId || "";
    const character = currentCharacterId ? await getCharacter(currentCharacterId, ctx) : null;
    const settings = await readSettings(ctx);
    const chats = character ? await listChatsForCharacter(character.id, ctx) : [];
    const activeChat = state.activeChatId ? await getChat(state.activeChatId, ctx) : null;
    return {
      type: "ajax-ok",
      data: {
        chat: activeChat,
        character,
        chats,
        activeChatId: state.activeChatId || null,
        activeCharacterId: character?.id || state.activeCharacterId || null,
        messages: enrichMessages(activeChat?.messages || [], settings),
        renderContext: createRenderContext(character, settings),
        importResult: {
          count: importedChats.length,
          chatIds: importedChats.map((chat) => chat.id),
          chats: importedChats.map((chat) => ({ id: chat.id, title: chat.title, characterId: chat.characterId }))
        }
      }
    };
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
