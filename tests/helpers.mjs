// Test helpers — creates a temporary hana-tavern data directory

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ensureStore, readSettings, writeSettings, resetPaths } from "../lib/store.js";
import { listCharacters } from "../lib/characters.js";
import { createChat } from "../lib/chats.js";

export async function createTestCtx() {
  resetPaths();
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "hana-tavern-test-"));
  return { dataDir };
}

export async function withMockFetch(mockFn, fn) {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = mockFn;
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

export async function setupCharacterAndChat(ctx) {
  const chars = await listCharacters(ctx);
  const character = chars[0];
  const chat = await createChat(character, ctx);
  return { character, chat };
}

export async function withTempSettings(ctx, overrides, fn) {
  const originalSettings = await readSettings(ctx);
  try {
    await writeSettings({ ...originalSettings, ...overrides }, ctx);
    return await fn();
  } finally {
    await writeSettings(originalSettings, ctx);
  }
}

export async function readJson(filePath) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
