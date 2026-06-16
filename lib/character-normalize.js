import { createId, nowIso, stableId } from "./store.js";

export function normalizeCharacter(input = {}) {
  const source = input.kind === "CharacterCard"
    ? input
    : input.data && typeof input.data === "object"
      ? input.data
      : input;
  const data = adaptKnownCharacterShape(source);
  const name = firstText(
    data.name,
    data.displayName,
    data.character_name,
    data.title,
    input.name
  ) || "Untitled";

  const promptParts = [
    textValue(data.prompt),
    data.nameEn ? `English Name\n${data.nameEn}` : "",
    data.alias ? `Alias\n${Array.isArray(data.alias) ? data.alias.join(", ") : data.alias}` : "",
    data.source ? `Source\n${data.source}` : "",
    textValue(data.description),
    textValue(data.persona),
    objectToLines("Identity", data.identity),
    textValue(data.system_prompt),
    objectToLines("Background", data.background),
    objectToLines("Personality", data.personality),
    objectToLines("Traits", data.traits),
    objectToLines("Speech Style", data.speechStyle || data.speech_style),
    objectToLines("Modes", data.modes),
    objectToLines("Relationships", data.relationships),
    objectToLines("Hard Rules", data.hardRules || data.hard_rules || data.rules),
    objectToLines("Character Book", data.character_book || data.characterBook)
  ].filter(Boolean);

  const id = data.id || input.id || stableId(name);
  const createdAt = data.createdAt || input.createdAt || nowIso();
  const updatedAt = nowIso();

  return {
    id,
    name,
    userIdentity: firstText(data.userIdentity, data.user_identity, data.identityInEyes),
    prompt: promptParts.join("\n\n").trim(),
    greeting: firstText(data.greeting, data.first_mes, data.firstMessage, data.first_message),
    scenario: firstText(data.scenario, data.world, data.context),
    exampleDialogue: firstText(data.exampleDialogue, data.mes_example, data.example_dialogue, data.examples),
    creatorNotes: firstText(data.creatorNotes, data.creator_notes, data.notes),
    avatarPath: firstText(data.avatarPath),
    avatarUpdatedAt: firstText(data.avatarUpdatedAt),
    backgroundPath: firstText(data.backgroundPath),
    backgroundBlur: Number(data.backgroundBlur) || 0,
    tags: normalizeTags(data.tags || input.tags),
    version: Number(data.version || input.version || 1),
    createdAt,
    updatedAt
  };
}

export function nextCharacterId(name) {
  return createId(name);
}

function adaptKnownCharacterShape(data) {
  if (!data || typeof data !== "object") return data || {};

  if (data.kind === "CharacterCard" && data.agent && typeof data.agent === "object") {
    const prompts = data.prompts && typeof data.prompts === "object" ? data.prompts : {};
    const promptValues = Object.entries(prompts)
      .filter(([key]) => !/^public/i.test(key))
      .map(([, value]) => textValue(value));

    return {
      id: data.id || data.agent.id,
      name: firstText(data.agent.name, data.identity?.summary, packageNameToCharacterName(data.package?.name)),
      description: data.agent.description,
      userIdentity: firstText(data.userIdentity, data.user_identity, data.identityInEyes),
      prompt: uniqueTextValues([
        data.identity?.content,
        ...promptValues
      ]).join("\n\n"),
      greeting: firstText(data.greeting, data.first_mes, data.firstMessage, data.first_message),
      scenario: textValue(data.scenario?.content || data.scenario || data.world?.content || data.world),
      creatorNotes: uniqueTextValues([
        data.package?.name ? `Imported from ${data.package.name}` : "",
        data.package?.exportedAt ? `Exported at ${data.package.exportedAt}` : ""
      ]).join("\n"),
      tags: data.tags || data.agent.tags || [],
      source: data.agent.yuan ? `Yuan: ${data.agent.yuan}` : ""
    };
  }

  return data;
}

function packageNameToCharacterName(value) {
  return String(value || "")
    .replace(/\.(zip|hana-package)$/i, "")
    .replace(/[-_ ]*charactercard$/i, "")
    .trim();
}

function normalizeTags(value) {
  if (Array.isArray(value)) return value.map(String).map((tag) => tag.trim()).filter(Boolean);
  if (typeof value === "string") {
    return value.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean);
  }
  return [];
}

function objectToLines(label, value) {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(formatPromptValue).join("\n").trim();
  if (typeof value !== "object") return String(value);

  const lines = Object.entries(value)
    .filter(([, item]) => item !== null && item !== undefined && item !== "")
    .map(([key, item]) => `${key}: ${formatPromptValue(item)}`);

  return lines.length ? `${label}\n${lines.join("\n")}` : "";
}

function formatPromptValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value !== "object") return String(value);
  if (Array.isArray(value)) {
    const allPrimitive = value.every((item) => item === null || typeof item !== "object");
    if (allPrimitive) return value.map(String).join(", ");
    return value.map((item) => formatPromptValue(item)).filter(Boolean).join("\n");
  }
  return JSON.stringify(value, null, 2);
}

function firstText(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (Array.isArray(value) && value.length) return value.map(String).join("\n").trim();
  }
  return "";
}

function textValue(value) {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join("\n").trim();
  if (typeof value === "object") {
    return firstText(value.content, value.text, value.prompt, value.description, value.summary);
  }
  return String(value);
}

function uniqueTextValues(values) {
  const seen = new Set();
  const result = [];

  for (const value of values.map(textValue)) {
    const normalized = value.replace(/\s+/g, " ").trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(value.trim());
  }

  return result;
}
