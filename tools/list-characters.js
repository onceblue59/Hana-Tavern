import { listCharacters } from "../lib/characters.js";

export const name = "tavern_list_characters";
export const description = "List Hana Tavern character cards.";
export const parameters = {
  type: "object",
  properties: {},
  additionalProperties: false
};

export async function execute(input, toolCtx = {}) {
  const characters = await listCharacters(toolCtx);
  return {
    characters: characters.map((character) => ({
      id: character.id,
      name: character.name,
      tags: character.tags || [],
      updatedAt: character.updatedAt
    }))
  };
}
