// stream-ui.js - streaming reply bubbles and SSE packet parsing.
(function(){
  window.TavernModules = window.TavernModules || {};

  window.TavernModules.createStreamUi = function(deps) {
    var appendMessage = deps.appendMessage;
    var messageBubble = deps.messageBubble;
    var messagesEl = deps.messagesEl;
    var renderContent = deps.renderContent;
    var scrollDown = deps.scrollDown;
    var setRenderContext = deps.setRenderContext;

    function markLastAssistantPending(chatId) {
      var rows = document.querySelectorAll(".message-row.assistant");
      var row = rows.length ? rows[rows.length - 1] : null;
      if (!row) return createStreamBubble(chatId);
      var id = row.getAttribute("data-msg-id") || streamBubbleId();
      row.setAttribute("data-msg-id", id);
      row.classList.add("stream-pending");
      var content = row.querySelector(".message-content");
      var msg = row.querySelector(".message");
      if (msg) msg.classList.remove("error");
      if (content) content.innerHTML = '<span class="bubble-spinner" aria-label="正在回复"></span>';
      scrollDown();
      return id;
    }

    function markAssistantPending(messageId) {
      if (!messageId) return markLastAssistantPending("");
      var row = document.querySelector('.message-row[data-msg-id="' + messageId + '"]');
      if (!row) return markLastAssistantPending("");
      var id = row.getAttribute("data-msg-id") || streamBubbleId();
      row.setAttribute("data-msg-id", id);
      row.classList.add("stream-pending");
      var content = row.querySelector(".message-content");
      var msg = row.querySelector(".message");
      if (msg) msg.classList.remove("error");
      if (content) content.innerHTML = '<span class="bubble-spinner" aria-label="正在重新生成"></span>';
      scrollDown();
      return id;
    }

    function streamBubbleId() {
      return "stream-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
    }

    function createStreamBubble(chatId) {
      var id = streamBubbleId();
      var el = messagesEl();
      if (!el) return id;
      el.insertAdjacentHTML("beforeend", messageBubble({
        id: id,
        role: "assistant",
        content: "",
        displayContent: ""
      }, chatId, true));
      var row = streamRow(id);
      var content = row ? row.querySelector(".message-content") : null;
      if (row) row.classList.add("stream-pending");
      if (content) content.innerHTML = '<span class="bubble-spinner" aria-label="正在回复"></span>';
      scrollDown();
      return id;
    }

    function streamRow(id) {
      return document.querySelector('.message-row[data-msg-id="' + id + '"]');
    }

    function updateStreamBubble(id, text) {
      var row = streamRow(id);
      var content = row ? row.querySelector(".message-content") : null;
      if (row) row.classList.remove("stream-pending");
      if (content) content.innerHTML = renderContent(text);
      scrollDown();
    }

    function replaceStreamBubble(id, data) {
      setRenderContext(data.renderContext);
      if (!data.message) return;
      var row = streamRow(id);
      if (row) {
        row.outerHTML = messageBubble(data.message, data.chatId, true);
      } else {
        appendMessage(data, true);
      }
      scrollDown();
    }

    function markStreamError(id, chatId, data) {
      if (data && data.message) {
        replaceStreamBubble(id, data);
        return;
      }
      var row = streamRow(id);
      if (!row) {
        id = createStreamBubble(chatId);
        row = streamRow(id);
      }
      var msg = row ? row.querySelector(".message") : null;
      var content = row ? row.querySelector(".message-content") : null;
      if (msg) msg.classList.add("error");
      if (content) content.innerHTML = renderContent((data && data.error) || "Stream failed.");
      scrollDown();
    }

    function readSse(response, onEvent) {
      var reader = response.body.getReader();
      var decoder = new TextDecoder();
      var buffer = "";

      function handlePacket(packet) {
        if (!packet.trim()) return;
        var event = "message";
        var dataLines = [];
        packet.split(/\r?\n/).forEach(function(line) {
          if (line.indexOf("event:") === 0) event = line.slice(6).trim();
          else if (line.indexOf("data:") === 0) dataLines.push(line.slice(5).trim());
        });
        if (!dataLines.length) return;
        var raw = dataLines.join("\n");
        var data = {};
        try { data = JSON.parse(raw); } catch (_) { data = { text: raw }; }
        onEvent(event, data);
      }

      function pump() {
        return reader.read().then(function(result) {
          if (result.done) {
            buffer += decoder.decode();
            if (buffer.trim()) handlePacket(buffer);
            return;
          }
          buffer += decoder.decode(result.value, { stream: true });
          var packets = buffer.split(/\r?\n\r?\n/);
          buffer = packets.pop() || "";
          packets.forEach(handlePacket);
          return pump();
        });
      }

      return pump();
    }

    return {
      createStreamBubble: createStreamBubble,
      markLastAssistantPending: markLastAssistantPending,
      markAssistantPending: markAssistantPending,
      markStreamError: markStreamError,
      readSse: readSse,
      replaceStreamBubble: replaceStreamBubble,
      updateStreamBubble: updateStreamBubble
    };
  };
})();
