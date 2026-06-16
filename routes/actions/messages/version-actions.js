// messages/version-actions.js — switch-version
import { field } from "../utils.js";
import { ensureStore, nowIso, readSettings, readState, writeState, setSessionUpdate } from "../../../lib/store.js";
import { getCharacter } from "../../../lib/characters.js";
import { getChat, writeChat } from "../../../lib/chats.js";
import { enrichMessage } from "../../../lib/message-renderer.js";
import { createRenderContext } from "../../../lib/render-context.js";

export const actions = new Set(["switch-version"]);

export async function handleVersionMessageAction(action, body, ctx = {}) {
  await ensureStore(ctx);

  if (action === "switch-version") {
    const chatId = field(body, "chatId");
    const roomId = field(body, "roomId");
    const messageId = field(body, "messageId");
    const versionIdx = parseInt(field(body, "versionIdx"), 10);
    const isAjax = field(body, "ajax") === "1";
    if (!messageId || isNaN(versionIdx)) throw new Error("参数不完整。");

    if (roomId) {
      // room mode
      const { getRoom, writeRoom } = await import("../../../lib/rooms.js");
      const room = await getRoom(roomId, ctx);
      if (!room) throw new Error("房间不存在。");
      const messages = [...(room.messages || [])];
      const index = messages.findIndex((m) => m.id === messageId);
      if (index < 0) throw new Error("消息不存在。");
      const msg = { ...messages[index] };
      if (!msg.allVersions || !Array.isArray(msg.allVersions)) {
        msg.allVersions = [...(msg.versions || []), msg.content];
        msg.currentVersion = msg.allVersions.length - 1;
      }
      const all = msg.allVersions;
      if (versionIdx >= 0 && versionIdx < all.length) {
        msg.currentVersion = versionIdx;
        msg.content = all[versionIdx];
        msg.updatedAt = nowIso();
        messages[index] = msg;
        await writeRoom({ ...room, messages, updatedAt: nowIso() }, ctx);
      }
      const state = await readState(ctx);
      await writeState({
        ...state,
        ...setSessionUpdate({ type: "room", id: room.id }, { roomId: room.id })
      }, ctx);
      if (isAjax) {
        return { type: "ajax-ok", data: { roomId: room.id, message: msg } };
      }
      return null;
    }

    // single chat mode
    if (!chatId) throw new Error("参数不完整。");
    const chat = await getChat(chatId, ctx);
    if (!chat) throw new Error("聊天不存在。");
    const msg = (chat.messages || []).find((m) => m.id === messageId);
    if (!msg) throw new Error("消息不存在。");
    if (!msg.allVersions || !Array.isArray(msg.allVersions)) {
      msg.allVersions = [...(msg.versions || []), msg.content];
      msg.currentVersion = msg.allVersions.length - 1;
    }
    const all = msg.allVersions;
    if (versionIdx >= 0 && versionIdx < all.length) {
      msg.currentVersion = versionIdx;
      msg.content = all[versionIdx];
      msg.updatedAt = nowIso();
      await writeChat(chat, ctx);
    }
    const state = await readState(ctx);
    await writeState({
      ...state,
      ...setSessionUpdate({ type: "single", id: chat.characterId }, { chatId: chat.id })
    }, ctx);
    if (isAjax) {
      const settings = await readSettings(ctx);
      const character = await getCharacter(chat.characterId, ctx);
      const lastAssistant = [...(chat.messages || [])].reverse().find((item) => item.role === "assistant" && !item.error);
      return {
        type: "ajax-ok",
        data: {
          chatId: chat.id,
          message: enrichMessage(msg, settings),
          isLastAssistant: lastAssistant?.id === msg.id,
          renderContext: createRenderContext(character, settings)
        }
      };
    }
    return null;
  }

  return null;
}
