import { createChat, ensureChatForCharacter } from "../lib/chats.js";
import { getCharacter } from "../lib/characters.js";
import { readState, writeState } from "../lib/store.js";

export const name = "tavern_load_character";
export const description = "Set the active Hana Tavern character.";
export const parameters = {
  type: "object",
  properties: {
    characterId: { type: "string" },
    newChat: { type: "boolean" }
  },
  required: ["characterId"],
  additionalProperties: false
};

export async function execute(input, toolCtx = {}) {
  const character = await getCharacter(input.characterId, toolCtx);
  if (!character) throw new Error("Character not found.");

  const state = await readState(toolCtx);
  const chat = input.newChat
    ? await createChat(character, toolCtx)
    : await ensureChatForCharacter(character, state, toolCtx);

  await writeState({
    ...state,
    activeCharacterId: character.id,
    activeChatId: chat.id
  }, toolCtx);

  if (toolCtx.sendSessionMessage && character.greeting) {
    await toolCtx.sendSessionMessage(character.greeting, {
      visibility: "plugin_private",
      context: {
        system: `Hana Tavern loaded character: ${character.name}`
      }
    });
  }

  return {
    ok: true,
    activeCharacterId: character.id,
    activeChatId: chat.id,
    characterName: character.name
  };
}
