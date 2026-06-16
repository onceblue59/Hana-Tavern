const { escapeHtml, escapeAttr } = await import("../../lib/message-renderer.js");
const { normalizeDialogueRule, normalizeRegexRule } = await import("../../lib/rules.js");

function rulesEditor(settings) {
  const dialogueRules = (settings.dialogueRules || []).map(normalizeDialogueRule).sort((a, b) => (a.order || 0) - (b.order || 0));
  const regexRules = (settings.regexRules || []).map(normalizeRegexRule).sort((a, b) => a.priority - b.priority);

  return `
    <section class="rules-stack" id="rules-panel">
      ${dialoguePanel(dialogueRules)}
      ${regexPanel(regexRules)}
      ${regexModal()}
    </section>
  `;
}

function dialoguePanel(rules) {
  return `
    <details class="rules-accordion" data-rules-accordion-id="dialogue">
      <summary class="rules-accordion-title">
        <span>对话规则</span>
        <span class="chevron" aria-hidden="true"></span>
      </summary>
      <div class="rules-accordion-body">
        <div class="drawer-grid">
          <div class="drawer-inner">
            <div class="compact-rule-list">
              ${rules.length
                ? rules.map(renderDialogueRule).join("")
                : `<div class="rule-empty">暂无对话规则</div>`}
            </div>
            <div class="rules-actions">
              <button type="button" class="ghost-button" data-add-dialogue>➕ 添加预设</button>
              <button type="button" class="ghost-button" data-import-dialogue>📥 导入</button>
            </div>
            <form method="post" data-import-dialogue-form hidden>
              <input type="hidden" name="action" value="import-dialogue-rules">
              <input type="hidden" name="_dock" value="settings">
              <textarea name="rulesJson"></textarea>
            </form>
            <input type="file" accept=".json,application/json" data-import-dialogue-file hidden>
          </div>
        </div>
      </div>
    </details>
  `;
}

function regexPanel(rules) {
  return `
    <details class="rules-accordion" data-rules-accordion-id="regex">
      <summary class="rules-accordion-title">
        <span>正则处理</span>
        <span class="chevron" aria-hidden="true"></span>
      </summary>
      <div class="rules-accordion-body">
        <div class="drawer-grid">
          <div class="drawer-inner">
            <div class="compact-rule-list">
          ${rules.length
            ? rules.map(renderRegexRule).join("")
            : `<div class="rule-empty">暂无正则规则</div>`}
        </div>
        <div class="rules-actions">
          <button type="button" class="ghost-button" data-open-regex-modal>➕ 自定义正则</button>
          <button type="button" class="ghost-button" data-import-regex>📥 导入</button>
        </div>
        <form method="post" data-import-regex-form hidden>
          <input type="hidden" name="action" value="import-regex-rules">
          <input type="hidden" name="_dock" value="settings">
          <textarea name="rulesJson"></textarea>
        </form>
        <input type="file" accept=".json,application/json" data-import-regex-file hidden>
          </div>
        </div>
      </div>
    </details>
  `;
}

function renderDialogueRule(rule) {
  const enabled = rule.enabled !== false;
  return `
    <div class="compact-rule-card" data-rule-kind="dialogue" data-rule-content="${escapeAttr(rule.content || "")}">
      <form method="post" class="rule-toggle-form">
        <input type="hidden" name="action" value="toggle-dialogue-rule">
        <input type="hidden" name="ruleId" value="${escapeAttr(rule.id)}">
        <button class="mini-switch ${enabled ? "on" : ""}" aria-label="${enabled ? "关闭" : "启用"} ${escapeAttr(rule.name)}"></button>
      </form>
      <div class="rule-card-main">
        <div class="rule-card-name">${escapeHtml(rule.name)}</div>
        <div class="rule-card-note">${escapeHtml(rule.content || "未填写约束内容")}</div>
      </div>
      <form method="post" class="rule-delete-form">
        <input type="hidden" name="action" value="delete-dialogue-rule">
        <input type="hidden" name="ruleId" value="${escapeAttr(rule.id)}">
        <button class="rule-icon-button" title="删除">×</button>
      </form>
    </div>
  `;
}

function renderRegexRule(rule) {
  const enabled = rule.enabled !== false;
  return `
    <div class="compact-rule-card" data-rule-kind="regex" data-regex-scope="${escapeAttr(rule.scope)}" data-regex-priority="${escapeAttr(rule.priority)}" data-regex-search="${escapeAttr(rule.search)}" data-regex-replace="${escapeAttr(rule.replace || "")}">
      <form method="post" class="rule-toggle-form">
        <input type="hidden" name="action" value="toggle-regex-rule">
        <input type="hidden" name="ruleId" value="${escapeAttr(rule.id)}">
        <button class="mini-switch ${enabled ? "on" : ""}" aria-label="${enabled ? "关闭" : "启用"} ${escapeAttr(rule.name)}"></button>
      </form>
      <div class="rule-card-main">
        <div class="rule-card-name">${escapeHtml(rule.name)}</div>
        <div class="rule-card-note">${escapeHtml(rule.scope === "user" ? "用户输入" : "AI回复")} · P${escapeHtml(rule.priority)} · ${escapeHtml(rule.search)}</div>
      </div>
      <form method="post" class="rule-delete-form">
        <input type="hidden" name="action" value="delete-regex-rule">
        <input type="hidden" name="ruleId" value="${escapeAttr(rule.id)}">
        <button class="rule-icon-button" title="删除">×</button>
      </form>
    </div>
  `;
}

function regexModal() {
  return `
    <dialog id="regex-rule-modal" class="modal-overlay">
      <form method="post" class="modal-panel regex-modal-panel" data-regex-form>
        <input type="hidden" name="action" value="add-regex-rule">
        <div class="modal-header">
          <h3>自定义正则</h3>
          <button type="button" class="icon-button" data-close-regex-modal>&times;</button>
        </div>
        <div class="regex-form-grid">
          <label>规则名称<input name="regexName" placeholder="结尾防升华截断"></label>
          <label>作用范围
            <select name="regexScope">
              <option value="ai">AI回复</option>
              <option value="user">用户输入</option>
            </select>
          </label>
          <label class="regex-wide">正则表达式<input name="regexSearch" data-regex-search placeholder="(而属于|这一刻|未来).*?[。！？]*$" required></label>
          <label class="regex-wide">替换内容<input name="regexReplace" data-regex-replace placeholder="留空表示删除"></label>
          <label>优先级<input name="regexPriority" type="number" value="10" step="1"></label>
        </div>
        <div class="regex-preview-grid">
          <label>输入测试文本<textarea data-regex-test rows="6"></textarea></label>
          <label>实时效果预览<textarea data-regex-preview rows="6" readonly></textarea></label>
        </div>
        <div class="regex-error" data-regex-error hidden>正则语法错误</div>
        <div class="rules-actions">
          <button type="button" class="ghost-button" data-close-regex-modal>取消</button>
          <button class="ghost-button" data-regex-save disabled>保存</button>
        </div>
      </form>
    </dialog>
  `;
}

export { rulesEditor };
