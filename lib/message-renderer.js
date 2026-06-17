// message-renderer.js — extracted from routes/ui.js
// Single source of truth for message rendering, dialogue rules, and HTML escaping.
// Used by both AJAX and SSR paths to avoid HTML fragment inconsistency.

// ── HTML escaping ──

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeAttr(value) {
  return escapeHtml(value);
}

// ── Content rendering ──

export function renderContent(text) {
  let out = escapeHtml(text);
  out = out.replace(/​RI​/g, '<span style="color:orange">');
  out = out.replace(/​\/RI​/g, '</span>');
  out = out.replace(/\n/g, "<br>");
  return out;
}

// ── Avatar helpers ──

export function avatarUrl(entity, kind = "character", pageQs = "") {
  if (entity?._avatarDataUri) return entity._avatarDataUri;
  if (kind === "user") {
    if (!entity?.userAvatarPath) return "";
    const base = `./avatar/user?v=${encodeURIComponent(entity.userAvatarUpdatedAt || entity.userAvatarPath)}`;
    return pageQs ? base + "&" + pageQs.replace(/^\?/, "") : base;
  }
  if (!entity?.avatarPath) return "";
  const base = `./avatar/${escapeAttr(entity.id)}?v=${encodeURIComponent(entity.avatarUpdatedAt || entity.updatedAt || entity.avatarPath || "")}`;
  return pageQs ? base + "&" + pageQs.replace(/^\?/, "") : base;
}

export function avatarImg(entity, options = {}) {
  const kind = options.kind || "character";
  const size = options.size || "";
  const hideInitialText = Boolean(options.hideInitialText);
  const name = kind === "user"
    ? entity?.userName || "你"
    : entity?.name || "?";
  const url = avatarUrl(entity, kind, options._pageQs || "");
  const cls = `avatar${size ? ` ${size}` : ""}`;

  if (url) {
    const initial = hideInitialText ? "" : escapeHtml(String(name || "?")[0]);
    const fallbackHtml = `<div class="${cls} initial">${initial}</div>`;
    return `<img class="${cls}" src="${url}" alt="" onerror="this.outerHTML='${escapeAttr(fallbackHtml)}'">`;
  }
  const initial = hideInitialText ? "" : escapeHtml(String(name || "?")[0]);
  const label = hideInitialText ? ` aria-label="${escapeAttr(name)}"` : "";
  return `<div class="${cls} initial"${label}>${initial}</div>`;
}

// ── Message bubbles & message list ──

