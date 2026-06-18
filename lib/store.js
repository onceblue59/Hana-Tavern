import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const pluginRoot = path.resolve(here, "..");

let _cachedPaths = null;

export function tavernRoot(ctx = {}) {
  if (process.env.HANA_TAVERN_HOME) {
    return path.resolve(process.env.HANA_TAVERN_HOME);
  }

  if (ctx?.dataDir) {
    return path.resolve(ctx.dataDir);
  }

  if (ctx?.pluginDir) {
    return path.join(ctx.pluginDir, "data");
  }

  return path.join(pluginRoot, "data");
}

export function resetPaths() {
  _cachedPaths = null;
}

export function paths(ctx = {}) {
  // cache on first call (onload happens before route handlers run),
  // so all subsequent calls use the same paths regardless of stale ctx closure
  if (_cachedPaths) return _cachedPaths;
  const root = tavernRoot(ctx);
  _cachedPaths = {
    root,
    characters: path.join(root, "characters"),
    chats: path.join(root, "chats"),
    rooms: path.join(root, "rooms"),
    assets: path.join(root, "assets"),
    state: path.join(root, "state.json"),
    settings: path.join(root, "settings.json"),
    worldBook: path.join(root, "world-book.json")
  };
  return _cachedPaths;
}

export const defaultState = {
  // Current session — primary source of truth for mode
  currentSession: null,

  // Deprecated: legacy fields kept for backward compat with old state.json
  // When currentSession is set, these are derived;
  // when currentSession is null, readers fall back to these.
  activeCharacterId: null,
  activeChatId: null,
  activeMode: "single",
  activeRoomId: null,
  nextSpeakerId: null,
  pluginLoadedAt: null,
  pluginUnloadedAt: null,
  updatedAt: null
};

export const defaultSettings = {
  provider: "openai-compatible",
  baseUrl: "",
  apiKey: "",
  model: "",
  modePreset: "balanced",
  temperature: 0.85,
  topP: 0.9,
  frequencyPenalty: 0.2,
  maxTokens: 900,
  memoryLength: 4096,
  recentMessageLimit: 20,
  autoSummaryMessageThreshold: 200,
  streamEnabled: true,
  chatFontSize: 16,
  chatFontFamily: "sans",
  systemLanguage: "zh-CN",
  availableModels: [],
  userName: "你",
  userPersona: "",
  storySummary: "",
  globalMemory: "",
  characterMemories: {},
  userAvatarPath: "",
  userAvatarUpdatedAt: "",
  dialogueRules: [
    {
      id: "default-dialogue-format",
      name: "默认对话格式",
      enabled: true,
      content: "对话内容用双引号\"\"括起，旁白叙述不使用括号。每次回复不少于100字，请详细描述场景、动作和内心活动，不要简短结束。",
      order: 10
    }
  ],
  regexRules: [],
  uiDensity: "auto",
  uiTheme: "amethyst"
};

export async function ensureStore(ctx = {}) {
  const p = paths(ctx);
  await fs.mkdir(p.characters, { recursive: true });
  await fs.mkdir(p.chats, { recursive: true });
  await fs.mkdir(p.rooms, { recursive: true });
  await fs.mkdir(p.assets, { recursive: true });
  await ensureJsonFile(p.state, defaultState);
  await ensureJsonFile(p.settings, defaultSettings);
  await ensureJsonFile(p.worldBook, { books: [], entries: [] });
}

async function ensureJsonFile(filePath, fallback) {
  try {
    await fs.access(filePath);
  } catch {
    await writeJson(filePath, fallback);
  }
}

export async function readJson(filePath, fallback = null) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error?.code === "ENOENT") return fallback;
    throw error;
  }
}

export async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await fs.rename(tmp, filePath);
}

export async function readState(ctx = {}) {
  await ensureStore(ctx);
  return {
    ...defaultState,
    ...(await readJson(paths(ctx).state, defaultState))
  };
}

export async function writeState(state, ctx = {}) {
  await ensureStore(ctx);
  await writeJson(paths(ctx).state, {
    ...defaultState,
    ...state,
    updatedAt: new Date().toISOString()
  });
}

export async function readSettings(ctx = {}) {
  await ensureStore(ctx);
  const persisted = await readJson(paths(ctx).settings, defaultSettings);
  const merged = {
    ...defaultSettings,
    ...persisted
  };
  // inject default dialogue rule only when field is missing from persisted file
  if (!("dialogueRules" in persisted)) {
    merged.dialogueRules = defaultSettings.dialogueRules;
  }
  return merged;
}

