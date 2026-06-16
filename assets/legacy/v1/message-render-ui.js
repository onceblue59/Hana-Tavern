// message-render-ui.js - message bubble rendering and non-stream DOM updates.
(function(){
  window.TavernModules = window.TavernModules || {};

  window.TavernModules.createMessageRenderer = function(deps) {
    var getRenderContext = deps.getRenderContext;
    var setRenderContext = deps.setRenderContext;
    var messagesEl = deps.messagesEl;
    var scrollDown = deps.scrollDown;
    var avatarImg = deps.avatarImg;
    var escapeHtml = deps.escapeHtml;
    var escapeAttr = deps.escapeAttr;

    function renderContent(text) {
      return escapeHtml(text)
        .replace(/\u200BRI\u200B/g, '<span style="color:orange">')
        .replace(/\u200B\/RI\u200B/g, '</span>')
        .replace(/\n/g, "<br>");
    }

    function messageBubble(message, chatId, isLastAssistant) {
      var ctx = getRenderContext() || {};
      var character = ctx.character || {};
      var settings = ctx.settings || {};
      var members = Array.isArray(ctx.members) ? ctx.members : [];
      var speaker = members.find(function(member) { return member.id && member.id === message.speakerId; }) || character;
      var isGroupAssistant = ctx.mode === "group" && message.role === "assistant";
      var mine = message.role === "user" ? " user" : " assistant";
      var error = message.error ? " error" : "";
      var isUser = message.role === "user";
      var avatarHtml = isUser ? avatarImg(settings, { kind: "user", hideInitialText: true }) : avatarImg(speaker, { hideInitialText: true });
      var avatarBefore = isUser ? "" : avatarHtml;
      var avatarAfter = isUser ? avatarHtml : "";
      var canRegen = isLastAssistant || message.error;
      var content = message.displayContent != null ? message.displayContent : (message.content || "");
      var speakerLabel = isGroupAssistant
        ? '<div class="message-speaker">' + escapeHtml(message.speakerName || speaker.name || "角色") + '</div>'
        : "";

      var regenBtn = canRegen
        ? '<form method="post" class="msg-action"><input type="hidden" name="action" value="regenerate-last"><button class="msg-action-btn" title="' + (message.error ? "重试" : "重新生成") + '">↻</button></form>'
        : "";
      var editBtn = !isUser
        ? '<button class="msg-action-btn" data-edit-msg="' + escapeAttr(message.id) + '" data-chat-id="' + escapeAttr(chatId) + '" title="编辑">✎</button>'
        : "";
      var deleteBtn = '<form method="post" class="msg-action"><input type="hidden" name="action" value="delete-message"><input type="hidden" name="chatId" value="' + escapeAttr(chatId) + '"><input type="hidden" name="messageId" value="' + escapeAttr(message.id) + '"><button class="msg-action-btn msg-action-btn-del" title="删除">×</button></form>';

      var allVersions = message.allVersions || [].concat(message.versions || [], [message.content]);
      var currentVersion = message.currentVersion == null ? allVersions.length - 1 : message.currentVersion;
      var totalVersions = allVersions.length;
      var hasVersions = totalVersions > 1;
      var prevIdx = currentVersion > 0 ? currentVersion - 1 : -1;
      var nextIdx = currentVersion < totalVersions - 1 ? currentVersion + 1 : -1;
      var versionTabs = hasVersions ? [
        '<div class="version-tabs">',
        '<form method="post" class="version-nav-form"><input type="hidden" name="action" value="switch-version"><input type="hidden" name="chatId" value="', escapeAttr(chatId), '"><input type="hidden" name="messageId" value="', escapeAttr(message.id), '"><input type="hidden" name="versionIdx" value="', prevIdx, '"><button class="version-nav-btn"', prevIdx < 0 ? " disabled" : "", ' title="上一个版本">&lt;</button></form>',
        '<span class="version-indicator">', currentVersion + 1, '/', totalVersions, '</span>',
        '<form method="post" class="version-nav-form"><input type="hidden" name="action" value="switch-version"><input type="hidden" name="chatId" value="', escapeAttr(chatId), '"><input type="hidden" name="messageId" value="', escapeAttr(message.id), '"><input type="hidden" name="versionIdx" value="', nextIdx, '"><button class="version-nav-btn"', nextIdx < 0 ? " disabled" : "", ' title="下一个版本">&gt;</button></form>',
        '</div>'
      ].join("") : "";

      var editForm = !isUser ? [
        '<form method="post" class="edit-form" id="edit-', escapeAttr(message.id), '" style="display:none">',
        '<input type="hidden" name="action" value="edit-message">',
        '<input type="hidden" name="chatId" value="', escapeAttr(chatId), '">',
        '<input type="hidden" name="messageId" value="', escapeAttr(message.id), '">',
        '<textarea name="content">', escapeHtml(message.content), '</textarea>',
        '<div class="edit-actions">',
        '<button class="button primary">保存</button>',
        '<button type="button" class="button" data-cancel-edit="', escapeAttr(message.id), '">取消</button>',
        '</div></form>'
      ].join("") : "";

      return [
        '<div class="message-row', mine, '" data-msg-id="', escapeAttr(message.id), '" data-speaker-id="', escapeAttr(message.speakerId || ""), '">',
        avatarBefore,
        '<div class="message-wrapper"><article class="message', mine, error, '">',
        speakerLabel,
        '<div class="message-content">', renderContent(content), '</div>',
        editForm,
        '</article><div class="message-footer">',
        '<div class="message-footer-left">', versionTabs, '</div>',
        '<div class="message-footer-right">', regenBtn, editBtn, deleteBtn, '</div>',
        '</div></div>',
        avatarAfter,
        '</div>'
      ].join("");
    }

    function renderMessages(messages, chatId) {
      messages = messages || [];
      if (!messages.length) return '<div class="empty large">这里会显示你和角色的对话。</div>';
      var lastAsstIdx = -1;
      messages.forEach(function(m, i) {
        if (m.role === "assistant" && !m.error) lastAsstIdx = i;
      });
      return messages.map(function(m, i) {
        return messageBubble(m, chatId, i === lastAsstIdx);
      }).join("");
    }

    function appendMessage(data, isLastAssistant) {
      setRenderContext(data.renderContext);
      var el = messagesEl();
      if (!el || !data.message) return;
      el.insertAdjacentHTML("beforeend", messageBubble(data.message, data.chatId, isLastAssistant));
      scrollDown();
    }

    function replaceMessage(data) {
      if (!data) throw new Error("切换版本失败：响应缺少消息数据。");
      setRenderContext(data.renderContext);
      if (!data.message) return;
      var row = document.querySelector('.message-row[data-msg-id="' + data.message.id + '"]');
      if (row) {
        row.outerHTML = messageBubble(data.message, data.chatId, !!data.isLastAssistant);
        return;
      }
      appendMessage(data, !!data.isLastAssistant);
    }

    return {
      appendMessage: appendMessage,
      messageBubble: messageBubble,
      renderContent: renderContent,
      renderMessages: renderMessages,
      replaceMessage: replaceMessage
    };
  };
})();
