// chat-ui.js - chat header, chat list, and chat switching interactions.
(function(){
  var api = window.Tavern.api;
  var render = window.Tavern.render;
  window.Tavern.__uiBound = window.Tavern.__uiBound || {};
  var bindState = window.Tavern.__uiBound;

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(value) { return escapeHtml(value); }

  function showToast(msg, duration) {
    duration = duration || 2000;
    var el = document.getElementById("toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.className = "toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.display = "block";
    el.style.opacity = "1";
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(function() { el.style.opacity = "0"; }, duration);
  }

  function renderChatDropdown(chats, activeChatId) {
    chats = chats || [];
    if (!chats.length) return '<div class="chat-dropdown-empty">暂无聊天记录</div>';
    return chats.map(function(chat) {
      var active = chat.id === activeChatId ? " active" : "";
      return '<div class="chat-dropdown-item' + active + '">'
        + '<button class="chat-dropdown-btn" type="button" data-select-chat="' + escapeAttr(chat.id) + '">' + escapeHtml(chat.title || "聊天") + '</button>'
        + '<form method="post" class="chat-del-form">'
        + '<input type="hidden" name="action" value="delete-chat">'
        + '<input type="hidden" name="chatId" value="' + escapeAttr(chat.id) + '">'
        + '<button class="chat-dropdown-del-btn" title="删除">×</button>'
        + '</form>'
        + '</div>';
    }).join("");
  }

  function ensureNewChatForm(character) {
    var header = document.querySelector(".chat-header");
    if (!header || !character || !character.id) return;
    var form = header.querySelector('form [name="action"][value="new-chat"]');
    form = form ? form.closest("form") : null;
    if (!form) {
      header.insertAdjacentHTML("beforeend",
        '<form method="post">'
        + '<input type="hidden" name="action" value="new-chat">'
        + '<input type="hidden" name="characterId" value="">'
        + '<button class="button">新聊天</button>'
        + '</form>'
      );
      form = header.querySelector('form [name="action"][value="new-chat"]').closest("form");
    }
    var characterInput = form.querySelector('[name="characterId"]');
    if (characterInput) characterInput.value = character.id;
  }

  function updateChatHeader(character, chats, activeChatId) {
    var nameEl = document.querySelector(".chat-header h2");
    var descEl = document.querySelector(".chat-header p");
    var avatarContainer = document.getElementById("chat-avatar-dropdown");
    if (!avatarContainer) {
      var header = document.querySelector(".chat-header");
      if (!header) return;
      avatarContainer = document.createElement("div");
      avatarContainer.className = "chat-header-avatar";
      avatarContainer.id = "chat-avatar-dropdown";
      header.insertBefore(avatarContainer, header.firstChild);
    }

    if (!character) {
      if (nameEl) nameEl.textContent = "选择一个角色";
      if (descEl) descEl.textContent = "导入或创建角色后开始聊天";
      var emptyImg = avatarContainer.querySelector("img, .avatar");
      if (emptyImg) emptyImg.remove();
      var emptyMenu = document.getElementById("chat-dropdown-menu");
      if (emptyMenu) emptyMenu.innerHTML = '<div class="chat-dropdown-empty">暂无聊天记录</div>';
      var newChatForm = document.querySelector('.chat-header form [name="action"][value="new-chat"]');
      newChatForm = newChatForm ? newChatForm.closest("form") : null;
      if (newChatForm) newChatForm.remove();
      return;
    }

    if (nameEl) nameEl.textContent = character.name || "?";
    if (descEl) {
      var tags = Array.isArray(character.tags) ? character.tags.join(" / ") : "";
      descEl.textContent = tags || "";
    }

    var pane = document.querySelector(".chat-pane");
    if (pane) {
      var bg = render.avatarUrl(character);
      if (bg) pane.style.setProperty("--chat-bg", "url('" + bg.replace(/'/g, "%27") + "')");
      else pane.style.removeProperty("--chat-bg");
    }

    var existingAvatar = avatarContainer.querySelector(":scope > img, :scope > .avatar");
    var newAvatarHtml = render.avatarImg(character, { size: "avatar-xl" });
    if (existingAvatar) existingAvatar.outerHTML = newAvatarHtml;
    else avatarContainer.insertAdjacentHTML("afterbegin", newAvatarHtml);

    var menu = document.getElementById("chat-dropdown-menu");
    if (!menu) {
      avatarContainer.insertAdjacentHTML("beforeend", '<div class="chat-dropdown" id="chat-dropdown-menu" style="display:none"></div>');
      menu = document.getElementById("chat-dropdown-menu");
    }
    if (menu) {
      menu.innerHTML = renderChatDropdown(chats || [], activeChatId);
      menu.style.display = "none";
    }
    ensureNewChatForm(character);
  }

  function updateHeaderForEmptyState() {
    updateChatHeader(null);
    var messagesEl = document.querySelector(".messages");
    if (messagesEl) messagesEl.innerHTML = '<div class="empty large">这里会显示你和角色的对话。</div>';
    var textarea = document.querySelector(".composer textarea");
    var sendBtn = document.querySelector(".composer .send-button");
    if (textarea) { textarea.disabled = true; textarea.placeholder = "请先选择角色"; }
    if (sendBtn) sendBtn.disabled = true;
  }

  function enableComposer() {
    var textarea = document.querySelector(".composer textarea");
    var sendBtn = document.querySelector(".composer .send-button");
    if (textarea) { textarea.disabled = false; textarea.placeholder = "输入消息"; }
    if (sendBtn) sendBtn.disabled = false;
  }

  function bind() {
    if (bindState.chatUI) return;
    bindState.chatUI = true;

    document.addEventListener("click", function(e) {
      var menu = document.getElementById("chat-dropdown-menu");
      if (!menu) return;
      var avatar = e.target.closest("#chat-avatar-dropdown");
      if (avatar) {
        if (e.target.closest("#chat-dropdown-menu")) return;
        e.stopPropagation();
        menu.style.display = menu.style.display === "none" ? "block" : "none";
        return;
      }
      menu.style.display = "none";
    });

    document.addEventListener("click", function(e) {
      var btn = e.target.closest("[data-select-chat]");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      api.selectChat(btn.getAttribute("data-select-chat"));
    });

    document.addEventListener("submit", function(e) {
      var form = e.target;
      var actionInput = form.querySelector('[name="action"]');
      if (!actionInput) return;
      var act = actionInput.value;

      if (act === "new-chat") {
        e.preventDefault();
        e.stopPropagation();
        var charId = form.querySelector('[name="characterId"]').value;
        if (!charId) return;
        api.createChat(charId).then(function(data) {
          if (data.character && window.Tavern.characterUI) {
            window.Tavern.characterUI.updateTileStyles(data.activeCharacterId);
          }
          if (data.renderContext) render.setRenderContext(data.renderContext);
          updateChatHeader(data.character, data.chats, data.activeChatId);
          enableComposer();
          var el = document.querySelector(".messages");
          if (el) el.innerHTML = render.renderMessages(data.messages || [], data.activeChatId);
        }).catch(function(err) {
          showToast(err.message || "创建聊天失败。");
        });
        return;
      }

      if (act === "delete-chat") {
        e.preventDefault();
        e.stopPropagation();
        var delChatId = form.querySelector('[name="chatId"]').value;
        if (!delChatId) return;
        api.deleteChat(delChatId).then(function(data) {
          if (data.chats) {
            var menu = document.getElementById("chat-dropdown-menu");
            if (menu) menu.innerHTML = renderChatDropdown(data.chats, data.activeChatId);
          }
          if (!data.activeChatId) {
            var msgEl = document.querySelector(".messages");
            if (msgEl) msgEl.innerHTML = '<div class="empty large">这里会显示你和角色的对话。</div>';
          }
          if (data.character) updateChatHeader(data.character, data.chats || [], data.activeChatId);
        }).catch(function(err) {
          showToast(err.message || "删除聊天失败。");
        });
      }
    }, true);
  }

  window.Tavern.chatUI = {
    bind: bind,
    enableComposer: enableComposer,
    renderChatDropdown: renderChatDropdown,
    updateChatHeader: updateChatHeader,
    updateHeaderForEmptyState: updateHeaderForEmptyState
  };
})();
