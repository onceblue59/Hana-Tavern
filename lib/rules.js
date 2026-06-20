/**
 * 对话规则工具
 * 当前 V2 仅保留手动对话规则与正则规则。
 */

/**
 * Generate a stable id for a rule.
 */
function ruleId() {
  return `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Create a new custom rule.
 */
export function createCustomRule(name = "自定义规则") {
  return {
    id: ruleId(),
    name,
    enabled: true,
    type: "custom",
    find: "",
    replace: "{match}",
    useRegex: false,
    order: Date.now()
  };
}

export function createDialogueRule({ name = "自定义规则", content = "", enabled = true } = {}) {
  return {
    id: ruleId(),
    name: String(name || "自定义规则").trim() || "自定义规则",
    content: String(content || "").trim(),
    enabled: enabled !== false,
    order: Date.now()
  };
}

export function normalizeDialogueRule(rule = {}) {
  return {
    id: String(rule.id || ruleId()),
    name: String(rule.name || "自定义规则"),
    content: String(rule.content || rule.prompt || ""),
    enabled: rule.enabled !== false,
    order: Number(rule.order) || Date.now()
  };
}

export function createRegexRule({
  name = "自定义正则",
  search = "",
  replace = "",
  scope = "ai",
  priority = 10,
  enabled = true
} = {}) {
  return normalizeRegexRule({
    id: ruleId(),
    name,
    search,
    replace,
    scope,
    priority,
    enabled
  });
}

export function normalizeRegexRule(rule = {}) {
  const rawScope = String(rule.scope || "ai");
  const scope = rawScope === "user" || rawScope === "all" ? rawScope : "ai";
  return {
    id: String(rule.id || ruleId()),
    name: String(rule.name || "自定义正则"),
    search: String(rule.search || rule.find || ""),
    replace: String(rule.replace || ""),
    scope,
    priority: Number.isFinite(Number(rule.priority)) ? Number(rule.priority) : 10,
    enabled: rule.enabled !== false,
    order: Number(rule.order) || Date.now()
  };
}

export function buildDialogueRulesPrompt(rules = []) {
  const lines = (Array.isArray(rules) ? rules : [])
    .map(normalizeDialogueRule)
    .filter((rule) => rule.enabled && rule.content.trim())
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((rule) => rule.content.trim());

  if (!lines.length) return "";
  return `核心行为准则（必须优先遵守）\n- ${lines.join("\n- ")}`;
}

export function decodeRegexReplacementEscapes(value = "") {
  return String(value ?? "")
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n\\r/g, "\n")
    .replace(/\\r/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, "\t");
}

export function regexRuleAppliesToScope(ruleScope = "ai", scope = "ai") {
  return ruleScope === "all" || ruleScope === scope;
}

export function applyRegexRules(rules = [], text = "", scope = "ai") {
  const active = (Array.isArray(rules) ? rules : [])
    .map(normalizeRegexRule)
    .filter((rule) => rule.enabled && regexRuleAppliesToScope(rule.scope, scope) && rule.search.trim())
    .sort((a, b) => a.priority - b.priority);

  let result = String(text ?? "");
  for (const rule of active) {
    try {
      result = result.replace(new RegExp(rule.search, "gm"), decodeRegexReplacementEscapes(rule.replace));
    } catch (error) {
      console.error("正则执行失败:", error);
    }
  }
  return result;
}
