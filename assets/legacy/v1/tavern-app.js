// tavern-app.js - app bootstrap.
(function(){
  window.Tavern.init = function() {
    try {
      // Shell layout must init first (state machine for docks/overlays)
      if (window.TavernShell) window.TavernShell.bind();
      if (window.Tavern.chatUI) window.Tavern.chatUI.bind();
      if (window.Tavern.characterUI) window.Tavern.characterUI.bind();
      if (window.Tavern.groupUI) window.Tavern.groupUI.bind();
      if (window.Tavern.messageUI) window.Tavern.messageUI.bind();
      if (window.Tavern.roomUI) window.Tavern.roomUI.bind();
      if (window.Tavern.settingsUI) window.Tavern.settingsUI.bind();
    } catch (e) {
      console.error("Tavern init:", e);
    }
  };
  window.Tavern.init();
})();
