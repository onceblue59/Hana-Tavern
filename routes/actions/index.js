import { handleSettingsAction, actions as settingsActions } from "./settings-actions.js";
import { handleCharacterAction, actions as characterActions } from "./character-actions.js";
import { handleChatAction, actions as chatActions } from "./chat-actions.js";
import { handleMessageAction, actions as messageActions } from "./message-actions.js";
import { handleRuleAction, actions as ruleActions } from "./rule-actions.js";
import { handleRoomAction, actions as roomActions } from "./room-actions.js";
import { handleWorldBookAction, actions as worldBookActions } from "./world-book-actions.js";

export { field } from "./utils.js";

const actionMap = [
  { set: settingsActions, handler: handleSettingsAction },
  { set: characterActions, handler: handleCharacterAction },
  { set: chatActions, handler: handleChatAction },
  { set: messageActions, handler: handleMessageAction },
  { set: ruleActions, handler: handleRuleAction },
  { set: roomActions, handler: handleRoomAction },
  { set: worldBookActions, handler: handleWorldBookAction }
];

export async function handleAction(body, ctx = {}) {
  const action = body?.action || "";
  for (const { set, handler } of actionMap) {
    if (set.has(action)) {
      return handler(action, body, ctx);
    }
  }
  return null;
}
