// messages/edit-actions.js — delete-message, edit-message
// Delegates single/room branching to lib/message-target.js

import { field } from "../utils.js";
import { ensureStore } from "../../../lib/store.js";
import { resolveMessageTarget, deleteTargetMessage, replaceTargetMessage, syncTargetSession } from "../../../lib/message-target.js";

export const actions = new Set(["delete-message", "edit-message"]);

export async function handleEditMessageAction(action, body, ctx = {}) {
  await ensureStore(ctx);

  if (action === "delete-message") {
    const chatId = field(body, "chatId");
    const roomId = field(body, "roomId");
    const messageId = field(body, "messageId");

    if (!messageId) throw new Error("参数不完整。");

    const target = await resolveMessageTarget({ chatId, roomId }, ctx);
    await deleteTargetMessage(target, messageId, ctx);
    await syncTargetSession(target, ctx);
    return null;
  }

  if (action === "edit-message") {
    const chatId = field(body, "chatId");
    const roomId = field(body, "roomId");
    const messageId = field(body, "messageId");
    const content = field(body, "content");

    if (!messageId) throw new Error("参数不完整。");

    const target = await resolveMessageTarget({ chatId, roomId }, ctx);
    await replaceTargetMessage(target, messageId, { content }, ctx);
    await syncTargetSession(target, ctx);
    return null;
  }

  return null;
}
