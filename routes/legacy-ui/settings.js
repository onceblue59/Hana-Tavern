// Quick settings panel (sidebar)

const { escapeHtml, escapeAttr } = await import("../../lib/message-renderer.js");

function settingsHiddenFields(settings) {
  return `
    <input type="hidden" name="baseUrl" value="${escapeAttr(settings.baseUrl || "")}">
    <input type="hidden" name="apiKey" value="">
    <input type="hidden" name="model" value="${escapeAttr(settings.model || "")}">
    <input type="hidden" name="systemLanguage" value="${escapeAttr(settings.systemLanguage || "zh-CN")}">
  `;
}

const modePresets = {
  strict: { label: "🔒 稳定模式", temperature: 0.5, topP: 0.75, frequencyPenalty: 0.1 },
  balanced: { label: "⚖️ 平衡模式", temperature: 0.85, topP: 0.9, frequencyPenalty: 0.2 },
  wild: { label: "✨ 发散模式", temperature: 1.15, topP: 0.95, frequencyPenalty: 0.35 }
};

function resolvedModePreset(settings = {}) {
  if (settings.modePreset && modePresets[settings.modePreset]) return settings.modePreset;
  for (const [id, preset] of Object.entries(modePresets)) {
    if (
      Number(settings.temperature) === preset.temperature &&
      Number(settings.topP) === preset.topP &&
      Number(settings.frequencyPenalty) === preset.frequencyPenalty
    ) return id;
  }
  return "custom";
}

function modePresetField(settings) {
  const current = resolvedModePreset(settings);
  const option = (id, label) => `<option value="${id}" ${current === id ? "selected" : ""}>${label}</option>`;
  return `
    <select name="modePreset" data-preset-select>
      ${option("balanced", modePresets.balanced.label)}
      ${option("strict", modePresets.strict.label)}
      ${option("wild", modePresets.wild.label)}
      ${option("custom", "自定义")}
    </select>
  `;
}

function settingNumber(name, value, { min, max, step }) {
  return `<input class="setting-param" name="${name}" type="number" min="${min}" max="${max}" step="${step}" value="${escapeAttr(value)}">`;
}

function fontFamilyField(settings) {
  const family = settings.chatFontFamily === "serif" ? "serif" : "sans";
  return `
    <select name="chatFontFamily">
      <option value="sans" ${family === "sans" ? "selected" : ""}>非衬线体</option>
      <option value="serif" ${family === "serif" ? "selected" : ""}>衬线体</option>
    </select>
  `;
}

export function quickSettingsEditor(settings) {
  const streamOn = settings.streamEnabled !== false;
  return `
    <details class="panel quick-settings">
      <summary class="quick-settings-summary">
        <span>常规设置</span>
        <span class="chevron" aria-hidden="true"></span>
      </summary>
      <div class="drawer-grid">
        <div class="drawer-inner">
          <form method="post" class="stack quick-settings-form">
        <input type="hidden" name="action" value="save-settings">
        <input type="hidden" name="_dock" value="settings">
        ${settingsHiddenFields(settings)}
        <label>模式预设</label>
        ${modePresetField(settings)}
        <label>🌡️ 温度</label>
        ${settingNumber("temperature", settings.temperature, { min: 0, max: 2, step: 0.05 })}
        <div class="compact-grid">
          <label>🎯 Top P
            ${settingNumber("topP", settings.topP, { min: 0, max: 1, step: 0.05 })}
          </label>
          <label>🚫 频率惩罚
            ${settingNumber("frequencyPenalty", settings.frequencyPenalty, { min: -2, max: 2, step: 0.05 })}
          </label>
        </div>
        <div class="compact-grid">
          <label>📏 单次最大字数
            <input name="maxTokens" type="number" min="64" max="8192" step="1" value="${escapeAttr(settings.maxTokens)}">
          </label>
          <label>🧠 记忆长度
            <input name="memoryLength" type="number" min="512" max="32768" step="256" value="${escapeAttr(settings.memoryLength || 4096)}">
          </label>
        </div>
        <div class="compact-grid">
          <label>字号
            <input name="chatFontSize" type="number" min="14" max="22" step="1" value="${escapeAttr(settings.chatFontSize || 16)}">
          </label>
          <label>字体
            ${fontFamilyField(settings)}
          </label>
        </div>
        <div class="stream-row">
          <input type="hidden" name="streamEnabled" value="${streamOn ? "1" : "0"}" data-stream-value>
          <button type="button" class="stream-toggle ${streamOn ? "on" : "off"}" data-stream-toggle aria-pressed="${streamOn ? "true" : "false"}">
            <span class="stream-light"></span>
            <span data-stream-label>${streamOn ? "开" : "关"}</span>
          </button>
          <span>流式输出</span>
        </div>
        <div class="compact-grid">
          <label>显示密度
            <select name="uiDensity">
              <option value="auto" ${settings.uiDensity === "auto" ? "selected" : ""}>自动</option>
              <option value="comfortable" ${settings.uiDensity === "comfortable" ? "selected" : ""}>舒适</option>
              <option value="normal" ${settings.uiDensity === "normal" ? "selected" : ""}>标准</option>
              <option value="compact" ${settings.uiDensity === "compact" ? "selected" : ""}>紧凑</option>
            </select>
          </label>
          <label></label>
        </div>
        <button class="button quick-save-button">保存常规设置</button>
      </form>
        </div>
      </div>
    </details>
  `;
}
