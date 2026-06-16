const { getCharacter, createCharacter, parseCharacterInput, saveCharacter, listCharacters } = await import("../../lib/characters.js");
const { ensureStore, paths, readSettings, readState, writeState, setSessionUpdate } = await import("../../lib/store.js");
const { join } = await import("node:path");
const { field } = await import("./utils.js");
const { saveAvatarBuffer, saveAvatarFile, saveBackgroundFile, isPng, extractAvatarFromZip } = await import("./utils.js");
const { createChat, ensureChatForCharacter, deleteChat, listChatsForCharacter } = await import("../../lib/chats.js");

export const actions = new Set([
  "list-characters",
  "get-character",
  "create-character",
  "save-character",
  "import-character",
  "export-character",
  "select-character",
  "delete-character"
]);

async function characterStatePayload(ctx, characterId) {
  const state = await readState(ctx);
  const characters = await listCharacters(ctx);
  const character = characterId ? await getCharacter(characterId, ctx) : null;
  const chats = characterId ? await listChatsForCharacter(characterId, ctx) : [];
  return {
    character,
    characters,
    chats,
    activeCharacterId: state.activeCharacterId,
    activeChatId: state.activeChatId
  };
}

async function saveCharacterFromBody(id, body, ctx = {}) {
  const existingCharacter = await getCharacter(id, ctx);
  if (id && !existingCharacter) throw new Error("角色不存在。");
  const input = {
    id,
    name: field(body, "name") || existingCharacter?.name || "New Character",
    userIdentity: field(body, "userIdentity"),
    prompt: field(body, "prompt"),
    greeting: field(body, "greeting"),
    scenario: field(body, "scenario"),
    exampleDialogue: field(body, "exampleDialogue"),
    creatorNotes: field(body, "creatorNotes"),
    tags: field(body, "tags"),
    avatarPath: existingCharacter?.avatarPath || "",
    avatarUpdatedAt: existingCharacter?.avatarUpdatedAt || "",
    backgroundPath: existingCharacter?.backgroundPath || "",
    backgroundBlur: existingCharacter?.backgroundBlur || 0
  };
  let character = await saveCharacter(input, ctx);

  const avatarFile = body.avatarFile;
  if (avatarFile && typeof avatarFile.arrayBuffer === "function" && avatarFile.size > 0 && character?.id) {
    try {
      const saved = await saveAvatarFile({
        file: avatarFile,
        dir: join(paths(ctx).assets, "characters", character.id),
        fallbackName: "avatar.png"
      });
      character = await saveCharacter({
        ...character,
        avatarPath: saved.fileName,
        avatarUpdatedAt: new Date().toISOString()
      }, ctx);
    } catch (e) {
      ctx.log?.warn?.("[tavern] avatar save failed", e?.message);
    }
  }

  const backgroundFile = body.backgroundFile;
  if (backgroundFile && typeof backgroundFile.arrayBuffer === "function" && backgroundFile.size > 0 && character?.id) {
    try {
      const saved = await saveBackgroundFile({
        file: backgroundFile,
        dir: join(paths(ctx).assets, "characters", character.id),
        fallbackName: "background.png"
      });
      character = await saveCharacter({
        ...character,
        backgroundPath: saved.fileName,
        backgroundBlur: Number(field(body, "backgroundBlur")) || 0
      }, ctx);
    } catch (e) {
      ctx.log?.warn?.("[tavern] background save failed", e?.message);
    }
  } else if (field(body, "backgroundBlur") !== undefined && character?.id) {
    character = await saveCharacter({
      ...character,
      backgroundBlur: Number(field(body, "backgroundBlur")) || 0
    }, ctx);
  }

  const state = await readState(ctx);
  const chat = await ensureChatForCharacter(character, state, ctx);
  await writeState({
    ...state,
    ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id })
  }, ctx);
  return character;
}

