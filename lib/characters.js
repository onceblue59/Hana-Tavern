// Compatibility barrel for character normalization, importing, and storage.
export { normalizeCharacter } from "./character-normalize.js";
export { parseCharacterInput, parseCharacterText } from "./character-parser.js";
export {
  createCharacter,
  deleteCharacter,
  getCharacter,
  listCharacters,
  saveCharacter
} from "./character-store.js";
