// Model & API settings modal content

const { escapeHtml, escapeAttr } = await import("../../lib/message-renderer.js");

function modelField(settings) {
  const models = settings.availableModels || [];
  if (models.length > 0) {
    const options = models.map(m =>
      `<option value="${escapeAttr(m.id)}" ${m.id === settings.model ? "selected" : ""}>${escapeHtml(m.name || m.id)}</option>`
    ).join("");
    return `<select name="model"><option value="">-- 选择模型 --</option>${options}</select>`;
  }
  return `<input name="model" value="${escapeAttr(settings.model || "")}" placeholder="deepseek-v4-flash">`;
}

export function settingsEditor(settings) {
  const models = settings.availableModels || [];
  const savedUrl = escapeAttr(settings.baseUrl || "");
  return `
    <div class="panel" id="model-panel">

      <form method="post" class="stack">
        <input type="hidden" name="action" value="save-settings">
        <label>Base URL</label>
        <input name="baseUrl" value="${savedUrl}" placeholder="https://api.openai.com/v1/">
        <label>API Key</label>
        <input name="apiKey" type="password" value="" placeholder="${settings.apiKey ? "已设置,留空则不改" : "sk-..."}">
        <div class="model-actions">
        <button type="button" class="button model-action-button" data-test-model-api>测试连接</button>
        <span class="connection-light" data-connection-light title="等待测试"></span>
        <button type="button" class="button model-action-button" data-refresh-models>${models.length ? `刷新(${models.length})` : "获取模型"}</button>
        </div>
        <label>Model</label>
        <div data-model-field>${modelField(settings)}</div>
        <label>语言</label>
        <select name="systemLanguage">
          <option value="zh-CN" ${settings.systemLanguage === "zh-CN" ? "selected" : ""}>中文</option>
          <option value="auto" ${settings.systemLanguage === "auto" ? "selected" : ""}>跟随用户</option>
        </select>
        <button class="button primary">保存模型设置</button>
      </form>
    </div>
  `;
}