export async function handleCharacterAction(action, body, ctx = {}) {
  await ensureStore(ctx);
  const isAjax = field(body, "ajax") === "1";

  if (action === "list-characters") {
    const state = await readState(ctx);
    return {
      type: "ajax-ok",
      data: {
        characters: await listCharacters(ctx),
        activeCharacterId: state.activeCharacterId,
        activeChatId: state.activeChatId
      }
    };
  }

  if (action === "get-character") {
    const id = field(body, "characterId") || field(body, "id");
    const character = await getCharacter(id, ctx);
    if (!character) throw new Error("角色不存在。");
    const state = await readState(ctx);
    return {
      type: "ajax-ok",
      data: {
        character,
        chats: await listChatsForCharacter(id, ctx),
        isActive: state.activeCharacterId === id
      }
    };
  }

  if (action === "create-character") {
    const character = await createCharacter({
      name: field(body, "newName") || field(body, "name") || "New Character",
      userIdentity: field(body, "userIdentity"),
      prompt: field(body, "prompt"),
      greeting: field(body, "greeting"),
      scenario: field(body, "scenario"),
      exampleDialogue: field(body, "exampleDialogue"),
      creatorNotes: field(body, "creatorNotes"),
      tags: field(body, "tags")
    }, ctx);
    await saveCharacterFromBody(character.id, { ...body, id: character.id, name: field(body, "name") || character.name }, ctx);
    const state = await readState(ctx);
    const payload = await characterStatePayload(ctx, state.activeCharacterId);
    return isAjax
      ? { type: "ajax-ok", data: payload }
      : { type: "ok", text: `${payload.character?.name || character.name} 已创建。` };
  }

  if (action === "save-character") {
    const id = field(body, "id") || field(body, "characterId");
    if (!id) {
      throw new Error("缺少角色 ID，无法保存现有角色。请使用新建角色入口创建新角色。");
    }
    const character = await saveCharacterFromBody(id, body, ctx);
    const state = await readState(ctx);
    const payload = await characterStatePayload(ctx, state.activeCharacterId);
    return isAjax
      ? { type: "ajax-ok", data: payload }
      : { type: "ok", text: `${character.name} 已保存。` };
  }

  if (action === "import-character") {
    const upload = body.cardFile;
    const pasted = field(body, "cardText");
    if (!upload && !pasted) throw new Error("参数不完整。");
    const raw = upload && typeof upload.arrayBuffer === "function" && upload.size > 0
      ? Buffer.from(await upload.arrayBuffer())
      : pasted;
    const imported = parseCharacterInput(raw, "Imported Character");
    const character = await createCharacter(imported, ctx);
    if (Buffer.isBuffer(raw) && raw.length > 4) {
      try {
        let avatarBuf = null;
        if (isPng(raw)) {
          avatarBuf = raw;
        } else {
          avatarBuf = extractAvatarFromZip(raw);
        }
        if (avatarBuf) {
          const saved = saveAvatarBuffer({
            buffer: avatarBuf,
            dir: join(paths(ctx).assets, "characters", character.id),
            fileName: "avatar.png"
          });
          await saveCharacter({
            ...character,
            avatarPath: saved.fileName,
            avatarUpdatedAt: new Date().toISOString()
          }, ctx);
        }
      } catch { /* no avatar in import, ok */ }
    }
    const fresh = await getCharacter(character.id, ctx);
    const state = await readState(ctx);
    const chat = await createChat(fresh, ctx);
    await writeState({
      ...state,
      ...setSessionUpdate({ type: "single", id: fresh.id }, { chatId: chat.id })
    }, ctx);
    const payload = await characterStatePayload(ctx, fresh.id);
    return isAjax
      ? { type: "ajax-ok", data: payload }
      : { type: "ok", text: `${fresh.name} 已导入。` };
  }

  if (action === "export-character") {
    const characterId = field(body, "characterId") || field(body, "id");
    const character = await getCharacter(characterId, ctx);
    if (!character) throw new Error("角色不存在。");
    const exportData = {
      kind: "CharacterCard",
      version: Number(character.version) || 1,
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
      updatedAt: character.updatedAt || "",
      exportedAt: new Date().toISOString()
    };
    const safeName = String(character.name || character.id || "character").trim()
      .replace(/[\\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "_")
      .slice(0, 60) || "character";
    return { type: "ajax-ok", data: { character: exportData, fileName: `${safeName}.json` } };
  }

  if (action === "select-character") {
    const character = await getCharacter(field(body, "characterId"), ctx);
    if (!character) throw new Error("角色不存在。");
    const state = await readState(ctx);
    const chat = await ensureChatForCharacter(character, state, ctx);
    await writeState({
      ...state,
      ...setSessionUpdate({ type: "single", id: character.id }, { chatId: chat.id })
    }, ctx);
    return isAjax ? { type: "ajax-ok", data: await characterStatePayload(ctx, character.id) } : null;
  }

  if (action === "delete-character") {
    const characterId = field(body, "characterId") || field(body, "id");
    const character = await getCharacter(characterId, ctx);
    if (!character) throw new Error("角色不存在。");
    const state = await readState(ctx);
    const chats = await listChatsForCharacter(characterId, ctx);
    const deletedChatIds = new Set(chats.map((chat) => chat.id));
    await Promise.all(chats.map((chat) => deleteChat(chat.id, ctx)));
    const { deleteCharacter } = await import("../../lib/characters.js");
    await deleteCharacter(characterId, ctx);
    const shouldClear =
      state.currentSession?.type === "single" && state.currentSession.id === characterId
      || state.activeCharacterId === characterId
      || deletedChatIds.has(state.activeChatId);
    await writeState({
      ...state,
      ...(shouldClear ? setSessionUpdate(null) : {})
    }, ctx);
    const nextState = await readState(ctx);
    const payload = await characterStatePayload(ctx, nextState.activeCharacterId);
    return isAjax ? { type: "ajax-ok", data: payload } : { type: "ok", text: "角色已删除。" };
  }

  return null;
}
