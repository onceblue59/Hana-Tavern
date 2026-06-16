import fs from "node:fs/promises";
import { createCharacter, parseCharacterInput } from "../lib/characters.js";

export const name = "tavern_import_character";
export const description = "Import a character card from JSON, YAML, Markdown, or plain text.";
export const parameters = {
  type: "object",
  properties: {
    text: { type: "string" },
    filePath: { type: "string" },
    fallbackName: { type: "string" }
  },
  additionalProperties: false
};

export async function execute(input, toolCtx = {}) {
  const raw = input.filePath
    ? await fs.readFile(input.filePath)
    : input.text;
  const parsed = parseCharacterInput(raw, input.fallbackName || "Imported Character");
  const character = await createCharacter(parsed, toolCtx);
  return {
    ok: true,
    character
  };
}
