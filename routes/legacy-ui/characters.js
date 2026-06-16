// Bridge module — re-exports from split character components.
// Kept for backward compatibility with cached module resolution.

const { characterEditor, emptyCharacter, tagsLine } = await import("./character-editor.js");
const { userEditor } = await import("./user-profile.js");
const { characterAddMenu, characterLibrary } = await import("./character-list.js");

export { characterEditor, emptyCharacter, tagsLine, userEditor, characterAddMenu, characterLibrary };
