// User profile editor UI component

const { escapeHtml, escapeAttr, avatarImg } = await import("../../lib/message-renderer.js");

export function userEditor(settings, _pageQs) {
  const avatarHtml = avatarImg(settings, { kind: "user", size: "avatar-lg", _pageQs: _pageQs || "" });
  return `
    <div class="panel">
      <details class="char-details">
        <summary class="char-summary">
          <div class="avatar-row">
            ${avatarHtml}
            <div>
              <strong>${escapeHtml(settings.userName || "你")}</strong>
              ${settings.userPersona ? `<p style="font-size:12px;margin-top:2px">${escapeHtml(settings.userPersona.slice(0, 30) + "...")}</p>` : ""}
            </div>
          </div>
        </summary>
        <form method="post" enctype="multipart/form-data" class="stack" style="margin-top:12px">
          <input type="hidden" name="action" value="save-user-profile">
          <label class="avatar-upload" style="margin-bottom:10px">
            📷 上传头像
            <input type="file" name="userAvatarFile" accept="image/*" hidden>
          </label>
          <label>名称</label>
          <input name="userName" value="${escapeAttr(settings.userName || "你")}">
          <details open>
            <summary>基础设定</summary>
            <textarea name="userPersona" rows="5" placeholder="例如:用户的称呼、身份、与角色的关系、对话边界等">${escapeHtml(settings.userPersona || "")}</textarea>
          </details>
          <div class="button-row">
            <button class="button primary">保存用户</button>
          </div>
        </form>
      </details>
    </div>
  `;
}
