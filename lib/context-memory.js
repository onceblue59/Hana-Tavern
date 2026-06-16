// Runtime context compression helpers.
// Story summaries and per-character memories live on the active chat/room,
// while settings.globalMemory remains the truly global long-term layer.

export const DEFAULT_RECENT_MESSAGE_LIMIT = 20;
export const MIN_RECENT_MESSAGE_LIMIT = 4;
export const MAX_RECENT_MESSAGE_LIMIT = 80;
export const DEFAULT_AUTO_SUMMARY_MESSAGE_THRESHOLD = 200;
export const MIN_AUTO_SUMMARY_MESSAGE_THRESHOLD = 20;
export const MAX_AUTO_SUMMARY_MESSAGE_THRESHOLD = 2000;

export function normalizeContextMemory(value = {}) {
  const source = value && typeof value === "object" ? value : {};
  const rawMap = source.characterMemories && typeof source.characterMemories === "object"
    ? source.characterMemories
    : {};
  const characterMemories = {};
  for (const [key, memory] of Object.entries(rawMap)) {
    const id = String(key || "").trim();
    const text = String(memory || "").trim();
    if (id && text) characterMemories[id] = text;
  }
  const summarizedMessageCount = Math.max(0, Math.floor(Number(source.summarizedMessageCount) || 0));
  return {
    storySummary: String(source.storySummary || "").trim(),
    globalMemory: String(source.globalMemory || "").trim(),
    characterMemories,
    summarizedMessageCount,
    lastAutoSummaryAt: source.lastAutoSummaryAt || "",
    updatedAt: source.updatedAt || ""
  };
}

export function buildContextMemoryPatch({ storySummary, characterId, characterMemory } = {}, existing = {}) {
  const base = normalizeContextMemory(existing);
  const next = {
    ...base,
    storySummary: String(storySummary || "").trim(),
    characterMemories: { ...(base.characterMemories || {}) }
  };
  const id = String(characterId || "").trim();
  if (id) {
    const memory = String(characterMemory || "").trim();
    if (memory) next.characterMemories[id] = memory;
    else delete next.characterMemories[id];
  }
  next.updatedAt = new Date().toISOString();
  return next;
}

export function settingsWithContextMemory(settings = {}, contextMemory = {}) {
  const scoped = normalizeContextMemory(contextMemory);
  const scopedMap = scoped.characterMemories || {};
  const globalMap = settings.characterMemories && typeof settings.characterMemories === "object"
    ? settings.characterMemories
    : {};
  return {
    ...settings,
    // Prefer the active chat/room summary. Fall back to old settings.storySummary for
    // backward compatibility with earlier V2 builds.
    storySummary: scoped.storySummary || settings.storySummary || "",
    globalMemory: settings.globalMemory || scoped.globalMemory || "",
    characterMemories: {
      ...globalMap,
      ...scopedMap
    },
    contextMemory: scoped
  };
}

export function recentMessageLimit(settings = {}) {
  const raw = Number(settings.recentMessageLimit);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_RECENT_MESSAGE_LIMIT;
  return Math.max(MIN_RECENT_MESSAGE_LIMIT, Math.min(MAX_RECENT_MESSAGE_LIMIT, Math.floor(raw)));
}

export function autoSummaryMessageThreshold(settings = {}) {
  const raw = Number(settings.autoSummaryMessageThreshold);
  if (!Number.isFinite(raw)) return DEFAULT_AUTO_SUMMARY_MESSAGE_THRESHOLD;
  if (raw <= 0) return 0;
  return Math.max(MIN_AUTO_SUMMARY_MESSAGE_THRESHOLD, Math.min(MAX_AUTO_SUMMARY_MESSAGE_THRESHOLD, Math.floor(raw)));
}

export function selectRecentMessages(messages = [], settings = {}, endIndex = messages.length) {
  const charLimit = Math.max(512, Number(settings.memoryLength) || 4096);
  const countLimit = recentMessageLimit(settings);
  const memory = normalizeContextMemory(settings.contextMemory || {});
  const startIndex = Math.max(0, Math.min(Number(memory.summarizedMessageCount) || 0, endIndex));
  const candidates = messages.slice(startIndex, endIndex).filter((msg) =>
    msg?.content && !msg.error && (msg.role === "user" || msg.role === "assistant")
  );
  const result = [];
  let used = 0;
  for (let index = candidates.length - 1; index >= 0; index -= 1) {
    const msg = candidates[index];
    const size = String(msg.content || "").length;
    if (result.length >= countLimit) break;
    if (result.length && used + size > charLimit) break;
    result.unshift(msg);
    used += size;
  }
  return result;
}
