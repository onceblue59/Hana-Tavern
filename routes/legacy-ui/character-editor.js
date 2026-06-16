// Character editor UI component

const { escapeHtml, escapeAttr, avatarImg } = await import("../../lib/message-renderer.js");

export function characterEditor(character, hasActiveCharacter, options = {}) {
  const avatarHtml = avatarImg(character, { size: "avatar-lg", _pageQs: options._pageQs || "" });
  const displayName = options.draft ? "新建角色" : character?.name || "未选择";
  const deleteButton = character?.id
    ? `<button class="button danger" style="flex:1" type="submit" form="delete-char-form">删除角色</button>`
    : "";
  const deleteForm = character?.id
    ? `<form id="delete-char-form" method="post" action="./page">
          <input type="hidden" name="action" value="delete-character">
          <input type="hidden" name="characterId" value="${escapeAttr(character.id || '')}">
        </form>`
    : "";

  return `
    <div class="panel">
      <details class="char-details" ${options.open ? "open" : ""}>
        <summary class="char-summary">
          <div class="avatar-row">
            ${avatarHtml}
            <div>
              <strong>${escapeHtml(displayName)}</strong>
              ${tagsLine(character) ? `<p style="font-size:12px;margin-top:2px">${escapeHtml(tagsLine(character))}</p>` : ""}
            </div>
          </div>
        </summary>

        <form method="post" enctype="multipart/form-data" class="stack" style="margin-top:12px">
          <input type="hidden" name="action" value="save-character">
          <input type="hidden" name="id" value="${escapeAttr(character.id || "")}">
          <label class="avatar-upload" style="margin-bottom:10px">
            📷 上传头像
            <input type="file" name="avatarFile" accept="image/*" hidden>
          </label>
          <label>名称</label>
          <input name="name" value="${escapeAttr(character.name || "")}">
          <details>
            <summary>你在ta眼中的身份</summary>
            <textarea name="userIdentity" rows="3" placeholder="用户在角色眼中的身份、称呼、关系和回忆……">${escapeHtml(character.userIdentity || "")}</textarea>
          </details>
          <details open>
            <summary>人设</summary>
            <textarea name="prompt" rows="8">${escapeHtml(character.prompt || "")}</textarea>
          </details>
          <details>
            <summary>开场白</summary>
            <textarea name="greeting" rows="3">${escapeHtml(character.greeting || "")}</textarea>
          </details>
          <details>
            <summary>场景</summary>
            <textarea name="scenario" rows="4">${escapeHtml(character.scenario || "")}</textarea>
          </details>
          <details>
            <summary>示例对话</summary>
            <textarea name="exampleDialogue" rows="5">${escapeHtml(character.exampleDialogue || "")}</textarea>
          </details>
          <details>
            <summary>备注 & 标签</summary>
            <textarea name="creatorNotes" rows="3">${escapeHtml(character.creatorNotes || "")}</textarea>
            <label style="margin-top:8px">标签</label>
            <input name="tags" value="${escapeAttr((character.tags || []).join(", "))}">
          </details>

          <div class="button-row" style="gap:10px">
            <button class="button primary" style="flex:1">保存角色</button>
            ${deleteButton}
          </div>
        </form>
        ${deleteForm}
      </details>
    </div>
  `;
}

export function emptyCharacter() {
  return {
    id: "",
    name: "",
    userIdentity: "",
    prompt: "",
    greeting: "",
    scenario: "",
    exampleDialogue: "",
    creatorNotes: "",
    tags: []
  };
}

export function tagsLine(character) {
  return (character.tags || []).join(" / ");
}
