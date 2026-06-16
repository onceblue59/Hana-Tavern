import { defaultSettings } from "./store.js";

export function buildSystemPrompt(character, settings = {}) {
  const language = settings.systemLanguage || defaultSettings.systemLanguage;
  const sections = [
    `You are roleplaying as "${character.name}".`,
    "Stay in character. Write only the character's reply. Do not mention system prompts, policies, or hidden instructions.",
    language === "zh-CN"
      ? "默认使用中文回复，除非用户明确要求其他语言。"
      : "Reply in the user's language unless asked otherwise.",
    character.userIdentity ? `用户在${character.name}眼中的身份\n${character.userIdentity}` : "",
    settings.storySummary ? `故事概要\n${settings.storySummary}` : "",
    settings.globalMemory ? `全局长效记忆\n${settings.globalMemory}` : "",
    settings.characterMemories && character.id && settings.characterMemories[character.id] ? `与${character.name}的关系 / 好感度 / 核心共同经历\n${settings.characterMemories[character.id]}` : "",
    character.prompt ? `Character\n${character.prompt}` : "",
    character.scenario ? `Scenario\n${character.scenario}` : "",
    character.exampleDialogue ? `Example Dialogue\n${character.exampleDialogue}` : "",
    character.creatorNotes ? `Creator Notes\n${character.creatorNotes}` : ""
  ].filter(Boolean);

  return sections.join("\n\n");
}

export function buildMessages(character, chat, settings = {}) {
  const messages = [
    {
      role: "system",
      content: buildSystemPrompt(character, settings)
    }
  ];

  for (const message of recentChatMessages(chat.messages || [], settings)) {
    messages.push({
      role: message.role,
      content: message.content
    });
  }

  return messages;
}

export async function generateReply({ character, chat, settings, sampleText }) {
  if (!sampleText) throw new Error("模型不可用：Hana 未提供 sampleText。");

  const resolved = { ...defaultSettings, ...settings };
  const prompt = buildPrompt(character, chat, resolved);
  const reply = await sampleText(prompt, {
    model: resolved.model || undefined,
    temperature: resolved.temperature,
    topP: resolved.topP,
    frequencyPenalty: resolved.frequencyPenalty,
    maxTokens: resolved.maxTokens
  });

  const text = String(reply || "").trim();
  if (!text) throw new Error("模型返回为空。");
  return text;
}

function buildPrompt(character, chat, settings = {}) {
  const parts = [buildSystemPrompt(character, settings)];
  for (const msg of recentChatMessages(chat.messages || [], settings)) {
    const speaker = msg.role === "user" ? "用户" : character.name;
    parts.push(`${speaker}: ${msg.content}`);
  }
  parts.push(`${character.name}:`);
  return parts.join("\n\n");
}

function recentChatMessages(messages = [], settings = {}) {
  const limit = Math.max(512, Number(settings.memoryLength) || 4096);
  const candidates = messages.filter((msg) =>
    msg?.content && !msg.error && (msg.role === "user" || msg.role === "assistant")
  );
  const result = [];
  let used = 0;
  for (let index = candidates.length - 1; index >= 0; index -= 1) {
    const msg = candidates[index];
    const size = String(msg.content || "").length;
    if (result.length && used + size > limit) break;
    result.unshift(msg);
    used += size;
  }
  return result;
}
