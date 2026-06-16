import { appendMessage, createChat, ensureChatForCharacter, getChat } from "../lib/chats.js";
import { getCharacter } from "../lib/characters.js";
import { generateReply } from "../lib/llm.js";
import { readSettings, readState, writeState } from "../lib/store.js";

export const name = "tavern_chat";
export const description = "Send a text message to the active Hana Tavern character and generate a reply.";
export const parameters = {
  type: "object",
  properties: {
    message: { type: "string" },
    characterId: { type: "string" },
    chatId: { type: "string" },
    newChat: { type: "boolean" }
  },
  required: ["message"],
  additionalProperties: false
};

export async function execute(input, toolCtx = {}) {
  const state = await readState(toolCtx);
  const characterId = input.characterId || state.activeCharacterId;
  const character = await getCharacter(characterId, toolCtx);
  if (!character) throw new Error("No active character.");

  let chat = input.chatId ? await getChat(input.chatId, toolCtx) : null;
  if (!chat || chat.characterId !== character.id) {
    chat = input.newChat
      ? await createChat(character, toolCtx)
      : await ensureChatForCharacter(character, state, toolCtx);
  }

  const userChat = await appendMessage(chat, "user", input.message, toolCtx);
  const settings = await readSettings(toolCtx);
  const reply = await generateReply({ character, chat: userChat, settings, sampleText: toolCtx.sampleText });
  const assistantChat = await appendMessage(userChat, "assistant", reply, toolCtx);

  await writeState({
    ...state,
    activeCharacterId: character.id,
    activeChatId: assistantChat.id
  }, toolCtx);

  return {
    ok: true,
    characterName: character.name,
    chatId: assistantChat.id,
    reply
  };
}
