// characters-api.js — character CRUD endpoints
import { field } from "../actions/utils.js";
import { readState, writeState, paths } from "../../lib/store.js";
import { createCharacter, deleteCharacter, getCharacter, listCharacters, parseCharacterInput, saveCharacter } from "../../lib/characters.js";
import { createChat, deleteChat, listChatsForCharacter, ensureChatForCharacter } from "../../lib/chats.js";
import { join } from "node:path";
import { extractAvatarFromZip, isPng, saveAvatarBuffer, saveAvatarFile, saveBackgroundFile } from "../actions/utils.js";
import { jsonError, characterStatePayload } from "./shared.js";

export default function registerCharactersApi(app, ctx = {}) {

  app.get("/api/characters", async (c) => {
    try {
      const state = await readState(ctx);
      const characters = await listCharacters(ctx);
      return c.json({ ok: true, data: { characters, activeCharacterId: state.activeCharacterId, activeChatId: state.activeChatId } });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.get("/api/characters/:id", async (c) => {
    try {
      const id = c.req.param("id");
      const character = await getCharacter(id, ctx);
      if (!character) return jsonError(c, "角色不存在。", 404);
      const state = await readState(ctx);
      const chats = await listChatsForCharacter(id, ctx);
      return c.json({ ok: true, data: { character, chats, isActive: state.activeCharacterId === id } });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.post("/api/characters", async (c) => {
    try {
      const body = await c.req.parseBody();
      const character = await createCharacter({
        name: field(body, "newName") || field(body, "name") || "New Character",
        prompt: ""
      }, ctx);
      const stateBeforeCreate = await readState(ctx);
      const chat = await createChat(character, ctx);
      await writeState({ ...stateBeforeCreate, activeCharacterId: character.id, activeChatId: chat.id }, ctx);

      await saveCharacterFromBody(character.id, body, ctx);

      const state = await readState(ctx);
      const payload = await characterStatePayload(ctx, state.activeCharacterId);
      return c.json({ ok: true, data: payload, message: "新角色已创建。" });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.post("/api/characters/import", async (c) => {
    try {
      const body = await c.req.parseBody();
      const upload = body.cardFile;
      const pasted = field(body, "cardText");

      if (!upload && !pasted) {
        return c.json({ ok: false, error: "参数不完整。" }, 400);
      }

      const raw = upload && typeof upload.arrayBuffer === "function" && upload.size > 0
        ? Buffer.from(await upload.arrayBuffer())
        : pasted;

      let imported;
      try {
        imported = parseCharacterInput(raw, "Imported Character");
      } catch (parseError) {
        return c.json({ ok: false, error: parseError?.message || "角色卡解析失败。" }, 400);
      }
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
        } catch {
          // no avatar in import, ok
        }
      }
      const fresh = await getCharacter(character.id, ctx);
      const stateBeforeImport = await readState(ctx);
      const chat = await createChat(fresh, ctx);
      await writeState({ ...stateBeforeImport, activeCharacterId: fresh.id, activeChatId: chat.id }, ctx);

      const state = await readState(ctx);
      const payload = await characterStatePayload(ctx, state.activeCharacterId);
      return c.json({ ok: true, data: payload, message: `${fresh.name} 已导入。` });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.post("/api/characters/:id", async (c) => {
    try {
      const id = c.req.param("id");
      const body = await c.req.parseBody();
      const existingCharacter = await getCharacter(id, ctx);
      if (!existingCharacter) return jsonError(c, "角色不存在。", 404);

      const character = await saveCharacterFromBody(id, body, ctx);

      const state = await readState(ctx);
      const payload = await characterStatePayload(ctx, state.activeCharacterId);
      return c.json({ ok: true, data: payload, message: `${character.name} 已保存。` });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.post("/api/characters/:id/select", async (c) => {
    try {
      const id = c.req.param("id");
      const character = await getCharacter(id, ctx);
      if (!character) return jsonError(c, "角色不存在。", 404);
      const state = await readState(ctx);
      const chat = await ensureChatForCharacter(character, state, ctx);
      await writeState({
        ...state,
        activeCharacterId: character.id,
        activeChatId: chat.id,
        activeMode: "single",
        activeRoomId: null,
        nextSpeakerId: null
      }, ctx);
      const payload = await characterStatePayload(ctx, character.id);
      return c.json({ ok: true, data: payload });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.delete("/api/characters/:id", async (c) => {
    try {
      const id = c.req.param("id");
      const character = await getCharacter(id, ctx);
      if (!character) return jsonError(c, "角色不存在。", 404);
      const stateBeforeDelete = await readState(ctx);
      const chats = await listChatsForCharacter(id, ctx);
      await Promise.all(chats.map((chat) => deleteChat(chat.id, ctx)));
      await deleteCharacter(id, ctx);
      await writeState({
        ...stateBeforeDelete,
        activeCharacterId: stateBeforeDelete.activeCharacterId === id ? null : stateBeforeDelete.activeCharacterId,
        activeChatId: stateBeforeDelete.activeCharacterId === id ? null : stateBeforeDelete.activeChatId
      }, ctx);

      const state = await readState(ctx);
      const payload = await characterStatePayload(ctx, state.activeCharacterId);
      return c.json({ ok: true, data: payload, message: "角色已删除。" });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

}

async function saveCharacterFromBody(id, body, ctx = {}) {
  const existingCharacter = await getCharacter(id, ctx);
  const input = {
    id,
    name: field(body, "name") || "Untitled",
    userIdentity: field(body, "userIdentity"),
    prompt: field(body, "prompt"),
    greeting: field(body, "greeting"),
    scenario: field(body, "scenario"),
    exampleDialogue: field(body, "exampleDialogue"),
    creatorNotes: field(body, "creatorNotes"),
    tags: field(body, "tags"),
    avatarPath: existingCharacter?.avatarPath || "",
    avatarUpdatedAt: existingCharacter?.avatarUpdatedAt || ""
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
    } catch (error) {
      ctx.log?.warn?.("[tavern] avatar save failed", error?.message);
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
    } catch (error) {
      ctx.log?.warn?.("[tavern] background save failed", error?.message);
    }
  } else if (field(body, "backgroundBlur") !== undefined && character?.id) {
    character = await saveCharacter({
      ...character,
      backgroundBlur: Number(field(body, "backgroundBlur")) || 0
    }, ctx);
  }

  const stateBeforeSave = await readState(ctx);
  const chat = await ensureChatForCharacter(character, stateBeforeSave, ctx);
  await writeState({ ...stateBeforeSave, activeCharacterId: character.id, activeChatId: chat.id }, ctx);
  return character;
}
