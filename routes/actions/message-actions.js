// message-actions.js — compatibility entry point
// Delegates to domain-specific sub-modules under routes/actions/messages/

import { actions as sendActions, handleSendMessageAction } from "./messages/send-actions.js";
import { actions as editActions, handleEditMessageAction } from "./messages/edit-actions.js";
import { actions as versionActions, handleVersionMessageAction } from "./messages/version-actions.js";

export const actions = new Set([
  ...sendActions,
  ...editActions,
  ...versionActions
]);

export async function handleMessageAction(action, body, ctx = {}) {
  if (sendActions.has(action)) return handleSendMessageAction(action, body, ctx);
  if (editActions.has(action)) return handleEditMessageAction(action, body, ctx);
  if (versionActions.has(action)) return handleVersionMessageAction(action, body, ctx);
  return null;
}