export function messageBubble(message, character, settings = {}, chatId, isLastAssistant = false, options = {}) {
  const mine = message.role === "user" ? " user" : " assistant";
  const error = message.error ? " error" : "";
  const isUser = message.role === "user";
  const members = Array.isArray(options.members) ? options.members : [];
  const isGroupAssistant = options.mode === "group" && message.role === "assistant";
  const speaker = isGroupAssistant
    ? (members.find((member) => member.id && member.id === message.speakerId) || { name: message.speakerName || "未知角色" })
    : (members.find((member) => member.id && member.id === message.speakerId) || character);
  const avatarHtml = isUser
    ? avatarImg(settings, { kind: "user", hideInitialText: true })
    : avatarImg(speaker, { hideInitialText: true });
  const avatarBefore = isUser ? "" : avatarHtml;
  const avatarAfter = isUser ? avatarHtml : "";

  const canRegen = isLastAssistant || error;

  const regenBtn = canRegen
    ? `<form method="post" class="msg-action"><input type="hidden" name="action" value="regenerate-last"><button class="msg-action-btn" title="${error ? "重试" : "重新生成"}">↻</button></form>`
    : "";
  const editBtn = !isUser
    ? `<button class="msg-action-btn" data-edit-msg="${escapeAttr(message.id)}" data-chat-id="${escapeAttr(chatId)}" title="编辑">✎</button>`
    : "";
  const deleteBtn = `<form method="post" class="msg-action"><input type="hidden" name="action" value="delete-message"><input type="hidden" name="chatId" value="${escapeAttr(chatId)}"><input type="hidden" name="messageId" value="${escapeAttr(message.id)}"><button class="msg-action-btn msg-action-btn-del" title="删除">✕</button></form>`;

  // Version tabs
  const allVersions = message.allVersions || [...(message.versions || []), message.content];
  const currentVersion = message.currentVersion ?? (allVersions.length - 1);
  const totalVersions = allVersions.length;
  const displayNumber = currentVersion + 1;
  const hasVersions = totalVersions > 1;
  const prevIdx = currentVersion > 0 ? currentVersion - 1 : -1;
  const nextIdx = currentVersion < totalVersions - 1 ? currentVersion + 1 : -1;
  const versionTabs = hasVersions ? `
    <div class="version-tabs">
      <form method="post" class="version-nav-form"><input type="hidden" name="action" value="switch-version"><input type="hidden" name="chatId" value="${escapeAttr(chatId)}"><input type="hidden" name="messageId" value="${escapeAttr(message.id)}"><input type="hidden" name="versionIdx" value="${prevIdx}"><button class="version-nav-btn"${prevIdx < 0 ? " disabled" : ""} title="上一个版本">&lt;</button></form>
      <span class="version-indicator">${displayNumber}/${totalVersions}</span>
      <form method="post" class="version-nav-form"><input type="hidden" name="action" value="switch-version"><input type="hidden" name="chatId" value="${escapeAttr(chatId)}"><input type="hidden" name="messageId" value="${escapeAttr(message.id)}"><input type="hidden" name="versionIdx" value="${nextIdx}"><button class="version-nav-btn"${nextIdx < 0 ? " disabled" : ""} title="下一个版本">&gt;</button></form>
    </div>` : "";

  // Edit form
  const editForm = !isUser ? `
    <form method="post" class="edit-form" id="edit-${escapeAttr(message.id)}" style="display:none">
      <input type="hidden" name="action" value="edit-message">
      <input type="hidden" name="chatId" value="${escapeAttr(chatId)}">
      <input type="hidden" name="messageId" value="${escapeAttr(message.id)}">
      <textarea name="content">${escapeHtml(message.content)}</textarea>
      <div class="edit-actions">
        <button class="button primary">保存</button>
        <button type="button" class="button" data-cancel-edit="${escapeAttr(message.id)}">取消</button>
      </div>
    </form>` : "";

  return `
    <div class="message-row${mine}" data-msg-id="${escapeAttr(message.id)}" data-speaker-id="${escapeAttr(message.speakerId || "")}">
      ${avatarBefore}
      <div class="message-wrapper">
        <article class="message${mine}${error}">
          ${isGroupAssistant ? `<div class="message-speaker">${escapeHtml(message.speakerName || speaker?.name || "角色")}</div>` : ""}
          <div class="message-content">${(() => { const rules = settings.dialogueRules || []; const displayContent = applyDialogueRules(rules, message.content || ""); return renderContent(displayContent); })()}</div>
          ${editForm}
        </article>
        <div class="message-footer">
          <div class="message-footer-left">${versionTabs}</div>
          <div class="message-footer-right">
            ${regenBtn}
            ${editBtn}
            ${deleteBtn}
          </div>
        </div>
      </div>
      ${avatarAfter}
    </div>
  `;
}

export function renderMessages(activeChat, activeCharacter, settings = {}, options = {}) {
  if (!activeChat?.messages?.length) {
    return `<div class="empty large">这里会显示你和角色的对话。</div>`;
  }
  const lastAsstIdx = activeChat.messages.reduce((last, m, i) => m.role === "assistant" && !m.error ? i : last, -1);
  return activeChat.messages.map((m, i) =>
    messageBubble(m, activeCharacter, settings, activeChat.id, i === lastAsstIdx, options)
  ).join("");
}

// ── Message enrichment (add displayContent before sending to client) ──

export function enrichMessage(message, settings = {}) {
  const rules = settings.dialogueRules || [];
  const displayContent = applyDialogueRules(rules, message.content || "");
  return { ...message, displayContent };
}

export function enrichMessages(messages, settings = {}) {
  return messages.map(m => enrichMessage(m, settings));
}

// ── Dialogue rule engine ──
// Applies dialogue formatting (quote wrapping) and user-defined rules.

export function applyDialogueRules(rules, text) {
  let out = _formatDialogue(text);
  if (!Array.isArray(rules) || !rules.length) return out;
  const active = [...rules].filter(r => r.enabled !== false).sort((a, b) => (a.order || 0) - (b.order || 0));
  for (const rule of active) {
    if (rule.type === "preset") {
      out = _applyPreset(rule, out);
    } else if (rule.type === "custom") {
      out = _applyCustom(rule, out);
    }
  }
  return out;
}

function _formatDialogue(text) {
  const open = "\"";
  const close = "\"";
  const wrap = (c) => {
    return "\u200BRI\u200B" + open + c + close + "\u200B/RI\u200B";
  };
  const quotePattern = /「([^」]*)」|『([^』]*)』|\u201C([^\u201D]*)\u201D|\u2018([^\u2019]*)\u2019|"([^"]*)"|'([^']*)'/g;
  let matchedQuote = false;
  let result = text.replace(quotePattern, (m, ...groups) => {
    matchedQuote = true;
    const content = groups.slice(0, 6).find(c => c !== undefined) || "";
    return wrap(content);
  });
  if (matchedQuote) return result;

  return String(text).split(/\n/).map((line) => _formatUnquotedLine(line, wrap)).join("\n");
}

