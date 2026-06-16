import { field } from "../actions/utils.js";
import { getCharacter } from "../../lib/characters.js";
import { createRoom, getRoom, getRoomMembers, listRooms, normalizeMemberIds, writeRoom } from "../../lib/rooms.js";
import { createRoomChat, ensureChatForRoom, getChat } from "../../lib/chats.js";
import { readSettings, readState, writeState } from "../../lib/store.js";
import { createRenderContext } from "../../lib/render-context.js";
import { enrichMessages } from "../../lib/message-renderer.js";
import { jsonError } from "./shared.js";

function parseMemberIds(body) {
  const raw = field(body, "memberIds");
  if (Array.isArray(raw)) return normalizeMemberIds(raw);
  const text = String(raw || "").trim();
  if (!text) return [];
  if (text.startsWith("[")) {
    try { return normalizeMemberIds(JSON.parse(text)); } catch { return []; }
  }
  return normalizeMemberIds(text);
}

export default function registerRoomsApi(app, ctx = {}) {
  app.get("/api/rooms", async (c) => {
    try {
      const state = await readState(ctx);
      return c.json({ ok: true, data: { rooms: await listRooms(ctx), activeRoomId: state.activeRoomId } });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.post("/api/rooms", async (c) => {
    try {
      const body = await c.req.parseBody();
      const memberIds = parseMemberIds(body);
      if (memberIds.length < 2) return c.json({ ok: false, error: "开房间至少需要两个角色。" }, 400);

      const members = [];
      for (const id of memberIds) {
        const character = await getCharacter(id, ctx);
        if (!character) return c.json({ ok: false, error: `角色不存在：${id}` }, 404);
        members.push(character);
      }

      const title = field(body, "title") || members.map((member) => member.name).join("、");
      const room = await createRoom({ title, memberIds }, ctx);
      const chat = await createRoomChat(room, members, ctx);
      await writeRoom({ ...room, activeChatId: chat.id }, ctx);

      const state = await readState(ctx);
      await writeState({
        ...state,
        activeMode: "group",
        activeRoomId: room.id,
        activeChatId: chat.id,
        activeCharacterId: members[0].id,
        nextSpeakerId: null
      }, ctx);

      const settings = await readSettings(ctx);
      return c.json({
        ok: true,
        data: {
          room: { ...room, activeChatId: chat.id },
          members,
          chat,
          chatId: chat.id,
          activeRoomId: room.id,
          activeChatId: chat.id,
          activeCharacterId: members[0].id,
          messages: enrichMessages(chat.messages || [], settings),
          renderContext: createRenderContext(members[0], settings, {
            mode: "group",
            room: { ...room, activeChatId: chat.id },
            members
          })
        }
      });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });

  app.post("/api/rooms/:id/select", async (c) => {
    try {
      const roomId = c.req.param("id");
      const room = await getRoom(roomId, ctx);
      if (!room) return jsonError(c, "房间不存在。", 404);

      const members = await getRoomMembers(room, ctx);
      if (members.length < 2) return c.json({ ok: false, error: "房间成员不足。" }, 422);
      let chat = await getChat(room.activeChatId, ctx);
      if (!chat) chat = await ensureChatForRoom(room, members, {}, ctx);
      if (room.activeChatId !== chat.id) await writeRoom({ ...room, activeChatId: chat.id }, ctx);

      const state = await readState(ctx);
      await writeState({
        ...state,
        activeMode: "group",
        activeRoomId: room.id,
        activeChatId: chat.id,
        activeCharacterId: members[0].id,
        nextSpeakerId: null
      }, ctx);

      const settings = await readSettings(ctx);
      return c.json({
        ok: true,
        data: {
          room: { ...room, activeChatId: chat.id },
          members,
          chat,
          chatId: chat.id,
          activeRoomId: room.id,
          activeChatId: chat.id,
          activeCharacterId: members[0].id,
          messages: enrichMessages(chat.messages || [], settings),
          renderContext: createRenderContext(members[0], settings, {
            mode: "group",
            room: { ...room, activeChatId: chat.id },
            members
          })
        }
      });
    } catch (error) {
      return jsonError(c, error, 500);
    }
  });
}
