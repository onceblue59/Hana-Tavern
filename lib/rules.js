/**
 * 对话规则引擎
 * 预设模板 + 自定义查找替换，在显示层处理消息内容
 */

const PRESET_DEFS = {
  "narration-control": {
    name: "旁白风格控制",
    description: "检测叙述段落，调整旁白密度与标记样式",
    params: {
      density: { type: "range", min: 0, max: 1, step: 0.1, default: 0.8, label: "旁白密度" },
      style: {
        type: "select",
        options: [
          { value: "italic", label: "斜体 *标记*" },
          { value: "none", label: "无样式" }
        ],
        default: "italic",
        label: "标记样式"
      }
    },
    apply(text, params) {
      const density = Number(params.density ?? 0.8);
      const style = params.style || "italic";
      if (density >= 1 && style === "none") return text;

      const paragraphs = text.split(/\n/);
      const result = [];
      for (const para of paragraphs) {
        if (isNarration(para)) {
          if (density <= 0) continue; // remove all narration
          if (density < 1 && Math.random() > density) continue; // probabilistic drop
          if (style === "italic") {
            result.push(`*${para}*`);
          } else {
            result.push(para);
          }
        } else {
          result.push(para);
        }
      }
      return result.join("\n");
    }
  },

  "dialogue-format": {
    name: "台词格式化",
    description: "统一对话引号格式，可选橙色高亮台词",
    params: {
      quoteStyle: {
        type: "select",
        options: [
          { value: "「」", label: "「」直角引号" },
          { value: '""', label: "\"\" 双引号" },
          { value: "none", label: "无引号" }
        ],
        default: "「」",
        label: "引号样式"
      },
      highlight: {
        type: "select",
        options: [
          { value: "none", label: "无高亮" },
          { value: "orange", label: "橙色台词" }
        ],
        default: "none",
        label: "台词高亮"
      }
    },
    apply(text, params) {
      const style = params.quoteStyle;
      const highlight = params.highlight && params.highlight !== "none";
      if ((style == null || style === "none") && !highlight) return text;

      const open = (style && style !== "none") ? style[0] : "";
      const close = (style && style !== "none") ? (style[1] || style[0]) : "";

      // wrap function: apply quote style + optional highlight
      const wrap = (content) => {
        let result = content;
        if (open) result = `${open}${result}${close}`;
        if (highlight) result = `\x00RI\x00${result}\x00/RI\x00`;
        return result;
      };

      // normalize various quote pairs to target style
      let result = text;
      result = result.replace(/「([^」]*)」/g, (_, c) => wrap(c));
      result = result.replace(/"([^"]*)"/g, (_, c) => wrap(c));
      result = result.replace(/'([^']*)'/g, (_, c) => wrap(c));
      return result;
    }
  },

  "blank-compress": {
    name: "空行压缩",
    description: "合并连续空行为指定最大行数",
    params: {
      maxLines: { type: "range", min: 1, max: 5, step: 1, default: 2, label: "最大连续空行" }
    },
    apply(text, params) {
      const max = Number(params.maxLines ?? 2);
      const blank = "\n".repeat(max + 1);
      const replacement = "\n".repeat(max);
      // replace 3+ consecutive newlines with max
      return text.replace(/\n{3,}/g, replacement);
    }
  }
};

/**
 * Detect if a paragraph is narrative (not dialogue).
 * Heuristic: paragraphs containing quote markers or dialogue patterns are dialogue.
 */
function isNarration(text) {
  const trimmed = text.trim();
  if (!trimmed) return false; // blank lines are not narration

  // dialogue markers in Chinese RP
  const dialogueMarkers = /[「」『』""''""]/;
  if (dialogueMarkers.test(trimmed)) return false;

  // starts with character name + colon (e.g. "角色名：")
  if (/^[\w\u4e00-\u9fff·]+[:：]/.test(trimmed)) return false;

  // dialogue verbs at end of paragraph
  if (/[说道问答喊叫嚷呢吧啊哦咦嘿哈]$/.test(trimmed)) return false;

  // short lines are often dialogue
  if (trimmed.length < 12 && !trimmed.includes("。")) return false;

  return true;
}

/**
 * Generate a stable id for a rule.
 */
function ruleId() {
  return `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Create a new preset rule with default params.
 */
export function createPresetRule(presetName) {
  const def = PRESET_DEFS[presetName];
  if (!def) throw new Error(`未知预设: ${presetName}`);

  const params = {};
  for (const [key, spec] of Object.entries(def.params)) {
    params[key] = spec.default;
  }

  return {
    id: ruleId(),
    name: def.name,
    enabled: true,
    type: "preset",
    preset: presetName,
    params,
    order: Date.now()
  };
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

/**
 * Get preset definitions for UI rendering.
 */
export function getPresetDefs() {
  // Always return fresh metadata (bypasses ESM module cache).
  // apply functions are stripped — UI only needs name/description/params.
  const meta = {};
  for (const [key, def] of Object.entries(PRESET_DEFS)) {
    meta[key] = {
      name: def.name,
      description: def.description,
      params: JSON.parse(JSON.stringify(def.params))
    };
  }
  return meta;
}

/**
 * Apply a single rule to text.
 */
export function applyRule(rule, text) {
  if (!rule.enabled) return text;

  if (rule.type === "preset") {
    const def = PRESET_DEFS[rule.preset];
    if (!def) return text;
    return def.apply(text, rule.params || {});
  }

  if (rule.type === "custom") {
    const find = String(rule.find || "").trim();
    if (!find) return text;
    const replace = String(rule.replace || "{match}");

    try {
      if (rule.useRegex) {
        const flags = "g";
        const regex = new RegExp(find, flags);
        return text.replace(regex, (...args) => {
          let result = replace;
          result = result.replace(/\{match\}/g, args[0]);
          for (let i = 1; i < args.length - 2; i++) {
            result = result.replace(`$${i}`, args[i] || "");
          }
          return result;
        });
      } else {
        // simple string replacement
        const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regex = new RegExp(escaped, "g");
        return text.replace(regex, replace.replace(/\{match\}/g, find));
      }
    } catch {
      return text; // invalid regex or pattern, skip
    }
  }

  return text;
}

/**
 * Apply all active rules to text, in order.
 */
export function applyRules(rules, text) {
  if (!Array.isArray(rules) || rules.length === 0) return text;

  const sorted = [...rules]
    .filter((r) => r.enabled)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  let result = text;
  for (const rule of sorted) {
    result = applyRule(rule, result);
  }
  return result;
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
  return {
    id: String(rule.id || ruleId()),
    name: String(rule.name || "自定义正则"),
    search: String(rule.search || rule.find || ""),
    replace: String(rule.replace || ""),
    scope: rule.scope === "user" ? "user" : "ai",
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
  return `核心行为准则\n- ${lines.join("\n- ")}`;
}

export function applyRegexRules(rules = [], text = "", scope = "ai") {
  const active = (Array.isArray(rules) ? rules : [])
    .map(normalizeRegexRule)
    .filter((rule) => rule.enabled && rule.scope === scope && rule.search.trim())
    .sort((a, b) => a.priority - b.priority);

  let result = String(text ?? "");
  for (const rule of active) {
    try {
      result = result.replace(new RegExp(rule.search, "gm"), rule.replace);
    } catch (error) {
      console.error("正则执行失败:", error);
    }
  }
  return result;
}
