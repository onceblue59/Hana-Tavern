import fs from "node:fs/promises";
import path from "node:path";

import { nowIso, paths, readJson, writeJson } from "./store.js";
import { nextCharacterId, normalizeCharacter } from "./character-normalize.js";

export async function listCharacters(ctx = {}) {
  const p = paths(ctx);
  await fs.mkdir(p.characters, { recursive: true });
  const files = await fs.readdir(p.characters);
  const items = [];

  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const character = await readJson(path.join(p.characters, file), null);
    if (character) items.push(character);
  }

  return items.sort((a, b) => String(a.name).localeCompare(String(b.name), "zh-Hans-CN"));
}

export async function getCharacter(id, ctx = {}) {
  if (!id) return null;
  return readJson(path.join(paths(ctx).characters, `${id}.json`), null);
}

export async function saveCharacter(input, ctx = {}) {
  const existing = await getCharacter(input.id, ctx);
  const merged = { ...existing, ...input, id: input.id || existing?.id };
  const normalized = normalizeCharacter(merged);
  const character = {
    ...normalized,
    createdAt: existing?.createdAt || normalized.createdAt,
    updatedAt: nowIso()
  };
  await writeJson(path.join(paths(ctx).characters, `${character.id}.json`), character);
  return character;
}

export async function createCharacter(input, ctx = {}) {
  const normalized = normalizeCharacter(input);
  normalized.id = nextCharacterId(normalized.name);
  await writeJson(path.join(paths(ctx).characters, `${normalized.id}.json`), normalized);
  return normalized;
}

export async function deleteCharacter(id, ctx = {}) {
  if (!id) return false;
  try {
    await fs.unlink(path.join(paths(ctx).characters, `${id}.json`));
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}
