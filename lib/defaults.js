// defaults.js — default/empty data factories used by runtime and legacy UI

export function emptyCharacter() {
  return {
    id: "",
    name: "",
    userIdentity: "",
    prompt: "",
    greeting: "",
    scenario: "",
    exampleDialogue: "",
    creatorNotes: "",
    tags: []
  };
}