function _formatUnquotedLine(line, wrap) {
  if (!line.trim()) return line;
  const segments = _splitBracketSegments(line);
  const hasBrackets = segments.some((segment) => segment.type === "bracket");
  return segments.map((segment) => {
    if (segment.type === "bracket") return segment.text;
    return _formatUnquotedTextSegment(segment.text, wrap, { hasBrackets });
  }).join("");
}

function _splitBracketSegments(line) {
  const segments = [];
  let buffer = "";
  let bracket = "";
  const closeFor = { "(": ")", "（": "）" };

  for (let index = 0; index < line.length; index += 1) {
    const ch = line[index];
    if (!bracket && closeFor[ch]) {
      if (buffer) segments.push({ type: "text", text: buffer });
      buffer = ch;
      bracket = closeFor[ch];
      continue;
    }
    if (bracket && ch === bracket) {
      buffer += ch;
      segments.push({ type: "bracket", text: buffer });
      buffer = "";
      bracket = "";
      continue;
    }
    buffer += ch;
  }

  if (buffer) segments.push({ type: bracket ? "bracket" : "text", text: buffer });
  return segments;
}

function _formatUnquotedTextSegment(segment, wrap, context = {}) {
  const leading = segment.match(/^\s*/)?.[0] || "";
  const trailing = segment.match(/\s*$/)?.[0] || "";
  const core = segment.slice(leading.length, segment.length - trailing.length);
  if (!core.trim()) return segment;

  const speaker = core.match(/^([\w\u4e00-\u9fff·]{1,24}[：:])\s*(.+)$/);
  if (speaker && _isLikelyDialogue(speaker[2], { ...context, afterSpeaker: true })) {
    return `${leading}${speaker[1]} ${wrap(speaker[2].trim())}${trailing}`;
  }

  if (_isLikelyDialogue(core, context)) {
    return `${leading}${wrap(core.trim())}${trailing}`;
  }

  const pieces = _splitSentencePieces(core);
  let changed = false;
  const rendered = pieces.map((piece) => {
    if (!piece.trim()) return piece;
    if (_isLikelyDialogue(piece, { ...context, sentencePiece: true })) {
      changed = true;
      return _wrapPreservingEdgeSpace(piece, wrap);
    }
    return piece;
  }).join("");
  return changed ? `${leading}${rendered}${trailing}` : segment;
}

function _wrapPreservingEdgeSpace(value, wrap) {
  const leading = value.match(/^\s*/)?.[0] || "";
  const trailing = value.match(/\s*$/)?.[0] || "";
  const core = value.slice(leading.length, value.length - trailing.length);
  return core.trim() ? `${leading}${wrap(core.trim())}${trailing}` : value;
}

function _splitSentencePieces(text) {
  const pieces = [];
  const pattern = /[^。！？!?；;]+[。！？!?；;]?/g;
  let match;
  let last = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) pieces.push(text.slice(last, match.index));
    pieces.push(match[0]);
    last = pattern.lastIndex;
  }
  if (last < text.length) pieces.push(text.slice(last));
  return pieces;
}

function _isLikelyDialogue(text, context = {}) {
  const t = text.trim();
  if (!t) return false;
  if (_isLikelyNarration(t) && !context.afterSpeaker) return false;

  let score = 0;
  if (context.afterSpeaker) score += 4;
  if (context.hasBrackets) score += 1;
  if (/[？！?!]/.test(t)) score += 3;
  if (/[。！？!?]$/.test(t) && /[我你咱俺您]/.test(t)) score += 2;
  if (/[我你咱俺您]/.test(t)) score += 2;
  if (/(吗|嘛|呢|吧|啊|呀|啦|喔|哦|哟|诶|欸|呐|哼|哈)[。！？!?…]*$/.test(t)) score += 2;
  if (/^(嗯|唔|啊|哦|喂|嘿|欸|诶|哎|唉|哈哈|呵|抱歉|谢谢|等等|别|不要|是|不是|好|可以|当然|不行|没关系)(?=$|[\s，,。！？!?])/.test(t)) score += 2;
  if (/(请|别|不要|快|来|让我|告诉我|听着|看着我)/.test(t)) score += 1;
  if (t.length <= 28 && /[，,、]/.test(t) && !/[。！？!?]$/.test(t)) score += 1;
  if (t.length <= 18) score += 1;
  if (t.length > 70) score -= 2;
  if (/[。]$/.test(t) && !/[我你咱俺您吗嘛呢吧啊呀啦喔哦哟诶欸呐哼哈？！?!]/.test(t)) score -= 2;

  return score >= (context.sentencePiece ? 4 : 3);
}

