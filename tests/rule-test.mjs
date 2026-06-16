// quick test: apply dialogue-format rule with highlight=orange
// isolated from ESM cache — inline the logic directly

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function _isNarration(text) {
  const t = text.trim();
  if (!t) return false;
  if (/[「」『』""''""]/.test(t)) return false;
  if (/^[\w\u4e00-\u9fff·]+[:：]/.test(t)) return false;
  if (/[说道问答喊叫嚷呢吧啊哦咦嘿哈]$/.test(t)) return false;
  if (t.length < 12 && !t.includes("。")) return false;
  return true;
}

function applyDialogueRules(rules, text) {
  if (!Array.isArray(rules) || !rules.length) return text;
  const active = [...rules].filter(r => r.enabled !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
  let out = text;
  for (const rule of active) {
    if (rule.type === "preset") {
      out = _applyPreset(rule, out);
    } else if (rule.type === "custom") {
      out = _applyCustom(rule, out);
    }
  }
  return out;
}

function _applyPreset(rule, text) {
  const p = rule.params || {};
  switch (rule.preset) {
    case "narration-control": {
      const density = Number(p.density ?? 0.8);
      const style = p.style || "italic";
      if (density >= 1 && style === "none") return text;
      const paras = text.split(/\n/);
      const res = [];
      for (const para of paras) {
        if (_isNarration(para)) {
          if (density <= 0) continue;
          if (density < 1 && Math.random() > density) continue;
          res.push(style === "italic" ? `*${para}*` : para);
        } else {
          res.push(para);
        }
      }
      return res.join("\n");
    }
    case "dialogue-format": {
      const style = p.quoteStyle;
      const hl = p.highlight && p.highlight !== "none";
      if ((style == null || style === "none") && !hl) return text;
      const open = (style && style !== "none") ? style[0] : "";
      const close = (style && style !== "none") ? (style[1] || style[0]) : "";
      const wrap = (c) => {
        let r = c;
        if (open) r = open + r + close;
        if (hl) r = "\u200BRI\u200B" + r + "\u200B/RI\u200B";
        return r;
      };
      let result = text;
      result = result.replace(/「([^」]*)」/g, (_, c) => wrap(c));
      result = result.replace(/"([^"]*)"/g, (_, c) => wrap(c));
      result = result.replace(/'([^']*)'/g, (_, c) => wrap(c));
      return result;
    }
    default: return text;
  }
}

function _applyCustom(rule, text) {
  return text;
}

function renderContent(text) {
  let out = escapeHtml(text);
  out = out.replace(/\u200BRI\u200B/g, '<span style="color:orange">');
  out = out.replace(/\u200B\/RI\u200B/g, '</span>');
  out = out.replace(/\n/g, "<br>");
  return out;
}

// --- test ---

const rule = {
  id: "test",
  name: "台词格式化",
  enabled: true,
  type: "preset",
  preset: "dialogue-format",
  params: {
    quoteStyle: '""',
    highlight: "orange"
  }
};

const testInputs = [
  '你好，"今天天气真好"，我们去散步吧。',
  '"我爱你"她轻声说。',
  '他说「你好」然后走开了。',
  '普通叙述文本没有引号。',
  '"第一句"然后是"第二句"。'
];

console.log("=== 规则测试 ===\n");
for (const input of testInputs) {
  const raw = applyDialogueRules([rule], input);
  const rendered = renderContent(raw);
  console.log("输入:", input);
  console.log("规则后:", JSON.stringify(raw));
  console.log("渲染:", rendered);
  console.log("");
}

// Check if zero-width space markers survived
const sample = applyDialogueRules([rule], '"测试一下"');
console.log("=== 标记检测 ===");
console.log("raw length:", sample.length);
console.log("contains ​RI​:", sample.includes("\u200BRI\u200B"));
console.log("contains ​/RI​:", sample.includes("\u200B/RI\u200B"));
console.log("raw (escaped for display):");
console.log(JSON.stringify(sample));