export async function writeSettings(settings, ctx = {}) {
  await ensureStore(ctx);
  const next = {
    ...defaultSettings,
    ...settings,
    modePreset: normalizeModePreset(settings.modePreset),
    temperature: numberInRange(settings.temperature, 0, 2, defaultSettings.temperature),
    topP: numberInRange(settings.topP, 0, 1, defaultSettings.topP),
    frequencyPenalty: numberInRange(settings.frequencyPenalty, -2, 2, defaultSettings.frequencyPenalty),
    maxTokens: Math.round(numberInRange(settings.maxTokens, 64, 999999, defaultSettings.maxTokens)),
    memoryLength: Math.round(numberInRange(settings.memoryLength, 512, 999999, defaultSettings.memoryLength)),
    recentMessageLimit: Math.round(numberInRange(settings.recentMessageLimit, 4, 80, defaultSettings.recentMessageLimit)),
    autoSummaryMessageThreshold: normalizeAutoSummaryThreshold(settings.autoSummaryMessageThreshold, defaultSettings.autoSummaryMessageThreshold),
    chatFontSize: Math.round(numberInRange(settings.chatFontSize, 14, 22, defaultSettings.chatFontSize)),
    chatFontFamily: settings.chatFontFamily === "serif" ? "serif" : "sans",
    uiDensity: ["auto", "comfortable", "normal", "compact"].includes(settings.uiDensity) ? settings.uiDensity : defaultSettings.uiDensity,
    uiTheme: normalizeUiTheme(settings.uiTheme)
  };
  await writeJson(paths(ctx).settings, next);
  return next;
}

function normalizeUiTheme(value) {
  const normalized = String(value || defaultSettings.uiTheme).trim();
  return ["amethyst", "iceblue", "deepgreen", "ember", "obsidian"].includes(normalized) ? normalized : defaultSettings.uiTheme;
}

function normalizeModePreset(value) {
  const normalized = String(value || defaultSettings.modePreset).trim();
  if (normalized === "wild") return "creative";
  return ["strict", "balanced", "creative", "custom"].includes(normalized) ? normalized : defaultSettings.modePreset;
}

function normalizeAutoSummaryThreshold(value, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  if (numeric <= 0) return 0;
  return Math.round(numberInRange(numeric, 20, 2000, fallback));
}

export function createId(input = "item") {
  const slug = String(input)
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[-\s]+/g, "-")
    .toLowerCase()
    .slice(0, 48) || "item";
  const hash = crypto.createHash("sha1").update(`${input}:${Date.now()}:${Math.random()}`).digest("hex").slice(0, 8);
  return `${slug}-${hash}`;
}

export function stableId(input = "item") {
  const slug = String(input)
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[-\s]+/g, "-")
    .toLowerCase()
    .slice(0, 48) || "item";
  const hash = crypto.createHash("sha1").update(String(input)).digest("hex").slice(0, 8);
  return `${slug}-${hash}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function numberInRange(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, numeric));
}

// ── Session helpers — bridge between currentSession and legacy fields ──

/**
 * Derive currentSession from state, falling back to legacy fields.
 * Returns { type: "single"|"room", id: string } or null.
 */
export function resolveSession(state) {
  if (state?.currentSession) {
    return state.currentSession;
  }
  // Legacy fallback
  if (state?.activeMode === "group" && state?.activeRoomId) {
    return { type: "room", id: state.activeRoomId };
  }
  if (state?.activeCharacterId) {
    return { type: "single", id: state.activeCharacterId };
  }
  return null;
}

/**
 * Build state update that sets currentSession and syncs legacy fields.
 * Usage: Object.assign(state, setSessionUpdate({ type: "room", id }))
 */
export function setSessionUpdate(session, options = {}) {
  const update = { currentSession: session };
  if (session?.type === "room") {
    update.activeMode = "group";
    update.activeRoomId = session.id;
    update.activeChatId = options.chatId !== undefined ? options.chatId : null;
    // activeCharacterId stays unchanged; room code must not read it
  } else if (session?.type === "single") {
    update.activeMode = "single";
    update.activeRoomId = null;
    update.nextSpeakerId = null;
    update.activeCharacterId = session.id;
    if (options.chatId !== undefined) update.activeChatId = options.chatId;
  } else {
    update.activeMode = "single";
    update.activeRoomId = null;
    update.activeCharacterId = null;
    update.activeChatId = null;
    update.nextSpeakerId = null;
  }
  return update;
}
