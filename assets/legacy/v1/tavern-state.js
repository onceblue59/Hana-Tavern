// tavern-state.js - responsive client state for single and group chat modes.
(function(){
  var state = {
    mode: "single",
    room: null,
    members: [],
    activeSpeakerId: "",
    nextSpeakerId: ""
  };

  function syncFromRenderContext(ctx) {
    ctx = ctx || window.__tavernRenderContext || {};
    state.mode = ctx.mode || (ctx.room ? "group" : "single");
    state.room = ctx.room || null;
    state.members = Array.isArray(ctx.members) ? ctx.members : [];
    state.activeSpeakerId = ctx.activeSpeakerId || "";
    state.nextSpeakerId = ctx.nextSpeakerId || state.nextSpeakerId || "";
    refresh();
    return getState();
  }

  function getState() {
    return {
      mode: state.mode,
      room: state.room,
      members: state.members.slice(),
      activeSpeakerId: state.activeSpeakerId,
      nextSpeakerId: state.nextSpeakerId
    };
  }

  function isGroupMode() {
    return state.mode === "group" && state.room && state.members.length > 0;
  }

  function setNextSpeaker(id) {
    state.nextSpeakerId = id || "";
    refresh();
    return state.nextSpeakerId;
  }

  function consumeNextSpeaker() {
    var id = state.nextSpeakerId || "";
    state.nextSpeakerId = "";
    refresh();
    return id;
  }

  function refresh() {
    if (window.Tavern && window.Tavern.groupUI && window.Tavern.groupUI.refresh) {
      window.Tavern.groupUI.refresh();
    }
  }

  window.TavernState = {
    consumeNextSpeaker: consumeNextSpeaker,
    getState: getState,
    isGroupMode: isGroupMode,
    setNextSpeaker: setNextSpeaker,
    syncFromRenderContext: syncFromRenderContext
  };
  window.TavernState.syncFromRenderContext(window.__tavernRenderContext || {});
})();
