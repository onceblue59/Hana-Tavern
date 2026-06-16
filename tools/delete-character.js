import { deleteCharacter, getCharacter, listCharacters } from "../lib/characters.js";
import { deleteChat, listChatsForCharacter } from "../lib/chats.js";
import { readState, writeState } from "../lib/store.js";

export const name = "tavern_delete_character";
export const description = "Delete a Hana Tavern character card and all related chats. Use characterId or characterName.";
export const parameters = {
  type: "object",
  properties: {
    characterId: {
      type: "string",
      description: "Character id to delete (e.g. item-xxxx). Takes priority over characterName."
    },
    characterName: {
      type: "string",
      description: "Character name to delete (fuzzy match by name). Used only if characterId is not provided."
    }
  },
  additionalProperties: false
};

export async function execute(input, toolCtx = {}) {
  let targetId = input?.characterId || "";

  if (!targetId && input?.characterName) {
    const name = String(input.characterName).trim().toLowerCase();
    const chars = await listCharacters(toolCtx);
    const match = chars.find(c => (c.name || "").toLowerCase().includes(name));
    if (!match) {
      return { error: `未找到名为 "${input.characterName}" 的角色。` };
    }
    targetId = match.id;
  }

  if (!targetId) {
    return { error: "请指定 characterId 或 characterName。" };
  }

  const character = await getCharacter(targetId, toolCtx);
  if (!character) {
    return { error: `角色 ${targetId} 不存在。` };
  }

  const state = await readState(toolCtx);
  const chats = await listChatsForCharacter(targetId, toolCtx);

  await Promise.all(chats.map(c => deleteChat(c.id, toolCtx)));
  const deleted = await deleteCharacter(targetId, toolCtx);

  await writeState({
    ...state,
    activeCharacterId: state.activeCharacterId === targetId ? null : state.activeCharacterId,
    activeChatId: state.activeCharacterId === targetId ? null : state.activeChatId
  }, toolCtx);

  return {
    deleted: deleted,
    characterName: character.name,
    chatCount: chats.length
  };
}
