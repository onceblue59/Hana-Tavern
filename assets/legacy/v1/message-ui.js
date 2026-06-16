// message-ui.js - composer, message actions, editing, and regeneration.
(function(){
  var api = window.Tavern.api;
  var render = window.Tavern.render;
  var qs = location.search || "";
  var _bound = false;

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

  function scrollMessagesToBottom() {
    var el = document.querySelector(".messages");
    if (el) el.scrollTop = el.scrollHeight;
  }

  function replyMethod() {
    var settings = (window.__tavernRenderContext && window.__tavernRenderContext.settings) || {};
    return settings.streamEnabled === false ? api.generateReply : (api.generateReplyStream || api.generateReply);
  }

  function handleMessageSubmit(e) {
    var form = e.target && e.target.closest ? e.target.closest("form") : null;
    if (!form) return;
    var action = "";
    try {
      action = (new FormData(form)).get("action") || "";
    } catch (_) {
      action = "";
    }
    if (action !== "regenerate-last" && action !== "switch-version") return;

    e.preventDefault();
    e.stopPropagation();

    if (action === "regenerate-last") {
      // Room mode: use room-specific streaming regenerate
      if (isRoomSession()) {
        var row = form.closest(".message-row");
        var messageId = row ? row.getAttribute("data-msg-id") : "";
        if (window.Tavern && window.Tavern.roomUI) {
          window.Tavern.roomUI.setRoomGenerating(true);
        }
        api.regenerateRoomReplyStream(messageId)
          .then(function() {
            if (window.Tavern && window.Tavern.roomUI) {
              window.Tavern.roomUI.setRoomGenerating(false);
            }
          })
          .catch(function(err) {
            if (window.Tavern && window.Tavern.roomUI) {
              window.Tavern.roomUI.setRoomGenerating(false);
            }
            console.error("Tavern:", err);
            showToast(err.message || "重新生成失败。");
          });
        return;
      }
      api.regenerateLast().catch(function(err) {
        console.error("Tavern:", err);
        showToast(err.message || "重新生成失败。");
      });
      return;
    }

    api.switchVersion(form).catch(function(err) {
      console.error("Tavern:", err);
      showToast(err.message || "切换版本失败。");
    });
  }

  function isRoomSession() {
    var rc = window.__tavernRenderContext;
    return rc && rc.mode === "group" && rc.room;
  }

  function refreshRoomMessages() {
    if (window.Tavern && window.Tavern.fragments && window.Tavern.fragments.refreshMessages) {
      return window.Tavern.fragments.refreshMessages({ dock: "room" });
    }
    return Promise.resolve();
  }

  function refreshRoomFragmentsSafe() {
    if (window.Tavern && window.Tavern.fragments && window.Tavern.fragments.refreshRoomFragments) {
      return window.Tavern.fragments.refreshRoomFragments();
    }
    return Promise.resolve();
  }

  function bindComposerForms() {
    document.querySelectorAll("form[method=post]").forEach(function(f) {
      f.addEventListener("submit", function(e) {
        if (f.classList.contains("composer")) {
          e.preventDefault();
          var textarea = f.querySelector("textarea");
          if (!textarea || !textarea.value.trim()) return;
          var content = textarea.value;
          textarea.value = "";

          if (isRoomSession()) {
            // Room send flow: disable inputs + inspector controls during generation
            var sendBtn = f.querySelector(".send-button");
            var taEl = f.querySelector("textarea");
            if (taEl) taEl.disabled = true;
            if (sendBtn) { sendBtn.disabled = true; sendBtn.title = "生成中..."; }
            f.setAttribute("aria-busy", "true");
            // 标记 room 生成中状态 → 禁用 Inspector 控件
            if (window.Tavern && window.Tavern.roomUI && window.Tavern.roomUI.setRoomGenerating) {
              window.Tavern.roomUI.setRoomGenerating(true);
            }

            api.sendRoomMessage(content).then(function() {
              refreshRoomMessages();
              return api.generateRoomReplyStream();
            }).then(function(data) {
              if (data && data.renderContext) {
                render.setRenderContext(data.renderContext);
              }
              refreshRoomMessages();
              refreshRoomFragmentsSafe();
            }).catch(function(err) {
              console.error("Tavern room:", err);
              showToast(err.message || "房间消息发送失败。");
            }).finally(function() {
              // 恢复 room 生成中状态
              if (window.Tavern && window.Tavern.roomUI && window.Tavern.roomUI.setRoomGenerating) {
                window.Tavern.roomUI.setRoomGenerating(false);
              }
              // refreshRoomFragments may have replaced DOM nodes; re-query
              var form = document.querySelector(".room-composer");
              if (!form) return;
              var ta = form.querySelector("textarea");
              var btn = form.querySelector(".send-button");
              var rc = window.__tavernRenderContext;
              var hasSpeaker = rc && rc.room && (rc.room.currentSpeakerId || rc.room.activeSpeakerId || rc.activeSpeakerId);
              if (ta) ta.disabled = !hasSpeaker;
              if (btn) {
                btn.disabled = !hasSpeaker;
                btn.title = hasSpeaker ? "发送" : "请先选择当前发言人";
              }
              form.removeAttribute("aria-busy");
            });
            return;
          }

          api.sendMessage(content).then(function(data) {
            return replyMethod()(data.chatId);
          }).catch(function(err) {
            hideSpinner();
            console.error("Tavern:", err);
          });
          return;
        }
        var action = (new FormData(f)).get("action");
        var noGlobalSpinnerActions = {
          "select-character": true,
          "select-chat": true,
          "delete-character": true,
          "delete-message": true,
          "edit-message": true,
          "regenerate-last": true,
          "switch-version": true,
          "new-chat": true,
          "delete-chat": true,
          "toggle-dialogue-rule": true,
          "delete-dialogue-rule": true,
          "add-dialogue-rule": true,
          "import-dialogue-rules": true,
          "toggle-regex-rule": true,
          "delete-regex-rule": true,
          "add-regex-rule": true,
          "import-regex-rules": true
        };
        if (!noGlobalSpinnerActions[action]) showSpinner();
      });
    });
  }

  function bindLoopbackToken() {
    if (!qs) return;
    document.querySelectorAll('form[action="./page"]').forEach(function(f) {
      if (!String(f.action || "").includes("?")) f.action = "./page" + qs;
    });
  }

  function bindEnterToSend() {
    var textarea = document.querySelector(".composer textarea");
    if (!textarea) return;
    textarea.addEventListener("keydown", function(e) {
      if (e.key === "Enter" && !e.ctrlKey && !e.shiftKey) {
        e.preventDefault();
        var form = textarea.closest("form");
        if (form && textarea.value.trim()) {
          if (form.requestSubmit) form.requestSubmit();
          else form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
        }
      }
    });
  }

  function bindEditToggles() {
    document.addEventListener("click", function(e) {
      var btn = e.target.closest("[data-edit-msg]");
      if (!btn) return;
      e.preventDefault();
      var id = btn.getAttribute("data-edit-msg");
      var form = document.getElementById("edit-" + id);
      var row = document.querySelector('.message-row[data-msg-id="' + id + '"]');
      var cd = row ? row.querySelector(".message-content") : null;
      if (form) form.style.display = form.style.display === "none" ? "block" : "none";
      if (cd) cd.style.display = cd.style.display === "none" ? "block" : "none";
    });

    document.addEventListener("click", function(e) {
      var btn = e.target.closest("[data-cancel-edit]");
      if (!btn) return;
      var id = btn.getAttribute("data-cancel-edit");
      var form = document.getElementById("edit-" + id);
      var row = document.querySelector('.message-row[data-msg-id="' + id + '"]');
      var cd = row ? row.querySelector(".message-content") : null;
      if (form) form.style.display = "none";
      if (cd) cd.style.display = "block";
    });
  }

  function bindMessageActionForms() {
    document.addEventListener("submit", function(e) {
      var form = e.target;
      var actionInput = form.querySelector('[name="action"]');
      if (!actionInput) return;
      var act = actionInput.value;

      if (act === "delete-message") {
        e.preventDefault();
        e.stopPropagation();
        var chatIdInput = form.querySelector('[name="chatId"]');
        var msgIdInput = form.querySelector('[name="messageId"]');
        if (!chatIdInput || !msgIdInput) return;
        var msgId = msgIdInput.value;
        // POST to /page with ajax=1 through the page action dispatcher
        var fd = new FormData(form);
        fd.set("ajax", "1");
        fetch(render.routeUrl("/page"), { method: "POST", body: fd })
          .then(function(r) { return r.json(); })
          .then(function(d) {
            if (!d.ok) throw new Error(d.error || "删除消息失败");
            var row = document.querySelector('.message-row[data-msg-id="' + escapeAttr(msgId) + '"]');
            if (row) row.remove();
            var remaining = document.querySelectorAll(".message-row").length;
            if (remaining === 0) {
              var messagesEl = document.querySelector(".messages");
              if (messagesEl) messagesEl.innerHTML = '<div class="empty large">这里会显示你和角色的对话。</div>';
            }
          })
          .catch(function(err) {
            showToast(err.message || "删除消息失败。");
          });
        return;
      }

      if (act === "edit-message") {
        e.preventDefault();
        e.stopPropagation();
        var chatId = form.querySelector('[name="chatId"]').value;
        var msgId = form.querySelector('[name="messageId"]').value;
        var content = form.querySelector('[name="content"]').value;
        api.editMessage(chatId, msgId, content).then(function(data) {
          if (data.message) {
            render.setRenderContext(data.renderContext);
            var row = document.querySelector('.message-row[data-msg-id="' + escapeAttr(msgId) + '"]');
            if (row) row.outerHTML = render.messageBubble(data.message, data.chatId, !!data.isLastAssistant);
          }
        }).catch(function(err) {
          showToast(err.message || "编辑消息失败。");
        });
      }
    }, true);
  }

  function bind() {
    scrollMessagesToBottom();
    if (_bound) return;
    _bound = true;
    var autoChatId = window.__tavernAutoReplyChatId;
    if (autoChatId) replyMethod()(autoChatId);

    document.addEventListener("submit", handleMessageSubmit, true);
    bindComposerForms();
    bindLoopbackToken();
    bindEnterToSend();
    bindEditToggles();
    bindMessageActionForms();

    // ── Room continue button ──
    document.addEventListener("click", function(e) {
      var btn = e.target.closest("[data-room-continue]");
      if (!btn || btn.disabled) return;
      e.preventDefault();
      btn.disabled = true;

      if (window.Tavern && window.Tavern.roomUI && window.Tavern.roomUI.setRoomGenerating) {
        window.Tavern.roomUI.setRoomGenerating(true);
      }

      api.generateRoomReplyStream({ forceContinue: "1" }).then(function(data) {
        if (data && data.renderContext) {
          render.setRenderContext(data.renderContext);
        }
        refreshRoomMessages();
        refreshRoomFragmentsSafe();
      }).catch(function(err) {
        console.error("Tavern room continue:", err);
        showToast(err.message || "开场失败。");
      }).finally(function() {
        if (window.Tavern && window.Tavern.roomUI && window.Tavern.roomUI.setRoomGenerating) {
          window.Tavern.roomUI.setRoomGenerating(false);
        }
      });
    });
  }

  window.Tavern.messageUI = {
    bind: bind,
    replyMethod: replyMethod,
    scrollMessagesToBottom: scrollMessagesToBottom
  };
})();
