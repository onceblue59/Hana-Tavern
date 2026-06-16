// JSON API routes for Hana Tavern
// Delegates to domain-specific sub-modules under routes/api/

import registerSettingsApi from "./api/settings-api.js";
import registerCharactersApi from "./api/characters-api.js";
import registerMessagesApi from "./api/messages-api.js";
import registerChatsApi from "./api/chats-api.js";
import registerRoomsApi from "./api/rooms-api.js";

export default function registerApiRoutes(app, ctx = {}) {
  registerSettingsApi(app, ctx);
  registerCharactersApi(app, ctx);
  registerMessagesApi(app, ctx);
  registerChatsApi(app, ctx);
  registerRoomsApi(app, ctx);
}
