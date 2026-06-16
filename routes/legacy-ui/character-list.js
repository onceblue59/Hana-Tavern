// Character list UI components

const { escapeHtml, escapeAttr, avatarImg } = await import("../../lib/message-renderer.js");

export function characterAddMenu() {
  return `
    <div class="character-add-menu-wrap">
      <button type="button" class="icon-button character-add-button" id="character-add-toggle" title="添加角色" aria-label="添加角色" aria-expanded="false">+</button>
      <div class="character-add-menu" id="character-add-menu" hidden>
        <button type="button" class="character-add-menu-item" id="character-new-toggle">新建角色</button>
        <button type="button" class="character-add-menu-item" id="character-import-toggle">导入角色卡</button>
      </div>
    </div>
  `;
}

export function characterLibrary(characters, activeId, _pageQs) {
  return `
    <section class="character-library">
      <div class="character-grid">
        ${characters.length
          ? characters.map((character) => characterGridItem(character, activeId, _pageQs)).join("")
          : `<div class="empty character-grid-empty">暂无角色</div>`}
      </div>

      <form method="post" enctype="multipart/form-data" id="character-import-form" hidden>
        <input type="hidden" name="action" value="import-character">
        <input id="character-import-file" type="file" name="cardFile" accept=".json,.txt,.md,.yml,.yaml,.png,.zip,.hana-package">
      </form>
    </section>
  `;
}

function characterGridItem(character, activeId, _pageQs) {
  const active = character.id === activeId ? " active" : "";
  return `
    <form method="post" class="character-tile${active}" data-character-tile="${escapeAttr(character.id)}" data-active="${character.id === activeId ? "1" : "0"}">
      <input type="hidden" name="action" value="select-character">
      <input type="hidden" name="characterId" value="${escapeAttr(character.id)}">
      <button title="${escapeAttr(character.name)}">
        ${avatarImg(character, { _pageQs: _pageQs || "" })}
        <span>${escapeHtml(character.name)}</span>
      </button>
    </form>
  `;
}