function _isLikelyNarration(text) {
  const t = text.trim();
  const hasDialogueCue = /[我你咱俺您吗嘛呢吧啊呀啦喔哦哟诶欸呐哼哈？！?!]/.test(t);
  if (/^(旁白|叙述|系统|场景|动作)[：:]/.test(t)) return true;
  if (/[（(].*[）)]/.test(t)) return true;
  if (/^(我|你|我们|你们|咱们).{0,12}(走到|来到|看向|望向|抬|低|伸|拿|放|坐|站|靠|转身|笑了|皱|叹|点头|摇头|眨|推|拉|离开|沉默|停下|靠近|后退|整理|握住|移开)/.test(t) && !/[？！?!吗嘛呢吧啊呀啦喔哦哟诶欸呐哼哈]/.test(t)) return true;
  if (/(她|他|少女|少年|女人|男人|女孩|男孩|伊蕾娜|魔女).{0,12}(走|看|望|抬|低|伸|拿|放|坐|站|靠|转|笑|皱|叹|点头|摇头|眨|推|拉|离开|沉默|停下|靠近|后退|整理|抚|握|移开)/.test(t) && !hasDialogueCue) return true;
  if (/(慢慢|轻轻|微微|静静|默默|缓缓|突然|随后|接着|然后|此时|眼神|表情|声音|语气|身影|空气|房间|窗外|桌上|门口)/.test(t) && !hasDialogueCue) return true;
  if (t.length > 36 && /[。]$/.test(t) && !hasDialogueCue) return true;
  return false;
}

function _isNarration(text) {
  const t = text.trim();
  if (!t) return false;
  if (/[「」『』\u201C\u201D\u2018\u2019""]/.test(t)) return false;
  if (/^[\w\u4e00-\u9fff·]+[::]/.test(t)) return false;
  if (/[说道问答喊叫嚷呢吧啊哦咦嘿哈]$/.test(t)) return false;
  if (t.length < 12 && !t.includes("。")) return false;
  return true;
}

function _applyPreset(rule, text) {
  const p = rule.params || {};
  switch (rule.preset) {
    case "narration-control": {
      const density = Number(p.density ?? 0.8);
      if (density >= 1) return text;
      const paras = text.split(/\n/);
      const res = [];
      for (const para of paras) {
        let content = para;
        const hasBracket = /[（(].*[）)]/.test(content);
        content = content.replace(/[（(]([^）)]*)[）)]/g, "$1");
        content = content.trim();
        if (!content) continue;
        const isNarration = hasBracket || _isNarration(content);
        if (isNarration) {
          if (density <= 0) continue;
          if (density < 1 && Math.random() > density) continue;
          res.push(content);
        } else {
          res.push(content);
        }
      }
      return res.join("\n");
    }
    case "blank-compress": {
      const max = Number(p.maxLines ?? 2);
      return text.replace(/\n{3,}/g, "\n".repeat(max));
    }
    default: return text;
  }
}

function _applyCustom(rule, text) {
  const find = String(rule.find || "").trim();
  if (!find) return text;
  const replace = String(rule.replace || "{match}");
  try {
    if (rule.useRegex) {
      return text.replace(new RegExp(find, "g"), (...args) => {
        let r = replace;
        r = r.replace(/\{match\}/g, args[0]);
        for (let i = 1; i < args.length - 2; i++) r = r.replace(`$${i}`, args[i] || "");
        return r;
      });
    } else {
      const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return text.replace(new RegExp(escaped, "g"), replace.replace(/\{match\}/g, find));
    }
  } catch { return text; }
}

// ── Preset metadata & rule creation ──

const PRESET_META = {
  "narration-control": {
    name: "旁白风格控制",
    description: "自动去括号、控制旁白密度",
    params: {
      density: { type: "range", min: 0, max: 1, step: 0.1, default: 0.8, label: "旁白密度" }
    }
  },
  "blank-compress": {
    name: "空行压缩",
    description: "合并连续空行为指定最大行数",
    params: {
      maxLines: { type: "range", min: 1, max: 5, step: 1, default: 2, label: "最大连续空行" }
    }
  }
};

export function getPresetDefs() {
  return JSON.parse(JSON.stringify(PRESET_META));
}

export function createPresetRule(presetName) {
  const def = PRESET_META[presetName];
  if (!def) throw new Error(`未知预设: ${presetName}`);
  const params = {};
  for (const [key, spec] of Object.entries(def.params)) {
    params[key] = spec.default;
  }
  return { id: _ruleId(), name: def.name, enabled: true, type: "preset", preset: presetName, params, order: Date.now() };
}

export function createCustomRule(name = "自定义规则") {
  return { id: _ruleId(), name, enabled: true, type: "custom", find: "", replace: "{match}", useRegex: false, order: Date.now() };
}

function _ruleId() {
  return `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

