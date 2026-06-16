// room-ui.js - room creation modal, room list interaction, and room management UI.
(function(){
  'use strict';

  var _bound = false;

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function $(id) { return document.getElementById(id); }

  function openModal() {
    var modal = $("room-modal");
    if (!modal) return;
    modal.showModal();
  }

  function closeModal() {
    var modal = $("room-modal");
    if (!modal) return;
    modal.close();
  }

  function handleCreateRoom(e) {
    e.preventDefault();
    var form = e.target;
    var checked = form.querySelectorAll('input[name="memberIds"]:checked');
    var memberIds = Array.from(checked).map(function(cb) { return cb.value; });
    if (memberIds.length < 2) {
      alert("至少选择 2 个角色才能开房间");
      return;
    }
    var titleInput = form.querySelector('input[name="title"]');
    var title = (titleInput && titleInput.value.trim()) || "";

    var submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    (window.Tavern && window.Tavern.api.createRoom(memberIds, title))
      .then(function() {
        closeModal();
        form.reset();
      })
      .catch(function(err) {
        alert("开房间失败: " + (err.message || String(err)));
      })
      .finally(function() {
        if (submitBtn) submitBtn.disabled = false;
      });
  }

  // Handle room item selection via submit interception
  function handleRoomItemSubmit(e) {
    var form = e.target;
    if (!form.hasAttribute('data-room-item')) return;
    var actionInput = form.querySelector('[name="action"]');
    if (!actionInput || actionInput.value !== 'select-room') return;
    e.preventDefault();
    e.stopPropagation();

    var roomId = form.querySelector('[name="roomId"]');
    if (!roomId || !roomId.value) return;

    var api = window.Tavern && window.Tavern.api;
    if (!api) return;

    api.selectRoom(roomId.value).catch(function(err) {
      console.warn("selectRoom:", err);
    });
  }

  // ── Room generating state ──

  var _roomGenerating = false;
  var _roomGeneratingTimer = null;
  var _ROOM_GEN_TIMEOUT = 120000; // 120s watchdog

  function isRoomGenerating() {
    return _roomGenerating;
  }

  function setRoomGenerating(active) {
    _roomGenerating = !!active;
    if (_roomGeneratingTimer) {
      clearTimeout(_roomGeneratingTimer);
      _roomGeneratingTimer = null;
    }
    if (_roomGenerating) {
      _roomGeneratingTimer = setTimeout(function() {
        console.warn("room generating watchdog released stale busy state");
        _roomGenerating = false;
        _roomGeneratingTimer = null;
        applyRoomBusyState(document);
      }, _ROOM_GEN_TIMEOUT);
    }
    applyRoomBusyState(document);
  }

  function applyRoomBusyState(root) {
    root = root || document;
    var inspector = root.querySelector(".right-inspector [data-dock-content=room]");
    if (!inspector) return;
    var busy = _roomGenerating;

    // 添加/移除成员
    inspector.querySelectorAll("[data-add-member]")
      .forEach(function(el) { el.disabled = busy || el.dataset._permaDisabled ? true : false; });
    inspector.querySelectorAll("[data-add-member-select]")
      .forEach(function(el) { el.disabled = busy; });
    inspector.querySelectorAll("[data-remove-member]")
      .forEach(function(el) { el.disabled = busy; });

    // 发言控制
    inspector.querySelectorAll(".mode-btn")
      .forEach(function(el) { el.disabled = busy; });
    inspector.querySelectorAll("[data-set-current]")
      .forEach(function(el) { el.disabled = busy; });
    inspector.querySelectorAll("[data-set-next]")
      .forEach(function(el) { el.disabled = busy; });
    inspector.querySelectorAll("[data-force-speak]")
      .forEach(function(el) { el.disabled = busy || el.disabled; });
    inspector.querySelectorAll("[data-delete-room]")
      .forEach(function(el) { el.disabled = busy; });

    if (busy) {
      inspector.setAttribute("data-room-busy", "1");
    } else {
      inspector.removeAttribute("data-room-busy");
    }
  }

  // ── Inspector action handlers ──

  function getActiveRoomId() {
    var state = window.TavernState && window.TavernState.getState();
    if (state && state.room) return state.room.id;
    // Fallback: look for active room in the current render context
    var rc = window.__tavernRenderContext;
    return (rc && rc.room && rc.room.id) || "";
  }

  function disableForceSpeakButtons() {
    document.querySelectorAll(".force-speak-btn").forEach(function(btn) {
      btn.disabled = true;
    });
  }

  function enableForceSpeakButtons() {
    document.querySelectorAll(".force-speak-btn").forEach(function(btn) {
      btn.disabled = false;
    });
  }

  function handleInspectorClick(e) {
    // 生成中禁止一切改变状态的控件点击
    if (isRoomGenerating()) {
      var dangerous = e.target.closest(".mode-btn, [data-set-current], [data-set-next], [data-force-speak], [data-add-member], [data-remove-member], [data-delete-room]");
      if (dangerous) { e.preventDefault(); e.stopPropagation(); return; }
    }

    var api = window.Tavern && window.Tavern.api;
    if (!api) return;

    // Mode button
    var modeBtn = e.target.closest(".mode-btn");
    if (modeBtn) {
      var roomId = getActiveRoomId();
      if (!roomId) return;
      var mode = modeBtn.getAttribute("data-room-mode");
      if (!mode) return;
      api.updateRoomMode(roomId, mode).catch(function(err) {
        console.warn("updateRoomMode:", err);
      });
      return;
    }

    // Set current speaker
    var setCurrentBtn = e.target.closest("[data-set-current]");
    if (setCurrentBtn) {
      var roomId = getActiveRoomId();
      if (!roomId) return;
      var speakerId = setCurrentBtn.getAttribute("data-set-current");
      if (!speakerId) return;
      api.setRoomCurrentSpeaker(roomId, speakerId).catch(function(err) {
        console.warn("setRoomCurrentSpeaker:", err);
      });
      return;
    }

    // Set next speaker
    var setNextBtn = e.target.closest("[data-set-next]");
    if (setNextBtn) {
      var roomId = getActiveRoomId();
      if (!roomId) return;
      var speakerId = setNextBtn.getAttribute("data-set-next");
      if (!speakerId) return;
      api.setRoomNextSpeaker(roomId, speakerId).catch(function(err) {
        console.warn("setRoomNextSpeaker:", err);
      });
      return;
    }

    // Force speak — 也标记 generating 状态以禁用其他控件
    var forceBtn = e.target.closest("[data-force-speak]");
    if (forceBtn) {
      var roomId = getActiveRoomId();
      if (!roomId) return;
      var speakerId = forceBtn.getAttribute("data-force-speak");
      if (!speakerId) return;
      if (forceBtn.disabled) return;
      setRoomGenerating(true);
      var done = function() {
        setRoomGenerating(false);
        // postRoomAction 会调 refreshRoomFragments，新 DOM 需要恢复
        setTimeout(function() { applyRoomBusyState(document); }, 0);
      };
      api.forceRoomSpeaker(roomId, speakerId)
        .then(done)
        .catch(function(err) {
          done();
          console.warn("forceRoomSpeaker:", err);
        });
      return;
    }

    // Add member
    var addBtn = e.target.closest("[data-add-member]");
    if (addBtn) {
      var roomId = getActiveRoomId();
      if (!roomId) return;
      if (addBtn.disabled) return;
      var select = addBtn.parentElement.querySelector("[data-add-member-select]");
      if (!select || !select.value) return;
      addBtn.disabled = true;
      api.addRoomMember(roomId, select.value)
        .then(function() {
          // refreshMessages ensures member avatars sync
          if (window.Tavern && window.Tavern.api) {
            // postRoomAction already calls refreshRoomFragments
          }
        })
        .catch(function(err) {
          console.warn("addRoomMember:", err);
          alert(err.message || "添加成员失败");
        })
        .finally(function() {
          addBtn.disabled = false;
        });
      return;
    }

    // Remove member
    var removeBtn = e.target.closest("[data-remove-member]");
    if (removeBtn) {
      var roomId = getActiveRoomId();
      if (!roomId) return;
      var speakerId = removeBtn.getAttribute("data-remove-member");
      if (!speakerId) return;
      removeBtn.disabled = true;
      api.removeRoomMember(roomId, speakerId)
        .catch(function(err) {
          console.warn("removeRoomMember:", err);
          alert(err.message || "移除成员失败");
        })
        .finally(function() {
          // 成功后 refreshRoomFragments 会替换 DOM，失败时恢复按钮
          setTimeout(function() {
            var btn = document.querySelector('[data-remove-member="' + speakerId + '"]');
            if (btn) btn.disabled = false;
          }, 0);
        });
      return;
    }

    // Delete room
    var deleteBtn = e.target.closest("[data-delete-room]");
    if (deleteBtn) {
      e.preventDefault();
      e.stopPropagation();
      if (isRoomGenerating()) {
        console.warn("deleteRoom blocked: room is generating");
        return;
      }
      var roomId = deleteBtn.getAttribute("data-delete-room");
      if (!roomId) return;
      deleteBtn.disabled = true;
      var api = window.Tavern && window.Tavern.api;
      if (!api || typeof api.deleteRoom !== "function") {
        console.warn("deleteRoom API missing");
        alert("删除房间功能未加载，请刷新插件后重试");
        deleteBtn.disabled = false;
        return;
      }
      api.deleteRoom(roomId)
        .catch(function(err) {
          console.warn("deleteRoom:", err);
          alert("删除房间失败: " + (err.message || String(err)));
        })
        .finally(function() {
          var btn = document.querySelector('[data-delete-room="' + roomId + '"]');
          if (btn) btn.disabled = false;
        });
      return;
    }
  }

  function bind() {
    if (_bound) return;
    _bound = true;
    var openBtn = $("open-room-modal");
    var closeBtn = $("close-room-modal");
    var createForm = $("room-create-form");

    if (openBtn) {
      openBtn.addEventListener("click", function(e) {
        e.preventDefault();
        openModal();
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener("click", function(e) {
        e.preventDefault();
        closeModal();
      });
    }

    if (createForm) {
      createForm.addEventListener("submit", handleCreateRoom);
    }

    // Room item selection — delegate on document to handle SSR forms
    document.addEventListener("submit", handleRoomItemSubmit);

    // Inspector actions — mode, speaker, force speak
    document.addEventListener("click", handleInspectorClick);

    // close modal on backdrop click
    var modal = $("room-modal");
    if (modal) {
      modal.addEventListener("click", function(e) {
        if (e.target === modal) closeModal();
      });
      modal.addEventListener("cancel", function() {
        closeModal();
      });
    }
  }

  window.Tavern = window.Tavern || {};
  window.Tavern.roomUI = {
    bind: bind,
    openModal: openModal,
    closeModal: closeModal,
    setRoomGenerating: setRoomGenerating,
    isRoomGenerating: isRoomGenerating,
    applyRoomBusyState: applyRoomBusyState
  };
})();
