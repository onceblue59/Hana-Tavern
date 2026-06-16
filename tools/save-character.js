import { saveCharacter } from "../lib/characters.js";

export const name = "tavern_save_character";
export const description = "Create or update a Hana Tavern character card.";
export const parameters = {
  type: "object",
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    userIdentity: { type: "string" },
    prompt: { type: "string" },
    greeting: { type: "string" },
    scenario: { type: "string" },
    exampleDialogue: { type: "string" },
    creatorNotes: { type: "string" },
    tags: {
      oneOf: [
        { type: "string" },
        { type: "array", items: { type: "string" } }
      ]
    }
  },
  required: ["name"],
  additionalProperties: true
};

export async function execute(input, toolCtx = {}) {
  const character = await saveCharacter(input, toolCtx);
  return {
    ok: true,
    character
  };
}
