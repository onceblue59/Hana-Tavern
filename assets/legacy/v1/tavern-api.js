// tavern-api.js - API client assembly for Hana Tavern.
// Depends on: window.__tavernRenderContext and window.TavernModules.
window.Tavern = (function(){
  var mc, sp;
  var renderContext = window.__tavernRenderContext || {};
  var modules = window.TavernModules || {};

  function messagesEl() { return mc || (mc = document.querySelector(".messages")); }
  function spinnerEl() { return sp || (sp = ensureSpinner()); }

  function ensureSpinner() {
    var el = document.getElementById("spinner");
    if (!el) {
      el = document.createElement("div");
      el.id = "spinner";
      el.className = "spinner";
      el.innerHTML = '<div class="spinner-dot"></div>';
      document.body.appendChild(el);
    }
    sp = el;
    return el;
  }

  function showSpinner() { spinnerEl().style.display = "block"; }
  function hideSpinner() { spinnerEl().style.display = "none"; }
  function scrollDown() {
    var el = messagesEl();
    if (el) el.scrollTop = el.scrollHeight;
  }

  function keepCharacterAvatar(prev, next) {
    if (!prev || !next || next._avatarDataUri || !prev._avatarDataUri) return next;
    var sameCharacter = String(prev.id || "") === String(next.id || "");
    var sameAvatar = String(prev.avatarPath || "") === String(next.avatarPath || "")
      && String(prev.avatarUpdatedAt || "") === String(next.avatarUpdatedAt || "")
      && String(prev.updatedAt || "") === String(next.updatedAt || "");
    return sameCharacter && sameAvatar ? Object.assign({}, next, { _avatarDataUri: prev._avatarDataUri }) : next;
  }

  function keepUserAvatar(prev, next) {
    if (!prev || !next || next._avatarDataUri || !prev._avatarDataUri) return next;
    var sameAvatar = String(prev.userAvatarPath || "") === String(next.userAvatarPath || "")
      && String(prev.userAvatarUpdatedAt || "") === String(next.userAvatarUpdatedAt || "");
    return sameAvatar ? Object.assign({}, next, { _avatarDataUri: prev._avatarDataUri }) : next;
  }

  function getRenderContext() {
    return renderContext;
  }

  function setRenderContext(next) {
    if (!next) return renderContext;
    var prevCharacter = renderContext.character || null;
    var prevSettings = renderContext.settings || {};
    var nextSettings = Object.assign({}, prevSettings, next.settings || {});
    renderContext = {
      mode: next.mode || (next.room ? "group" : renderContext.mode || "single"),
      character: keepCharacterAvatar(prevCharacter, next.character || prevCharacter || null),
      room: next.room || null,
      members: Array.isArray(next.members) ? next.members : [],
      activeSpeakerId: next.activeSpeakerId || "",
      nextSpeakerId: next.nextSpeakerId || "",
      settings: keepUserAvatar(prevSettings, nextSettings)
    };
    window.__tavernRenderContext = renderContext;
    if (window.TavernState) window.TavernState.syncFromRenderContext(renderContext);
    return renderContext;
  }

  function refreshRoomDock() {
    var url = new URL(routeUrl("/page"), location.href);
    url.searchParams.set("dock", "room");
    fetch(url.toString(), { method: "GET" })
      .then(function(r) { return r.text(); })
      .then(function(html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var src = doc.querySelector(".left-drawer [data-dock-content=room]");
        var dst = document.querySelector(".left-drawer [data-dock-content=room]");
        if (src && dst) dst.innerHTML = src.innerHTML;
      })
      .catch(function(e) {
        console.warn("refreshRoomDock failed:", e);
      });
  }

  function refreshRoomInspector() {
    var url = new URL(routeUrl("/page"), location.href);
    url.searchParams.set("dock", "room");
    fetch(url.toString(), { method: "GET" })
      .then(function(r) { return r.text(); })
      .then(function(html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var src = doc.querySelector(".right-inspector [data-dock-content=room]");
        var dst = document.querySelector(".right-inspector [data-dock-content=room]");
        if (src && dst) dst.innerHTML = src.innerHTML;
      })
      .catch(function(e) {
        console.warn("refreshRoomInspector failed:", e);
      });
  }

  function refreshRoomHeader() {
    var url = new URL(routeUrl("/page"), location.href);
    url.searchParams.set("dock", "room");
    fetch(url.toString(), { method: "GET" })
      .then(function(r) { return r.text(); })
      .then(function(html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var src = doc.querySelector("[data-room-header]");
        var dst = document.querySelector("[data-room-header]");
        if (src && dst) dst.outerHTML = src.outerHTML;
      })
      .catch(function(e) {
        console.warn("refreshRoomHeader failed:", e);
      });
  }

  function refreshComposerSpeaker() {
    var url = new URL(routeUrl("/page"), location.href);
    url.searchParams.set("dock", "room");
    fetch(url.toString(), { method: "GET" })
      .then(function(r) { return r.text(); })
      .then(function(html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var src = doc.querySelector(".composer-speaker");
        var dst = document.querySelector(".composer-speaker");
        if (src && dst) dst.outerHTML = src.outerHTML;
        // Also sync textarea/send button state
        var srcForm = doc.querySelector(".room-composer");
        var dstForm = document.querySelector(".room-composer");
        if (srcForm && dstForm) {
          var srcTextarea = srcForm.querySelector("textarea");
          var dstTextarea = dstForm.querySelector("textarea");
          if (srcTextarea && dstTextarea) {
            dstTextarea.disabled = srcTextarea.disabled;
            dstTextarea.placeholder = srcTextarea.placeholder;
          }
          var srcBtn = srcForm.querySelector(".send-button");
          var dstBtn = dstForm.querySelector(".send-button");
          if (srcBtn && dstBtn) {
            dstBtn.disabled = srcBtn.disabled;
            dstBtn.title = srcBtn.title;
          }
        }
      })
      .catch(function(e) {
        console.warn("refreshComposerSpeaker failed:", e);
      });
  }

  function refreshMessages(options) {
    options = options || {};
    var url = new URL(routeUrl("/page"), location.href);
    if (options.dock) url.searchParams.set("dock", options.dock);
    return fetch(url.toString(), { method: "GET" })
      .then(function(r) { return r.text(); })
      .then(function(html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var src = doc.querySelector(".messages");
        var dst = document.querySelector(".messages");
        if (src && dst) {
          dst.innerHTML = src.innerHTML;
          scrollDown();
          setTimeout(scrollDown, 50);
        }
      })
      .catch(function(e) {
        console.warn("refreshMessages failed:", e);
      });
  }

  function refreshRoomFragments() {
    refreshRoomDock();
    refreshRoomInspector();
    refreshRoomHeader();
    refreshComposerSpeaker();
  }

  function refreshPageFragmentsAfterRoomDelete(wasActive) {
    if (!wasActive) {
      refreshRoomFragments();
      return;
    }
    // Active room deleted
    // Step 1: refresh dock + inspector via ?dock=room (they need room-mode fragments)
    refreshRoomDock();
    refreshRoomInspector();

    // Step 2: fetch main page for messages/header/composer (now in single-chat mode)
    var url = new URL(routeUrl("/page"), location.href);
    fetch(url.toString(), { method: "GET" })
      .then(function(r) { return r.text(); })
      .then(function(html) {
        var doc = new DOMParser().parseFromString(html, "text/html");

        // Messages
        var srcMsg = doc.querySelector(".messages");
        var dstMsg = document.querySelector(".messages");
        if (srcMsg && dstMsg) {
          dstMsg.innerHTML = srcMsg.innerHTML;
        }

        // Header
        var _centerChatSel = "." + "center" + "-chat > header";
        var srcHeader = doc.querySelector(_centerChatSel);
        var dstHeader = document.querySelector(_centerChatSel);
        if (srcHeader && dstHeader) {
          dstHeader.outerHTML = srcHeader.outerHTML;
        }

        // Composer
        var srcComposer = doc.querySelector(".composer");
        var dstComposer = document.querySelector(".composer");
        if (srcComposer && dstComposer) {
          dstComposer.outerHTML = srcComposer.outerHTML;
        }

        scrollDown();
        if (window.Tavern && window.Tavern.roomUI && window.Tavern.roomUI.applyRoomBusyState) {
          window.Tavern.roomUI.applyRoomBusyState(document);
        }
      })
      .catch(function(e) {
        console.warn("refreshPageFragmentsAfterRoomDelete:", e);
      });
  }

  function withPageQuery(url) {
    var out = new URL(url, location.href);
    var current = new URLSearchParams(location.search || "");
    current.forEach(function(value, key) {
      if (!out.searchParams.has(key)) out.searchParams.append(key, value);
    });
    return out.pathname + out.search + out.hash;
  }

  function routeUrl(path) {
    var pathname = location.pathname || "";
    var base = pathname.replace(/\/page\/?$/, "");
    if (base === pathname) base = pathname.replace(/\/[^/]*$/, "");
    return withPageQuery(base + path);
  }

  function apiFetch(path, opts) {
    return fetch(routeUrl(path), opts).then(function(r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ': ' + r.statusText);
      return r.json();
    });
  }

  function apiForm(path, formData) {
    return apiFetch(path, { method: "POST", body: formData });
  }

  function pageAction(action, data) {
    var fd = data instanceof FormData ? data : toFormData(data || {});
    fd.set("action", action);
    fd.set("ajax", "1");
    return apiForm("/page", fd).then(function(d) {
      if (!d.ok) throw new Error((d && (d.error || d.message)) || "操作失败");
      return d.data || {};
    });
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeAttr(value) {
    return escapeHtml(value);
  }

  function requireModule(name) {
    if (!modules[name]) throw new Error("Missing Tavern module: " + name);
    return modules[name];
  }

  var avatarRender = requireModule("createAvatarRender")({
    escapeAttr: escapeAttr,
    escapeHtml: escapeHtml,
    routeUrl: routeUrl
  });

  var messageRender = requireModule("createMessageRenderer")({
    avatarImg: avatarRender.avatarImg,
    escapeAttr: escapeAttr,
    escapeHtml: escapeHtml,
    getRenderContext: getRenderContext,
    messagesEl: messagesEl,
    scrollDown: scrollDown,
    setRenderContext: setRenderContext
  });

  var streamUi = requireModule("createStreamUi")({
    appendMessage: messageRender.appendMessage,
    messageBubble: messageRender.messageBubble,
    messagesEl: messagesEl,
    renderContent: messageRender.renderContent,
    scrollDown: scrollDown,
    setRenderContext: setRenderContext
  });

  function toFormData(obj) {
    var fd = new FormData();
    if (!obj) return fd;
    Object.keys(obj).forEach(function(k) {
      var v = obj[k];
      if (v === null || v === undefined) return;
      if (typeof v === "object" && !(v instanceof File) && !(v instanceof Blob)) {
        fd.append(k, String(v));
      } else {
        fd.append(k, v);
      }
    });
    return fd;
  }

  var api = {
    listCharacters: function() {
      return pageAction("list-characters");
    },

    getCharacter: function(id) {
      return pageAction("get-character", { characterId: id });
    },

    createCharacter: function(form) {
      return pageAction("create-character", form instanceof FormData ? form : toFormData(form));
    },

    saveCharacter: function(id, form) {
      var fd = form instanceof FormData ? form : toFormData(form);
      fd.set("id", id);
      return pageAction("save-character", fd);
    },

    importCharacter: function(formData) {
      return pageAction("import-character", formData);
    },

    deleteCharacter: function(id) {
      return pageAction("delete-character", { characterId: id });
    },

    selectCharacter: function(id) {
      return pageAction("select-character", { characterId: id });
    },

    sendMessage: function(content) {
      showSpinner();
      return pageAction("send-message", { message: content }).then(function(data) {
        messageRender.appendMessage(data, false);
        hideSpinner();
        return data;
      }).catch(function(e) {
        hideSpinner();
        throw e;
      });
    },

    generateReply: function(chatId) {
      var tempId = streamUi.createStreamBubble(chatId);
      var targetSpeakerId = window.TavernState ? window.TavernState.consumeNextSpeaker() : "";
      var fd = new FormData();
      fd.append("action", "generate-reply");
      fd.append("chatId", chatId);
      fd.append("ajax", "1");
      if (targetSpeakerId) fd.append("targetSpeakerId", targetSpeakerId);
      return apiForm("/page", fd).then(function(d) {
        if (!d.ok) throw new Error(d.error);
        streamUi.replaceStreamBubble(tempId, d.data);
        return d.data;
      }).catch(function(e) {
        streamUi.markStreamError(tempId, chatId, { error: e.message || String(e) });
        throw e;
      });
    },

    generateReplyStream: function(chatId) {
      var fd = new FormData();
      var targetSpeakerId = window.TavernState ? window.TavernState.consumeNextSpeaker() : "";
      fd.append("action", "generate-reply-stream");
      fd.append("chatId", chatId);
      if (targetSpeakerId) fd.append("targetSpeakerId", targetSpeakerId);
      return fetch(routeUrl("/page"), {
        method: "POST",
        body: fd
      }).then(function(response) {
        if (!response.ok || !response.body) {
          return api.generateReply(chatId);
        }
        var tempId = null;
        var streamedText = "";
        var finalData = null;
        var errorData = null;

        return streamUi.readSse(response, function(event, data) {
          if (event === "context") {
            setRenderContext(data.renderContext);
            if (!tempId) tempId = streamUi.createStreamBubble(data.chatId || chatId);
            return;
          }
          if (event === "delta") {
            if (!tempId) tempId = streamUi.createStreamBubble(chatId);
            streamedText += data.text || "";
            streamUi.updateStreamBubble(tempId, streamedText);
            return;
          }
          if (event === "final") {
            finalData = data;
            if (!tempId) tempId = streamUi.createStreamBubble(data.chatId || chatId);
            streamUi.replaceStreamBubble(tempId, data);
            return;
          }
          if (event === "error") {
            errorData = data;
            if (!tempId) tempId = streamUi.createStreamBubble(data.chatId || chatId);
            streamUi.markStreamError(tempId, data.chatId || chatId, data);
          }
        }).then(function() {
          if (errorData) throw new Error(errorData.error || "Stream failed.");
          return finalData || { chatId: chatId };
        });
      }).catch(function(e) {
        throw e;
      });
    },

    selectChat: function(chatId) {
      return pageAction("select-chat", { chatId: chatId }).then(function(data) {
        setRenderContext(data.renderContext);
        var el = messagesEl();
        if (el) {
          el.innerHTML = messageRender.renderMessages(data.messages || [], data.chatId);
          scrollDown();
        }
        document.querySelectorAll(".chat-dropdown-item").forEach(function(item) { item.classList.remove("active"); });
        var btn = document.querySelector('[data-select-chat="' + chatId + '"]');
        var active = btn ? btn.closest(".chat-dropdown-item") : null;
        if (active) active.classList.add("active");
        var menu = document.getElementById("chat-dropdown-menu");
        if (menu) menu.style.display = "none";
        return data;
      });
    },

    deleteMessage: function(chatId, messageId) {
      return pageAction("delete-message", { chatId: chatId, messageId: messageId });
    },

    editMessage: function(chatId, messageId, content) {
      return pageAction("edit-message", { chatId: chatId, messageId: messageId, content: content });
    },

    listChats: function(characterId) {
      return pageAction("list-chats", { characterId: characterId || "" });
    },

    createChat: function(characterId) {
      return pageAction("new-chat", { characterId: characterId });
    },

    createRoom: function(memberIds, title) {
      var fd = new FormData();
      fd.append("action", "create-room");
      fd.append("memberIds", JSON.stringify(memberIds || []));
      if (title) fd.append("title", title);
      fd.append("ajax", "1");
      return fetch(routeUrl("/page"), {
        method: "POST",
        body: fd
      }).then(function(r) { return r.json(); }).then(function(d) {
        if (!d.ok) throw new Error((d.data && d.data.error) || d.error || "开房间失败");
        var data = d.data;
        if (data.renderContext) setRenderContext(data.renderContext);
        var el = messagesEl();
        if (el && data.messages !== undefined) {
          el.innerHTML = messageRender.renderMessages(data.messages || [], data.chatId);
          scrollDown();
        }
        // Refresh all room fragments
        refreshRoomFragments();
        return data;
      });
    },

    selectRoom: function(roomId) {
      var fd = new FormData();
      fd.append("action", "select-room");
      fd.append("roomId", roomId);
      fd.append("ajax", "1");
      return fetch(routeUrl("/page"), {
        method: "POST",
        body: fd
      }).then(function(r) { return r.json(); }).then(function(d) {
        if (!d.ok) throw new Error((d.data && d.data.error) || d.error || "选择房间失败");
        var data = d.data;
        if (data.renderContext) setRenderContext(data.renderContext);
        var el = messagesEl();
        if (el) {
          el.innerHTML = messageRender.renderMessages(data.messages || [], data.chatId);
          scrollDown();
        }
        // Refresh all room fragments
        refreshRoomFragments();
        return data;
      });
    },

    // ── Room control actions ──

    postRoomAction: function(action, extra) {
      var fd = new FormData();
      fd.append("action", action);
      fd.append("ajax", "1");
      fd.append("_dock", "room");
      if (extra) {
        Object.keys(extra).forEach(function(k) {
          var v = extra[k];
          if (v !== null && v !== undefined) fd.append(k, String(v));
        });
      }
      return fetch(routeUrl("/page"), {
        method: "POST",
        body: fd
      }).then(function(r) { return r.json(); }).then(function(d) {
        if (!d.ok) throw new Error((d.data && d.data.error) || d.error || "操作失败");
        if (d.data && d.data.renderContext) setRenderContext(d.data.renderContext);
        refreshRoomFragments();
        return d.data || d;
      });
    },

    updateRoomMode: function(roomId, mode) {
      return api.postRoomAction("update-room-mode", { roomId: roomId, mode: mode });
    },

    setRoomCurrentSpeaker: function(roomId, speakerId) {
      return api.postRoomAction("set-room-current-speaker", { roomId: roomId, speakerId: speakerId });
    },

    setRoomNextSpeaker: function(roomId, speakerId) {
      return api.postRoomAction("set-room-next-speaker", { roomId: roomId, speakerId: speakerId || "" });
    },

    forceRoomSpeaker: function(roomId, speakerId) {
      return api.postRoomAction("force-room-speaker", { roomId: roomId, speakerId: speakerId });
    },

    // ── Room member management ──

    addRoomMember: function(roomId, characterId) {
      return api.postRoomAction("add-room-member", { roomId: roomId, characterId: characterId });
    },

    removeRoomMember: function(roomId, characterId) {
      return api.postRoomAction("remove-room-member", { roomId: roomId, characterId: characterId });
    },

    deleteRoom: function(roomId) {
      var fd = new FormData();
      fd.append("action", "delete-room");
      fd.append("roomId", roomId);
      fd.append("ajax", "1");
      fd.append("_dock", "room");
      return fetch(routeUrl("/page"), {
        method: "POST",
        body: fd
      }).then(function(r) { return r.json(); }).then(function(d) {
        if (!d.ok) throw new Error((d.data && d.data.error) || d.error || "删除房间失败");
        var data = d.data || {};
        if (data.wasActive) {
          setRenderContext({
            mode: "single",
            room: null,
            members: [],
            activeSpeakerId: "",
            nextSpeakerId: ""
          });
        }
        refreshPageFragmentsAfterRoomDelete(data.wasActive);
        return data;
      });
    },

    // ── Room message send (POST /page) ──

    sendRoomMessage: function(content) {
      var fd = new FormData();
      fd.append("action", "send-room-message");
      fd.append("ajax", "1");
      fd.append("_dock", "room");
      fd.append("message", content);
      return fetch(routeUrl("/page"), {
        method: "POST",
        body: fd
      }).then(function(r) { return r.json(); }).then(function(d) {
        if (!d.ok) throw new Error((d.data && d.data.error) || d.error || "发送失败");
        var data = d.data || {};
        // Directly append the new message, avoid full page fetch
        if (data.message) {
          messageRender.appendMessage(data, false);
          scrollDown();
          setTimeout(scrollDown, 50);
        }
        if (data.renderContext) setRenderContext(data.renderContext);
        refreshRoomFragments();
        return data;
      });
    },

    generateRoomReply: function() {
      var fd = new FormData();
      fd.append("action", "generate-room-reply");
      fd.append("ajax", "1");
      fd.append("_dock", "room");
      return fetch(routeUrl("/page"), {
        method: "POST",
        body: fd
      }).then(function(r) { return r.json(); }).then(function(d) {
        if (!d.ok) throw new Error((d.data && d.data.error) || d.error || "回复失败");
        var data = d.data || {};
        // Directly append the new message, avoid full page fetch
        if (data.message) {
          messageRender.appendMessage(data, false);
          scrollDown();
          setTimeout(scrollDown, 50);
        }
        if (data.renderContext) setRenderContext(data.renderContext);
        refreshRoomFragments();
        return data;
      });
    },

    // ── Room streaming reply ──

    generateRoomReplyStream: function(extra) {
      var fd = new FormData();
      fd.append("action", "generate-room-reply-stream");
      fd.append("ajax", "1");
      fd.append("_dock", "room");
      if (extra) {
        Object.keys(extra).forEach(function(k) {
          var v = extra[k];
          if (v !== null && v !== undefined) fd.append(k, String(v));
        });
      }
      return fetch(routeUrl("/page"), {
        method: "POST",
        body: fd
      }).then(function(response) {
        if (!response.ok || !response.body) {
          return api.generateRoomReply();
        }
        var tempId = null;
        var streamedText = "";
        var finalData = null;
        var errorData = null;

        return streamUi.readSse(response, function(event, data) {
          if (event === "context") {
            setRenderContext(data.renderContext);
            if (!tempId) tempId = streamUi.createStreamBubble();
            return;
          }
          if (event === "delta") {
            if (!tempId) tempId = streamUi.createStreamBubble();
            streamedText += data.text || "";
            streamUi.updateStreamBubble(tempId, streamedText);
            return;
          }
          if (event === "final") {
            finalData = data;
            if (data.renderContext) setRenderContext(data.renderContext);
            if (data.message) {
              streamUi.replaceStreamBubble(tempId, data);
            }
            return;
          }
          if (event === "error") {
            errorData = data;
            streamUi.markStreamError(tempId, data.chatId || "", data);
          }
        }).then(function() {
          if (errorData) throw new Error(errorData.error || "Stream failed.");
          return finalData || {};
        });
      });
    },

    regenerateRoomReplyStream: function(messageId) {
      var fd = new FormData();
      fd.append("action", "regenerate-room-reply-stream");
      fd.append("ajax", "1");
      fd.append("_dock", "room");
      if (messageId) fd.append("messageId", messageId);

      var tempId = streamUi.markAssistantPending(messageId || "");

      return fetch(routeUrl("/page"), {
        method: "POST",
        body: fd
      }).then(function(response) {
        if (!response.ok || !response.body) {
          // Fallback to non-streaming regenerate
          return api.postRoomAction("regenerate-room-reply", { messageId: messageId || "" })
            .then(function(data) {
              if (data && data.renderContext) setRenderContext(data.renderContext);
              if (data && data.message) streamUi.replaceStreamBubble(tempId, data);
              return data;
            });
        }
        var streamedText = "";
        var finalData = null;
        var errorData = null;

        return streamUi.readSse(response, function(event, data) {
          if (event === "context") {
            setRenderContext(data.renderContext);
            return;
          }
          if (event === "delta") {
            streamedText += data.text || "";
            streamUi.updateStreamBubble(tempId, streamedText);
            return;
          }
          if (event === "final") {
            finalData = data;
            if (data.renderContext) setRenderContext(data.renderContext);
            if (data.message) {
              streamUi.replaceStreamBubble(tempId, data);
            }
            return;
          }
          if (event === "error") {
            errorData = data;
            streamUi.markStreamError(tempId, "", data);
          }
        }).then(function() {
          if (errorData) throw new Error(errorData.error || "Stream failed.");
          refreshRoomFragments();
          return finalData || {};
        });
      });
    },

    deleteChat: function(chatId) {
      return pageAction("delete-chat", { chatId: chatId });
    },

    regenerateLast: function() {
      var chatId = "";
      var activeChatBtn = document.querySelector(".chat-dropdown-item.active [data-select-chat]");
      if (activeChatBtn) chatId = activeChatBtn.getAttribute("data-select-chat");
      var tempId = streamUi.markLastAssistantPending(chatId);
      var fd = new FormData();
      fd.append("action", "regenerate-last");
      fd.append("ajax", "1");
      return apiForm("/page", fd).then(function(d) {
        if (!d.ok) throw new Error(d.error);
        streamUi.replaceStreamBubble(tempId, d.data);
        return d.data;
      }).catch(function(e) {
        streamUi.markStreamError(tempId, chatId, { error: e.message || String(e) });
        throw e;
      });
    },

    switchVersion: function(form) {
      var fd = form instanceof FormData ? form : new FormData(form);
      return pageAction("switch-version", fd).then(function(data) {
        messageRender.replaceMessage(data);
        return data;
      });
    }
  };

  // ── Room generating state ──

  var _roomGenerating = false;

  function setRoomGenerating(val) {
    _roomGenerating = val;
    applyRoomBusyState();
  }

  function isRoomGenerating() { return _roomGenerating; }

  function applyRoomBusyState() {
    var busy = _roomGenerating;
    var inspector = document.querySelector(".right-inspector [data-dock-content=room]");
    if (!inspector) return;
    if (busy) {
      inspector.setAttribute("data-room-busy", "1");
    } else {
      inspector.removeAttribute("data-room-busy");
    }
    // 禁用/启用可改变 room 状态的按钮和 select
    [].forEach.call(inspector.querySelectorAll(
      ".add-member-btn, [data-add-member], [data-remove-member], " +
      ".mode-btn, [data-set-current], [data-set-next], [data-force-speak], " +
      ".room-member-select"
    ), function(el) {
      el.disabled = busy;
    });
  }

  return {
    api: api,
    roomBusy: {
      setGenerating: setRoomGenerating,
      isGenerating: isRoomGenerating,
      apply: applyRoomBusyState
    },
    fragments: {
      refreshMessages: refreshMessages,
      refreshRoomFragments: refreshRoomFragments,
      refreshRoomDock: refreshRoomDock,
      refreshRoomInspector: refreshRoomInspector,
      refreshRoomHeader: refreshRoomHeader,
      refreshComposerSpeaker: refreshComposerSpeaker
    },
    render: {
      avatarImg: avatarRender.avatarImg,
      avatarUrl: avatarRender.avatarUrl,
      messageBubble: messageRender.messageBubble,
      renderMessages: messageRender.renderMessages,
      routeUrl: routeUrl,
      setRenderContext: setRenderContext
    }
  };
})();
