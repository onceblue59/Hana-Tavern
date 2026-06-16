import { getCharacter } from "../lib/characters.js";
import { buildSystemPrompt } from "../lib/llm.js";
import { readSettings, readState } from "../lib/store.js";

export default function tavernContext(pi) {
  const baseCtx = pi?.ctx || {};

  pi.on("context", async (event = {}) => {
    const ctx = event.ctx || event.pluginCtx || baseCtx;
    const state = await readState(ctx);
    if (!state.activeCharacterId) return null;

    const character = await getCharacter(state.activeCharacterId, ctx);
    if (!character) return null;

    const settings = await readSettings(ctx);
    const tavernPrompt = buildSystemPrompt(character, settings);
    const messages = [...(event.messages || [])];
    const systemIndex = messages.findIndex((message) => message.role === "system");

    if (systemIndex >= 0) {
      messages[systemIndex] = {
        ...messages[systemIndex],
        content: `${messages[systemIndex].content}\n\n${tavernPrompt}`
      };
    } else {
      messages.unshift({
        role: "system",
        content: tavernPrompt
      });
    }

    return { messages };
  });
}
