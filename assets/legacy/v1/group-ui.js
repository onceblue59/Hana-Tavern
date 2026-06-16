// group-ui.js - room member sidebar and next-speaker mention controls.
(function(){
  window.Tavern = window.Tavern || {};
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

  function state() {
    return window.TavernState ? window.TavernState.getState() : { mode: "single", members: [] };
  }

  function avatar(member) {
    if (window.Tavern && window.Tavern.render) {
      return window.Tavern.render.avatarImg(member, { size: "avatar-lg", hideInitialText: true });
    }
    return '<span class="avatar avatar-lg initial">' + escapeHtml((member.name || "?").slice(0, 1)) + '</span>';
  }

  function memberCard(member, compact) {
    var s = state();
    var active = s.activeSpeakerId === member.id ? " active-speaker" : "";
    var selected = s.nextSpeakerId === member.id ? " selected-speaker" : "";
    return [
      '<button type="button" class="room-member-card', compact ? " compact" : "", active, selected, '" data-next-speaker="', escapeAttr(member.id), '" title="点名 ', escapeAttr(member.name), '">',
      avatar(member),
      compact ? "" : '<span class="room-member-info"><strong>' + escapeHtml(member.name || "角色") + '</strong><small>' + (active ? "正在发言" : selected ? "下一位" : "成员") + '</small></span>',
      '</button>'
    ].join("");
  }

  function ensureInspectorPanel() {
    var inspector = document.querySelector(".inspector");
    if (!inspector) return null;
    var panel = document.getElementById("room-member-panel");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "room-member-panel";
      panel.className = "room-member-panel";
      inspector.insertBefore(panel, inspector.firstChild);
    }
    return panel;
  }

  function renderInspector() {
    var s = state();
    var inspector = document.querySelector(".inspector");
    var panel = ensureInspectorPanel();
    if (!panel || !inspector) return;
    inspector.classList.toggle("group-mode", s.mode === "group");
    if (s.mode !== "group" || !s.room) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }
    panel.hidden = false;
    panel.innerHTML = [
      '<div class="room-member-heading"><h3>', escapeHtml(s.room.title || "群聊房间"), '</h3><small>', s.members.length, ' 位成员</small></div>',
      '<div class="room-member-list">',
      s.members.map(function(member) { return memberCard(member, false); }).join(""),
      '</div>'
    ].join("");
  }

  function ensureMentionList() {
    var composer = document.querySelector(".composer");
    if (!composer) return null;
    var list = composer.querySelector(".speaker-mention-list");
    if (!list) {
      list = document.createElement("div");
      list.className = "speaker-mention-list";
      var send = composer.querySelector(".send-button");
      composer.insertBefore(list, send || null);
    }
    return list;
  }

  function renderMentionButtons() {
    var s = state();
    var list = ensureMentionList();
    if (!list) return;
    if (s.mode !== "group" || !s.room) {
      list.hidden = true;
      list.innerHTML = "";
      return;
    }
    list.hidden = false;
    list.innerHTML = s.members.map(function(member) { return memberCard(member, true); }).join("");
  }

  function refresh() {
    renderInspector();
    renderMentionButtons();
  }

  function bind() {
    refresh();
    if (bindState.groupUI) return;
    bindState.groupUI = true;
    document.addEventListener("click", function(e) {
      var btn = e.target.closest("[data-next-speaker]");
      if (!btn || !window.TavernState) return;
      e.preventDefault();
      var id = btn.getAttribute("data-next-speaker") || "";
      var current = state().nextSpeakerId;
      window.TavernState.setNextSpeaker(current === id ? "" : id);
    });
  }

  window.Tavern.groupUI = {
    bind: bind,
    refresh: refresh
  };
})();
