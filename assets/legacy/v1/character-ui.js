// character-ui.js - character grid, editor, import, and delete interactions.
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

  function showSpinner() {
    var sp = document.getElementById("spinner");
    if (!sp) {
      sp = document.createElement("div");
      sp.id = "spinner";
      sp.className = "spinner";
      sp.innerHTML = '<div class="spinner-dot"></div>';
      document.body.appendChild(sp);
    }
    sp.style.display = "block";
    return sp;
  }

  function hideSpinner() {
    var sp = document.getElementById("spinner");
    if (sp) sp.style.display = "none";
  }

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

  function activeCharId() {
    var tile = document.querySelector("[data-character-tile][data-active='1']");
    return tile ? tile.getAttribute("data-character-tile") : null;
  }

  function findCharacterTile(id) {
    var found = null;
    document.querySelectorAll("[data-character-tile]").forEach(function(tile) {
      if (tile.getAttribute("data-character-tile") === String(id || "")) found = tile;
    });
    return found;
  }

  function updateTileStyles(activeId) {
    document.querySelectorAll("[data-character-tile], [data-contact-character]").forEach(function(tile) {
      var id = tile.getAttribute("data-character-tile") || tile.getAttribute("data-contact-character");
      var isActive = id === activeId;
      tile.setAttribute("data-active", isActive ? "1" : "0");
      tile.classList.toggle("active", isActive);
    });
  }

  function updateTileLabel(character) {
    if (!character || !character.id) return;
    var tile = findCharacterTile(character.id);
    if (tile) {
      var span = tile.querySelector("span");
      if (span) span.textContent = character.name || "?";
      var btn = tile.querySelector("button");
      if (btn) {
        var oldAvatar = btn.querySelector(".avatar");
        var newAvatarHtml = render.avatarImg(character);
        if (oldAvatar) oldAvatar.outerHTML = newAvatarHtml;
      }
    }
    var contact = document.querySelector('[data-contact-character="' + character.id + '"]');
    if (contact) {
      var contactName = contact.querySelector(".char-info span");
      if (contactName) contactName.textContent = character.name || "?";
      var contactBtn = contact.querySelector("button");
      if (contactBtn) {
        contactBtn.title = character.name || "";
        var oldContactAvatar = contactBtn.querySelector(".avatar");
        var contactAvatarHtml = render.avatarImg(character);
        if (oldContactAvatar) oldContactAvatar.outerHTML = contactAvatarHtml;
      }
    }
  }

  function setField(root, name, value) {
    var field = root ? root.querySelector('[name="' + name + '"]') : null;
    if (field) field.value = value == null ? "" : String(value);
  }

  function ensureDeleteControls(detailPanel, characterId) {
    if (!detailPanel || !characterId) return;

    var button = detailPanel.querySelector('[form="delete-char-form"]');
    if (!button) {
      var row = detailPanel.querySelector(".button-row");
      if (row) {
        row.insertAdjacentHTML("beforeend", '<button class="button danger" style="flex:1" type="submit" form="delete-char-form">删除角色</button>');
      }
    }

    var form = document.getElementById("delete-char-form");
    if (!form) {
      var details = detailPanel.querySelector(".char-details") || detailPanel;
      details.insertAdjacentHTML("beforeend",
        '<form id="delete-char-form" method="post" action="./page">'
        + '<input type="hidden" name="action" value="delete-character">'
        + '<input type="hidden" name="characterId" value="">'
        + '</form>'
      );
      form = document.getElementById("delete-char-form");
    }

    var deleteId = form ? form.querySelector('[name="characterId"]') : null;
    if (deleteId) deleteId.value = characterId;
  }

  function syncCharacterEditor(character) {
    var detailPanel = document.getElementById("character-detail-panel");
    if (!detailPanel || !character) return;
    setField(detailPanel, "id", character.id || "");
    setField(detailPanel, "name", character.name || "");
    setField(detailPanel, "prompt", character.prompt || "");
    setField(detailPanel, "greeting", character.greeting || "");
    setField(detailPanel, "scenario", character.scenario || "");
    setField(detailPanel, "exampleDialogue", character.exampleDialogue || "");
    setField(detailPanel, "creatorNotes", character.creatorNotes || "");
    setField(detailPanel, "tags", Array.isArray(character.tags) ? character.tags.join(", ") : "");

    ensureDeleteControls(detailPanel, character.id || "");

    var summaryAvatar = detailPanel.querySelector(".char-summary .avatar");
    if (summaryAvatar) summaryAvatar.outerHTML = render.avatarImg(character, { size: "avatar-lg" });
    var summaryName = detailPanel.querySelector(".char-summary strong");
    if (summaryName) summaryName.textContent = character.name || "未选择";
    var summaryTags = detailPanel.querySelector(".char-summary p");
    var tags = Array.isArray(character.tags) ? character.tags.join(" / ") : "";
    if (summaryTags) summaryTags.textContent = tags;
  }

  function renderGridItem(character, activeId) {
    var active = character.id === activeId ? " active" : "";
    var a = character.id === activeId ? "1" : "0";
    var name = escapeHtml(character.name || "?");
    var idAttr = escapeAttr(character.id);
    var avatarHtml = render.avatarImg(character);
    return '<form method="post" class="character-tile' + active + '" data-character-tile="' + idAttr + '" data-active="' + a + '">'
      + '<input type="hidden" name="action" value="select-character">'
      + '<input type="hidden" name="characterId" value="' + idAttr + '">'
      + '<button title="' + escapeAttr(character.name || "") + '">'
      + avatarHtml
      + '<span>' + name + '</span>'
      + '</button></form>';
  }

  function latestChatNote(chats) {
    var chat = chats && chats.length ? chats[0] : null;
    if (!chat) return "暂无消息";
    var messages = chat.messages || [];
    var message = messages.length ? messages[messages.length - 1] : null;
    return (message && message.content) || chat.title || "暂无消息";
  }

  function renderContactItem(character, activeId, chats) {
    var active = character.id === activeId ? " active" : "";
    var a = character.id === activeId ? "1" : "0";
    var idAttr = escapeAttr(character.id);
    var name = escapeHtml(character.name || "?");
    var note = escapeHtml(latestChatNote(chats));
    var count = Array.isArray(chats) ? chats.length : 0;
    return '<form method="post" class="character-item contact-item' + active + '" data-contact-character="' + idAttr + '" data-active="' + a + '">'
      + '<input type="hidden" name="action" value="select-character">'
      + '<input type="hidden" name="characterId" value="' + idAttr + '">'
      + '<button title="' + escapeAttr(character.name || "") + '">'
      + render.avatarImg(character)
      + '<span class="char-info"><span>' + name + '</span><small>' + note + '</small></span>'

      + '</button></form>';
  }

  function upsertContactItem(data) {
    if (!data || !data.character || !data.activeCharacterId) return;
    // Only show contacts with actual user messages
    var hasChat = (data.chats || []).some(function(c) {
      return (c.messages || []).some(function(m) { return m.role === 'user'; });
    });
    if (!hasChat) return;
    var list = document.querySelector("[data-contact-list]");
    var singleDock = document.querySelector('.left-drawer [data-dock-content="single"]');
    var empty = singleDock ? singleDock.querySelector(".empty") : null;
    if (!list && singleDock) {
      if (empty) empty.remove();
      singleDock.insertAdjacentHTML("beforeend", '<div class="character-list contact-list" data-contact-list></div>');
      list = singleDock.querySelector("[data-contact-list]");
    }
    if (!list) return;
    var existing = list.querySelector('[data-contact-character="' + data.character.id + '"]');
    var html = renderContactItem(data.character, data.activeCharacterId, data.chats || []);
    if (existing) existing.outerHTML = html;
    else list.insertAdjacentHTML("afterbegin", html);
  }

  function refreshCharacterGrid(data) {
    var grid = document.querySelector(".character-grid");
    if (!grid) return;
    var activeId = data.activeCharacterId;
    var chars = data.characters || [];
    var html = chars.length
      ? chars.map(function(c) { return renderGridItem(c, activeId); }).join("")
      : '<div class="empty character-grid-empty">暂无角色</div>';
    grid.innerHTML = html;

    var detailPanel = document.getElementById("character-detail-panel");
    var activeChar = null;
    if (activeId) {
      for (var i = 0; i < chars.length; i++) {
        if (chars[i].id === activeId) {
          activeChar = chars[i];
          break;
        }
      }
    }

    if (!activeId || !activeChar) {
      if (detailPanel) detailPanel.hidden = true;
      window.Tavern.chatUI.updateHeaderForEmptyState();
      return;
    }

    if (detailPanel) {
      detailPanel.hidden = false;
      syncCharacterEditor(activeChar);
    }
  }

  function handleDeleteSubmit(e) {
    var deleteForm = e.target && e.target.id === "delete-char-form" ? e.target : null;
    if (!deleteForm) return;
    e.preventDefault();
    var charIdInput = deleteForm.querySelector('[name="characterId"]');
    if (!charIdInput || !charIdInput.value) return;
    var deleteButton = document.querySelector('[form="delete-char-form"]');
    if (deleteForm.getAttribute("data-confirmed") !== "1") {
      hideSpinner();
      deleteForm.setAttribute("data-confirmed", "1");
      if (deleteButton) deleteButton.textContent = "再次点击确认删除";
      showToast("再次点击删除按钮确认");
      clearTimeout(deleteForm._confirmTimer);
      deleteForm._confirmTimer = setTimeout(function() {
        deleteForm.removeAttribute("data-confirmed");
        if (deleteButton) deleteButton.textContent = "删除角色";
      }, 4000);
      return;
    }
    deleteForm.removeAttribute("data-confirmed");
    if (deleteButton) deleteButton.textContent = "删除角色";
    var charId = charIdInput.value;
    var wasActive = charId === activeCharId();
    showSpinner();
    // POST to /page with ajax=1 through the page action dispatcher
    var fd = new FormData(deleteForm);
    fd.set("ajax", "1");
    fetch(render.routeUrl("/page"), { method: "POST", body: fd }).then(function(r) { return r.json(); }).then(function(d) {
      if (!d.ok) throw new Error(d.error || "删除角色失败");
      return d.data || {};
    }).then(function(data) {
      var contactEl = document.querySelector('[data-contact-character="' + charId + '"]');
      if (contactEl) contactEl.remove();
      refreshCharacterGrid(data);
      if (wasActive) {
        window.Tavern.chatUI.updateHeaderForEmptyState();
      } else {
        updateTileStyles(data.activeCharacterId);
        if (data.character) window.Tavern.chatUI.updateChatHeader(data.character, data.chats, data.activeChatId);
        if (data.activeChatId) return api.selectChat(data.activeChatId);
      }
    }).then(function() {
      hideSpinner();
      if (wasActive) showToast("角色已删除");
    }).catch(function(err) {
      hideSpinner();
      console.error("Tavern:", err);
      showToast(err.message || "删除角色失败。");
    });
  }

  function selectCharacterById(charId) {
    showSpinner();
    api.selectCharacter(charId).then(function(data) {
      updateTileStyles(charId);
      window.Tavern.chatUI.updateChatHeader(data.character, data.chats, data.activeChatId);
      syncCharacterEditor(data.character);
      var panel = document.getElementById("character-detail-panel");
      var newPanel = document.getElementById("new-character-detail-panel");
      if (newPanel) newPanel.hidden = true;
      if (panel) panel.hidden = false;
      window.Tavern.chatUI.enableComposer();
      if (data.activeChatId) return api.selectChat(data.activeChatId);
    }).then(function() {
      hideSpinner();
    }).catch(function(err) {
      hideSpinner();
      console.error("Tavern:", err);
      showToast(err.message || "选择角色失败。");
    });
  }

  function onTileSubmit(e) {
    var tile = e.target.closest("[data-character-tile]");
    if (!tile) return;
    e.preventDefault();
    var charId = tile.getAttribute("data-character-tile");

    if (tile.getAttribute("data-active") === "1") {
      var panel = document.getElementById("character-detail-panel");
      var newPanel = document.getElementById("new-character-detail-panel");
      if (newPanel) newPanel.hidden = true;
      if (panel) panel.hidden = !panel.hidden;
      return;
    }

    selectCharacterById(charId);
  }

  function bind() {
    if (bindState.characterUI) return;
    bindState.characterUI = true;

    var charLibrary = document.querySelector(".character-library");
    if (charLibrary) charLibrary.addEventListener("submit", onTileSubmit);
    document.addEventListener("submit", handleDeleteSubmit);

    // Unified character selection: right-side tiles + left-side contacts
    document.addEventListener('submit', function(e) {
      var target = e.target;
      if (target.matches('[data-contact-character]')) {
        e.preventDefault();
        var charId = target.getAttribute('data-contact-character');
        if (charId) selectCharacterById(charId);
        return;
      }
    });

    var saveForm = document.querySelector("#character-detail-panel form");
    if (saveForm) {
      saveForm.addEventListener("submit", function(e) {
        e.preventDefault();
        var charIdInput = saveForm.querySelector('[name="id"]');
        if (!charIdInput || !charIdInput.value) return;
        var charId = charIdInput.value;
        var fd = new FormData(saveForm);
        showSpinner();
        api.saveCharacter(charId, fd).then(function(data) {
          hideSpinner();
          if (data.character) updateTileLabel(data.character);
          if (data.character) syncCharacterEditor(data.character);
          if (data.activeCharacterId === charId && data.character) {
            window.Tavern.chatUI.updateChatHeader(data.character, data.chats, data.activeChatId);
          }
          showToast("已保存");
        }).catch(function(err) {
          hideSpinner();
          console.error("Tavern:", err);
          showToast(err.message || "保存角色失败。");
        });
      });
    }

    var newCharForm = document.querySelector("#new-character-detail-panel form");
    if (newCharForm) {
      newCharForm.addEventListener("submit", function(e) {
        e.preventDefault();
        var fd = new FormData(newCharForm);
        showSpinner();
        api.createCharacter(fd).then(function(data) {
          refreshCharacterGrid(data);
          upsertContactItem({ character: data.character, activeCharacterId: data.activeCharacterId, chats: data.chats });
          window.Tavern.chatUI.updateChatHeader(data.character, data.chats, data.activeChatId);
          window.Tavern.chatUI.enableComposer();
          if (data.activeChatId) return api.selectChat(data.activeChatId);
        }).then(function() {
          hideSpinner();
          showToast("角色已创建");
          var newPanel = document.getElementById("new-character-detail-panel");
          if (newPanel) newPanel.hidden = true;
          var detailPanel = document.getElementById("character-detail-panel");
          if (detailPanel) detailPanel.hidden = false;
        }).catch(function(err) {
          hideSpinner();
          console.error("Tavern:", err);
          showToast(err.message || "创建角色失败。");
        });
      });
    }

    var addToggle = document.getElementById("character-add-toggle");
    var addMenu = document.getElementById("character-add-menu");
    var menuNewToggle = document.getElementById("character-new-toggle");
    var menuImportToggle = document.getElementById("character-import-toggle");
    var importFile = document.getElementById("character-import-file");
    if (addToggle && addMenu) {
      addToggle.addEventListener("click", function(e) {
        e.preventDefault();
        e.stopPropagation();
        addMenu.hidden = !addMenu.hidden;
        addToggle.setAttribute("aria-expanded", addMenu.hidden ? "false" : "true");
      });
      document.addEventListener("click", function(e) {
        if (addMenu.hidden || addToggle.contains(e.target) || addMenu.contains(e.target)) return;
        addMenu.hidden = true;
        addToggle.setAttribute("aria-expanded", "false");
      });
    }
    if (menuNewToggle) {
      menuNewToggle.addEventListener("click", function(e) {
        e.preventDefault();
        e.stopPropagation();
        var panel = document.getElementById("character-detail-panel");
        var newPanel = document.getElementById("new-character-detail-panel");
        if (panel) panel.hidden = true;
        if (newPanel) {
          var form = newPanel.querySelector("form");
          if (form) form.reset();
          newPanel.hidden = false;
          newPanel.scrollIntoView({ block: "nearest" });
        }
        if (addMenu) addMenu.hidden = true;
        if (addToggle) addToggle.setAttribute("aria-expanded", "false");
      });
    }
    if (menuImportToggle && importFile) {
      menuImportToggle.addEventListener("click", function(e) {
        e.preventDefault();
        e.stopPropagation();
        if (addMenu) addMenu.hidden = true;
        if (addToggle) addToggle.setAttribute("aria-expanded", "false");
        importFile.click();
      });
    }

    if (importFile) {
      importFile.addEventListener("change", function() {
        if (!importFile.files || !importFile.files.length) return;
        var fd = new FormData();
        fd.append("cardFile", importFile.files[0]);
        showSpinner();
        api.importCharacter(fd).then(function(data) {
          refreshCharacterGrid(data);
          upsertContactItem({ character: data.character, activeCharacterId: data.activeCharacterId, chats: data.chats });
          window.Tavern.chatUI.updateChatHeader(data.character, data.chats, data.activeChatId);
          window.Tavern.chatUI.enableComposer();
          if (data.activeChatId) return api.selectChat(data.activeChatId);
        }).then(function() {
          hideSpinner();
          showToast("角色已导入");
        }).catch(function(err) {
          hideSpinner();
          console.error("Tavern:", err);
          showToast(err.message || "导入角色失败。");
        });
        importFile.value = "";
      });
    }
  }

  window.Tavern.characterUI = {
    bind: bind,
    refreshCharacterGrid: refreshCharacterGrid,
    syncCharacterEditor: syncCharacterEditor,
    updateTileLabel: updateTileLabel,
    updateTileStyles: updateTileStyles
  };
})();
