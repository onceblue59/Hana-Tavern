// chats-api.js — chat CRUD, selection, enrichment
import { field } from "../actions/utils.js";
import { readSettings, readState, writeState } from "../../lib/store.js";
import { getCharacter } from "../../lib/characters.js";
import { getChat, createChat, listChatsForCharacter, deleteChat } from "../../lib/chats.js";
import { createRenderContext } from "../../lib/render-context.js";
import { enrichMessages } from "../../lib/message-renderer.js";
import { jsonError } from "./shared.js";

export default function registerChatsApi(app, ctx = {}) {

  app.get("/api/chats", async (c) => {
    try {
      const state = await readState(ctx);
      const characterId = c.req.query("characterId") || "";
      const chats = characterId
        ? await listChatsForCharacter(characterId, ctx)
        : (state.activeCharacterId ? await listChatsForCharacter(state.activeCharacterId, ctx) : []);
      return c.json({ ok: true, data: { chats, activeChatId: state.activeChatId } });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.get("/api/chats/:id", async (c) => {
    try {
      const chatId = c.req.param("id");
      const chat = await getChat(chatId, ctx);
      if (!chat) return jsonError(c, "聊天不存在。", 404);
      const character = await getCharacter(chat.characterId, ctx);
      const settings = await readSettings(ctx);
      return c.json({
        ok: true,
        data: {
          chat,
          messages: enrichMessages(chat.messages || [], settings),
          renderContext: createRenderContext(character, settings)
        }
      });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.post("/api/chats", async (c) => {
    try {
      const body = await c.req.parseBody();
      const characterId = field(body, "characterId") || "";
      if (!characterId) return c.json({ ok: false, error: "参数不完整。" }, 400);

      const character = await getCharacter(characterId, ctx);
      if (!character) return c.json({ ok: false, error: "角色不存在。" }, 404);

      const chat = await createChat(character, ctx);
      const state = await readState(ctx);
      await writeState({ ...state, activeCharacterId: character.id, activeChatId: chat.id }, ctx);

      const settings = await readSettings(ctx);
      const chats = await listChatsForCharacter(characterId, ctx);

      return c.json({
        ok: true,
        data: {
          chat: { id: chat.id, title: chat.title, characterId: chat.characterId },
          character,
          chats,
          activeChatId: chat.id,
          activeCharacterId: character.id,
          messages: enrichMessages(chat.messages || [], settings),
          renderContext: createRenderContext(character, settings)
        }
      });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.post("/api/chats/:id/select", async (c) => {
    try {
      const chatId = c.req.param("id");
      const chat = await getChat(chatId, ctx);
      if (!chat) return jsonError(c, "聊天不存在。", 404);

      // Select single chat — never enter room mode from chat selection
      const state = await readState(ctx);
      await writeState({
        ...state,
        activeCharacterId: chat.characterId,
        activeChatId: chat.id,
        activeMode: "single",
        activeRoomId: null,
        nextSpeakerId: null
      }, ctx);

      const character = await getCharacter(chat.characterId, ctx);
      const settings = await readSettings(ctx);
      const chats = await listChatsForCharacter(chat.characterId, ctx);

      return c.json({
        ok: true,
        data: {
          chatId: chat.id,
          chat,
          chats,
          activeChatId: chat.id,
          activeCharacterId: chat.characterId,
          messages: enrichMessages(chat.messages || [], settings),
          renderContext: createRenderContext(character, settings)
        }
      });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.delete("/api/chats/:id", async (c) => {
    try {
      const chatId = c.req.param("id");
      const chat = await getChat(chatId, ctx);
      if (!chat) return jsonError(c, "聊天不存在。", 404);

      const state = await readState(ctx);
      await deleteChat(chatId, ctx);

      const wasActive = state.activeChatId === chatId;
      const newState = {
        ...state,
        activeChatId: wasActive ? null : state.activeChatId
      };
      await writeState(newState, ctx);

      let chats = [];
      let character = null;
      const currentCharId = wasActive ? null : newState.activeCharacterId;
      if (currentCharId) {
        character = await getCharacter(currentCharId, ctx);
        chats = await listChatsForCharacter(currentCharId, ctx);
      } else if (newState.activeCharacterId) {
        chats = await listChatsForCharacter(newState.activeCharacterId, ctx);
        character = await getCharacter(newState.activeCharacterId, ctx);
      }

      return c.json({
        ok: true,
        data: {
          chats,
          activeChatId: newState.activeChatId,
          activeCharacterId: newState.activeCharacterId,
          character
        }
      });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

}
