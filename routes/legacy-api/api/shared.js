// shared.js — shared helpers for JSON API routes
import { readState } from "../../lib/store.js";
import { listCharacters, getCharacter } from "../../lib/characters.js";
import { listChatsForCharacter } from "../../lib/chats.js";

export function jsonError(c, error, status = 500) {
  c.status(status);
  return c.json({ ok: false, error: String(error) });
}

export async function characterStatePayload(ctx, characterId) {
  const state = await readState(ctx);
  const characters = await listCharacters(ctx);
  const character = characterId ? await getCharacter(characterId, ctx) : null;
  const chats = characterId ? await listChatsForCharacter(characterId, ctx) : [];
  return { character, characters, chats, activeCharacterId: state.activeCharacterId, activeChatId: state.activeChatId };
}
