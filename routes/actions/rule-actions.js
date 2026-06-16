const { ensureStore, readSettings, writeSettings } = await import("../../lib/store.js");
const { field } = await import("./utils.js");
const { createPresetRule } = await import("../../lib/message-renderer.js");
const {
  createDialogueRule,
  createRegexRule,
  normalizeDialogueRule,
  normalizeRegexRule
} = await import("../../lib/rules.js");

export const actions = new Set([
  "add-preset-rule",
  "add-dialogue-rule",
  "update-dialogue-rule",
  "toggle-dialogue-rule",
  "delete-dialogue-rule",
  "import-dialogue-rules",
  "add-regex-rule",
  "update-regex-rule",
  "toggle-regex-rule",
  "delete-regex-rule",
  "import-regex-rules"
]);

export async function handleRuleAction(action, body, ctx = {}) {
  await ensureStore(ctx);

  if (action === "add-preset-rule") {
    const preset = field(body, "preset");
    if (!preset) throw new Error("请选择预设类型。");
    const settings = await readSettings(ctx);
    const rules = [...(settings.dialogueRules || [])];
    const rule = createPresetRule(preset);
    rules.push(rule);
    await writeSettings({ ...settings, dialogueRules: rules }, ctx);
    return { type: "ok", text: `已添加预设 ${rule.name}` };
  }

  if (action === "add-dialogue-rule") {
    const settings = await readSettings(ctx);
    const rules = [...(settings.dialogueRules || [])].map(normalizeDialogueRule);
    rules.push(createDialogueRule({
      name: field(body, "ruleName") || "自定义规则",
      content: field(body, "ruleContent"),
      enabled: true
    }));
    await writeSettings({ ...settings, dialogueRules: rules }, ctx);
    return { type: "ok", text: "对话规则已添加。" };
  }

  if (action === "update-dialogue-rule") {
    const ruleId = field(body, "ruleId");
    const settings = await readSettings(ctx);
    const rules = [...(settings.dialogueRules || [])].map(normalizeDialogueRule);
    const next = rules.map((rule) =>
      rule.id === ruleId
        ? { ...rule, name: field(body, "ruleName") || rule.name, content: body.ruleContent !== undefined ? String(body.ruleContent || "") : rule.content }
        : rule
    );
    await writeSettings({ ...settings, dialogueRules: next }, ctx);
    return { type: "ok", text: "对话规则已更新。" };
  }

  if (action === "toggle-dialogue-rule") {
    const ruleId = field(body, "ruleId");
    const settings = await readSettings(ctx);
    const rules = [...(settings.dialogueRules || [])].map(normalizeDialogueRule);
    const next = rules.map((rule) => rule.id === ruleId ? { ...rule, enabled: !rule.enabled } : rule);
    await writeSettings({ ...settings, dialogueRules: next }, ctx);
    return { type: "ok", text: "对话规则已更新。" };
  }

  if (action === "delete-dialogue-rule") {
    const ruleId = field(body, "ruleId");
    const settings = await readSettings(ctx);
    const rules = (settings.dialogueRules || []).map(normalizeDialogueRule).filter((rule) => rule.id !== ruleId);
    await writeSettings({ ...settings, dialogueRules: rules }, ctx);
    return { type: "ok", text: "对话规则已删除。" };
  }

  if (action === "import-dialogue-rules") {
    const imported = parseRuleArray(field(body, "rulesJson"));
    const settings = await readSettings(ctx);
    const current = [...(settings.dialogueRules || [])].map(normalizeDialogueRule);
    const next = [
      ...current,
      ...imported.map((rule) => createDialogueRule({
        name: rule.name,
        content: rule.content || rule.prompt || rule.find,
        enabled: true
      }))
    ];
    await writeSettings({ ...settings, dialogueRules: next }, ctx);
    return { type: "ok", text: `已导入 ${imported.length} 条对话规则。` };
  }

  if (action === "add-regex-rule") {
    const settings = await readSettings(ctx);
    const rules = [...(settings.regexRules || [])].map(normalizeRegexRule);
    const search = field(body, "regexSearch");
    validateRegex(search);
    rules.push(createRegexRule({
      name: field(body, "regexName") || "自定义正则",
      search,
      replace: field(body, "regexReplace"),
      scope: field(body, "regexScope") || "ai",
      priority: field(body, "regexPriority") || 10,
      enabled: true
    }));
    await writeSettings({ ...settings, regexRules: rules }, ctx);
    return { type: "ok", text: "正则规则已添加。" };
  }

  if (action === "update-regex-rule") {
    const ruleId = field(body, "ruleId");
    const settings = await readSettings(ctx);
    const rules = [...(settings.regexRules || [])].map(normalizeRegexRule);
    const search = field(body, "regexSearch");
    validateRegex(search);
    const next = rules.map((rule) => {
      if (rule.id !== ruleId) return rule;
      return {
        ...rule,
        name: field(body, "regexName") || rule.name,
        search,
        replace: body.regexReplace !== undefined ? String(body.regexReplace || "") : rule.replace,
        scope: field(body, "regexScope") || rule.scope,
        priority: Number(field(body, "regexPriority")) || rule.priority
      };
    });
    await writeSettings({ ...settings, regexRules: next }, ctx);
    return { type: "ok", text: "正则规则已更新。" };
  }

  if (action === "toggle-regex-rule") {
    const ruleId = field(body, "ruleId");
    const settings = await readSettings(ctx);
    const rules = [...(settings.regexRules || [])].map(normalizeRegexRule);
    const next = rules.map((rule) => rule.id === ruleId ? { ...rule, enabled: !rule.enabled } : rule);
    await writeSettings({ ...settings, regexRules: next }, ctx);
    return { type: "ok", text: "正则规则已更新。" };
  }

  if (action === "delete-regex-rule") {
    const ruleId = field(body, "ruleId");
    const settings = await readSettings(ctx);
    const rules = (settings.regexRules || []).map(normalizeRegexRule).filter((rule) => rule.id !== ruleId);
    await writeSettings({ ...settings, regexRules: rules }, ctx);
    return { type: "ok", text: "正则规则已删除。" };
  }

  if (action === "import-regex-rules") {
    const imported = parseRuleArray(field(body, "rulesJson"));
    const settings = await readSettings(ctx);
    const current = [...(settings.regexRules || [])].map(normalizeRegexRule);
    const next = [
      ...current,
      ...imported.map((rule) => {
        validateRegex(rule.search || rule.find || "");
        return createRegexRule({ ...rule, search: rule.search || rule.find, enabled: true });
      })
    ];
    await writeSettings({ ...settings, regexRules: next }, ctx);
    return { type: "ok", text: `已导入 ${imported.length} 条正则规则。` };
  }

  return null;
}

function parseRuleArray(raw) {
  if (!raw) throw new Error("导入内容为空。");
  const parsed = JSON.parse(raw);
  const rules = Array.isArray(parsed) ? parsed : parsed.rules;
  if (!Array.isArray(rules)) throw new Error("JSON 必须是规则数组或包含 rules 数组。");
  return rules;
}

function validateRegex(search) {
  if (!String(search || "").trim()) throw new Error("正则表达式不能为空。");
  new RegExp(search, "gm");
}
