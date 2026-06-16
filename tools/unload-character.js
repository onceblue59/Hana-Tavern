import { readState, writeState } from "../lib/store.js";

export const name = "tavern_unload_character";
export const description = "Clear the active Hana Tavern character.";
export const parameters = {
  type: "object",
  properties: {},
  additionalProperties: false
};

export async function execute(input, toolCtx = {}) {
  const state = await readState(toolCtx);
  await writeState({
    ...state,
    activeCharacterId: null,
    activeChatId: null
  }, toolCtx);

  return { ok: true };
}
